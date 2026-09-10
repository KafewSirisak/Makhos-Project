"""
equivalence.py — prove the speed fixes do not change which move is played.

Two separate claims are tested here, because they are different kinds of claim:

  CLAIM A (efficiency only)
    v9 with CONFIG_SPEED_ONLY picks the same move as v8 at the same depth.
    If this holds, the whole speedup is free: no move quality was traded away.

  CLAIM B (the RL rule barely steers anything)
    Multiplying every learned weight by a constant leaves the chosen move
    unchanged. v8's rl_update is `w += dir * lr * |w|`, i.e. almost exactly a
    uniform rescale of the weight vector, which minimax cannot see. Whatever
    the RL is doing, it is mostly not changing move selection — except through
    edge_penalty, whose sign makes it shrink while the others grow.

Both are measured, not asserted.

Run:  python AI/bench/equivalence.py [n_positions] [depth]
"""

import json
import os
import random
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import MakhosAI as v8          # noqa: E402
import makhos_engine as v9     # noqa: E402

LIVE_WEIGHTS = dict(v8.expert_weights)
DEFAULT_WEIGHTS = dict(v9.DEFAULT_WEIGHTS)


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


def build_corpus(n: int):
    """Positions where Black has a real choice (>1 legal move, game not over)."""
    out = []
    seed = 0
    while len(out) < n:
        plies = (6, 12, 18, 24, 32)[seed % 5]
        board = random_position(seed, plies)
        seed += 1
        red, blk = v8.count_pieces(board)
        if red == 0 or blk == 0:
            continue
        if len(v8.get_all_moves(board, v8.BLACK)) < 2:
            continue
        out.append(board)
    return out


def mv(move):
    return None if move is None else [move["path"][0], move["path"][-1]]


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    depth = int(sys.argv[2]) if len(sys.argv) > 2 else 5

    corpus = build_corpus(n)
    print(f"corpus: {len(corpus)} positions | depth {depth}\n")

    results = {"n": len(corpus), "depth": depth, "claim_a": {}, "claim_b": {}}

    # ---------- CLAIM A ----------
    for label, w in (("live_weights", LIVE_WEIGHTS), ("default_weights", DEFAULT_WEIGHTS)):
        same = diff = 0
        t8 = t9 = 0.0
        examples = []
        for board in corpus:
            e8 = lambda b: v8.weighted_evaluate(b, w)          # noqa: E731
            t = time.perf_counter()
            m8 = v8.pick_move(board, depth, 0.0, e8)
            t8 += time.perf_counter() - t

            cfg = v9.CONFIG_SPEED_ONLY
            e9 = v9.make_eval_fn(w, cfg)
            t = time.perf_counter()
            m9 = v9.pick_move(board, depth, 0.0, e9, cfg)
            t9 += time.perf_counter() - t

            if mv(m8) == mv(m9):
                same += 1
            else:
                diff += 1
                if len(examples) < 5:
                    examples.append({"v8": mv(m8), "v9": mv(m9)})

        results["claim_a"][label] = {
            "same": same, "different": diff,
            "v8_total_s": round(t8, 3), "v9_total_s": round(t9, 3),
            "v8_avg_ms": round(t8 / len(corpus) * 1000, 1),
            "v9_avg_ms": round(t9 / len(corpus) * 1000, 1),
            "speedup": round(t8 / t9, 2) if t9 else None,
            "examples": examples,
        }
        print(f"[CLAIM A / {label}] identical {same}/{len(corpus)}  "
              f"v8 {t8:.2f}s  v9 {t9:.2f}s  speedup {t8 / t9:.2f}x")

    # ---------- CLAIM B ----------
    # Does a uniform rescale of the weights change the move?
    for factor in (0.5, 1.5, 3.0):
        scaled = {k: v * factor for k, v in LIVE_WEIGHTS.items()}
        same = diff = 0
        cfg = v9.CONFIG_SPEED_ONLY
        for board in corpus:
            a = v9.pick_move(board, depth, 0.0, v9.make_eval_fn(LIVE_WEIGHTS, cfg), cfg)
            b = v9.pick_move(board, depth, 0.0, v9.make_eval_fn(scaled, cfg), cfg)
            same += 1 if mv(a) == mv(b) else 0
            diff += 0 if mv(a) == mv(b) else 1
        results["claim_b"][f"scale_{factor}"] = {"same": same, "different": diff}
        print(f"[CLAIM B] weights x{factor}: same move {same}/{len(corpus)}")

    # What one real rl_update actually does to the weight vector.
    after_win = v9.rl_update(LIVE_WEIGHTS, True)
    after_lose = v9.rl_update(LIVE_WEIGHTS, False)
    results["rl_step"] = {
        "before": LIVE_WEIGHTS,
        "after_one_win": after_win,
        "after_one_loss": after_lose,
    }
    same = sum(1 for board in corpus
               if mv(v9.pick_move(board, depth, 0.0,
                                  v9.make_eval_fn(LIVE_WEIGHTS, v9.CONFIG_SPEED_ONLY),
                                  v9.CONFIG_SPEED_ONLY))
               == mv(v9.pick_move(board, depth, 0.0,
                                  v9.make_eval_fn(after_win, v9.CONFIG_SPEED_ONLY),
                                  v9.CONFIG_SPEED_ONLY)))
    results["claim_b"]["one_real_rl_win_step"] = {"same": same, "different": len(corpus) - same}
    print(f"[CLAIM B] after ONE real rl_update(win): same move {same}/{len(corpus)}")

    deg, why = v9.weights_are_degenerate(LIVE_WEIGHTS)
    results["live_weights"] = LIVE_WEIGHTS
    results["live_weights_degenerate"] = {"is_degenerate": deg, "reason": why}
    print(f"\nlive weights degenerate? {deg} — {why}")

    out = os.path.join(HERE, "results_equivalence.json")
    with open(out, "w") as f:
        json.dump(results, f, indent=2)
    print(f"\nwrote {out}")


if __name__ == "__main__":
    main()
