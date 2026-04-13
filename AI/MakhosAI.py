"""
MakhosAI.py — Minimax AI for Thai Checkers (Makhos)
====================================================
Run with:  uvicorn MakhosAI:app --host 0.0.0.0 --port 3001 --reload

DIFFICULTY LEVELS:
  easy   → depth=1, random_rate=0.6  (fixed, no learning)
  normal → depth=2, random_rate=0.3  (fixed, no learning)
  hard   → depth=3, random_rate=0.1  (fixed, no learning)
  expert → depth=4, random_rate=0.0  (uses LEARNED weights via RL)

RL (expert only):
  - Minimax uses a weighted evaluation function
  - After each real game  → POST /ai/learn        { "result": "win"|"lose"|"draw" }
  - Self-play training    → POST /ai/train?games=50
  - View weights          → GET  /ai/weights
  - Reset weights         → POST /ai/weights/reset

ENDPOINTS:
  GET  /ai/turn/{level}/{player_move}?[row][col]=value...
  POST /ai/learn         { "result": "win" | "lose" | "draw" }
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

app = FastAPI(title="MakhosAI", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# =============================================================================
#  CONSTANTS
# =============================================================================
EMPTY = 0
RED   = 1   # human
BLACK = 2   # AI

WEIGHTS_FILE  = "weights.json"
LEARNING_RATE = 0.05
MAX_GAME_MOVES = 200

# =============================================================================
#  DIFFICULTY SETTINGS
#  easy / normal / hard → fixed depth + random_rate, no learning
#  expert               → learned weights, full minimax (no random)
# =============================================================================
DIFFICULTY = {
    "easy":   {"depth": 1, "random_rate": 0.6},
    "normal": {"depth": 2, "random_rate": 0.3},
    "hard":   {"depth": 3, "random_rate": 0.1},
    "expert": {"depth": 4, "random_rate": 0.0},  # RL weights applied here
}

# =============================================================================
#  EXPERT WEIGHTS  (loaded from file, updated by RL)
# =============================================================================
DEFAULT_WEIGHTS = {
    "piece_value":    10.0,
    "advance":         1.0,
    "center_col":      0.5,
    "mobility":        0.3,
    "edge_penalty":   -0.4,
    "capture_bonus":   5.0,
}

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

# Global expert weights (only used for expert level)
expert_weights: dict = load_weights()

# =============================================================================
#  BOARD HELPERS
# =============================================================================

def parse_board(query_params: dict) -> list[list[int]]:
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

def initial_board() -> list[list[int]]:
    board = [[EMPTY] * 8 for _ in range(8)]
    for row in range(8):
        for col in range(8):
            if (row + col) % 2 == 1:
                if row < 2:   board[row][col] = BLACK
                elif row > 5: board[row][col] = RED
    return board

# =============================================================================
#  MOVE GENERATION
# =============================================================================

def get_moves(board: list[list[int]], player: int) -> list[dict]:
    opponent = RED if player == BLACK else BLACK
    captures, regulars = [], []
    row_dirs = [1] if player == BLACK else [-1]

    for r in range(8):
        for c in range(8):
            if board[r][c] != player:
                continue
            for dr in row_dirs:
                for dc in [-1, 1]:
                    # Regular
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == EMPTY:
                        regulars.append({"from": [r,c], "to": [nr,nc], "capture": None})
                    # Capture
                    mr, mc = r + dr, c + dc
                    nr2, nc2 = r + 2*dr, c + 2*dc
                    if (0 <= nr2 < 8 and 0 <= nc2 < 8
                            and board[mr][mc] == opponent
                            and board[nr2][nc2] == EMPTY):
                        captures.append({"from": [r,c], "to": [nr2,nc2], "capture": [mr,mc]})

    return captures if captures else regulars

def apply_move(board: list[list[int]], move: dict) -> list[list[int]]:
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
#  EVALUATION FUNCTIONS
#  simple_evaluate → used for easy / normal / hard (fixed weights)
#  weighted_evaluate → used for expert (learned weights)
# =============================================================================

def simple_evaluate(board: list[list[int]]) -> float:
    """Fixed evaluation — same for easy/normal/hard, just depth differs."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == BLACK:
                score += 10
                score += (7 - r)
                if 2 <= c <= 5: score += 0.5
            elif cell == RED:
                score -= 10
                score -= r
                if 2 <= c <= 5: score -= 0.5
    return score

def weighted_evaluate(board: list[list[int]], w: dict) -> float:
    """Learned weighted evaluation — only used for expert."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY:
                continue
            sign = 1.0 if cell == BLACK else -1.0
            score += sign * w["piece_value"]
            advance = (7 - r) if cell == BLACK else r
            score += sign * w["advance"] * advance
            if 2 <= c <= 5: score += sign * w["center_col"]
            if c == 0 or c == 7: score += sign * w["edge_penalty"]

    black_moves = len(get_moves(board, BLACK))
    red_moves   = len(get_moves(board, RED))
    score += w["mobility"] * (black_moves - red_moves)

    black_caps = sum(1 for m in get_moves(board, BLACK) if m["capture"])
    red_caps   = sum(1 for m in get_moves(board, RED)   if m["capture"])
    score += w["capture_bonus"] * (black_caps - red_caps)

    return score

# =============================================================================
#  MINIMAX WITH ALPHA-BETA PRUNING
#  Takes an eval_fn so easy/normal/hard use simple_evaluate,
#  expert uses weighted_evaluate with learned weights.
# =============================================================================

def minimax(
    board: list[list[int]],
    depth: int,
    alpha: float,
    beta: float,
    maximizing: bool,
    eval_fn,        # callable: board -> float
) -> float:
    red_count, blk_count = count_pieces(board)
    if blk_count == 0: return -100000.0
    if red_count == 0: return +100000.0
    if depth == 0:     return eval_fn(board)

    player = BLACK if maximizing else RED
    moves  = get_moves(board, player)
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

# =============================================================================
#  PICK MOVE
# =============================================================================

def pick_move(
    board: list[list[int]],
    depth: int,
    random_rate: float,
    eval_fn,
) -> Optional[dict]:
    moves = get_moves(board, BLACK)
    if not moves:
        return None

    # Lower difficulties: sometimes make a random mistake
    if random_rate > 0 and random.random() < random_rate:
        return random.choice(moves)

    # Best minimax move
    best, best_val = None, -999999.0
    for move in moves:
        val = minimax(apply_move(board, move), depth-1, -999999.0, +999999.0, False, eval_fn)
        if val > best_val:
            best_val, best = val, move
    return best

# =============================================================================
#  RL WEIGHT UPDATE  (expert only)
#  TD-style: win → increase weights, lose → decrease weights
# =============================================================================

def update_weights(w: dict, ai_won: bool) -> dict:
    new_w = w.copy()
    direction = 1.0 if ai_won else -1.0

    for key in new_w:
        new_w[key] += direction * LEARNING_RATE * abs(new_w[key])

    # Clamp to sensible ranges
    new_w["piece_value"]   = max(5.0,  min(30.0,  new_w["piece_value"]))
    new_w["advance"]       = max(0.1,  min(5.0,   new_w["advance"]))
    new_w["center_col"]    = max(0.0,  min(3.0,   new_w["center_col"]))
    new_w["mobility"]      = max(0.0,  min(3.0,   new_w["mobility"]))
    new_w["edge_penalty"]  = min(-0.1, max(-5.0,  new_w["edge_penalty"]))
    new_w["capture_bonus"] = max(1.0,  min(20.0,  new_w["capture_bonus"]))

    return new_w

# =============================================================================
#  SELF-PLAY TRAINING  (expert only)
# =============================================================================

def self_play_game(w: dict, depth: int = 3) -> str:
    """Returns 'black' | 'red' | 'draw'"""
    board = initial_board()
    turn  = RED
    eval_fn = lambda b: weighted_evaluate(b, w)

    for _ in range(MAX_GAME_MOVES):
        red_count, blk_count = count_pieces(board)
        if red_count == 0: return "black"
        if blk_count == 0: return "red"

        moves = get_moves(board, turn)
        if not moves:
            return "black" if turn == RED else "red"

        if turn == BLACK:
            move = pick_move(board, depth, 0.0, eval_fn) or random.choice(moves)
        else:
            # Opponent: 60% minimax, 40% random for variety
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
            print(f"[Train] {i+1}/{num_games} — W:{wins} L:{losses} D:{draws} | {expert_weights}")

    save_weights(expert_weights)
    print(f"[Train] Done! W:{wins} L:{losses} D:{draws}")

# =============================================================================
#  API ENDPOINTS
# =============================================================================

# ── 1. Main game endpoint (all levels) ───────────────────────────────────────
@app.get("/ai/turn/{level}/{player_move}")
async def ai_turn(level: str, player_move: str, request: Request):
    """
    GET /ai/turn/{level}/{player_move}?[row][col]=value&...
    level: easy | normal | hard | expert
    player_move: 4-digit e.g. "5162" = human moved (5,1)→(6,2)
    """
    if level not in DIFFICULTY:
        raise HTTPException(status_code=400,
            detail=f"Unknown level '{level}'. Use: easy, normal, hard, expert")

    if len(player_move) != 4 or not player_move.isdigit():
        raise HTTPException(status_code=400,
            detail="player_move must be 4 digits: fromRow fromCol toRow toCol")

    settings    = DIFFICULTY[level]
    depth       = settings["depth"]
    random_rate = settings["random_rate"]

    # Expert uses learned weighted eval; others use simple fixed eval
    if level == "expert":
        eval_fn = lambda b: weighted_evaluate(b, expert_weights)
    else:
        eval_fn = simple_evaluate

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
            "from":    move["from"],
            "to":      move["to"],
            "capture": move["capture"],
        },
        "board": new_board,
    }

    # Only expose weights info for expert
    if level == "expert":
        response["weights"] = expert_weights

    return response


# ── 2. Learn from real game (expert only) ────────────────────────────────────
class LearnRequest(BaseModel):
    result: str   # "win" | "lose" | "draw"

@app.post("/ai/learn")
async def ai_learn(body: LearnRequest):
    """
    POST /ai/learn  { "result": "win" | "lose" | "draw" }
    Call this after each EXPERT game ends.
    "win"  = AI (Black) won
    "lose" = AI (Black) lost
    """
    global expert_weights
    if body.result not in ("win", "lose", "draw"):
        raise HTTPException(status_code=400,
            detail="result must be 'win', 'lose', or 'draw'")

    old = expert_weights.copy()
    if body.result == "win":
        expert_weights = update_weights(expert_weights, ai_won=True)
    elif body.result == "lose":
        expert_weights = update_weights(expert_weights, ai_won=False)
    # draw → no change

    save_weights(expert_weights)
    return {
        "message":     f"Expert weights updated after '{body.result}'",
        "old_weights": old,
        "new_weights": expert_weights,
    }


# ── 3. Self-play training (expert only, runs in background) ──────────────────
@app.post("/ai/train")
async def ai_train(background_tasks: BackgroundTasks, games: int = 50):
    """
    POST /ai/train?games=100
    Runs expert self-play training in the background (non-blocking).
    Watch terminal for progress logs.
    """
    if not (1 <= games <= 1000):
        raise HTTPException(status_code=400, detail="games must be 1–1000")

    background_tasks.add_task(run_self_play, games)
    return {
        "message":         f"Expert self-play training started: {games} games",
        "current_weights": expert_weights,
    }


# ── 4. View expert weights ────────────────────────────────────────────────────
@app.get("/ai/weights")
def get_weights():
    return {"weights": expert_weights, "saved_to": WEIGHTS_FILE}


# ── 5. Reset expert weights ───────────────────────────────────────────────────
@app.post("/ai/weights/reset")
def reset_weights():
    global expert_weights
    expert_weights = DEFAULT_WEIGHTS.copy()
    save_weights(expert_weights)
    return {"message": "Expert weights reset to defaults", "weights": expert_weights}


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {
        "status":          "MakhosAI v3 running",
        "port":            3001,
        "difficulties":    DIFFICULTY,
        "expert_weights":  expert_weights,
    }