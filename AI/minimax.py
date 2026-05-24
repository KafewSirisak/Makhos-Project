import copy, json, os, random, math, time
from board import *
import torch

# =============================================================================
#  CONSTANTS
# =============================================================================
EMPTY      = 0
RED        = 1
BLACK      = 2
RED_KING   = 3
BLACK_KING = 4

WEIGHTS_FILE  = "weights.json"
GA_LOG_FILE   = "ga_log.json"   # saves GA history so you can track progress
LEARNING_RATE = 0.03
MAX_GAME_MOVES = 300

# =============================================================================
#  EVALUATION
# =============================================================================

def evaluate(board, w: dict) -> float:
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            score += sign * (w["king_value"] if is_king(cell) else w["piece_value"])
            if not is_king(cell):
                adv = (7-r) if is_black(cell) else r
                score += sign * w["advance"] * adv
            if 2<=c<=5: score += sign * w["center_col"]
            if c in(0,7): score += sign * w["edge_penalty"]
    
    # Simple mobility/capture bonus
    bm = len(get_all_moves(board, BLACK))
    rm = len(get_all_moves(board, RED))
    score += w["mobility"] * (bm - rm)
    return score

# =============================================================================
#  GPU VECTORIZED EVALUATION
# =============================================================================
def evaluate_gpu(boards, w: dict, device):
    """
    Evaluates a batch of boards simultaneously on the A100.
    This is what makes the GPU training actually happen.
    """
    # Convert list of boards to a single Torch Tensor
    b_tensor = torch.tensor(boards, dtype=torch.float32, device=device)
    
    # Create weight tensors on the same GPU
    # Positive for Black, Negative for Red
    piece_val = w['piece_value']
    king_val = w['king_value']
    
    # Scoring logic translated to Tensor operations (fast)
    # Mask for each piece type
    black_mask = (b_tensor == BLACK).float() * piece_val
    black_king_mask = (b_tensor == BLACK_KING).float() * king_val
    red_mask = (b_tensor == RED).float() * -piece_val
    red_king_mask = (b_tensor == RED_KING).float() * -king_val
    
    # Calculate sum score for each board in the batch
    scores = (black_mask + black_king_mask + red_mask + red_king_mask).view(len(boards), -1).sum(dim=1)
    
    return scores.tolist()

# =============================================================================
#  MINIMAX (used in rollouts)
# =============================================================================
def minimax_rollout(board, depth, alpha, beta, maximizing, w, device):
    """
    Recursive minimax that passes the device context down to the leaves.
    """
    red, blk = count_pieces(board)
    if blk == 0: return -100000.0
    if red == 0: return +100000.0
    
    # LEAF NODE: Use GPU for evaluation
    if depth == 0:
        # We wrap the board in a list because evaluate_gpu expects a batch
        return evaluate_gpu([board], w, device)[0]
    
    player = BLACK if maximizing else RED
    moves = get_all_moves(board, player)
    
    if not moves: 
        return -100000.0 if maximizing else +100000.0
    
    best = -999999.0 if maximizing else 999999.0
    for m in moves:
        # Pass device into the recursive call
        val = minimax_rollout(apply_move(board, m), depth - 1, alpha, beta, not maximizing, w, device)
        
        if maximizing:
            best = max(best, val)
            alpha = max(alpha, val)
        else:
            best = min(best, val)
            beta = min(beta, val)
            
        if beta <= alpha: 
            break
            
    return best

def minimax_pick(board, player, depth, w, device):
    """
    Starts the minimax process, ensuring the specific A100 (device) is used.
    """
    moves = get_all_moves(board, player)
    if not moves: 
        return None
        
    maximizing = (player == BLACK)
    best_move = None
    best_val = -999999.0 if maximizing else 999999.0
    
    for m in moves:
        # Initial call to rollout with device
        val = minimax_rollout(apply_move(board, m), depth - 1, -999999.0, 999999.0, not maximizing, w, device)
        
        if maximizing:
            if val > best_val:
                best_val, best_move = val, m
        else:
            if val < best_val:
                best_val, best_move = val, m
                
    return best_move

# =============================================================================
#  EVALUATION
# =============================================================================
def rollout(board, player, rollout_depth, w):
    temp_board = copy.deepcopy(board)
    for _ in range(MAX_GAME_MOVES):
        red, blk = count_pieces(temp_board)
        if blk==0: return RED
        if red==0: return BLACK
        moves = get_all_moves(temp_board, player)
        if not moves: return RED if player==BLACK else BLACK
        
        # Minimax logic required here per user request
        if rollout_depth > 0:
            move = minimax_pick(temp_board, player, rollout_depth, w)
        else:
            move = random.choice(moves)
            
        if move is None: move = random.choice(moves)
        temp_board = apply_move(temp_board, move)
        player = RED if player==BLACK else BLACK
    return 0