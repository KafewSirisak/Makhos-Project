from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional
import copy, random

app = FastAPI(title="MakhosAI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

# =============================================================================
#  CONSTANTS
# =============================================================================
EMPTY = 0
RED   = 1   # human player
BLACK = 2   # AI player

# =============================================================================
#  DIFFICULTY SETTINGS
#  depth       = minimax look-ahead depth (higher = smarter, slower)
#  random_rate = probability of ignoring minimax and picking a random move
# =============================================================================
DIFFICULTY = {
    "easy":   {"depth": 1, "random_rate": 0.6},
    "normal": {"depth": 2, "random_rate": 0.3},
    "hard":   {"depth": 3, "random_rate": 0.1},
    "expert": {"depth": 4, "random_rate": 0.0},
}

# =============================================================================
#  BOARD HELPERS
# =============================================================================

def parse_board(query_params: dict) -> list[list[int]]:
    """Parse query params like [0][1]=2 into an 8x8 board."""
    board = [[EMPTY] * 8 for _ in range(8)]
    for key, val in query_params.items():
        try:
            parts = key.replace("]", "").split("[")
            row = int(parts[1])
            col = int(parts[2])
            board[row][col] = int(val)
        except (IndexError, ValueError):
            pass
    return board

def board_is_valid(board: list[list[int]]) -> bool:
    return len(board) == 8 and all(len(r) == 8 for r in board)

def count_pieces(board: list[list[int]]) -> tuple[int, int]:
    red = sum(1 for r in board for c in r if c == RED)
    blk = sum(1 for r in board for c in r if c == BLACK)
    return red, blk

# =============================================================================
#  MOVE GENERATION
# =============================================================================

def get_moves(board: list[list[int]], player: int) -> list[dict]:
    """
    Returns all legal moves for player.
    Captures are mandatory when available.
    """
    opponent = RED if player == BLACK else BLACK
    captures, regulars = [], []
    row_dirs = [1] if player == BLACK else [-1]

    for r in range(8):
        for c in range(8):
            if board[r][c] != player:
                continue
            for dr in row_dirs:
                for dc in [-1, 1]:
                    # Regular move
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == EMPTY:
                        regulars.append({"from": [r,c], "to": [nr,nc], "capture": None})
                    # Capture move
                    mr, mc = r + dr, c + dc
                    nr2, nc2 = r + 2*dr, c + 2*dc
                    if (0 <= nr2 < 8 and 0 <= nc2 < 8
                            and board[mr][mc] == opponent
                            and board[nr2][nc2] == EMPTY):
                        captures.append({"from": [r,c], "to": [nr2,nc2], "capture": [mr,mc]})

    return captures if captures else regulars

def apply_move(board: list[list[int]], move: dict) -> list[list[int]]:
    """Return a new board with the move applied (does not mutate original)."""
    nb = copy.deepcopy(board)
    fr, fc = move["from"]
    tr, tc = move["to"]
    nb[tr][tc] = nb[fr][fc]
    nb[fr][fc] = EMPTY
    if move["capture"]:
        cr, cc = move["capture"]
        nb[cr][cc] = EMPTY
    return nb

# =============================================================================
#  EVALUATION FUNCTION
# =============================================================================

def evaluate(board: list[list[int]]) -> float:
    """
    Positive = good for BLACK (AI).
    Negative = good for RED (human).
    """
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == BLACK:
                score += 10
                score += (7 - r)        # advancement bonus
                if 2 <= c <= 5:
                    score += 0.5        # center bonus
            elif cell == RED:
                score -= 10
                score -= r              # advancement bonus for red
                if 2 <= c <= 5:
                    score -= 0.5        # center bonus for red
    return score

# =============================================================================
#  MINIMAX WITH ALPHA-BETA PRUNING
# =============================================================================

def minimax(
    board: list[list[int]],
    depth: int,
    alpha: float,
    beta: float,
    maximizing: bool,
) -> float:
    red_count, blk_count = count_pieces(board)

    if blk_count == 0: return -100000.0
    if red_count == 0: return +100000.0
    if depth == 0:     return evaluate(board)

    player = BLACK if maximizing else RED
    moves  = get_moves(board, player)
    if not moves:
        return -100000.0 if maximizing else +100000.0

    if maximizing:
        best = -999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, False)
            best = max(best, val)
            alpha = max(alpha, val)
            if beta <= alpha:
                break
        return best
    else:
        best = +999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, True)
            best = min(best, val)
            beta = min(beta, val)
            if beta <= alpha:
                break
        return best

# =============================================================================
#  PICK BEST MOVE  (with optional randomness for lower difficulties)
# =============================================================================

def pick_move(board: list[list[int]], depth: int, random_rate: float) -> Optional[dict]:
    """
    Pick a move for BLACK based on difficulty settings.

    random_rate > 0 → sometimes pick a random move instead of the best one.
    This makes lower difficulties feel genuinely weaker, not just slower.
    """
    moves = get_moves(board, BLACK)
    if not moves:
        return None

    # Roll the dice — should AI make a mistake this turn?
    if random_rate > 0 and random.random() < random_rate:
        return random.choice(moves)   # intentional suboptimal move

    # Otherwise pick the best minimax move
    best, best_val = None, -999999.0
    for move in moves:
        val = minimax(apply_move(board, move), depth-1, -999999.0, +999999.0, False)
        if val > best_val:
            best_val, best = val, move

    return best

# =============================================================================
#  API ENDPOINT
# =============================================================================

@app.get("/ai/turn/{level}/{player_move}")
async def ai_turn(level: str, player_move: str, request: Request):
    """
    GET /ai/turn/{level}/{player_move}?[row][col]=value&...

    level       : easy | normal | hard | expert
    player_move : 4-digit string e.g. "5162" = human moved from (5,1) to (6,2)
    query params: [row][col]=0|1|2 for all 64 squares

    Returns:
      {
        "level":       "easy",
        "player_move": { "from": [r,c], "to": [r,c] },
        "ai_move":     { "from": [r,c], "to": [r,c], "capture": [r,c]|null },
        "board":       [[...8x8 updated board...]]
      }
    """

    # ── Validate level ────────────────────────────────────────────────────────
    if level not in DIFFICULTY:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown level '{level}'. Use: easy, normal, hard, expert"
        )

    settings    = DIFFICULTY[level]
    depth       = settings["depth"]
    random_rate = settings["random_rate"]

    # ── Validate player_move ──────────────────────────────────────────────────
    if len(player_move) != 4 or not player_move.isdigit():
        raise HTTPException(
            status_code=400,
            detail="player_move must be 4 digits: fromRow fromCol toRow toCol (e.g. '5162')"
        )

    player_last_move = {
        "from": [int(player_move[0]), int(player_move[1])],
        "to":   [int(player_move[2]), int(player_move[3])],
    }

    # ── Parse board ───────────────────────────────────────────────────────────
    params = dict(request.query_params)
    board  = parse_board(params)

    if not board_is_valid(board):
        raise HTTPException(status_code=400, detail="Invalid board in query params")

    red_count, blk_count = count_pieces(board)
    if red_count == 0 or blk_count == 0:
        raise HTTPException(status_code=400, detail="Game already over")

    # ── Pick AI move ──────────────────────────────────────────────────────────
    move = pick_move(board, depth, random_rate)

    if move is None:
        raise HTTPException(status_code=200, detail="AI has no moves — AI loses")

    new_board = apply_move(board, move)

    return {
        "level":       level,
        "player_move": player_last_move,
        "ai_move": {
            "from":    move["from"],
            "to":      move["to"],
            "capture": move["capture"],
        },
        "board": new_board,
    }


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {
        "status":      "MakhosAI running",
        "port":        3001,
        "difficulties": DIFFICULTY,
    }