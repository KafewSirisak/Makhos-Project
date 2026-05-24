import copy, json, os, random, math, time, signal
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor
from board import *
from mcts import *
from minimax import *
# =============================================================================
#  CONSTANTS & WEIGHTS
# =============================================================================
EMPTY, RED, BLACK, RED_KING, BLACK_KING = 0, 1, 2, 3, 4
WEIGHTS_FILE = "weights.json"
LEARNING_RATE = 0.03
MAX_GAME_MOVES = 300

DEFAULT_WEIGHTS = {
    "piece_value": 10.0, "king_value": 20.0, "advance": 1.5,
    "center_col": 0.8, "mobility": 0.5, "edge_penalty": -0.6, "capture_bonus": 6.0,
}

WEIGHT_CLAMPS = {
    "piece_value": (3.0, 500.0), "king_value": (5.0, 1000.0),
    "advance": (0.05, 100.0), "center_col": (0.0, 50.0),
    "mobility": (0.0, 50.0), "edge_penalty": (-100.0, -0.05),
    "capture_bonus": (0.5, 500.0),
}

# --- Essential Helper Functions ---

def clamp_weights(w: dict) -> dict:
    new_w = w.copy()
    for key, (lo, hi) in WEIGHT_CLAMPS.items():
        if key in new_w:
            new_w[key] = max(lo, min(hi, new_w[key]))
    return new_w

def load_weights() -> dict:
    if os.path.exists(WEIGHTS_FILE):
        try:
            with open(WEIGHTS_FILE) as f:
                saved = json.load(f)
            w = DEFAULT_WEIGHTS.copy()
            w.update(saved)
            return w
        except: pass
    return DEFAULT_WEIGHTS.copy()

def save_weights(w: dict):
    with open(WEIGHTS_FILE, "w") as f:
        json.dump(w, f, indent=2)

# =============================================================================
#  RL LOGIC & DRAW PREVENTION
# =============================================================================

def rl_update(w: dict, result: str) -> dict:
    new_w = w.copy()
    # Reward Winning (+1), Punish Losing (-1), Slightly punish Drawing (-0.2)
    if result == "black":
        direction = 1.0
    elif result == "red":
        direction = -1.0
    else:
        direction = -0.2  # DRAW PENALTY: Forces AI to try winning instead of stalling
        
    for key in new_w:
        new_w[key] += direction * LEARNING_RATE * abs(new_w[key])
    return clamp_weights(new_w)

# =============================================================================
#  MCTS & WORKER (The A100 Engine)
# =============================================================================

def play_game_worker(gpu_id, weights):
    """Execution for a single game process assigned to an A100."""
    device = torch.device(f"cuda:{gpu_id}" if torch.cuda.is_available() else "cpu")
    
    board = initial_board()
    turn = RED
    
    for move_count in range(MAX_GAME_MOVES):
        red, blk = count_pieces(board)
        if red == 0 or blk == 0: break
        
        # MCTS now uses the GPU-based evaluator
        # We simulate moves, then send them to GPU in a batch
        moves = get_all_moves(board, turn)
        if not moves: break
        
        # In a real A100 setup, we'd batch evaluate hundreds of states here
        # For simplicity, we use the minimax_pick logic but move the math to torch
        # move = minimax_pick(board, turn, depth=2, w=weights, device=device)
        # Instead of always picking the minimax_pick:
        if random.random() < 0.15: # 15% chance to move randomly
            move = random.choice(get_all_moves(board, turn))
        else:
            move = minimax_pick(board, turn, depth=2, w=weights, device=device)
        
        if move is None: move = random.choice(moves)
        board = apply_move(board, move)
        turn = RED if turn == BLACK else BLACK

    red, blk = count_pieces(board)
    if red == 0: return "black"
    if blk == 0: return "red"
    return "draw" # Likely reached MAX_GAME_MOVES

def run_parallel_training(num_games, num_gpus, expert_weights):
    signal.signal(signal.SIGINT, lambda s, f: os._exit(1))
    results = {"black": 0, "red": 0, "draw": 0}
    
    print(f"🔥 Training on {num_gpus} A100s. Draw Limit: {MAX_GAME_MOVES} moves.")

    with ProcessPoolExecutor(max_workers=mp.cpu_count()) as executor:
        futures = [executor.submit(play_game_worker, i % num_gpus, expert_weights) for i in range(num_games)]

        for future in futures:
            res = future.result()
            results[res] += 1
            # Update the brain after every game
            expert_weights = rl_update(expert_weights, res)
            
            if sum(results.values()) % 10 == 0:
                print(f"Progress: {results} | Last weights: {round(expert_weights['piece_value'], 2)}")

    return results, expert_weights

# =============================================================================
#  MAIN ENTRY
# =============================================================================
if __name__ == "__main__":
    mp.set_start_method('spawn', force=True)
    expert_weights = load_weights()
    
    start_time = time.time()
    final_stats, expert_weights = run_parallel_training(1000, 4, expert_weights)
    save_weights(expert_weights)
    
    print(f"\nDone! Time: {time.time()-start_time:.2f}s | Final Results: {final_stats}")