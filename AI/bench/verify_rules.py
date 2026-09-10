"""
verify_rules.py — prove v9's engine has the same RULES as v8.

Checks three things on hundreds of random positions:
  1. get_all_moves(v9) returns exactly the same move list as get_all_moves(v8)
  2. apply_move(v9, fast copy) produces exactly the same board as v8's deepcopy
  3. the board mirror used to let the AI play Red is a true symmetry:
     mirroring a position, generating moves, and mirroring them back gives the
     same set of moves as generating Red's moves directly.

Run:  python AI/bench/verify_rules.py
"""

import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import MakhosAI as v8          # noqa: E402
import makhos_engine as v9     # noqa: E402


def random_position(seed: int, plies: int):
    """Play `plies` random legal moves from the start position (v8's rules)."""
    rng = random.Random(seed)
    board = v8.initial_board()
    turn = v8.RED
    for _ in range(plies):
        moves = v8.get_all_moves(board, turn)
        if not moves:
            break
        board = v8.apply_move(board, rng.choice(moves))
        turn = v8.BLACK if turn == v8.RED else v8.RED
    return board, turn


def key(moves):
    """Order-sensitive fingerprint of a move list."""
    return [(tuple(map(tuple, m["path"])), tuple(map(tuple, m["captures"])), m["is_king"])
            for m in moves]


def main():
    positions = []
    for seed in range(300):
        for plies in (0, 4, 10, 18, 26, 40):
            positions.append(random_position(seed, plies))

    bad_moves = bad_apply = bad_mirror = 0

    for board, _turn in positions:
        for player in (v8.RED, v8.BLACK):
            m8 = v8.get_all_moves(board, player)
            m9 = v9.get_all_moves(board, player)
            if key(m8) != key(m9):
                bad_moves += 1
                continue

            for mv in m8:
                b8 = v8.apply_move(board, mv)
                b9 = v9.apply_move(board, mv, fast=True)
                if b8 != b9:
                    bad_apply += 1

        # Mirror symmetry: Red's real moves == Red's moves found via the mirror.
        direct = key(sorted(v9.get_all_moves(board, v9.RED),
                            key=lambda m: (m["path"], m["captures"])))
        mirrored = v9.mirror_board(board)
        via = [v9.mirror_move(m) for m in v9.get_all_moves(mirrored, v9.BLACK)]
        via = key(sorted(via, key=lambda m: (m["path"], m["captures"])))
        if direct != via:
            bad_mirror += 1

        # Mirroring twice must be the identity.
        if v9.mirror_board(v9.mirror_board(board)) != board:
            bad_mirror += 1

    n = len(positions)
    print(f"positions tested          : {n}")
    print(f"move-list mismatches      : {bad_moves}")
    print(f"apply_move mismatches     : {bad_apply}")
    print(f"mirror-symmetry failures  : {bad_mirror}")
    ok = (bad_moves == 0 and bad_apply == 0 and bad_mirror == 0)
    print("RESULT:", "PASS — v9 rules are identical to v8" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
