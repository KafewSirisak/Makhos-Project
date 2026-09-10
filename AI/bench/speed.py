"""
speed.py — how long a move takes, and which fix bought which part of it.

Part 1  per-depth latency, v8 vs v9, on the same positions, with the LIVE
        weights.json (what the website actually plays with today) and with
        DEFAULT_WEIGHTS (what it plays with after a reset).

Part 2  ablation: apply the fixes one at a time and re-measure, so each fix
        gets its own number instead of hiding inside a single total.

Part 3  search throughput: nodes visited per second, and how deep v9 gets
        inside a fixed time budget where v8 has no time control at all.

Run:  python AI/bench/speed.py
"""

import json
import os
import random
import statistics
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import MakhosAI as v8          # noqa: E402
import makhos_engine as v9     # noqa: E402

LIVE = dict(v8.expert_weights)
DEFAULT = dict(v9.DEFAULT_WEIGHTS)

# v8 has no time control; these are the depths its DIFFICULTY table ships with.
V8_DEPTHS = {"easy": 3, "normal": 5, "hard": 7, "expert": 9}


def random_position(seed: int, plies: int):
    rng = random.Random(seed)
    board = v8.initial_board()
    turn = v8.RED
    for _ in range(plies):
        moves = v8.get_all_moves(board, turn)
        if not moves:
            break
        board = v8.apply_move(board, rng.choice(moves))
        turn = v8.BLACK if turn == v8.RED else v8.RED
    return board


def corpus(n, seed0=1000):
    out, seed = [], seed0
    while len(out) < n:
        board = random_position(seed, (8, 14, 20, 28)[seed % 4])
        seed += 1
        red, blk = v8.count_pieces(board)
        if red == 0 or blk == 0 or len(v8.get_all_moves(board, v8.BLACK)) < 2:
            continue
        out.append(board)
    return out


def time_v8(boards, depth, w):
    times = []
    for b in boards:
        e = lambda bb: v8.weighted_evaluate(bb, w)   # noqa: E731
        t = time.perf_counter()
        v8.pick_move(b, depth, 0.0, e)
        times.append(time.perf_counter() - t)
    return times


def time_v9(boards, depth, w, cfg):
    times, nodes, depths = [], [], []
    for b in boards:
        st = v9.SearchStats()
        e = v9.make_eval_fn(w, cfg)
        t = time.perf_counter()
        v9.pick_move(b, depth, 0.0, e, cfg, st)
        times.append(time.perf_counter() - t)
        nodes.append(st.nodes)
        depths.append(st.depth_reached)
    return times, nodes, depths


def summarise(times):
    return {
        "avg_s":  round(statistics.mean(times), 4),
        "median_s": round(statistics.median(times), 4),
        "max_s":  round(max(times), 4),
        "min_s":  round(min(times), 4),
    }


def main():
    results = {}

    # ---------------------------------------------------------------- Part 1
    print("=" * 72)
    print("PART 1 — latency per difficulty level (seconds per move)")
    print("=" * 72)
    # Deep searches are slow on v8, so use fewer positions as depth grows.
    plan = [(3, 12), (5, 10), (7, 6), (9, 3)]
    results["latency"] = {}

    for wlabel, w in (("live", LIVE), ("default", DEFAULT)):
        results["latency"][wlabel] = {}
        print(f"\n--- weights: {wlabel} ---")
        print(f"{'level':8} {'depth':>5} {'n':>3} {'v8 avg':>9} {'v8 max':>9} "
              f"{'v9 avg':>9} {'v9 max':>9} {'speedup':>8}")
        for depth, n in plan:
            boards = corpus(n)
            level = [k for k, v in V8_DEPTHS.items() if v == depth][0]
            t8 = time_v8(boards, depth, w)
            cfg = v9.CONFIG_SPEED_ONLY
            t9, nodes9, _ = time_v9(boards, depth, w, cfg)
            s8, s9 = summarise(t8), summarise(t9)
            sp = round(s8["avg_s"] / s9["avg_s"], 2)
            results["latency"][wlabel][level] = {
                "depth": depth, "n": n, "v8": s8, "v9": s9,
                "speedup": sp,
                "v9_avg_nodes": int(statistics.mean(nodes9)),
            }
            print(f"{level:8} {depth:>5} {n:>3} {s8['avg_s']:>9.3f} {s8['max_s']:>9.3f} "
                  f"{s9['avg_s']:>9.3f} {s9['max_s']:>9.3f} {sp:>7.2f}x")

    # ---------------------------------------------------------------- Part 2
    print()
    print("=" * 72)
    print("PART 2 — ablation: what each fix is worth (depth 7, live weights)")
    print("=" * 72)
    boards = corpus(6)
    steps = [
        ("v8 baseline (all fixes off)", dict(fast_copy=False, eval_reuse=False,
                                             piece_count_threading=False,
                                             root_alpha=False, move_ordering=False)),
        ("+ shallow board copy",        dict(fast_copy=True, eval_reuse=False,
                                             piece_count_threading=False,
                                             root_alpha=False, move_ordering=False)),
        ("+ reuse move generation in eval", dict(fast_copy=True, eval_reuse=True,
                                                 piece_count_threading=False,
                                                 root_alpha=False, move_ordering=False)),
        ("+ carry piece counts down tree", dict(fast_copy=True, eval_reuse=True,
                                                piece_count_threading=True,
                                                root_alpha=False, move_ordering=False)),
        ("+ keep alpha across root moves", dict(fast_copy=True, eval_reuse=True,
                                                piece_count_threading=True,
                                                root_alpha=True, move_ordering=False)),
        ("+ order moves, captures first",  dict(fast_copy=True, eval_reuse=True,
                                                piece_count_threading=True,
                                                root_alpha=True, move_ordering=True)),
    ]
    results["ablation"] = []
    base = None
    print(f"{'step':36} {'avg s':>8} {'nodes':>10} {'vs prev':>8} {'vs base':>8}")
    prev = None
    for label, flags in steps:
        cfg = v9.SearchConfig(mate_distance=False, iterative_deepening=False,
                              time_budget_ms=None, **flags)
        t, nodes, _ = time_v9(boards, 7, LIVE, cfg)
        avg = statistics.mean(t)
        nd = int(statistics.mean(nodes))
        if base is None:
            base = avg
        row = {
            "step": label, "avg_s": round(avg, 4), "avg_nodes": nd,
            "gain_vs_prev": round(prev / avg, 2) if prev else 1.0,
            "gain_vs_base": round(base / avg, 2),
        }
        results["ablation"].append(row)
        print(f"{label:36} {avg:>8.3f} {nd:>10,} "
              f"{row['gain_vs_prev']:>7.2f}x {row['gain_vs_base']:>7.2f}x")
        prev = avg

    # ---------------------------------------------------------------- Part 3
    print()
    print("=" * 72)
    print("PART 3 — depth reached inside a time budget (v9 only; v8 has none)")
    print("=" * 72)
    boards = corpus(8)
    results["time_budget"] = {}
    print(f"{'budget':>8} {'avg depth':>10} {'max depth':>10} {'avg s':>8} {'max s':>8} {'over budget':>12}")
    for budget in (250, 500, 1000, 2000, 4000):
        cfg = v9.SearchConfig(time_budget_ms=budget)
        t, nodes, depths = time_v9(boards, 20, LIVE, cfg)
        over = sum(1 for x in t if x > budget / 1000 * 1.35)
        results["time_budget"][budget] = {
            "avg_depth": round(statistics.mean(depths), 2),
            "max_depth": max(depths),
            "min_depth": min(depths),
            "avg_s": round(statistics.mean(t), 3),
            "max_s": round(max(t), 3),
            "over_budget_count": over,
            "n": len(boards),
        }
        print(f"{budget:>6}ms {statistics.mean(depths):>10.2f} {max(depths):>10} "
              f"{statistics.mean(t):>8.3f} {max(t):>8.3f} {over:>9}/{len(boards)}")

    out = os.path.join(HERE, "results_speed.json")
    with open(out, "w") as f:
        json.dump(results, f, indent=2)
    print(f"\nwrote {out}")


if __name__ == "__main__":
    main()
