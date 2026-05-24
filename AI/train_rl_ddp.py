import copy, json, os, random, math, time, signal
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor
from board import *
from mcts import *
from minimax_ddp import *
import sys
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
    """Clean worker function for HPC stability."""
    # Force this process to only see ONE specific A100
    os.environ["CUDA_VISIBLE_DEVICES"] = str(gpu_id)
    device = torch.device("cuda:0") # Now maps to the assigned A100

    board = initial_board()
    turn = 1 # Start with RED
    
    for move_count in range(200): # Lower move limit to force action
        red, blk = count_pieces(board)
        if red == 0 or blk == 0: break
        
        # 10% Exploration to break the draw loop
        if random.random() < 0.10:
            moves = get_all_moves(board, turn)
            move = random.choice(moves) if moves else None
        else:
            move = minimax_pick(board, turn, 2, weights, device)
        
        if not move: break
        board = apply_move(board, move)
        turn = 2 if turn == 1 else 1

    red, blk = count_pieces(board)
    if red == 0: return "black"
    if blk == 0: return "red"
    return "draw"

def run_hpc_training(num_games, num_gpus, current_weights):
    print(f"🚀 Training Started. Rounds: {num_games} | GPUs: {num_gpus}", flush=True)
    
    results = {"black": 0, "red": 0, "draw": 0}
    ctx = mp.get_context('spawn')
    
    with ProcessPoolExecutor(max_workers=mp.cpu_count(), mp_context=ctx) as executor:
        # Launch all games
        futures = [executor.submit(play_game_worker, i % num_gpus, current_weights) for i in range(num_games)]

        completed_count = 0
        for future in ProcessPoolExecutor.as_completed(futures):
            try:
                res = future.result()
                results[res] += 1
                completed_count += 1
                
                # Update weights based on this game's outcome
                current_weights = rl_update(current_weights, res)
                
                # 1. Show progress every 10 rounds (FORCED FLUSH)
                if completed_count % 10 == 0:
                    print(f"[Progress] Games: {completed_count}/{num_games} | Stats: {results} | Last Piece Val: {current_weights['piece_value']:.2f}", flush=True)
                    sys.stdout.flush() # Extra safety for HPC shells

                # 2. Checkpoint Save every 100 rounds
                if completed_count % 1000 == 0:
                    checkpoint_name = f"weights/weights_checkpoint_{completed_count}.json"
                    with open(checkpoint_name, 'w') as f:
                        json.dump(current_weights, f, indent=2)
                    print(f"💾 Checkpoint saved: {checkpoint_name}", flush=True)

            except Exception as e:
                print(f"⚠️ Game Error: {e}", flush=True)

    return results, current_weights

# =============================================================================
#  MAIN ENTRY
# =============================================================================
if __name__ == "__main__":
    mp.set_start_method('spawn', force=True)
    
    file_path = 'weights/weights_checkpoint_0.json'
    if os.path.exists(file_path):
        with open(file_path, 'r') as f:
            expert_weights = json.load(f)
        print(f"Successfully loaded weights from {file_path}")
    else:
         # CRITICAL: No torch calls here before the pool starts
         expert_weights = load_weights()
    
    start_t = time.time()
    final_stats, expert_weights = run_hpc_training(100000, 3, expert_weights)
    save_weights(expert_weights)
    
    print(f"✅ HPC Job Finished in {time.time()-start_t:.2f}s")