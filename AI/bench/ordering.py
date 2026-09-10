"""
ordering.py — is capture-first move ordering worth its own cost?

The depth-7 ablation in speed.py said no: it cut the node count by under 1%
but cost 5% in wall clock, because sorting every node's move list is not free
and alpha-beta had already found those cutoffs anyway.

But that was fixed-depth. Under iterative deepening the question is different:
what matters is not seconds per depth, it is HOW DEEP the search gets inside
the budget. This measures exactly that, so the default is set by data.

Run:  python AI/bench/ordering.py
"""

import json
import os
import random
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import MakhosAI as v8          # noqa: E402
import makhos_engine as v9     # noqa: E402

LIVE = dict(v8.expert_weights)


def corpus(n, seed0=7000):
    out, seed = [], seed0
    while len(out) < n:
        rng = random.Random(seed)
        board = v9.initial_board()
        turn = v9.RED
        for _ in range((8, 14, 20, 28)[seed % 4]):
            moves = v9.get_all_moves(board, turn)
            if not moves:
                break
            board = v9.apply_move(board, rng.choice(moves))
            turn = v9.BLACK if turn == v9.RED else v9.RED
        seed += 1
        red, blk = v9.count_pieces(board)
        if red == 0 or blk == 0 or len(v9.get_all_moves(board, v9.BLACK)) < 2:
            continue
        out.append(board)
    return out


def main():
    boards = corpus(10)
    results = {}
    print(f"{'budget':>8} {'ordering':>9} {'avg depth':>10} {'max':>4} {'avg nodes':>11}")
    for budget in (500, 1000, 2500):
        for ordering in (True, False):
            cfg = v9.SearchConfig(time_budget_ms=budget, move_ordering=ordering)
            depths, nodes = [], []
            for b in boards:
                st = v9.SearchStats()
                v9.pick_move(b, 20, 0.0, v9.make_eval_fn(LIVE, cfg), cfg, st)
                depths.append(st.depth_reached)
                nodes.append(st.nodes)
            key = f"{budget}ms_{'on' if ordering else 'off'}"
            results[key] = {
                "avg_depth": round(statistics.mean(depths), 2),
                "max_depth": max(depths),
                "min_depth": min(depths),
                "avg_nodes": int(statistics.mean(nodes)),
            }
            print(f"{budget:>6}ms {'on' if ordering else 'off':>9} "
                  f"{statistics.mean(depths):>10.2f} {max(depths):>4} "
                  f"{int(statistics.mean(nodes)):>11,}")

    path = os.path.join(HERE, "results_ordering.json")
    with open(path, "w") as f:
        json.dump(results, f, indent=2)
    print(f"\nwrote {path}")


if __name__ == "__main__":
    main()
