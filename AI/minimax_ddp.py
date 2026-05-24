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
def evaluate_batch_gpu(board_list, weights, device):
    """
    Performs the manual weight math using GPU Tensors. 
    This is much faster when evaluating many boards at once.
    """
    # Convert weights to a tensor
    # Order: piece_value, king_value, center_col, edge_penalty
    w_vec = torch.tensor([
        weights['piece_value'], 
        weights['king_value'], 
        weights['center_col'], 
        weights['edge_penalty']
    ], device=device)

    # Convert boards to a (Batch, 8, 8) tensor
    b = torch.tensor(board_list, dtype=torch.float32, device=device)

    # 1. Piece & King scores (Black +, Red -)
    black_pieces = (b == 2).float() * w_vec[0]
    black_kings  = (b == 4).float() * w_vec[1]
    red_pieces   = (b == 1).float() * -w_vec[0]
    red_kings    = (b == 3).float() * -w_vec[1]

    # 2. Center Column Bonus (Col 2-5)
    center_mask = torch.zeros((8, 8), device=device)
    center_mask[:, 2:6] = 1.0
    center_bonus = ((b != 0).float() * center_mask) * w_vec[2]
    # Multiply by sign (Black positive, Red negative)
    center_bonus = torch.where((b == 2) | (b == 4), center_bonus, 
                   torch.where((b == 1) | (b == 3), -center_bonus, 0.0))

    # Total score per board
    scores = (black_pieces + black_kings + red_pieces + red_kings + center_bonus)
    return scores.view(len(board_list), -1).sum(dim=1).tolist()

# =============================================================================
#  MINIMAX (used in rollouts)
# =============================================================================
def minimax_rollout(board, depth, alpha, beta, maximizing, w, device):
    red, blk = count_pieces(board)
    if blk == 0: return -100000.0
    if red == 0: return +100000.0
    
    if depth == 0:
        # Wrap single board in list for the batch evaluator
        return evaluate_batch_gpu([board], w, device)[0]
    
    player = 2 if maximizing else 1 # BLACK or RED
    moves = get_all_moves(board, player)
    if not moves: return -100000.0 if maximizing else +100000.0
    
    best = -999999.0 if maximizing else 999999.0
    for m in moves:
        val = minimax_rollout(apply_move(board, m), depth - 1, alpha, beta, not maximizing, w, device)
        if maximizing:
            best = max(best, val); alpha = max(alpha, val)
        else:
            best = min(best, val); beta = min(beta, val)
        if beta <= alpha: break
    return best

def minimax_pick(board, player, depth, w, device):
    moves = get_all_moves(board, player)
    if not moves: return None
    maximizing = (player == 2) # BLACK
    best_move, best_val = None, -999999.0 if maximizing else 999999.0
    
    for m in moves:
        # ASYMMETRY: Add a tiny bit of noise to break draws
        val = minimax_rollout(apply_move(board, m), depth - 1, -999999.0, 999999.0, not maximizing, w, device)
        val += random.uniform(-0.01, 0.01) 
        
        if (maximizing and val > best_val) or (not maximizing and val < best_val):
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