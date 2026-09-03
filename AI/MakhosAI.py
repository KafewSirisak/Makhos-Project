"""
MakhosAI.py — Minimax + RL for Thai Checkers (Makhos)
======================================================
Run with:  uvicorn MakhosAI:app --host 0.0.0.0 --port 3001 --reload

HOW IT WORKS:
  Minimax with Alpha-Beta Pruning:
    Searches all possible moves up to a fixed depth.
    Always picks the best move — no randomness at expert level.
    Uses learned weights to evaluate board positions.

  RL (Temporal Difference):
    After each real game vs human → weights nudge up (AI won) or down (AI lost).
    Fine-tunes weights over time from real gameplay.
    Called automatically by page.tsx after each expert game.

DIFFICULTY:
  easy   → depth 1, random 60%  (beatable)
  normal → depth 2, random 30%  (medium)
  hard   → depth 3, random 10%  (strong)
  expert → depth 6, random  0%  (very strong, uses RL learned weights)

ENDPOINTS:
  GET  /ai/turn/{level}/{player_move}?[row][col]=value...
  POST /ai/learn   { "result": "win"|"lose"|"draw" }
  POST /ai/train?games=20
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

app = FastAPI(title="MakhosAI", version="8.0.0")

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
RED        = 1   # human — bottom, moves UP
BLACK      = 2   # AI    — top,    moves DOWN
RED_KING   = 3
BLACK_KING = 4

WEIGHTS_FILE   = "weights.json"
LEARNING_RATE  = 0.03
MAX_GAME_MOVES = 300

# =============================================================================
#  DIFFICULTY SETTINGS
# =============================================================================
DIFFICULTY = {
    "easy":   {"depth": 3, "random_rate": 0.0},
    "normal": {"depth": 5, "random_rate": 0.0},
    "hard":   {"depth": 7, "random_rate": 0.0},
    "expert": {"depth": 9, "random_rate": 0.0},  # full depth, no random, RL weights
}

# =============================================================================
#  RL WEIGHTS  (expert only — learned from real games)
# =============================================================================
DEFAULT_WEIGHTS = {
    "piece_value":    10.0,
    "king_value":     20.0,
    "advance":         1.5,
    "center_col":      0.8,
    "mobility":        0.5,
    "edge_penalty":   -0.6,
    "capture_bonus":   6.0,
}

# Wide clamps — plenty of room to learn
WEIGHT_CLAMPS = {
    "piece_value":   (3.0,   500.0),
    "king_value":    (5.0,   1000.0),
    "advance":       (0.05,  100.0),
    "center_col":    (0.0,   50.0),
    "mobility":      (0.0,   50.0),
    "edge_penalty":  (-100.0, -0.05),
    "capture_bonus": (0.5,   500.0),
}

def clamp_weights(w: dict) -> dict:
    new_w = w.copy()
    for key, (lo, hi) in WEIGHT_CLAMPS.items():
        if key in new_w:
            new_w[key] = max(lo, min(hi, new_w[key]))
    return new_w

def weights_are_maxed(w: dict) -> bool:
    maxed = 0
    for key, (lo, hi) in WEIGHT_CLAMPS.items():
        val = w.get(key, 0)
        if key == "edge_penalty":
            if abs(val - lo) < 0.5: maxed += 1
        else:
            if abs(val - hi) < 1.0: maxed += 1
    return maxed >= 5

def load_weights() -> dict:
    if os.path.exists(WEIGHTS_FILE):
        try:
            with open(WEIGHTS_FILE) as f:
                saved = json.load(f)
            w = DEFAULT_WEIGHTS.copy()
            w.update(saved)
            if weights_are_maxed(w):
                print("[Expert] ⚠️  Weights maxed out — resetting to defaults.")
                w = DEFAULT_WEIGHTS.copy()
                save_weights(w)
            else:
                print(f"[Expert] Loaded weights: {w}")
            return w
        except Exception as e:
            print(f"[Expert] Could not load weights ({e}), using defaults.")
    return DEFAULT_WEIGHTS.copy()

def save_weights(w: dict):
    with open(WEIGHTS_FILE, "w") as f:
        json.dump(w, f, indent=2)
    print(f"[Expert] Saved: {w}")

expert_weights: dict = load_weights()

# =============================================================================
#  BOARD HELPERS
# =============================================================================

def parse_board(query_params: dict) -> list[list[int]]:
    """Parse query params [row][col]=value into 8x8 board."""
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

def board_is_valid(b: list) -> bool:
    return len(b) == 8 and all(len(r) == 8 for r in b)

def is_red(c: int) -> bool:    return c in (RED, RED_KING)
def is_black(c: int) -> bool:  return c in (BLACK, BLACK_KING)
def is_king(c: int) -> bool:   return c in (RED_KING, BLACK_KING)

def is_same_side(a: int, b: int) -> bool:
    if a == EMPTY or b == EMPTY: return False
    return (is_red(a) and is_red(b)) or (is_black(a) and is_black(b))

def is_enemy(a: int, b: int) -> bool:
    if a == EMPTY or b == EMPTY: return False
    return (is_red(a) and is_black(b)) or (is_black(a) and is_red(b))

def count_pieces(board: list) -> tuple:
    red = sum(1 for r in board for c in r if is_red(c))
    blk = sum(1 for r in board for c in r if is_black(c))
    return red, blk

def initial_board() -> list:
    """Standard Makhos starting position."""
    b = [[EMPTY] * 8 for _ in range(8)]
    for col in range(8):
        if (0 + col) % 2 == 1: b[0][col] = BLACK
        if (1 + col) % 2 == 1: b[1][col] = BLACK
        if (6 + col) % 2 == 1: b[6][col] = RED
        if (7 + col) % 2 == 1: b[7][col] = RED
    return b

# =============================================================================
#  MOVE GENERATION  (full Makhos rules)
# =============================================================================

def get_normal_captures(board, r, c, piece, captured):
    forward = 1 if is_black(piece) else -1
    found = []
    for dc in [-1, 1]:
        mr, mc = r + forward, c + dc
        lr, lc = r + 2 * forward, c + 2 * dc
        if not (0 <= lr < 8 and 0 <= lc < 8): continue
        if [mr, mc] in captured: continue
        if not is_enemy(piece, board[mr][mc]): continue
        if board[lr][lc] != EMPTY: continue
        new_cap = captured + [[mr, mc]]
        promotes = (lr == 0 and is_red(piece)) or (lr == 7 and is_black(piece))
        if promotes:
            found.append(new_cap)
            continue
        further = get_normal_captures(board, lr, lc, piece, new_cap)
        found.extend(further) if further else found.append(new_cap)
    return found

def get_king_captures(board, r, c, piece, captured):
    found = []
    for dr in [-1, 1]:
        for dc in [-1, 1]:
            dist = 1
            while True:
                mr, mc = r + dr * dist, c + dc * dist
                if not (0 <= mr < 8 and 0 <= mc < 8): break
                cell = board[mr][mc]
                if cell == EMPTY: dist += 1; continue
                if is_same_side(piece, cell): break
                if is_enemy(piece, cell):
                    if [mr, mc] in captured: break
                    lr, lc = mr + dr, mc + dc
                    if not (0 <= lr < 8 and 0 <= lc < 8): break
                    if board[lr][lc] != EMPTY: break
                    new_cap = captured + [[mr, mc]]
                    further = get_king_captures(board, lr, lc, piece, new_cap)
                    found.extend(further) if further else found.append(new_cap)
                    break
                break
    return found

def build_moves(board, r, c, piece, chains):
    moves = []
    for chain in chains:
        path = [[r, c]]
        cr, cc = r, c
        for cap in chain:
            mr, mc = cap
            if is_king(piece):
                dr = 1 if mr > cr else -1
                dc = 1 if mc > cc else -1
                lr, lc = mr + dr, mc + dc
            else:
                dr_s, dc_s = mr - cr, mc - cc
                lr, lc = cr + 2 * dr_s, cc + 2 * dc_s
            path.append([lr, lc])
            cr, cc = lr, lc
        final_r, _ = path[-1]
        promotes = (final_r == 0 and is_red(piece)) or (final_r == 7 and is_black(piece))
        moves.append({
            "path":     path,
            "captures": chain,
            "is_king":  is_king(piece) or promotes,
        })
    return moves

def get_all_moves(board: list, player: int) -> list:
    """
    Returns all legal moves for player.
    Captures are mandatory — if any exist only captures returned.
    """
    captures, regulars = [], []

    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if player == RED   and not is_red(piece):   continue
            if player == BLACK and not is_black(piece): continue

            if is_king(piece):
                # King captures
                chains = get_king_captures(board, r, c, piece, [])
                if chains:
                    captures.extend(build_moves(board, r, c, piece, chains))
                # King regular moves (slide any distance)
                for dr in [-1, 1]:
                    for dc in [-1, 1]:
                        dist = 1
                        while True:
                            nr, nc = r + dr * dist, c + dc * dist
                            if not (0 <= nr < 8 and 0 <= nc < 8): break
                            if board[nr][nc] != EMPTY: break
                            regulars.append({
                                "path":     [[r, c], [nr, nc]],
                                "captures": [],
                                "is_king":  True,
                            })
                            dist += 1
            else:
                # Normal captures (forward only)
                chains = get_normal_captures(board, r, c, piece, [])
                if chains:
                    captures.extend(build_moves(board, r, c, piece, chains))
                # Normal regular moves (1 square forward)
                fwd = 1 if is_black(piece) else -1
                for dc in [-1, 1]:
                    nr, nc = r + fwd, c + dc
                    if 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == EMPTY:
                        promotes = (nr == 0 and is_red(piece)) or (nr == 7 and is_black(piece))
                        regulars.append({
                            "path":     [[r, c], [nr, nc]],
                            "captures": [],
                            "is_king":  promotes,
                        })

    return captures if captures else regulars

def apply_move(board: list, move: dict) -> list:
    """Apply move to board and return new board (does not mutate original)."""
    nb = copy.deepcopy(board)
    fr, fc = move["path"][0]
    tr, tc = move["path"][-1]
    piece = nb[fr][fc]
    nb[tr][tc] = (RED_KING if is_red(piece) else BLACK_KING) if move["is_king"] else piece
    nb[fr][fc] = EMPTY
    for cap in move["captures"]:
        nb[cap[0]][cap[1]] = EMPTY
    return nb

# =============================================================================
#  EVALUATION FUNCTIONS
#
#  simple_evaluate  → fixed weights, used for easy/normal/hard
#  weighted_evaluate → learned weights, used for expert only
# =============================================================================

def simple_evaluate(board: list) -> float:
    """Fixed evaluation for easy/normal/hard — no learning."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            # Piece value
            score += sign * (18.0 if is_king(cell) else 10.0)
            # Advancement bonus
            if not is_king(cell):
                adv = (7 - r) if is_black(cell) else r
                score += sign * adv
            # Center bonus
            if 2 <= c <= 5:
                score += sign * 0.5
    return score

def weighted_evaluate(board: list, w: dict) -> float:
    """Learned weighted evaluation for expert."""
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            # Piece value
            score += sign * (w["king_value"] if is_king(cell) else w["piece_value"])
            # Advancement
            if not is_king(cell):
                adv = (7 - r) if is_black(cell) else r
                score += sign * w["advance"] * adv
            # Center control
            if 2 <= c <= 5:
                score += sign * w["center_col"]
            # Edge penalty
            if c in (0, 7):
                score += sign * w["edge_penalty"]

    # Mobility bonus (more moves = more options = better)
    black_moves = len(get_all_moves(board, BLACK))
    red_moves   = len(get_all_moves(board, RED))
    score += w["mobility"] * (black_moves - red_moves)

    # Capture opportunity bonus
    black_caps = sum(1 for m in get_all_moves(board, BLACK) if m["captures"])
    red_caps   = sum(1 for m in get_all_moves(board, RED)   if m["captures"])
    score += w["capture_bonus"] * (black_caps - red_caps)

    return score

# =============================================================================
#  MINIMAX WITH ALPHA-BETA PRUNING
# =============================================================================

def minimax(
    board:       list,
    depth:       int,
    alpha:       float,
    beta:        float,
    maximizing:  bool,
    eval_fn,            # callable: board → float
) -> float:
    """
    Minimax algorithm with alpha-beta pruning.

    maximizing=True  → BLACK's turn (AI wants highest score)
    maximizing=False → RED's turn   (human wants lowest score)

    Alpha-beta pruning skips branches that cannot affect the result.
    This makes depth 6 practical without searching all 8^6 positions.
    """
    red, blk = count_pieces(board)

    # Terminal states
    if blk == 0: return -100000.0   # all black pieces gone → AI lost
    if red == 0: return +100000.0   # all red pieces gone   → AI won
    if depth == 0: return eval_fn(board)  # depth limit → evaluate

    player = BLACK if maximizing else RED
    moves  = get_all_moves(board, player)

    if not moves:
        # No moves = loss for current player
        return -100000.0 if maximizing else +100000.0

    if maximizing:
        best = -999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, False, eval_fn)
            best = max(best, val)
            alpha = max(alpha, val)
            if beta <= alpha: break  # beta cutoff — prune remaining branches
        return best
    else:
        best = +999999.0
        for move in moves:
            val  = minimax(apply_move(board, move), depth-1, alpha, beta, True, eval_fn)
            best = min(best, val)
            beta = min(beta, val)
            if beta <= alpha: break  # alpha cutoff — prune remaining branches
        return best

def pick_move(
    board:       list,
    depth:       int,
    random_rate: float,
    eval_fn,
) -> Optional[dict]:
    """
    Pick the best move for BLACK using minimax.
    random_rate > 0 → occasionally pick random move (for easy/normal/hard).
    """
    moves = get_all_moves(board, BLACK)
    if not moves: return None

    # Lower difficulties: sometimes make a deliberate mistake
    if random_rate > 0 and random.random() < random_rate:
        return random.choice(moves)

    # Find best move via minimax
    best, best_val = None, -999999.0
    for move in moves:
        val = minimax(
            apply_move(board, move),
            depth - 1, -999999.0, +999999.0,
            False, eval_fn
        )
        if val > best_val:
            best_val, best = val, move

    return best

# =============================================================================
#  RL WEIGHT UPDATE
#  Called after each real game ends.
#  AI won  → increase weights (strategy worked, do more of it)
#  AI lost → decrease weights (strategy failed, do less of it)
# =============================================================================

def rl_update(w: dict, ai_won: bool) -> dict:
    """
    TD-style weight update:
      new_weight = old_weight + direction * learning_rate * |old_weight|

    Using |old_weight| means bigger weights change more — keeps proportions stable.
    direction = +1 if AI won, -1 if AI lost.
    """
    new_w     = w.copy()
    direction = 1.0 if ai_won else -1.0
    for key in new_w:
        new_w[key] += direction * LEARNING_RATE * abs(new_w[key])
    return clamp_weights(new_w)

# =============================================================================
#  RL SELF-PLAY TRAINING
#  AI plays against itself to generate training data.
#  Black uses full minimax, Red uses slightly weaker minimax for variety.
# =============================================================================

def self_play_game(w: dict) -> str:
    """Play one self-play game. Returns 'black' | 'red' | 'draw'."""
    board = initial_board()
    turn  = RED  # red moves first

    for _ in range(MAX_GAME_MOVES):
        red, blk = count_pieces(board)
        if red == 0: return "black"
        if blk == 0: return "red"

        moves = get_all_moves(board, turn)
        if not moves:
            return "black" if turn == RED else "red"

        eval_fn = lambda b: weighted_evaluate(b, w)

        if turn == BLACK:
            # AI uses full depth 4 minimax
            move = pick_move(board, depth=4, random_rate=0.0, eval_fn=eval_fn)
        else:
            # Opponent uses depth 3 + 20% random for variety
            move = pick_move(board, depth=3, random_rate=0.2, eval_fn=eval_fn)

        if move is None:
            move = random.choice(moves)

        board = apply_move(board, move)
        turn  = RED if turn == BLACK else BLACK

    return "draw"

def run_self_play(num_games: int):
    """Background task: run N self-play games and update weights."""
    global expert_weights
    wins = losses = draws = 0

    for i in range(num_games):
        print(f"[RL] Game {i+1}/{num_games} starting...")
        result = self_play_game(expert_weights)

        if result == "black":
            expert_weights = rl_update(expert_weights, ai_won=True)
            wins += 1
        elif result == "red":
            expert_weights = rl_update(expert_weights, ai_won=False)
            losses += 1
        else:
            draws += 1

        print(f"[RL] Game {i+1} → {result} | W:{wins} L:{losses} D:{draws}")
        print(f"[RL] Weights: {expert_weights}")

    save_weights(expert_weights)
    print(f"[RL] ✅ Done! W:{wins} L:{losses} D:{draws}")
    print(f"[RL] Final weights: {expert_weights}")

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
            detail="Unknown level. Use: easy, normal, hard, expert")

    if len(player_move) != 4 or not player_move.isdigit():
        raise HTTPException(status_code=400,
            detail="player_move must be 4 digits: fromRow fromCol toRow toCol")

    cfg = DIFFICULTY[level]

    player_last_move = {
        "from": [int(player_move[0]), int(player_move[1])],
        "to":   [int(player_move[2]), int(player_move[3])],
    }

    board = parse_board(dict(request.query_params))
    if not board_is_valid(board):
        raise HTTPException(status_code=400, detail="Invalid board in query params")

    red, blk = count_pieces(board)
    if red == 0 or blk == 0:
        raise HTTPException(status_code=400, detail="Game already over")

    # Expert uses learned weights, others use fixed evaluation
    is_expert = (level == "expert")
    if is_expert:
        eval_fn = lambda b: weighted_evaluate(b, expert_weights)
    else:
        eval_fn = simple_evaluate

    move = pick_move(board, cfg["depth"], cfg["random_rate"], eval_fn)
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
    if is_expert:
        response["weights"] = expert_weights

    return response


# ── RL from real game ─────────────────────────────────────────────────────────
class LearnRequest(BaseModel):
    result: str

@app.post("/ai/learn")
async def ai_learn(body: LearnRequest):
    """
    POST /ai/learn  { "result": "win" | "lose" | "draw" }
    Called automatically by expert page.tsx after each game.
    win  = AI (Black) won
    lose = AI (Black) lost
    """
    global expert_weights
    if body.result not in ("win", "lose", "draw"):
        raise HTTPException(status_code=400,
            detail="result must be 'win', 'lose', or 'draw'")

    old = expert_weights.copy()
    if body.result == "win":
        expert_weights = rl_update(expert_weights, ai_won=True)
    elif body.result == "lose":
        expert_weights = rl_update(expert_weights, ai_won=False)
    # draw → no change

    save_weights(expert_weights)
    return {
        "message":     f"RL update after '{body.result}'",
        "old_weights": old,
        "new_weights": expert_weights,
    }


# ── RL Self-play training ─────────────────────────────────────────────────────
@app.post("/ai/train")
async def ai_train(background_tasks: BackgroundTasks, games: int = 20):
    """
    POST /ai/train?games=20
    Runs self-play training in background. Each game ~10-30 sec on your PC.
    games=20  → ~5-10 min
    games=100 → ~25-50 min
    games=500 → ~2-4 hours (leave overnight)
    """
    if not (1 <= games <= 10000):
        raise HTTPException(status_code=400, detail="games must be 1–10000")

    background_tasks.add_task(run_self_play, games)
    return {
        "message":         f"RL self-play started: {games} games",
        "current_weights": expert_weights,
        "estimate":        f"~{games * 20 // 60} min on your PC",
    }


# ── View weights ──────────────────────────────────────────────────────────────
@app.get("/ai/weights")
def get_weights():
    return {
        "weights":   expert_weights,
        "saved_to":  WEIGHTS_FILE,
        "are_maxed": weights_are_maxed(expert_weights),
    }


# ── Reset weights ─────────────────────────────────────────────────────────────
@app.post("/ai/weights/reset")
def reset_weights():
    global expert_weights
    expert_weights = DEFAULT_WEIGHTS.copy()
    save_weights(expert_weights)
    return {"message": "✅ Weights reset to defaults", "weights": expert_weights}


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/")
def root():
    return {
        "status":          "MakhosAI v8 — Minimax + RL",
        "port":            3001,
        "difficulties":    DIFFICULTY,
        "expert_weights":  expert_weights,
        "endpoints": {
            "game":    "GET  /ai/turn/{level}/{move}?board...",
            "learn":   "POST /ai/learn {result}",
            "train":   "POST /ai/train?games=20",
            "weights": "GET  /ai/weights",
            "reset":   "POST /ai/weights/reset",
        }
    }
