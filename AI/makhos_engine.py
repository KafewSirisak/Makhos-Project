"""
makhos_engine.py — Thai Checkers (Makhos) engine core, v9
=========================================================

This module is the *engine only*: rules, evaluation and search.
No web framework, no global state — so it can be imported by benchmarks,
tests and by MakhosAI_v9.py (the FastAPI wrapper).

RELATION TO AI/MakhosAI.py (v8)
-------------------------------
Move generation (get_normal_captures / get_king_captures / build_moves /
get_all_moves) is copied VERBATIM from v8. The rules are not touched.
Every change is in *how the search runs*, not in what is legal, and every
change is behind a flag in SearchConfig so it can be turned off and measured
one at a time (see AI/bench/).

SearchConfig flags
------------------
  fast_copy             apply_move uses a shallow row copy instead of deepcopy
  eval_reuse            weighted_evaluate calls get_all_moves 2x, not 4x
  piece_count_threading piece counts are carried down the tree, not rescanned
  root_alpha            alpha is carried across root moves (v8 resets it)
  move_ordering         try most-captures-first (measured worthless here; default off)
  mate_distance         prefer a win in 3 plies over a win in 9
  iterative_deepening   search depth 1, 2, 3 ... and keep the last finished one
  time_budget_ms        stop searching after this long (needs iterative_deepening)

With mate_distance=False and iterative_deepening=False the search returns the
same move as v8 at the same depth — the other flags are pure efficiency.
That claim is what AI/bench/equivalence.py checks.
"""

from __future__ import annotations

import copy
import random
import time
from dataclasses import dataclass, asdict
from typing import Callable, Optional

# =============================================================================
#  CONSTANTS  (identical to v8)
# =============================================================================
EMPTY      = 0
RED        = 1   # human — bottom, moves UP
BLACK      = 2   # AI    — top,    moves DOWN
RED_KING   = 3
BLACK_KING = 4

WIN_SCORE = 100000.0
INF       = 999999.0

MAX_GAME_MOVES = 300

DEFAULT_WEIGHTS = {
    "piece_value":    10.0,
    "king_value":     20.0,
    "advance":         1.5,
    "center_col":      0.8,
    "mobility":        0.5,
    "edge_penalty":   -0.6,
    "capture_bonus":   6.0,
}

WEIGHT_CLAMPS = {
    "piece_value":   (3.0,   500.0),
    "king_value":    (5.0,   1000.0),
    "advance":       (0.05,  100.0),
    "center_col":    (0.0,   50.0),
    "mobility":      (0.0,   50.0),
    "edge_penalty":  (-100.0, -0.05),
    "capture_bonus": (0.5,   500.0),
}


# =============================================================================
#  SEARCH CONFIG
# =============================================================================

@dataclass
class SearchConfig:
    # --- efficiency only: same move as v8, just faster ---
    fast_copy:             bool = True
    eval_reuse:            bool = True
    piece_count_threading: bool = True
    root_alpha:            bool = True
    # Measured OFF by default, deliberately. Sorting every node's move list by
    # capture count is the textbook alpha-beta ordering heuristic, and here it
    # does not pay: at fixed depth 7 it cut nodes by 0.9% but cost 5% in wall
    # clock (bench/speed.py), and under iterative deepening it changed the depth
    # reached by 0.00 plies at every budget tested (bench/ordering.py). The
    # reason is that iterative deepening already searches the previous
    # iteration's best move first, which is a far better guess than "most
    # captures". Kept as a flag so the measurement stays reproducible.
    move_ordering:         bool = False
    # --- behaviour changing: better move, not just faster ---
    mate_distance:         bool = True
    iterative_deepening:   bool = True
    time_budget_ms:        Optional[int] = None

    def to_dict(self) -> dict:
        return asdict(self)


# Speed fixes only — used for the equivalence test against v8.
CONFIG_SPEED_ONLY = SearchConfig(
    move_ordering=True,   # the equivalence test deliberately runs the STRICTER case
    mate_distance=False,
    iterative_deepening=False,
    time_budget_ms=None,
)

# Exactly v8's behaviour, for benchmarking the baseline through this module.
CONFIG_V8_EQUIVALENT = SearchConfig(
    fast_copy=False,
    eval_reuse=False,
    piece_count_threading=False,
    root_alpha=False,
    move_ordering=False,
    mate_distance=False,
    iterative_deepening=False,
    time_budget_ms=None,
)


class SearchStats:
    """Counters for one pick_move call. Cheap: plain attribute increments."""

    __slots__ = ("nodes", "evals", "depth_reached", "elapsed_ms", "timed_out")

    def __init__(self):
        self.nodes = 0
        self.evals = 0
        self.depth_reached = 0
        self.elapsed_ms = 0.0
        self.timed_out = False

    def to_dict(self) -> dict:
        return {
            "nodes":         self.nodes,
            "evals":         self.evals,
            "depth_reached": self.depth_reached,
            "elapsed_ms":    round(self.elapsed_ms, 1),
            "timed_out":     self.timed_out,
            "nodes_per_sec": int(self.nodes / (self.elapsed_ms / 1000)) if self.elapsed_ms > 0 else 0,
        }


class TimeUp(Exception):
    """Raised inside the search when the time budget runs out."""


# =============================================================================
#  BOARD HELPERS  (identical to v8)
# =============================================================================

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


def board_is_valid(b: list) -> bool:
    return len(b) == 8 and all(len(r) == 8 for r in b)


# =============================================================================
#  MOVE GENERATION  —  copied verbatim from v8. Rules are not modified.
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
                chains = get_king_captures(board, r, c, piece, [])
                if chains:
                    captures.extend(build_moves(board, r, c, piece, chains))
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
                chains = get_normal_captures(board, r, c, piece, [])
                if chains:
                    captures.extend(build_moves(board, r, c, piece, chains))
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


# =============================================================================
#  APPLY MOVE
#
#  FIX 1 — v8 used copy.deepcopy on an 8x8 list of small ints. deepcopy walks
#  every element and keeps a memo table of already-copied objects. A board has
#  no nesting beyond rows and no shared references, so [row[:] for row in board]
#  produces the same board far more cheaply. apply_move runs once per node, so
#  this is the single hottest line in the whole program.
# =============================================================================

def apply_move(board: list, move: dict, fast: bool = True) -> list:
    """Apply move to board and return a new board (original is not mutated)."""
    nb = [row[:] for row in board] if fast else copy.deepcopy(board)
    fr, fc = move["path"][0]
    tr, tc = move["path"][-1]
    piece = nb[fr][fc]
    nb[tr][tc] = (RED_KING if is_red(piece) else BLACK_KING) if move["is_king"] else piece
    nb[fr][fc] = EMPTY
    for cap in move["captures"]:
        nb[cap[0]][cap[1]] = EMPTY
    return nb


def _advance(board, move, mover, red, blk, cfg: SearchConfig):
    """
    Apply a move and return (new_board, red_count, black_count).

    FIX 2 — v8 called count_pieces() at the top of every minimax node, which
    scans all 64 squares. The counts are fully determined by the move: the side
    that moved loses nothing, the opponent loses exactly len(captures) pieces
    (promotion never changes the count). So we carry the numbers down the tree
    instead of recomputing them.
    """
    nb = apply_move(board, move, fast=cfg.fast_copy)
    if not cfg.piece_count_threading:
        r, b = count_pieces(nb)
        return nb, r, b
    taken = len(move["captures"])
    if mover == BLACK:
        return nb, red - taken, blk
    return nb, red, blk - taken


# =============================================================================
#  EVALUATION
# =============================================================================

def simple_evaluate(board: list) -> float:
    """Fixed evaluation for easy/normal/hard — no learning. Identical to v8."""
    score = 0.0
    for r in range(8):
        row = board[r]
        for c in range(8):
            cell = row[c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            score += sign * (18.0 if is_king(cell) else 10.0)
            if not is_king(cell):
                adv = (7 - r) if is_black(cell) else r
                score += sign * adv
            if 2 <= c <= 5:
                score += sign * 0.5
    return score


def weighted_evaluate(board: list, w: dict, reuse: bool = True) -> float:
    """
    Learned weighted evaluation for expert.

    FIX 3 — v8 called get_all_moves() FOUR times here: once for black mobility,
    once for red mobility, then again for each side to count capture moves.
    get_all_moves is the second most expensive function in the engine, and this
    runs at every leaf. Keeping the two lists and counting from them gives the
    identical number with half the work.
    """
    score = 0.0
    for r in range(8):
        row = board[r]
        for c in range(8):
            cell = row[c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            score += sign * (w["king_value"] if is_king(cell) else w["piece_value"])
            if not is_king(cell):
                adv = (7 - r) if is_black(cell) else r
                score += sign * w["advance"] * adv
            if 2 <= c <= 5:
                score += sign * w["center_col"]
            if c in (0, 7):
                score += sign * w["edge_penalty"]

    if reuse:
        black_moves = get_all_moves(board, BLACK)
        red_moves   = get_all_moves(board, RED)
        score += w["mobility"] * (len(black_moves) - len(red_moves))
        black_caps = sum(1 for m in black_moves if m["captures"])
        red_caps   = sum(1 for m in red_moves   if m["captures"])
        score += w["capture_bonus"] * (black_caps - red_caps)
    else:
        # v8's original shape, kept so the baseline can be measured here too.
        black_moves = len(get_all_moves(board, BLACK))
        red_moves   = len(get_all_moves(board, RED))
        score += w["mobility"] * (black_moves - red_moves)
        black_caps = sum(1 for m in get_all_moves(board, BLACK) if m["captures"])
        red_caps   = sum(1 for m in get_all_moves(board, RED)   if m["captures"])
        score += w["capture_bonus"] * (black_caps - red_caps)

    return score


def make_eval_fn(weights: Optional[dict], cfg: SearchConfig) -> Callable:
    """weights=None → simple_evaluate (easy/normal/hard). Otherwise weighted."""
    if weights is None:
        return simple_evaluate
    reuse = cfg.eval_reuse
    return lambda b: weighted_evaluate(b, weights, reuse=reuse)


# =============================================================================
#  MINIMAX WITH ALPHA-BETA PRUNING
# =============================================================================

def _terminal(black_lost: bool, ply: int, cfg: SearchConfig) -> float:
    """
    Score for a finished game.

    FIX 6 — v8 returned a flat +/-100000 for any win, so "I win in 2 moves" and
    "I win in 8 moves" scored the same and the AI had no reason to finish. It
    could shuffle a won position forever. Subtracting the ply count makes the
    quickest win the highest-scoring one (and the slowest loss the least bad),
    which is the standard mate-distance trick.
    """
    base = (WIN_SCORE - ply) if cfg.mate_distance else WIN_SCORE
    return -base if black_lost else base


def minimax(board, depth, alpha, beta, maximizing, eval_fn, cfg,
            red, blk, ply=0, deadline=None, stats=None) -> float:
    """
    maximizing=True  → BLACK's turn (AI wants the highest score)
    maximizing=False → RED's turn   (opponent wants the lowest score)
    """
    if stats is not None:
        stats.nodes += 1

    if blk == 0: return _terminal(True,  ply, cfg)
    if red == 0: return _terminal(False, ply, cfg)

    if depth == 0:
        if stats is not None:
            stats.evals += 1
        return eval_fn(board)

    if deadline is not None and time.perf_counter() >= deadline:
        raise TimeUp

    player = BLACK if maximizing else RED
    moves  = get_all_moves(board, player)

    if not moves:
        # No legal move = the side to move has lost.
        return _terminal(maximizing, ply, cfg)

    if cfg.move_ordering and len(moves) > 1:
        # FIX 4 — look at the most forcing moves first. Alpha-beta only prunes
        # once it has found something good, so finding it early cuts more.
        # sort() is stable, so equal-scoring moves keep generation order.
        moves.sort(key=lambda m: len(m["captures"]), reverse=True)

    if maximizing:
        best = -INF
        for move in moves:
            nb, nr, nbk = _advance(board, move, BLACK, red, blk, cfg)
            val = minimax(nb, depth - 1, alpha, beta, False, eval_fn, cfg,
                          nr, nbk, ply + 1, deadline, stats)
            if val > best: best = val
            if val > alpha: alpha = val
            if beta <= alpha: break
        return best
    else:
        best = +INF
        for move in moves:
            nb, nr, nbk = _advance(board, move, RED, red, blk, cfg)
            val = minimax(nb, depth - 1, alpha, beta, True, eval_fn, cfg,
                          nr, nbk, ply + 1, deadline, stats)
            if val < best: best = val
            if val < beta: beta = val
            if beta <= alpha: break
        return best


def _root_search(board, depth, eval_fn, cfg, red, blk, moves,
                 deadline=None, stats=None):
    """
    One full-width search over the root moves. Returns (best_move, ordered_moves)
    where ordered_moves is this iteration's move list sorted best-first, to seed
    the next iteration.

    FIX 5 — v8 passed alpha=-inf into every root move, so knowledge gained from
    root move #1 was thrown away before searching root move #2. Carrying alpha
    across the root lets the search stop exploring a sibling as soon as it is
    proven not to beat the best move found so far. In the ablation this was the
    single largest win.

    Note: because of that, only the best move's score is exact — the others come
    back as upper bounds. That is fine for picking a move, but the per-move
    numbers must not be shown to a user as evaluations.
    """
    alpha = -INF
    best, best_val = None, -INF
    scored = []

    for move in moves:
        nb, nr, nbk = _advance(board, move, BLACK, red, blk, cfg)
        val = minimax(nb, depth - 1,
                      alpha if cfg.root_alpha else -INF, +INF,
                      False, eval_fn, cfg, nr, nbk, 1, deadline, stats)
        scored.append((val, move))
        if val > best_val:
            best_val, best = val, move
            if cfg.root_alpha and val > alpha:
                alpha = val

    # Best-first for the next iteration; the rest keep their relative order.
    ordered = [best] + [m for _, m in scored if m is not best]
    return best, ordered, best_val


def pick_move(board: list, depth: int, random_rate: float, eval_fn,
              cfg: Optional[SearchConfig] = None,
              stats: Optional[SearchStats] = None) -> Optional[dict]:
    """
    Pick the best move for BLACK.

    Two modes:
      * cfg.time_budget_ms is None  → plain fixed-depth search (v8's contract)
      * cfg.time_budget_ms is set   → iterative deepening: search depth 1, then
        2, then 3 ... and return the deepest result that finished inside the
        budget. This is what makes the response time a guarantee instead of a
        hope; an unfinished depth is discarded, never returned half-searched.
    """
    cfg = cfg or SearchConfig()
    t0 = time.perf_counter()

    moves = get_all_moves(board, BLACK)
    if not moves:
        return None

    if random_rate > 0 and random.random() < random_rate:
        chosen = random.choice(moves)
        if stats is not None:
            stats.depth_reached = 0
            stats.elapsed_ms = (time.perf_counter() - t0) * 1000
        return chosen

    if len(moves) == 1:
        if stats is not None:
            stats.depth_reached = 1
            stats.elapsed_ms = (time.perf_counter() - t0) * 1000
        return moves[0]

    red, blk = count_pieces(board)

    if cfg.move_ordering:
        moves = sorted(moves, key=lambda m: len(m["captures"]), reverse=True)

    use_id = cfg.iterative_deepening and cfg.time_budget_ms is not None

    if not use_id:
        best, _, _ = _root_search(board, depth, eval_fn, cfg, red, blk,
                                  moves, None, stats)
        if stats is not None:
            stats.depth_reached = depth
            stats.elapsed_ms = (time.perf_counter() - t0) * 1000
        return best

    deadline = t0 + cfg.time_budget_ms / 1000.0
    best = moves[0]
    order = moves
    reached = 0

    for d in range(1, depth + 1):
        try:
            b, order, val = _root_search(board, d, eval_fn, cfg, red, blk,
                                         order, deadline, stats)
        except TimeUp:
            if stats is not None:
                stats.timed_out = True
            break
        best, reached = b, d
        # A forced win or loss is already proven — going deeper cannot change it.
        if abs(val) >= WIN_SCORE - 100:
            break
        if time.perf_counter() >= deadline:
            break

    if stats is not None:
        stats.depth_reached = reached
        stats.elapsed_ms = (time.perf_counter() - t0) * 1000
    return best


# =============================================================================
#  PLAYING EITHER COLOUR
#
#  FIX 7 — v8's pick_move() always calls get_all_moves(board, BLACK), so it can
#  only ever produce a move for Black. self_play_game() nevertheless called it
#  on Red's turn, applied the Black move it got back, and handed the turn over:
#  during /ai/train Black effectively moved twice every round. Every self-play
#  result the RL learned from was produced by an illegal game.
#
#  Rather than duplicate the search for Red, we use the fact that Makhos is
#  symmetric under "flip the board top-to-bottom and swap the colours". Red's
#  position becomes an equivalent Black position, the existing Black-only search
#  runs on it unchanged, and the chosen move is mapped back. No rule or search
#  code is modified, so nothing about Black's play can regress.
# =============================================================================

_COLOUR_SWAP = {
    EMPTY: EMPTY,
    RED: BLACK, BLACK: RED,
    RED_KING: BLACK_KING, BLACK_KING: RED_KING,
}


def mirror_board(board: list) -> list:
    """Flip rows and swap colours. Applying it twice returns the original."""
    return [[_COLOUR_SWAP[c] for c in board[7 - r]] for r in range(8)]


def mirror_move(move: dict) -> dict:
    """Map a move between the real board and the mirrored board."""
    return {
        "path":     [[7 - r, c] for r, c in move["path"]],
        "captures": [[7 - r, c] for r, c in move["captures"]],
        "is_king":  move["is_king"],
    }


def pick_move_for(board: list, player: int, depth: int, random_rate: float,
                  eval_fn, cfg: Optional[SearchConfig] = None,
                  stats: Optional[SearchStats] = None) -> Optional[dict]:
    """pick_move, but for either colour. eval_fn is always Black-relative."""
    if player == BLACK:
        return pick_move(board, depth, random_rate, eval_fn, cfg, stats)
    mirrored = mirror_board(board)
    move = pick_move(mirrored, depth, random_rate, eval_fn, cfg, stats)
    return mirror_move(move) if move is not None else None


# =============================================================================
#  RL WEIGHT UPDATE  (rule unchanged from v8 — see report for the proposed fix)
# =============================================================================

def clamp_weights(w: dict) -> dict:
    new_w = w.copy()
    for key, (lo, hi) in WEIGHT_CLAMPS.items():
        if key in new_w:
            new_w[key] = max(lo, min(hi, new_w[key]))
    return new_w


def rl_update(w: dict, ai_won: bool, learning_rate: float = 0.03) -> dict:
    """
    v8's TD-style update, kept as-is:
      new_weight = old_weight + direction * learning_rate * |old_weight|
    """
    new_w     = w.copy()
    direction = 1.0 if ai_won else -1.0
    for key in new_w:
        new_w[key] += direction * learning_rate * abs(new_w[key])
    return clamp_weights(new_w)


def weights_are_degenerate(w: dict) -> tuple:
    """
    v8 only checked whether weights had run into their UPPER clamp. Weights that
    collapse onto the LOWER clamp are just as broken and were never detected —
    which is how the live weights.json ended up with piece_value 3.09 against a
    floor of 3.0. Returns (is_degenerate, reason).
    """
    at_high = at_low = 0
    for key, (lo, hi) in WEIGHT_CLAMPS.items():
        val = w.get(key)
        if val is None: continue
        span = hi - lo
        if abs(val - hi) < max(1.0, span * 0.002): at_high += 1
        if abs(val - lo) < max(0.5, span * 0.002): at_low  += 1
    if at_high >= 5:
        return True, f"{at_high} weights pinned at their upper clamp"
    if at_low >= 3:
        return True, f"{at_low} weights pinned at their lower clamp"
    # A piece worth barely more than the edge penalty is not a usable evaluation.
    pv = w.get("piece_value", 10.0)
    ep = abs(w.get("edge_penalty", -0.6))
    if pv > 0 and ep / pv > 0.5:
        return True, f"edge_penalty ({ep:.2f}) is {ep / pv:.0%} of piece_value ({pv:.2f})"
    return False, ""


# =============================================================================
#  SELF-PLAY  (used by the benchmark harness and by /ai/train)
# =============================================================================

def self_play_game(w: dict, cfg: Optional[SearchConfig] = None) -> str:
    """Play one self-play game. Returns 'black' | 'red' | 'draw'."""
    cfg = cfg or SearchConfig()
    board = initial_board()
    turn  = RED

    for _ in range(MAX_GAME_MOVES):
        red, blk = count_pieces(board)
        if red == 0: return "black"
        if blk == 0: return "red"

        moves = get_all_moves(board, turn)
        if not moves:
            return "black" if turn == RED else "red"

        eval_fn = make_eval_fn(w, cfg)

        # pick_move_for, not pick_move — see FIX 7. v8 played a Black move here
        # on Red's turn, which made every training game illegal.
        if turn == BLACK:
            move = pick_move_for(board, BLACK, 4, 0.0, eval_fn, cfg)
        else:
            move = pick_move_for(board, RED, 3, 0.2, eval_fn, cfg)

        if move is None:
            move = random.choice(moves)

        board = apply_move(board, move, fast=cfg.fast_copy)
        turn  = RED if turn == BLACK else BLACK

    return "draw"
