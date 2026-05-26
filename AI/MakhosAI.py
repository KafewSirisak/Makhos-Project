"""
MakhosAI.py — Full Makhos (Thai Checkers) Rules
================================================
Run with:  uvicorn MakhosAI:app --host 0.0.0.0 --port 3001 --reload

RULES IMPLEMENTED:
  Board:
    • 8x8, pieces only on dark squares
    • 8 pieces per side, placed in 2 zigzag rows
    • Red (human) at bottom (rows 6-7), Black (AI) at top (rows 0-1)
    • Red moves first

  Normal piece:
    • Moves 1 square diagonally FORWARD only
    • Blocked by any piece (own or enemy) in target square
    • Must capture if possible (mandatory capture)
    • Captures forward only: jumps over enemy, lands 1 square past it
    • Must chain-capture if possible (same turn, forward only)
    • Promotes to Makhos when reaching the last row on enemy side

  Makhos (promoted piece):
    • Moves ANY number of squares diagonally (like bishop)
    • Captures: slides to enemy, lands exactly 1 square past it
    • Must chain-capture if possible (same turn, any diagonal direction)
    • Stays promoted after capturing

DIFFICULTY:
  easy   → depth=1, random_rate=0.6
  normal → depth=2, random_rate=0.3
  hard   → depth=3, random_rate=0.1
  expert → depth=4, random_rate=0.0 + RL learned weights

ENDPOINTS:
  GET  /ai/turn/{level}/{player_move}?[row][col]=value...
  POST /ai/learn   { "result": "win"|"lose"|"draw" }
  POST /ai/train?games=50
  GET  /ai/weights
  POST /ai/weights/reset
  GET  /
"""

from fastapi import FastAPI, HTTPException, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import copy, json, os, random
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="MakhosAI", version="4.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000",os.getenv("ALLOW_URL")],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# =============================================================================
#  CONSTANTS
# =============================================================================
EMPTY      = 0
RED        = 1   # human — bottom, moves up (row decreases)
BLACK      = 2   # AI    — top,    moves down (row increases)
RED_KING   = 3   # makhos for red
BLACK_KING = 4   # makhos for black

WEIGHTS_FILE   = "weights.json"
LEARNING_RATE  = 0.05
MAX_GAME_MOVES = 300

DIFFICULTY = {
    "easy":   {"depth": 1, "random_rate": 0.6},
    "normal": {"depth": 2, "random_rate": 0.3},
    "hard":   {"depth": 3, "random_rate": 0.1},
    "expert": {"depth": 4, "random_rate": 0.0},
}

DEFAULT_WEIGHTS = {
    "piece_value":    10.0,
    "king_value":     18.0,
    "advance":         1.0,
    "center_col":      0.5,
    "mobility":        0.3,
    "edge_penalty":   -0.4,
    "capture_bonus":   5.0,
}

# =============================================================================
#  WEIGHTS  (expert RL only)
# =============================================================================

def load_weights() -> dict:
    if os.path.exists(WEIGHTS_FILE):
        try:
            with open(WEIGHTS_FILE) as f:
                saved = json.load(f)
            w = DEFAULT_WEIGHTS.copy()
            w.update(saved)
            print(f"[Expert] Loaded weights: {w}")
            return w
        except Exception as e:
            print(f"[Expert] Could not load weights ({e}), using defaults.")
    return DEFAULT_WEIGHTS.copy()

def save_weights(w: dict):
    with open(WEIGHTS_FILE, "w") as f:
        json.dump(w, f, indent=2)
    print(f"[Expert] Weights saved: {w}")

expert_weights: dict = load_weights()

# =============================================================================
#  BOARD HELPERS
# =============================================================================

def parse_board(query_params: dict) -> list[list[int]]:
    """
    Parse query params [row][col]=value into 8x8 board.
    Values: 0=empty, 1=red, 2=black, 3=red_king, 4=black_king
    """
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

def is_red(cell: int) -> bool:
    return cell in (RED, RED_KING)

def is_black(cell: int) -> bool:
    return cell in (BLACK, BLACK_KING)

def is_king(cell: int) -> bool:
    return cell in (RED_KING, BLACK_KING)

def is_same_side(a: int, b: int) -> bool:
    if a == EMPTY or b == EMPTY:
        return False
    return (is_red(a) and is_red(b)) or (is_black(a) and is_black(b))

def is_enemy(a: int, b: int) -> bool:
    if a == EMPTY or b == EMPTY:
        return False
    return (is_red(a) and is_black(b)) or (is_black(a) and is_red(b))

def count_pieces(board: list[list[int]]) -> tuple[int, int]:
    """Returns (red_count, black_count) including kings."""
    red = sum(1 for r in board for c in r if is_red(c))
    blk = sum(1 for r in board for c in r if is_black(c))
    return red, blk

def apply_promotion(board: list[list[int]]) -> list[list[int]]:
    """Promote pieces that reached the last row."""
    for c in range(8):
        if board[0][c] == RED:
            board[0][c] = RED_KING    # red reaches row 0
        if board[7][c] == BLACK:
            board[7][c] = BLACK_KING  # black reaches row 7
    return board

def initial_board() -> list[list[int]]:
    """
    Makhos starting position — 8 pieces each on dark squares in 2 rows.
    Black: rows 0-1 (top),  Red: rows 6-7 (bottom)
    Dark squares: (row+col) % 2 == 1
    """
    board = [[EMPTY] * 8 for _ in range(8)]
    for col in range(8):
        if (0 + col) % 2 == 1: board[0][col] = BLACK
        if (1 + col) % 2 == 1: board[1][col] = BLACK
        if (6 + col) % 2 == 1: board[6][col] = RED
        if (7 + col) % 2 == 1: board[7][col] = RED
    return board

# =============================================================================
#  MOVE GENERATION
#
#  A "move" is a full turn — it may include multiple captures in one turn.
#  Structure:
#    {
#      "path":     [[r0,c0], [r1,c1], ...],  # squares visited (start + all landings)
#      "captures": [[r,c], ...],              # all enemy squares removed
#      "is_king":  bool                       # did piece become king during this move?
#    }
# =============================================================================

def get_normal_captures(
    board: list[list[int]],
    r: int, c: int,
    piece: int,
    captured_so_far: list,
) -> list[list]:
    """
    Recursively find all forward-capture chains for a NORMAL piece.
    Returns list of capture sequences: each is a list of [midR, midC] captured.
    """
    forward = 1 if is_black(piece) else -1
    found = []

    for dc in [-1, 1]:
        mr, mc = r + forward, c + dc       # enemy square
        lr, lc = r + 2*forward, c + 2*dc   # landing square

        if not (0 <= lr < 8 and 0 <= lc < 8):
            continue
        if [mr, mc] in captured_so_far:
            continue
        if not is_enemy(piece, board[mr][mc]):
            continue
        if board[lr][lc] != EMPTY:
            continue

        # Simulate capture
        new_captured = captured_so_far + [[mr, mc]]

        # Check if this landing causes promotion — if so, stop chain
        promotes = (lr == 0 and is_red(piece)) or (lr == 7 and is_black(piece))
        if promotes:
            found.append(new_captured)
            continue

        # Try to continue chain from landing square
        further = get_normal_captures(board, lr, lc, piece, new_captured)
        if further:
            found.extend(further)
        else:
            found.append(new_captured)

    return found

def get_king_captures(
    board: list[list[int]],
    r: int, c: int,
    piece: int,
    captured_so_far: list,
    came_from_dir: Optional[tuple],
) -> list[list]:
    """
    Recursively find all capture chains for a MAKHOS (king) piece.
    King can capture in ALL 4 diagonal directions.
    After capturing, lands exactly 1 square past the enemy.
    """
    found = []

    for dr in [-1, 1]:
        for dc in [-1, 1]:
            # Slide along this diagonal to find an enemy
            dist = 1
            while True:
                mr, mc = r + dr*dist, c + dc*dist
                if not (0 <= mr < 8 and 0 <= mc < 8):
                    break
                cell = board[mr][mc]

                if cell == EMPTY:
                    dist += 1
                    continue

                if is_same_side(piece, cell):
                    break  # blocked by own piece

                if is_enemy(piece, cell):
                    if [mr, mc] in captured_so_far:
                        break  # already captured this one

                    # Landing square is exactly 1 past the enemy
                    lr, lc = mr + dr, mc + dc
                    if not (0 <= lr < 8 and 0 <= lc < 8):
                        break
                    if board[lr][lc] != EMPTY:
                        break

                    new_captured = captured_so_far + [[mr, mc]]
                    further = get_king_captures(board, lr, lc, piece, new_captured, (dr, dc))
                    if further:
                        found.extend(further)
                    else:
                        found.append(new_captured)
                    break  # can't pass over the captured piece

                break

    return found

def build_moves_from_captures(
    board: list[list[int]],
    r: int, c: int,
    piece: int,
    capture_chains: list[list],
) -> list[dict]:
    """
    Convert capture chains into full move objects with path + final board position.
    """
    moves = []
    forward = 1 if is_black(piece) else -1
    is_k = is_king(piece)

    for chain in capture_chains:
        # Replay the chain to find the path of landing squares
        path = [[r, c]]
        cr, cc = r, c
        for cap in chain:
            mr, mc = cap
            if is_k:
                # King lands 1 past the captured piece in the same direction
                dr = 1 if mr > cr else -1
                dc = 1 if mc > cc else -1
                lr, lc = mr + dr, mc + dc
            else:
                dr_step = mr - cr
                dc_step = mc - cc
                lr, lc = cr + 2*dr_step, cc + 2*dc_step
            path.append([lr, lc])
            cr, cc = lr, lc

        final_r, final_c = path[-1]
        promotes = (final_r == 0 and is_red(piece)) or (final_r == 7 and is_black(piece))

        moves.append({
            "path":     path,
            "captures": chain,
            "is_king":  is_k or promotes,
        })
    return moves

def get_all_moves(board: list[list[int]], player: int) -> list[dict]:
    """
    Returns all legal moves for player (RED or BLACK).
    If any capture is available, ONLY capture moves are returned (mandatory).
    """
    capture_moves = []
    regular_moves = []

    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if player == RED   and not is_red(piece):   continue
            if player == BLACK and not is_black(piece): continue

            if is_king(piece):
                # ── Makhos captures ──────────────────────────────────────────
                chains = get_king_captures(board, r, c, piece, [], None)
                if chains:
                    capture_moves.extend(build_moves_from_captures(board, r, c, piece, chains))

                # ── Makhos regular moves (slide any distance) ────────────────
                for dr in [-1, 1]:
                    for dc in [-1, 1]:
                        dist = 1
                        while True:
                            nr, nc = r + dr*dist, c + dc*dist
                            if not (0 <= nr < 8 and 0 <= nc < 8): break
                            if board[nr][nc] != EMPTY: break
                            regular_moves.append({
                                "path":     [[r, c], [nr, nc]],
                                "captures": [],
                                "is_king":  True,
                            })
                            dist += 1

            else:
                # ── Normal captures (forward only) ───────────────────────────
                chains = get_normal_captures(board, r, c, piece, [])
                if chains:
                    capture_moves.extend(build_moves_from_captures(board, r, c, piece, chains))

                # ── Normal regular moves (1 square forward) ──────────────────
                forward = 1 if is_black(piece) else -1
                for dc in [-1, 1]:
                    nr, nc = r + forward, c + dc
                    if 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == EMPTY:
                        promotes = (nr == 0 and is_red(piece)) or (nr == 7 and is_black(piece))
                        regular_moves.append({
                            "path":     [[r, c], [nr, nc]],
                            "captures": [],
                            "is_king":  promotes,
                        })

    return capture_moves if capture_moves else regular_moves

def apply_move(board: list[list[int]], move: dict) -> list[list[int]]:
    """Apply a move to the board and return the new board state."""
    nb = copy.deepcopy(board)
    path = move["path"]
    fr, fc = path[0]
    tr, tc = path[-1]
    piece = nb[fr][fc]

    # Move piece
    nb[tr][tc] = piece
    nb[fr][fc] = EMPTY

    # Remove captured pieces
    for cap in move["captures"]:
        nb[cap[0]][cap[1]] = EMPTY

    # Promote if needed
    if move["is_king"]:
        nb[tr][tc] = RED_KING if is_red(piece) else BLACK_KING

    return nb

# =============================================================================
#  EVALUATION FUNCTIONS
# =============================================================================

def simple_evaluate(board: list[list[int]]) -> float:
    """Fixed weights for easy/normal/hard."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0

            if is_king(cell):
                score += sign * 18.0
            else:
                score += sign * 10.0
                advance = (7 - r) if is_black(cell) else r
                score += sign * advance
                if 2 <= c <= 5: score += sign * 0.5

    return score

def weighted_evaluate(board: list[list[int]], w: dict) -> float:
    """Learned weights for expert."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0

            if is_king(cell):
                score += sign * w["king_value"]
            else:
                score += sign * w["piece_value"]
                advance = (7 - r) if is_black(cell) else r
                score += sign * w["advance"] * advance

            if 2 <= c <= 5: score += sign * w["center_col"]
            if c == 0 or c == 7: score += sign * w["edge_penalty"]

    black_moves = len(get_all_moves(board, BLACK))
    red_moves   = len(get_all_moves(board, RED))
    score += w["mobility"] * (black_moves - red_moves)

    black_caps = sum(1 for m in get_all_moves(board, BLACK) if m["captures"])
    red_caps   = sum(1 for m in get_all_moves(board, RED)   if m["captures"])
    score += w["capture_bonus"] * (black_caps - red_caps)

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
    eval_fn,
) -> float:
    red_count, blk_count = count_pieces(board)
    if blk_count == 0: return -100000.0
    if red_count == 0: return +100000.0
    if depth == 0:     return eval_fn(board)

    player = BLACK if maximizing else RED
    moves  = get_all_moves(board, player)
    if not moves:
        return -100000.0 if maximizing else +100000.0

    if maximizing:
        best = -999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, False, eval_fn)
            best = max(best, val)
            alpha = max(alpha, val)
            if beta <= alpha: break
        return best
    else:
        best = +999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, True, eval_fn)
            best = min(best, val)
            beta = min(beta, val)
            if beta <= alpha: break
        return best

def pick_move(
    board: list[list[int]],
    depth: int,
    random_rate: float,
    eval_fn,
) -> Optional[dict]:
    moves = get_all_moves(board, BLACK)
    if not moves: return None

    if random_rate > 0 and random.random() < random_rate:
        return random.choice(moves)

    best, best_val = None, -999999.0
    for move in moves:
        val = minimax(apply_move(board, move), depth-1, -999999.0, +999999.0, False, eval_fn)
        if val > best_val:
            best_val, best = val, move
    return best

# =============================================================================
#  RL WEIGHT UPDATE  (expert only)
# =============================================================================

def update_weights(w: dict, ai_won: bool) -> dict:
    new_w = w.copy()
    direction = 1.0 if ai_won else -1.0
    for key in new_w:
        new_w[key] += direction * LEARNING_RATE * abs(new_w[key])
    new_w["piece_value"]   = max(5.0,  min(30.0,  new_w["piece_value"]))
    new_w["king_value"]    = max(10.0, min(50.0,  new_w["king_value"]))
    new_w["advance"]       = max(0.1,  min(5.0,   new_w["advance"]))
    new_w["center_col"]    = max(0.0,  min(3.0,   new_w["center_col"]))
    new_w["mobility"]      = max(0.0,  min(3.0,   new_w["mobility"]))
    new_w["edge_penalty"]  = min(-0.1, max(-5.0,  new_w["edge_penalty"]))
    new_w["capture_bonus"] = max(1.0,  min(20.0,  new_w["capture_bonus"]))
    return new_w

def self_play_game(w: dict, depth: int = 3) -> str:
    board  = initial_board()
    turn   = RED
    eval_fn = lambda b: weighted_evaluate(b, w)

    for _ in range(MAX_GAME_MOVES):
        red_count, blk_count = count_pieces(board)
        if red_count == 0: return "black"
        if blk_count == 0: return "red"

        moves = get_all_moves(board, turn)
        if not moves:
            return "black" if turn == RED else "red"

        if turn == BLACK:
            move = pick_move(board, depth, 0.0, eval_fn) or random.choice(moves)
        else:
            if random.random() < 0.6:
                best_r, best_rv = None, +999999.0
                for m in moves:
                    val = minimax(apply_move(board, m), depth-1, -999999.0, +999999.0, True, eval_fn)
                    if val < best_rv:
                        best_rv, best_r = val, m
                move = best_r or random.choice(moves)
            else:
                move = random.choice(moves)

        board = apply_move(board, move)
        turn  = RED if turn == BLACK else BLACK

    return "draw"

def run_self_play(num_games: int):
    global expert_weights
    wins = losses = draws = 0
    for i in range(num_games):
        result = self_play_game(expert_weights)
        if result == "black":
            expert_weights = update_weights(expert_weights, ai_won=True)
            wins += 1
        elif result == "red":
            expert_weights = update_weights(expert_weights, ai_won=False)
            losses += 1
        else:
            draws += 1
        if (i + 1) % 10 == 0:
            print(f"[Train] {i+1}/{num_games} W:{wins} L:{losses} D:{draws} | {expert_weights}")
    save_weights(expert_weights)
    print(f"[Train] Done! W:{wins} L:{losses} D:{draws}")

# =============================================================================
#  API ENDPOINTS
# =============================================================================

@app.get("/ai/turn/{level}/{player_move}")
async def ai_turn(level: str, player_move: str, request: Request):
    """
    GET /ai/turn/{level}/{player_move}?[row][col]=value&...
    Values: 0=empty 1=red 2=black 3=red_king 4=black_king
    """
    if level not in DIFFICULTY:
        raise HTTPException(status_code=400,
            detail=f"Unknown level. Use: easy, normal, hard, expert")

    if len(player_move) != 4 or not player_move.isdigit():
        raise HTTPException(status_code=400,
            detail="player_move must be 4 digits: fromRow fromCol toRow toCol")

    settings    = DIFFICULTY[level]
    depth       = settings["depth"]
    random_rate = settings["random_rate"]
    eval_fn     = (lambda b: weighted_evaluate(b, expert_weights)) if level == "expert" else simple_evaluate

    player_last_move = {
        "from": [int(player_move[0]), int(player_move[1])],
        "to":   [int(player_move[2]), int(player_move[3])],
    }

    params = dict(request.query_params)
    board  = parse_board(params)

    if not board_is_valid(board):
        raise HTTPException(status_code=400, detail="Invalid board in query params")

    red_count, blk_count = count_pieces(board)
    if red_count == 0 or blk_count == 0:
        raise HTTPException(status_code=400, detail="Game already over")

    move = pick_move(board, depth, random_rate, eval_fn)
    if move is None:
        raise HTTPException(status_code=200, detail="AI has no moves — AI loses")

    new_board = apply_move(board, move)

    response = {
        "level":       level,
        "player_move": player_last_move,
        "ai_move": {
            "path":     move["path"],
            "captures": move["captures"],
            "is_king":  move["is_king"],
        },
        "board": new_board,
    }
    if level == "expert":
        response["weights"] = expert_weights
    return response


class LearnRequest(BaseModel):
    result: str

@app.post("/ai/learn")
async def ai_learn(body: LearnRequest):
    global expert_weights
    if body.result not in ("win", "lose", "draw"):
        raise HTTPException(status_code=400, detail="result must be 'win', 'lose', or 'draw'")
    old = expert_weights.copy()
    if body.result == "win":
        expert_weights = update_weights(expert_weights, ai_won=True)
    elif body.result == "lose":
        expert_weights = update_weights(expert_weights, ai_won=False)
    save_weights(expert_weights)
    return {"message": f"Expert weights updated after '{body.result}'", "old": old, "new": expert_weights}


@app.post("/ai/train")
async def ai_train(background_tasks: BackgroundTasks, games: int = 50):
    if not (1 <= games <= 1000):
        raise HTTPException(status_code=400, detail="games must be 1–1000")
    background_tasks.add_task(run_self_play, games)
    return {"message": f"Training started: {games} games", "current_weights": expert_weights}


@app.get("/ai/weights")
def get_weights():
    return {"weights": expert_weights, "saved_to": WEIGHTS_FILE}


@app.post("/ai/weights/reset")
def reset_weights():
    global expert_weights
    expert_weights = DEFAULT_WEIGHTS.copy()
    save_weights(expert_weights)
    return {"message": "Weights reset", "weights": expert_weights}


@app.get("/")
def root():
    return {"status": "MakhosAI v4", "port": os.getenv("PORT"), "difficulties": DIFFICULTY}
