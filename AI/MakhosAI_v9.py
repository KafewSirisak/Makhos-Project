"""
MakhosAI_v9.py — Minimax + RL for Thai Checkers (Makhos), v9
============================================================
Run with:  uvicorn MakhosAI_v9:app --host 0.0.0.0 --port 3002

This is a DROP-IN alternative to MakhosAI.py (v8). Same endpoints, same
request and response shape, so the frontend only needs NEXT_PUBLIC_AI_URL
pointed at this port to try it. v8 is left completely untouched, and the two
can run side by side on 3001 and 3002 for comparison.

The rules and the evaluation formula are unchanged. All the engine work lives
in makhos_engine.py; see the FIX comments there for what changed and why.

HOW IT WORKS
  Iterative deepening minimax with alpha-beta pruning:
    Searches depth 1, then 2, then 3 ... and plays the deepest result that
    finished inside the level's time budget. An unfinished depth is thrown
    away, never played half-searched. This is what makes the response time a
    guarantee rather than a hope: v8 searched a fixed depth and took however
    long that took (measured at ~33 s per move at expert).

  RL (Temporal Difference):
    Kept exactly as v8 wrote it, deliberately. Benchmarks show this rule
    barely changes move selection while slowly wrecking the weight ratios, so
    replacing it is a design decision for the team, not a silent rewrite.
    What IS fixed here: v9 refuses to load weights that have collapsed onto a
    clamp, and it stores its weights in its own file so it cannot damage v8's.

DIFFICULTY  (depth is now a CAP, the time budget is what actually binds)
  easy   -> depth cap 3,  budget 200 ms
  normal -> depth cap 5,  budget 400 ms
  hard   -> depth cap 8,  budget 1000 ms
  expert -> depth cap 20, budget 2500 ms   (uses RL learned weights)
  Override any of these with env vars, e.g. MAKHOS_EXPERT_BUDGET_MS=4000.

ENDPOINTS  (identical to v8, plus /ai/config)
  GET  /ai/turn/{level}/{player_move}?[row][col]=value...   [&ai_color=black|red]
  POST /ai/learn   { "result": "win"|"lose"|"draw" }
  POST /ai/train?games=20
  GET  /ai/weights
  POST /ai/weights/reset
  GET  /ai/config
  GET  /
"""

import json
import os

from fastapi import FastAPI, HTTPException, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

import makhos_engine as E

load_dotenv()

app = FastAPI(title="MakhosAI", version="9.0.0")

_allowed = ["http://localhost:3000"]
if os.getenv("ALLOW_URL"):
    # v8 appended os.getenv("ALLOW_URL") unconditionally, so when the variable
    # was unset the allowed-origins list contained a None and CORS silently
    # misbehaved. Only add it when it is actually set.
    _allowed.append(os.getenv("ALLOW_URL"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# =============================================================================
#  PATHS
#
#  v8 used WEIGHTS_FILE = "weights.json", a path relative to whatever directory
#  uvicorn happened to be started from. Start the server from the repo root and
#  it silently creates a second, empty weights file there and "forgets"
#  everything it learned. Anchor it to this file's own directory instead.
# =============================================================================
HERE = os.path.dirname(os.path.abspath(__file__))
WEIGHTS_FILE = os.path.join(HERE, os.getenv("MAKHOS_WEIGHTS_FILE", "weights_v9.json"))

LEARNING_RATE = float(os.getenv("MAKHOS_LEARNING_RATE", "0.03"))


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


# =============================================================================
#  DIFFICULTY
#
#  v8's docstring advertised depth 1/2/6 with 60%/30%/10% random moves, while
#  the code actually ran depth 3/5/7/9 with zero randomness at every level.
#  Anyone quoting the docstring in a report would have quoted numbers the
#  program never used. The table below is the real configuration, and /ai/config
#  serves it so the docs can never drift from the code again.
# =============================================================================
DIFFICULTY = {
    "easy":   {"depth": _int_env("MAKHOS_EASY_DEPTH", 3),
               "budget_ms": _int_env("MAKHOS_EASY_BUDGET_MS", 200),
               "random_rate": float(os.getenv("MAKHOS_EASY_RANDOM", "0.0"))},
    "normal": {"depth": _int_env("MAKHOS_NORMAL_DEPTH", 5),
               "budget_ms": _int_env("MAKHOS_NORMAL_BUDGET_MS", 400),
               "random_rate": float(os.getenv("MAKHOS_NORMAL_RANDOM", "0.0"))},
    "hard":   {"depth": _int_env("MAKHOS_HARD_DEPTH", 8),
               "budget_ms": _int_env("MAKHOS_HARD_BUDGET_MS", 1000),
               "random_rate": float(os.getenv("MAKHOS_HARD_RANDOM", "0.0"))},
    "expert": {"depth": _int_env("MAKHOS_EXPERT_DEPTH", 20),
               "budget_ms": _int_env("MAKHOS_EXPERT_BUDGET_MS", 2500),
               "random_rate": float(os.getenv("MAKHOS_EXPERT_RANDOM", "0.0"))},
}


# =============================================================================
#  WEIGHTS
# =============================================================================

def load_weights() -> dict:
    if os.path.exists(WEIGHTS_FILE):
        try:
            with open(WEIGHTS_FILE) as f:
                saved = json.load(f)
            w = E.DEFAULT_WEIGHTS.copy()
            w.update(saved)
            degenerate, why = E.weights_are_degenerate(w)
            if degenerate:
                print(f"[Expert] Weights are degenerate ({why}) — resetting to defaults.")
                w = E.DEFAULT_WEIGHTS.copy()
                save_weights(w)
            else:
                print(f"[Expert] Loaded weights: {w}")
            return w
        except Exception as e:
            print(f"[Expert] Could not load weights ({e}), using defaults.")
    return E.DEFAULT_WEIGHTS.copy()


def save_weights(w: dict):
    with open(WEIGHTS_FILE, "w") as f:
        json.dump(w, f, indent=2)
    print(f"[Expert] Saved: {w}")


expert_weights: dict = load_weights()


# =============================================================================
#  BOARD PARSING
#
#  v8's parse_board swallowed every bad key and every bad value with a bare
#  `except: pass`, so a request that lost half its squares in transit produced
#  a board full of empty cells and the AI answered confidently on a position
#  that never existed. Here a malformed board is a 400 instead.
# =============================================================================

VALID_CELLS = {E.EMPTY, E.RED, E.BLACK, E.RED_KING, E.BLACK_KING}


def parse_board(query_params: dict) -> list:
    board = [[E.EMPTY] * 8 for _ in range(8)]
    seen = 0
    for key, val in query_params.items():
        if not key.startswith("["):
            continue          # e.g. ai_color — not a board square
        try:
            parts = key.replace("]", "").split("[")
            row, col = int(parts[1]), int(parts[2])
            cell = int(val)
        except (IndexError, ValueError):
            raise HTTPException(status_code=400,
                                detail=f"Malformed board parameter: {key}={val}")
        if not (0 <= row < 8 and 0 <= col < 8):
            raise HTTPException(status_code=400,
                                detail=f"Board index out of range: {key}")
        if cell not in VALID_CELLS:
            raise HTTPException(status_code=400,
                                detail=f"Invalid cell value {cell} at {key} "
                                       f"(allowed: 0,1,2,3,4)")
        board[row][col] = cell
        seen += 1

    if seen != 64:
        raise HTTPException(status_code=400,
                            detail=f"Board must have all 64 squares, got {seen}")
    return board


# =============================================================================
#  API ENDPOINTS
# =============================================================================

@app.get("/ai/turn/{level}/{player_move}")
def ai_turn(level: str, player_move: str, request: Request):
    """
    GET /ai/turn/{level}/{player_move}?[row][col]=value&...[&ai_color=black|red]
    Values: 0=empty 1=red 2=black 3=red_king 4=black_king

    NOTE: this is a plain `def`, not `async def`, and that is the fix, not an
    oversight. v8 declared it `async def` and then ran a multi-second blocking
    search inside it, which parks the single asyncio event loop for the whole
    search: while one player waited for an expert move, every other request to
    the service — including the health check — was frozen out. A sync endpoint
    is handed to FastAPI's worker threadpool instead.

    Be precise about what that buys, because it is easy to overstate: minimax is
    pure Python and CPU-bound, so the GIL still lets only one search advance at a
    time. Measured with 4 simultaneous requests (bench/concurrency.py), TOTAL
    THROUGHPUT IS UNCHANGED — both versions take ~4x the solo time to finish four
    searches. What changes is who waits and whether anything else can get in:

      v8  clients finish at 0.40s / .. / 1.57s — a strict queue, so the fourth
          player waits for the other three; GET / peaked at 1.52s and only 2
          probes completed during the window.
      v9  clients finish at 0.84s / .. / 0.85s — CPU shared evenly, everyone
          served; GET / peaked at 0.47s with 16 probes completing.

    So the fix is fairness and staying responsive, not speed. To actually raise
    throughput the service needs several OS processes: `uvicorn --workers 4`.
    """
    if level not in DIFFICULTY:
        raise HTTPException(status_code=400,
                            detail="Unknown level. Use: easy, normal, hard, expert")

    if len(player_move) != 4 or not player_move.isdigit():
        raise HTTPException(status_code=400,
                            detail="player_move must be 4 digits: fromRow fromCol toRow toCol")

    params = dict(request.query_params)
    ai_color_raw = params.pop("ai_color", "black").lower()
    if ai_color_raw not in ("black", "red"):
        raise HTTPException(status_code=400, detail="ai_color must be 'black' or 'red'")
    ai_color = E.BLACK if ai_color_raw == "black" else E.RED

    cfg_level = DIFFICULTY[level]

    player_last_move = {
        "from": [int(player_move[0]), int(player_move[1])],
        "to":   [int(player_move[2]), int(player_move[3])],
    }

    board = parse_board(params)
    red, blk = E.count_pieces(board)
    if red == 0 or blk == 0:
        raise HTTPException(status_code=400, detail="Game already over")

    is_expert = (level == "expert")
    search_cfg = E.SearchConfig(time_budget_ms=cfg_level["budget_ms"])
    weights = expert_weights if is_expert else None
    eval_fn = E.make_eval_fn(weights, search_cfg)

    stats = E.SearchStats()
    move = E.pick_move_for(board, ai_color, cfg_level["depth"],
                           cfg_level["random_rate"], eval_fn, search_cfg, stats)
    if move is None:
        # v8 raised HTTPException(status_code=200, ...) here, which FastAPI
        # turns into an error response with a 200 code — the frontend's
        # `if (!res.ok)` check cannot see it. Return it as real data instead.
        return {
            "level": level,
            "player_move": player_last_move,
            "ai_move": None,
            "board": board,
            "game_over": True,
            "message": "AI has no legal moves — AI loses",
        }

    new_board = E.apply_move(board, move, fast=True)

    response = {
        "level":       level,
        "ai_color":    ai_color_raw,
        "player_move": player_last_move,
        "ai_move": {
            "path":     move["path"],
            "captures": move["captures"],
            "is_king":  move["is_king"],
        },
        "board":  new_board,
        "search": stats.to_dict(),
    }
    if is_expert:
        response["weights"] = expert_weights

    return response


# ── RL from real game ─────────────────────────────────────────────────────────
class LearnRequest(BaseModel):
    result: str


@app.post("/ai/learn")
def ai_learn(body: LearnRequest):
    """POST /ai/learn  { "result": "win" | "lose" | "draw" }"""
    global expert_weights
    if body.result not in ("win", "lose", "draw"):
        raise HTTPException(status_code=400,
                            detail="result must be 'win', 'lose', or 'draw'")

    old = expert_weights.copy()
    if body.result == "win":
        expert_weights = E.rl_update(expert_weights, True, LEARNING_RATE)
    elif body.result == "lose":
        expert_weights = E.rl_update(expert_weights, False, LEARNING_RATE)

    degenerate, why = E.weights_are_degenerate(expert_weights)
    if degenerate:
        print(f"[Expert] Update would leave weights degenerate ({why}) — reverting.")
        expert_weights = old

    save_weights(expert_weights)
    return {
        "message":     f"RL update after '{body.result}'",
        "old_weights": old,
        "new_weights": expert_weights,
        "degenerate_guard_tripped": degenerate,
    }


# ── RL Self-play training ─────────────────────────────────────────────────────
def run_self_play(num_games: int):
    global expert_weights
    wins = losses = draws = 0
    cfg = E.SearchConfig(iterative_deepening=False, time_budget_ms=None)

    for i in range(num_games):
        print(f"[RL] Game {i + 1}/{num_games} starting...")
        result = E.self_play_game(expert_weights, cfg)

        if result == "black":
            expert_weights = E.rl_update(expert_weights, True, LEARNING_RATE)
            wins += 1
        elif result == "red":
            expert_weights = E.rl_update(expert_weights, False, LEARNING_RATE)
            losses += 1
        else:
            draws += 1

        degenerate, why = E.weights_are_degenerate(expert_weights)
        if degenerate:
            print(f"[RL] Stopping early — weights went degenerate ({why}).")
            expert_weights = E.DEFAULT_WEIGHTS.copy()
            break

        print(f"[RL] Game {i + 1} -> {result} | W:{wins} L:{losses} D:{draws}")

    save_weights(expert_weights)
    print(f"[RL] Done. W:{wins} L:{losses} D:{draws}")


@app.post("/ai/train")
def ai_train(background_tasks: BackgroundTasks, games: int = 20):
    """POST /ai/train?games=20 — runs self-play training in the background."""
    if not (1 <= games <= 10000):
        raise HTTPException(status_code=400, detail="games must be 1–10000")

    background_tasks.add_task(run_self_play, games)
    return {
        "message":         f"RL self-play started: {games} games",
        "current_weights": expert_weights,
        "warning": "The RL rule is v8's and is known to be near-inert for move "
                   "selection while distorting weight ratios. See the v8-vs-v9 "
                   "report before relying on training runs.",
    }


# ── View / reset weights ──────────────────────────────────────────────────────
@app.get("/ai/weights")
def get_weights():
    degenerate, why = E.weights_are_degenerate(expert_weights)
    return {
        "weights":        expert_weights,
        "saved_to":       WEIGHTS_FILE,
        "is_degenerate":  degenerate,
        "reason":         why,
    }


@app.post("/ai/weights/reset")
def reset_weights():
    global expert_weights
    expert_weights = E.DEFAULT_WEIGHTS.copy()
    save_weights(expert_weights)
    return {"message": "Weights reset to defaults", "weights": expert_weights}


@app.get("/ai/config")
def get_config():
    """The real, running configuration — so docs cannot drift from code."""
    return {
        "version":      app.version,
        "difficulties": DIFFICULTY,
        "search":       E.SearchConfig().to_dict(),
        "weights_file": WEIGHTS_FILE,
        "learning_rate": LEARNING_RATE,
    }


@app.get("/")
def root():
    return {
        "status":         "MakhosAI v9 — iterative-deepening minimax + RL",
        "difficulties":   DIFFICULTY,
        "expert_weights": expert_weights,
        "endpoints": {
            "game":    "GET  /ai/turn/{level}/{move}?board...",
            "learn":   "POST /ai/learn {result}",
            "train":   "POST /ai/train?games=20",
            "weights": "GET  /ai/weights",
            "reset":   "POST /ai/weights/reset",
            "config":  "GET  /ai/config",
        },
    }
