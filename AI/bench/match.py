"""
match.py — head-to-head games between two engine configurations.

Why this file exists
--------------------
"Same move, 4x faster" (see equivalence.py) says nothing about playing
strength, because at the same depth the two engines are the same player. The
strength question is: given the SAME WALL CLOCK per move, which one plays
better? v9 answers it by spending the saved time on extra depth.

Fairness rules used here
------------------------
* Every pairing plays each opening from BOTH sides (colour swap), so a lucky
  opening cannot favour one engine.
* Openings are made by N random legal plies from a recorded seed, because two
  deterministic engines would otherwise replay one identical game forever.
* Neither engine has repetition detection, so the harness declares a draw
  after `ply_cap` plies or after `no_capture_cap` plies without a capture.
  Draws are reported separately and never folded into a win rate.
* v8's pick_move can only produce moves for Black (that is the v8 bug in
  FIX 7). To let v8 play Red at all, the harness hands it the board mirrored
  top-to-bottom with colours swapped and maps the reply back. That is v8's own
  search, unmodified, on an equivalent position — verify_rules.py checks that
  the mirror is a true symmetry.
* Results are appended to JSON after every game, so an interrupted run is
  still reportable.

Run:  python AI/bench/match.py <match_name> [games]
      python AI/bench/match.py list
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

LIVE = dict(v8.expert_weights)
DEFAULT = dict(v9.DEFAULT_WEIGHTS)

PLY_CAP = 200
NO_CAPTURE_CAP = 60


# =============================================================================
#  PLAYERS
# =============================================================================

class Player:
    """A named engine configuration that can move for either colour."""

    def __init__(self, name, engine, weights, depth, cfg=None, note=""):
        self.name = name
        self.engine = engine          # "v8" or "v9"
        self.weights = weights
        self.depth = depth
        self.cfg = cfg
        self.note = note
        self.total_time = 0.0
        self.moves = 0
        self.depth_sum = 0
        self.max_move_time = 0.0

    def move(self, board, player):
        t0 = time.perf_counter()
        if self.engine == "v8":
            e = lambda b: v8.weighted_evaluate(b, self.weights)   # noqa: E731
            if player == v8.BLACK:
                mv = v8.pick_move(board, self.depth, 0.0, e)
            else:
                mirrored = v9.mirror_board(board)
                mv = v8.pick_move(mirrored, self.depth, 0.0, e)
                mv = v9.mirror_move(mv) if mv else None
            reached = self.depth
        else:
            st = v9.SearchStats()
            e = v9.make_eval_fn(self.weights, self.cfg)
            mv = v9.pick_move_for(board, player, self.depth, 0.0, e, self.cfg, st)
            reached = st.depth_reached
        dt = time.perf_counter() - t0
        self.total_time += dt
        self.moves += 1
        self.depth_sum += reached
        self.max_move_time = max(self.max_move_time, dt)
        return mv

    def stats(self):
        return {
            "name": self.name,
            "engine": self.engine,
            "note": self.note,
            "depth_setting": self.depth,
            "time_budget_ms": self.cfg.time_budget_ms if self.cfg else None,
            "moves_played": self.moves,
            "avg_time_per_move_s": round(self.total_time / self.moves, 4) if self.moves else 0,
            "max_time_per_move_s": round(self.max_move_time, 4),
            "avg_depth_reached": round(self.depth_sum / self.moves, 2) if self.moves else 0,
        }


# =============================================================================
#  ONE GAME
# =============================================================================

def random_opening(seed, plies):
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


def play_game(red_player, black_player, seed, opening_plies):
    """Returns (winner, plies, reason) where winner is 'red'|'black'|'draw'."""
    board, turn = random_opening(seed, opening_plies)
    since_capture = 0

    for ply in range(PLY_CAP):
        red, blk = v9.count_pieces(board)
        if red == 0:
            return "black", ply, "red wiped out"
        if blk == 0:
            return "red", ply, "black wiped out"

        legal = v9.get_all_moves(board, turn)
        if not legal:
            return ("black" if turn == v9.RED else "red"), ply, "no legal move"

        p = red_player if turn == v9.RED else black_player
        mv = p.move(board, turn)
        if mv is None:
            return ("black" if turn == v9.RED else "red"), ply, "engine returned no move"

        # Safety: the engine must return a move the rules allow.
        legal_keys = {(tuple(map(tuple, m["path"])), tuple(map(tuple, m["captures"])))
                      for m in legal}
        if (tuple(map(tuple, mv["path"])), tuple(map(tuple, mv["captures"]))) not in legal_keys:
            return "draw", ply, f"ILLEGAL MOVE by {p.name}: {mv['path']}"

        since_capture = 0 if mv["captures"] else since_capture + 1
        board = v9.apply_move(board, mv, fast=True)
        turn = v9.RED if turn == v9.BLACK else v9.BLACK

        if since_capture >= NO_CAPTURE_CAP:
            return "draw", ply, f"{NO_CAPTURE_CAP} plies with no capture"

    return "draw", PLY_CAP, "ply cap reached"


# =============================================================================
#  MATCH
# =============================================================================

def run_match(name, make_a, make_b, games, opening_plies=6, out_path=None):
    """
    make_a / make_b are zero-arg factories returning a fresh Player.
    Plays `games` games; each opening is played twice with colours swapped.
    """
    out_path = out_path or os.path.join(HERE, f"results_match_{name}.json")
    a_stats = make_a()
    b_stats = make_b()

    record = {
        "match": name,
        "A": a_stats.name, "B": b_stats.name,
        "A_note": a_stats.note, "B_note": b_stats.note,
        "ply_cap": PLY_CAP, "no_capture_cap": NO_CAPTURE_CAP,
        "opening_plies": opening_plies,
        "games": [],
        "A_wins": 0, "B_wins": 0, "draws": 0,
    }

    a_agg = make_a()
    b_agg = make_b()

    pairs = (games + 1) // 2
    started = time.time()

    for i in range(pairs):
        seed = 5000 + i
        for swap in (False, True):
            if len(record["games"]) >= games:
                break
            # swap=False: A is Black (the side the website's AI plays)
            if not swap:
                red, black, a_colour = b_agg, a_agg, "black"
            else:
                red, black, a_colour = a_agg, b_agg, "red"

            t0 = time.time()
            winner, plies, reason = play_game(red, black, seed, opening_plies)
            elapsed = time.time() - t0

            if winner == "draw":
                who = "draw"
                record["draws"] += 1
            elif winner == a_colour:
                who = "A"
                record["A_wins"] += 1
            else:
                who = "B"
                record["B_wins"] += 1

            record["games"].append({
                "n": len(record["games"]) + 1,
                "seed": seed, "A_colour": a_colour,
                "winner": who, "winner_colour": winner,
                "plies": plies, "reason": reason,
                "wall_s": round(elapsed, 1),
            })
            record["A_stats"] = a_agg.stats()
            record["B_stats"] = b_agg.stats()
            record["elapsed_total_s"] = round(time.time() - started, 1)

            with open(out_path, "w") as f:
                json.dump(record, f, indent=2)

            print(f"  game {len(record['games']):>3}/{games} "
                  f"seed={seed} A={a_colour:<5} -> {who:<5} "
                  f"({winner}, {plies} plies, {reason}) [{elapsed:.0f}s]  "
                  f"score A{record['A_wins']}-B{record['B_wins']}-D{record['draws']}",
                  flush=True)

    print(f"\n[{name}] A({a_agg.name}) {record['A_wins']} — "
          f"B({b_agg.name}) {record['B_wins']} — draws {record['draws']}")
    print(f"  A: {a_agg.stats()}")
    print(f"  B: {b_agg.stats()}")
    print(f"  wrote {out_path}")
    return record


# =============================================================================
#  MATCH DEFINITIONS
# =============================================================================

def _v8(depth, weights=LIVE, note=""):
    return lambda: Player(f"v8-d{depth}", "v8", weights, depth, None, note)


def _v9(budget_ms, weights=LIVE, note="", max_depth=20, cfg=None):
    def f():
        c = cfg or v9.SearchConfig(time_budget_ms=budget_ms)
        return Player(f"v9-{budget_ms}ms", "v9", weights, max_depth, c, note)
    return f


MATCHES = {
    # Equal wall clock: v9 gets roughly the time v8 spends at that depth.
    "equaltime_fast": dict(
        make_a=_v9(300, note="v9 full, 300ms per move"),
        make_b=_v8(5, note="v8 expert-style search at depth 5"),
        games=24, opening_plies=6,
    ),
    # Stricter version of the above. v8 at depth 5 measured 0.171 s per move
    # in actual games, so a 300 ms budget quietly handed v9 ~28% MORE thinking
    # time. Here v9 gets 150 ms — LESS than v8 averages — so a win cannot be
    # explained away as extra time.
    "equaltime_strict": dict(
        make_a=_v9(150, note="v9 full, 150ms per move (less time than v8 uses)"),
        make_b=_v8(5, note="v8 at depth 5, measured ~171ms per move"),
        games=24, opening_plies=6,
    ),
    "equaltime_slow": dict(
        make_a=_v9(3000, note="v9 full, 3s per move"),
        make_b=_v8(7, note="v8 at depth 7 (~3s per move)"),
        games=8, opening_plies=6,
    ),
    # v9 given far LESS time than v8's shipped expert setting.
    "v9_handicap": dict(
        make_a=_v9(1000, note="v9 full, 1s per move"),
        make_b=_v8(7, note="v8 depth 7, ~3s per move (3x more time than v9)"),
        games=12, opening_plies=6,
    ),
    # How much did the RL actually cost? Same engine, different weights.
    # Both sides run through v9's speed-only search, which equivalence.py
    # shows picks the same move as v8 — just 4x faster to benchmark.
    "rl_damage": dict(
        make_a=lambda: Player("default-weights", "v9", DEFAULT, 6,
                              v9.CONFIG_SPEED_ONLY,
                              "DEFAULT_WEIGHTS, depth 6"),
        make_b=lambda: Player("live-weights", "v9", LIVE, 6,
                              v9.CONFIG_SPEED_ONLY,
                              "live weights.json from the running site, depth 6"),
        games=24, opening_plies=6,
    ),
    # Does the mate-distance fix actually convert won positions?
    "mate_distance": dict(
        make_a=lambda: Player("with-mate-distance", "v9", DEFAULT, 20,
                              v9.SearchConfig(time_budget_ms=500),
                              "v9 full, 500ms"),
        make_b=lambda: Player("without-mate-distance", "v9", DEFAULT, 20,
                              v9.SearchConfig(time_budget_ms=500, mate_distance=False),
                              "v9 minus mate distance, 500ms"),
        games=24, opening_plies=6,
    ),
}


def main():
    if len(sys.argv) < 2 or sys.argv[1] == "list":
        print("matches:", ", ".join(MATCHES))
        return
    name = sys.argv[1]
    if name not in MATCHES:
        print(f"unknown match '{name}'. options: {', '.join(MATCHES)}")
        return 1
    spec = dict(MATCHES[name])
    if len(sys.argv) > 2:
        spec["games"] = int(sys.argv[2])
    print(f"=== match: {name} ({spec['games']} games) ===", flush=True)
    run_match(name, spec["make_a"], spec["make_b"], spec["games"],
              spec["opening_plies"])


if __name__ == "__main__":
    sys.exit(main() or 0)
