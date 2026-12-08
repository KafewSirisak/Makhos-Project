"""
tune_probe.py — can self-play improve the evaluation weights at all?
====================================================================

Question this answers
---------------------
The "RL" in v8/v9 multiplies every weight by (1 +/- 3%) after each game. It has
no credit assignment, and the benchmark (results_match_rl_damage.json) shows the
weights it produced lose 1-19 against the untouched defaults. Before the team
picks option (ค) "design a new learning rule" we want evidence that ANY learning
rule has head-room in this engine, i.e. that the default weights are not already
the best a 7-number evaluation can be.

Method: champion / challenger self-play (a (1+1) evolution strategy)
--------------------------------------------------------------------
  1. champion = DEFAULT_WEIGHTS
  2. challenger = champion with each weight multiplied by exp(sigma * N(0,1))
  3. challenger plays the champion, GAMES games (every opening both colours)
  4. challenger replaces the champion only if it scores >= ACCEPT of GAMES
  5. repeat; adapt sigma (grow on success, shrink on failure)

Why this cannot make the engine worse the way the v8 rule does: a change is
kept only after it BEAT the previous weights in real games. Noise can let a
neutral change through, which is why the final check below uses fresh openings
the search never saw.

piece_value is held at 10 (the evaluation is scale-invariant, so one weight is
redundant). Search is fixed-depth and deterministic so a run is reproducible
from its seed.

Final validation (fresh seeds, never used during tuning):
  * champion vs DEFAULT at the tuning depth
  * champion vs DEFAULT at a deeper depth      (does it generalise?)
  * champion vs DEFAULT under a 150 ms time budget  (the real deployment mode)
  * champion vs the live weights.json           (what the site was running)

Positive control: pass "live" as the 3rd argument to start from the degenerate
weights.json instead of DEFAULT. We already know DEFAULT beats those 28-3, so a
working tuner MUST climb back up from there; if it cannot, the probe is blind
and its "no head-room" result above means nothing. (Output file gets a _live suffix.)

Run:  python AI/bench/tune_probe.py [generations] [seed] [default|live]
Output: AI/bench/results_tune_probe.json  (or results_tune_probe_live.json)
"""

import json
import math
import multiprocessing as mp
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import makhos_engine as E  # noqa: E402

TUNE_DEPTH = 4
GAMES = 24            # per generation: 12 openings x 2 colours
ACCEPT = 15           # points needed out of GAMES (62.5%)
OPENING_PLIES = 6
PLY_CAP = 200
NO_CAPTURE_CAP = 60
TUNABLE = ["king_value", "advance", "center_col", "mobility", "edge_penalty", "capture_bonus"]


# --------------------------------------------------------------------------- game

def _opening(seed):
    rng = random.Random(seed)
    board, turn = E.initial_board(), E.RED
    for _ in range(OPENING_PLIES):
        moves = E.get_all_moves(board, turn)
        if not moves:
            break
        board = E.apply_move(board, rng.choice(moves))
        turn = E.BLACK if turn == E.RED else E.RED
    return board, turn


def play_task(task):
    """One game. Returns the score for side A: 1 win, 0.5 draw, 0 loss."""
    w_a, w_b, depth, seed, a_is_black, budget_ms = task
    cfg = E.SearchConfig(iterative_deepening=budget_ms is not None, time_budget_ms=budget_ms)
    ev = {E.BLACK: None, E.RED: None}
    a_side = E.BLACK if a_is_black else E.RED
    b_side = E.RED if a_is_black else E.BLACK
    ev[a_side] = E.make_eval_fn(w_a, cfg)
    ev[b_side] = E.make_eval_fn(w_b, cfg)

    board, turn = _opening(seed)
    since_capture = 0
    for _ in range(PLY_CAP):
        red, blk = E.count_pieces(board)
        if red == 0 or blk == 0:
            winner = E.BLACK if red == 0 else E.RED
            return 1.0 if winner == a_side else 0.0
        if not E.get_all_moves(board, turn):
            winner = E.BLACK if turn == E.RED else E.RED
            return 1.0 if winner == a_side else 0.0
        mv = E.pick_move_for(board, turn, 20 if budget_ms else depth, 0.0, ev[turn], cfg)
        if mv is None:
            return 0.5
        since_capture = 0 if mv["captures"] else since_capture + 1
        board = E.apply_move(board, mv)
        turn = E.RED if turn == E.BLACK else E.BLACK
        if since_capture >= NO_CAPTURE_CAP:
            return 0.5
    return 0.5


def match(pool, w_a, w_b, games, depth, seed_base, budget_ms=None):
    tasks = []
    for i in range((games + 1) // 2):
        for a_black in (True, False):
            tasks.append((w_a, w_b, depth, seed_base + i, a_black, budget_ms))
    results = pool.map(play_task, tasks[:games])
    wins = sum(1 for r in results if r == 1.0)
    losses = sum(1 for r in results if r == 0.0)
    draws = len(results) - wins - losses
    score = sum(results)
    n = len(results)
    p = score / n
    # normal-approximation 95% interval on the score fraction
    se = math.sqrt(max(p * (1 - p), 1e-9) / n)
    return {"games": n, "wins": wins, "losses": losses, "draws": draws,
            "score": score, "score_pct": round(100 * p, 1),
            "ci95_pct": [round(100 * (p - 1.96 * se), 1), round(100 * (p + 1.96 * se), 1)]}


# --------------------------------------------------------------------------- tuning

def mutate(w, sigma, rng):
    out = dict(w)
    for k in TUNABLE:
        out[k] = w[k] * math.exp(sigma * rng.gauss(0, 1))
    out["piece_value"] = 10.0
    return E.clamp_weights(out)


def round_w(w):
    return {k: round(v, 4) for k, v in w.items()}


def main():
    generations = int(sys.argv[1]) if len(sys.argv) > 1 else 60
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    start = sys.argv[3] if len(sys.argv) > 3 else "default"
    rng = random.Random(seed)
    suffix = "" if start == "default" else f"_{start}"
    out_path = os.path.join(HERE, f"results_tune_probe{suffix}.json")

    default = dict(E.DEFAULT_WEIGHTS)
    champion = dict(default)
    if start == "live":
        saved = json.load(open(os.path.join(AI_DIR, "weights.json")))
        scale = 10.0 / saved["piece_value"]   # keep the ratios, hold piece_value at 10
        champion = E.clamp_weights({k: v * scale for k, v in saved.items()})
    start_weights = round_w(champion)
    sigma = 0.25
    history = []
    t0 = time.time()

    with mp.Pool(min(4, os.cpu_count() or 1)) as pool:
        for g in range(generations):
            challenger = mutate(champion, sigma, rng)
            r = match(pool, challenger, champion, GAMES, TUNE_DEPTH, seed_base=1000 + g * 100)
            accepted = r["score"] >= ACCEPT
            history.append({"gen": g, "sigma": round(sigma, 4), "accepted": accepted,
                            "score": r["score"], "challenger": round_w(challenger) if accepted else None})
            if accepted:
                champion = challenger
                sigma = min(sigma * 1.3, 0.6)
            else:
                sigma = max(sigma * 0.93, 0.04)
            print(f"gen {g:3d}  sigma {sigma:.3f}  score {r['score']:4.1f}/{GAMES}  "
                  f"{'ACCEPT' if accepted else '      '}  [{time.time() - t0:5.0f}s]", flush=True)

        print("\nvalidating on fresh openings ...", flush=True)
        live = None
        live_path = os.path.join(AI_DIR, "weights.json")
        if os.path.exists(live_path):
            live = dict(default)
            live.update(json.load(open(live_path)))

        validation = {
            "tune_depth_vs_default": match(pool, champion, default, 80, TUNE_DEPTH, 9000),
            "depth6_vs_default": match(pool, champion, default, 40, 6, 9500),
            "budget150ms_vs_default": match(pool, champion, default, 40, 0, 9700, budget_ms=150),
        }
        if live:
            validation["depth6_vs_live_weights_json"] = match(pool, champion, live, 40, 6, 9800)
            validation["depth6_default_vs_live_weights_json"] = match(pool, default, live, 40, 6, 9800)

    record = {
        "start": start, "start_weights": start_weights,
        "seed": seed, "generations": generations, "games_per_generation": GAMES,
        "accept_threshold": ACCEPT, "tune_depth": TUNE_DEPTH,
        "accepted": sum(1 for h in history if h["accepted"]),
        "default": round_w(default), "champion": round_w(champion),
        "validation": validation, "history": history,
        "elapsed_s": round(time.time() - t0, 1),
    }
    with open(out_path, "w") as f:
        json.dump(record, f, indent=2)

    print("\nchampion:", record["champion"])
    for name, v in validation.items():
        print(f"{name:42s} {v['wins']:3d}W {v['draws']:3d}D {v['losses']:3d}L   "
              f"score {v['score_pct']:5.1f}%  95% CI {v['ci95_pct']}")
    print(f"\nwrote {out_path}")


if __name__ == "__main__":
    main()
