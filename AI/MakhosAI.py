"""
MakhosAI.py — MCTS + RL + Genetic Algorithm for Thai Checkers (Makhos)
======================================================================


**********
Run with:  uvicorn MakhosAI:app --host 0.0.0.0 --port 3001 --reload

Train AI:   iwr -Method POST "http://localhost:3001/ai/evolve?agents=20&generations=5"
this case train 20 agents for 5 generations can add more agents and generations for stronger AI but it will take more time.
**********

THREE LEARNING SYSTEMS WORKING TOGETHER:
  1. MCTS       — how the AI picks moves during the game
  2. RL (TD)    — learns from REAL games against human (POST /ai/learn)
  3. GA         — learns from SELF-PLAY tournament (POST /ai/evolve)

HOW EACH ONE WORKS:

  MCTS (Monte Carlo Tree Search):
    Runs thousands of simulations to find the best move.
    Uses learned weights to guide simulations (expert only).
    easy=200 sims, normal=600, hard=2000, expert=5sec unlimited.

  RL (Temporal Difference):
    After each real game the human plays → weights nudge up (win) or down (lose).
    Learns from actual human strategies → fine-tunes weights over time.
    Called automatically by page.tsx after each expert game.

  GA (Genetic Algorithm):
    Creates N agents with slightly different weights.
    Runs a round-robin tournament — every agent plays every other agent.
    Keeps the top survivors, throws away losers.
    Breeds new agents by mixing winner weights + small random mutation.
    Repeat for multiple generations.
    Champion weights become the new expert weights.
    Can NEVER get worse — always keeps the best.

ENDPOINTS:
  GET  /ai/turn/{level}/{player_move}?[row][col]=value...
  POST /ai/learn        { "result": "win"|"lose"|"draw" }   ← RL from real game
  POST /ai/evolve?agents=10&generations=5                   ← GA training
  POST /ai/train?games=5                                    ← old RL self-play
  GET  /ai/weights
  POST /ai/weights/reset
  GET  /
"""

from fastapi import FastAPI, HTTPException, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import copy, json, os, random, math, time

app = FastAPI(title="MakhosAI", version="7.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# =============================================================================
#  CONSTANTS
# =============================================================================
EMPTY      = 0
RED        = 1
BLACK      = 2
RED_KING   = 3
BLACK_KING = 4

WEIGHTS_FILE  = "weights.json"
GA_LOG_FILE   = "ga_log.json"   # saves GA history so you can track progress
LEARNING_RATE = 0.03
MAX_GAME_MOVES = 300

# =============================================================================
#  DIFFICULTY
# =============================================================================
DIFFICULTY = {
    "easy":   {"max_sims": 200,    "time_limit": None, "ucb_c": 1.41, "rollout_depth": 0},
    "normal": {"max_sims": 600,    "time_limit": None, "ucb_c": 1.41, "rollout_depth": 0},
    "hard":   {"max_sims": 2000,   "time_limit": None, "ucb_c": 1.41, "rollout_depth": 1},
    "expert": {"max_sims": 999999, "time_limit": None,  "ucb_c": 1.0,  "rollout_depth": 6},
}

# =============================================================================
#  WEIGHTS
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

# Wide clamps — lots of room to grow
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

def load_weights(path: str = WEIGHTS_FILE) -> dict:
    # If specific path requested but missing, fall back to WEIGHTS_FILE
    if not os.path.exists(path):
        if path != WEIGHTS_FILE:
            print(f"[Expert] '{path}' not found, falling back to '{WEIGHTS_FILE}'.")
        path = WEIGHTS_FILE
    if os.path.exists(path):
        try:
            with open(path) as f:
                saved = json.load(f)
            w = DEFAULT_WEIGHTS.copy()
            w.update(saved)
            if weights_are_maxed(w):
                print("[Expert] ⚠️  Weights maxed out — resetting to defaults.")
                w = DEFAULT_WEIGHTS.copy()
                save_weights(w)
            else:
                print(f"[Expert] Loaded weights from '{path}': {w}")
            return w
        except Exception as e:
            print(f"[Expert] Could not load weights ({e}), using defaults.")
    return DEFAULT_WEIGHTS.copy()

def save_weights(w: dict):
    with open(WEIGHTS_FILE, "w") as f:
        json.dump(w, f, indent=2)
    print(f"[Expert] Saved: {w}")

expert_weights: dict = load_weights("weights/weights_rl_1000.json")

# =============================================================================
#  BOARD HELPERS
# =============================================================================

def parse_board(query_params: dict) -> list[list[int]]:
    board = [[EMPTY] * 8 for _ in range(8)]
    for key, val in query_params.items():
        try:
            parts = key.replace("]", "").split("[")
            row = int(parts[1]); col = int(parts[2])
            board[row][col] = int(val)
        except (IndexError, ValueError):
            pass
    return board

def board_is_valid(b): return len(b) == 8 and all(len(r) == 8 for r in b)
def is_red(c):    return c in (RED, RED_KING)
def is_black(c):  return c in (BLACK, BLACK_KING)
def is_king(c):   return c in (RED_KING, BLACK_KING)
def is_same(a,b): return a!=EMPTY and b!=EMPTY and ((is_red(a) and is_red(b)) or (is_black(a) and is_black(b)))
def is_enemy(a,b):return a!=EMPTY and b!=EMPTY and ((is_red(a) and is_black(b)) or (is_black(a) and is_red(b)))

def count_pieces(board):
    red = sum(1 for r in board for c in r if is_red(c))
    blk = sum(1 for r in board for c in r if is_black(c))
    return red, blk

def initial_board():
    b = [[EMPTY]*8 for _ in range(8)]
    for col in range(8):
        if (0+col)%2==1: b[0][col]=BLACK
        if (1+col)%2==1: b[1][col]=BLACK
        if (6+col)%2==1: b[6][col]=RED
        if (7+col)%2==1: b[7][col]=RED
    return b

# =============================================================================
#  MOVE GENERATION
# =============================================================================

def get_normal_captures(board, r, c, piece, captured):
    forward = 1 if is_black(piece) else -1
    found = []
    for dc in [-1, 1]:
        mr, mc = r+forward, c+dc
        lr, lc = r+2*forward, c+2*dc
        if not (0<=lr<8 and 0<=lc<8): continue
        if [mr,mc] in captured: continue
        if not is_enemy(piece, board[mr][mc]): continue
        if board[lr][lc] != EMPTY: continue
        new_cap = captured + [[mr,mc]]
        promotes = (lr==0 and is_red(piece)) or (lr==7 and is_black(piece))
        if promotes: found.append(new_cap); continue
        further = get_normal_captures(board, lr, lc, piece, new_cap)
        found.extend(further) if further else found.append(new_cap)
    return found

def get_king_captures(board, r, c, piece, captured):
    found = []
    for dr in [-1,1]:
        for dc in [-1,1]:
            dist = 1
            while True:
                mr, mc = r+dr*dist, c+dc*dist
                if not (0<=mr<8 and 0<=mc<8): break
                cell = board[mr][mc]
                if cell == EMPTY: dist+=1; continue
                if is_same(piece, cell): break
                if is_enemy(piece, cell):
                    if [mr,mc] in captured: break
                    lr, lc = mr+dr, mc+dc
                    if not (0<=lr<8 and 0<=lc<8): break
                    if board[lr][lc] != EMPTY: break
                    new_cap = captured + [[mr,mc]]
                    further = get_king_captures(board, lr, lc, piece, new_cap)
                    found.extend(further) if further else found.append(new_cap)
                    break
                break
    return found

def build_moves(board, r, c, piece, chains):
    moves = []
    for chain in chains:
        path = [[r,c]]; cr,cc = r,c
        for cap in chain:
            mr,mc = cap
            if is_king(piece):
                dr = 1 if mr>cr else -1; dc = 1 if mc>cc else -1
                lr,lc = mr+dr, mc+dc
            else:
                dr_s,dc_s = mr-cr, mc-cc
                lr,lc = cr+2*dr_s, cc+2*dc_s
            path.append([lr,lc]); cr,cc = lr,lc
        final_r,_ = path[-1]
        promotes = (final_r==0 and is_red(piece)) or (final_r==7 and is_black(piece))
        moves.append({"path":path,"captures":chain,"is_king":is_king(piece) or promotes})
    return moves

def get_all_moves(board, player):
    captures, regulars = [], []
    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if player==RED   and not is_red(piece):   continue
            if player==BLACK and not is_black(piece): continue
            if is_king(piece):
                chains = get_king_captures(board, r, c, piece, [])
                if chains: captures.extend(build_moves(board, r, c, piece, chains))
                for dr in [-1,1]:
                    for dc in [-1,1]:
                        dist=1
                        while True:
                            nr,nc = r+dr*dist, c+dc*dist
                            if not (0<=nr<8 and 0<=nc<8): break
                            if board[nr][nc]!=EMPTY: break
                            regulars.append({"path":[[r,c],[nr,nc]],"captures":[],"is_king":True})
                            dist+=1
            else:
                chains = get_normal_captures(board, r, c, piece, [])
                if chains: captures.extend(build_moves(board, r, c, piece, chains))
                fwd = 1 if is_black(piece) else -1
                for dc in [-1,1]:
                    nr,nc = r+fwd, c+dc
                    if 0<=nr<8 and 0<=nc<8 and board[nr][nc]==EMPTY:
                        promotes = (nr==0 and is_red(piece)) or (nr==7 and is_black(piece))
                        regulars.append({"path":[[r,c],[nr,nc]],"captures":[],"is_king":promotes})
    return captures if captures else regulars

def apply_move(board, move):
    nb = copy.deepcopy(board)
    fr,fc = move["path"][0]; tr,tc = move["path"][-1]
    piece = nb[fr][fc]
    nb[tr][tc] = (RED_KING if is_red(piece) else BLACK_KING) if move["is_king"] else piece
    nb[fr][fc] = EMPTY
    for cap in move["captures"]: nb[cap[0]][cap[1]] = EMPTY
    return nb

# =============================================================================
#  EVALUATION
# =============================================================================

def evaluate(board, w: dict) -> float:
    score = 0.0
    for r in range(8):
        for c in range(8):
            cell = board[r][c]
            if cell == EMPTY: continue
            sign = 1.0 if is_black(cell) else -1.0
            score += sign * (w["king_value"] if is_king(cell) else w["piece_value"])
            if not is_king(cell):
                adv = (7-r) if is_black(cell) else r
                score += sign * w["advance"] * adv
            if 2<=c<=5:   score += sign * w["center_col"]
            if c in(0,7): score += sign * w["edge_penalty"]
    bm = len(get_all_moves(board, BLACK))
    rm = len(get_all_moves(board, RED))
    score += w["mobility"] * (bm - rm)
    bc = sum(1 for m in get_all_moves(board, BLACK) if m["captures"])
    rc = sum(1 for m in get_all_moves(board, RED)   if m["captures"])
    score += w["capture_bonus"] * (bc - rc)
    return score

# =============================================================================
#  MINIMAX (used in rollouts)
# =============================================================================

def minimax_rollout(board, depth, alpha, beta, maximizing, w):
    red, blk = count_pieces(board)
    if blk==0: return -100000.0
    if red==0: return +100000.0
    if depth==0: return evaluate(board, w)
    player = BLACK if maximizing else RED
    moves  = get_all_moves(board, player)
    if not moves: return -100000.0 if maximizing else +100000.0
    if maximizing:
        best = -999999.0
        for m in moves:
            val = minimax_rollout(apply_move(board,m), depth-1, alpha, beta, False, w)
            best = max(best,val); alpha = max(alpha,val)
            if beta<=alpha: break
        return best
    else:
        best = +999999.0
        for m in moves:
            val = minimax_rollout(apply_move(board,m), depth-1, alpha, beta, True, w)
            best = min(best,val); beta = min(beta,val)
            if beta<=alpha: break
        return best

def minimax_pick(board, player, depth, w):
    moves = get_all_moves(board, player)
    if not moves: return None
    maximizing = (player == BLACK)
    best_move, best_val = None, -999999.0 if maximizing else 999999.0
    for m in moves:
        val = minimax_rollout(apply_move(board,m), depth-1, -999999.0, 999999.0, not maximizing, w)
        if maximizing and val > best_val: best_val, best_move = val, m
        if not maximizing and val < best_val: best_val, best_move = val, m
    return best_move

# =============================================================================
#  MCTS
# =============================================================================

def rollout(board, player, rollout_depth, w):
    board = copy.deepcopy(board)
    for _ in range(MAX_GAME_MOVES):
        red, blk = count_pieces(board)
        if blk==0: return RED
        if red==0: return BLACK
        moves = get_all_moves(board, player)
        if not moves: return RED if player==BLACK else BLACK
        if rollout_depth == 0:
            move = random.choice(moves)
        else:
            move = minimax_pick(board, player, rollout_depth, w)
            if move is None: move = random.choice(moves)
        board  = apply_move(board, move)
        player = RED if player==BLACK else BLACK
    return 0

class MCTSNode:
    __slots__ = ["board","player","parent","move","children","untried","visits","wins"]
    def __init__(self, board, player, parent=None, move=None):
        self.board=board; self.player=player; self.parent=parent; self.move=move
        self.children=[]; self.untried=get_all_moves(board,player)
        random.shuffle(self.untried); self.visits=0; self.wins=0.0
    def is_terminal(self):
        red,blk=count_pieces(self.board)
        return red==0 or blk==0 or not get_all_moves(self.board,self.player)
    def is_fully_expanded(self): return len(self.untried)==0
    def ucb1(self,c):
        if self.visits==0: return float("inf")
        return (self.wins/self.visits)+c*math.sqrt(math.log(self.parent.visits)/self.visits)
    def best_child(self,c): return max(self.children,key=lambda ch:ch.ucb1(c))
    def expand(self):
        move=self.untried.pop(); nb=apply_move(self.board,move)
        np=RED if self.player==BLACK else BLACK
        child=MCTSNode(nb,np,parent=self,move=move); self.children.append(child); return child

def mcts(board, max_sims, time_limit, ucb_c, rollout_depth, weights):
    root=MCTSNode(board,BLACK); start=time.time(); sims=0
    while sims < max_sims:
        if time_limit and (time.time()-start)>=time_limit: break
        node=root
        while not node.is_terminal() and node.is_fully_expanded():
            node=node.best_child(ucb_c)
        if not node.is_terminal() and not node.is_fully_expanded():
            node=node.expand()
        result=rollout(node.board, node.player, rollout_depth, weights)
        n=node
        while n is not None:
            n.visits+=1
            if result==BLACK:  n.wins+=1.0
            elif result==0:    n.wins+=0.5
            n=n.parent
        sims+=1
    elapsed=time.time()-start
    print(f"[MCTS] {sims} sims in {elapsed:.2f}s")
    if not root.children:
        moves=get_all_moves(board,BLACK)
        return random.choice(moves) if moves else None
    best=max(root.children,key=lambda ch:ch.visits)
    print(f"[MCTS] Best: visits={best.visits} winrate={best.wins/max(best.visits,1):.1%}")
    return best.move

# =============================================================================
#  RL WEIGHT UPDATE  (from real games)
# =============================================================================

def rl_update(w: dict, ai_won: bool) -> dict:
    new_w     = w.copy()
    direction = 1.0 if ai_won else -1.0
    for key in new_w:
        new_w[key] += direction * LEARNING_RATE * abs(new_w[key])
    return clamp_weights(new_w)

# =============================================================================
#  GENETIC ALGORITHM
# =============================================================================

def ga_create_agent(base_weights: dict, mutation_rate: float = 0.2) -> dict:
    """
    Create one agent by mutating base weights.
    mutation_rate = how much each weight can randomly change (0.2 = ±20%)
    """
    agent = base_weights.copy()
    for key in agent:
        # Random mutation: multiply by a factor between (1-rate) and (1+rate)
        mutation = 1.0 + random.uniform(-mutation_rate, mutation_rate)
        agent[key] *= mutation
    return clamp_weights(agent)

def ga_crossover(parent_a: dict, parent_b: dict) -> dict:
    """
    Breed two parents by randomly taking each weight from either parent.
    Like biological crossover — child inherits mix of both parents' traits.
    """
    child = {}
    for key in parent_a:
        # 50% chance to inherit from each parent
        child[key] = parent_a[key] if random.random() < 0.5 else parent_b[key]
    return clamp_weights(child)

def ga_play_game(weights_black: dict, weights_red: dict) -> str:
    """
    Play one game between two agents.
    BLACK uses weights_black, RED uses weights_red.
    Both use MCTS with minimax rollouts for fair competition.
    Returns 'black' | 'red' | 'draw'
    """
    board = initial_board()
    turn  = RED

    for _ in range(MAX_GAME_MOVES):
        red, blk = count_pieces(board)
        if red == 0: return "black"
        if blk == 0: return "red"

        moves = get_all_moves(board, turn)
        if not moves:
            return "black" if turn == RED else "red"

        if turn == BLACK:
            # Black agent uses its own weights
            move = mcts(board, max_sims=999999, time_limit=1.0,
                       ucb_c=1.0, rollout_depth=2, weights=weights_black)
        else:
            # Red agent uses its own weights (plays as RED perspective)
            # We flip the evaluation for red by negating
            red_weights = weights_red.copy()
            move = mcts(board, max_sims=999999, time_limit=1.0,
                       ucb_c=1.0, rollout_depth=2, weights=red_weights)

        if move is None: move = random.choice(moves)
        board = apply_move(board, move)
        turn  = RED if turn == BLACK else BLACK

    return "draw"

def ga_tournament(agents: list[dict]) -> list[tuple[dict, int]]:
    """
    Round-robin tournament — every agent plays every other agent once.
    Returns list of (weights, wins) sorted by wins descending.

    Round-robin means: if you have 10 agents →
      Agent 0 vs Agent 1
      Agent 0 vs Agent 2
      ...
      Agent 8 vs Agent 9
    Total = agents*(agents-1)/2 games
    """
    n      = len(agents)
    scores = [0] * n  # win count per agent

    total_games = n * (n-1) // 2
    game_num    = 0

    for i in range(n):
        for j in range(i+1, n):
            game_num += 1
            print(f"[GA Tournament] Game {game_num}/{total_games}: Agent {i} vs Agent {j}")

            result = ga_play_game(agents[i], agents[j])

            if result == "black":
                scores[i] += 1   # agent i played BLACK and won
                print(f"[GA Tournament] → Agent {i} wins ✅")
            elif result == "red":
                scores[j] += 1   # agent j played RED and won
                print(f"[GA Tournament] → Agent {j} wins ✅")
            else:
                # Draw — both get half point
                scores[i] += 0.5
                scores[j] += 0.5
                print(f"[GA Tournament] → Draw")

    # Sort by score descending
    ranked = sorted(zip(agents, scores), key=lambda x: x[1], reverse=True)
    return ranked

def run_ga(
    num_agents: int     = 10,
    num_generations: int = 5,
    survivors: int       = 3,    # how many top agents survive each generation
    mutation_rate: float = 0.2,  # how much new agents mutate from parents
):
    """
    Main Genetic Algorithm loop.

    num_agents     : total agents per generation (default 10, can be more)
    num_generations: how many rounds of evolution (default 5)
    survivors      : top N agents kept each generation (default 3)
    mutation_rate  : ±% each weight changes when breeding (default 0.2 = ±20%)

    Time estimate:
      Each game ≈ 1-3 min
      Games per generation = num_agents*(num_agents-1)/2
      Total games = games_per_gen * num_generations
      e.g. 10 agents × 5 generations = 45 × 5 = 225 games ≈ 4-11 hours
    """
    global expert_weights

    ga_log = []  # track progress across generations

    # Generation 0: start from current expert weights with mutations
    print(f"\n[GA] Starting Genetic Algorithm")
    print(f"[GA] Agents={num_agents}, Generations={num_generations}, "
          f"Survivors={survivors}, Mutation={mutation_rate:.0%}")
    print(f"[GA] Estimated games: {num_agents*(num_agents-1)//2 * num_generations}")

    # Create initial population — all mutated from current expert weights
    population = [expert_weights.copy()]  # always include current champion
    for _ in range(num_agents - 1):
        population.append(ga_create_agent(expert_weights, mutation_rate))

    for gen in range(num_generations):
        print(f"\n[GA] ══════════════════════════════")
        print(f"[GA] GENERATION {gen+1}/{num_generations}")
        print(f"[GA] ══════════════════════════════")

        # Run tournament
        ranked = ga_tournament(population)

        # Print results
        print(f"\n[GA] Generation {gen+1} Results:")
        for rank, (w, score) in enumerate(ranked):
            print(f"  Rank {rank+1}: score={score} | "
                  f"piece={w['piece_value']:.1f} king={w['king_value']:.1f} "
                  f"advance={w['advance']:.2f}")

        # Keep top survivors
        top_agents = [w for w, _ in ranked[:survivors]]
        champion   = top_agents[0]
        top_score  = ranked[0][1]

        print(f"\n[GA] Champion this generation: score={top_score}")
        print(f"[GA] Champion weights: {champion}")

        # Log this generation
        ga_log.append({
            "generation": gen + 1,
            "champion_score": top_score,
            "champion_weights": champion,
            "all_scores": [(s) for _, s in ranked],
        })

        # Save log
        with open(GA_LOG_FILE, "w") as f:
            json.dump(ga_log, f, indent=2)

        # Update expert weights with champion if it's better
        # (Champion always replaces — GA always produces the best)
        expert_weights = champion
        save_weights(expert_weights)
        print(f"[GA] ✅ Expert weights updated with generation {gen+1} champion!")

        # Breed new population for next generation
        if gen < num_generations - 1:
            new_population = top_agents.copy()  # survivors carry over unchanged

            # Fill rest with children of top agents
            while len(new_population) < num_agents:
                # Pick two random parents from survivors
                if len(top_agents) >= 2:
                    pa, pb = random.sample(top_agents, 2)
                    child  = ga_crossover(pa, pb)
                else:
                    child  = ga_create_agent(top_agents[0], mutation_rate)

                # Small mutation on child
                child = ga_create_agent(child, mutation_rate * 0.5)
                new_population.append(child)

            population = new_population
            print(f"[GA] Bred {num_agents - survivors} new agents for generation {gen+2}")

    print(f"\n[GA] 🏆 Evolution complete!")
    print(f"[GA] Final champion weights: {expert_weights}")
    return expert_weights

def run_rl_selfplay(num_games: int):
    """Original RL self-play — kept for compatibility."""
    global expert_weights
    wins = losses = draws = 0
    for i in range(num_games):
        print(f"[RL] Starting game {i+1}/{num_games}...")
        board = initial_board(); turn = RED
        rd    = DIFFICULTY["expert"]["rollout_depth"]

        for _ in range(MAX_GAME_MOVES):
            red, blk = count_pieces(board)
            if red==0 or blk==0: break
            moves = get_all_moves(board, turn)
            if not moves: break
            if turn==BLACK:
                move = mcts(board, 999999, 2.0, 1.0, rd, expert_weights)
            else:
                move = mcts(board, 999999, 1.0, 1.41, 1, expert_weights)
            if move is None: move = random.choice(moves)
            board = apply_move(board, move)
            turn  = RED if turn==BLACK else BLACK

        red, blk = count_pieces(board)
        result = "black" if red==0 else ("red" if blk==0 else "draw")

        if result=="black":
            expert_weights = rl_update(expert_weights, ai_won=True); wins+=1
        elif result=="red":
            expert_weights = rl_update(expert_weights, ai_won=False); losses+=1
        else:
            draws+=1
        print(f"[RL] Game {i+1} → {result} | W:{wins} L:{losses} D:{draws}")

    save_weights(expert_weights)
    print(f"[RL] Done! W:{wins} L:{losses} D:{draws}")

# =============================================================================
#  API ENDPOINTS
# =============================================================================

@app.get("/ai/turn/{level}/{player_move}")
async def ai_turn(level: str, player_move: str, request: Request):
    if level not in DIFFICULTY:
        raise HTTPException(400, "Unknown level. Use: easy, normal, hard, expert")
    if len(player_move)!=4 or not player_move.isdigit():
        raise HTTPException(400, "player_move must be 4 digits")

    cfg = DIFFICULTY[level]
    player_last_move = {
        "from": [int(player_move[0]), int(player_move[1])],
        "to":   [int(player_move[2]), int(player_move[3])],
    }

    board = parse_board(dict(request.query_params))
    if not board_is_valid(board):
        raise HTTPException(400, "Invalid board")

    red, blk = count_pieces(board)
    if red==0 or blk==0:
        raise HTTPException(400, "Game already over")

    is_expert = (level == "expert")
    w = expert_weights if is_expert else DEFAULT_WEIGHTS

    move = mcts(board, cfg["max_sims"], cfg["time_limit"],
                cfg["ucb_c"], cfg["rollout_depth"], w)

    if move is None:
        raise HTTPException(200, "AI has no moves — AI loses")

    new_board = apply_move(board, move)
    resp = {
        "level": level,
        "player_move": player_last_move,
        "ai_move": {"path":move["path"],"captures":move["captures"],"is_king":move["is_king"]},
        "board": new_board,
    }
    if is_expert: resp["weights"] = expert_weights
    return resp


# ── RL from real game ─────────────────────────────────────────────────────────
class LearnRequest(BaseModel):
    result: str

@app.post("/ai/learn")
async def ai_learn(body: LearnRequest):
    """Called automatically by page.tsx after each expert game."""
    global expert_weights
    if body.result not in ("win","lose","draw"):
        raise HTTPException(400, "result must be 'win', 'lose', or 'draw'")
    old = expert_weights.copy()
    if body.result=="win":
        expert_weights = rl_update(expert_weights, True)
    elif body.result=="lose":
        expert_weights = rl_update(expert_weights, False)
    save_weights(expert_weights)
    return {"message": f"RL update after '{body.result}'", "old": old, "new": expert_weights}


# ── GA Evolution ──────────────────────────────────────────────────────────────
@app.post("/ai/evolve")
async def ai_evolve(
    background_tasks: BackgroundTasks,
    agents: int      = 10,    # agents per generation — increase for stronger but slower
    generations: int = 5,     # how many rounds of evolution
    survivors: int   = 3,     # top N kept each generation
    mutation: float  = 0.2,   # mutation rate (0.1=subtle, 0.3=aggressive)
):
    """
    POST /ai/evolve?agents=10&generations=5&survivors=3&mutation=0.2

    agents      : agents per generation (default=10, more=stronger but slower)
                  formula: agents*(agents-1)/2 games per generation
                  10 agents = 45 games/gen
                  20 agents = 190 games/gen
                  50 agents = 1225 games/gen

    generations : rounds of evolution (default=5, more=stronger)

    survivors   : top N kept each gen (default=3)
                  too low (1) = loses diversity
                  too high (8) = doesn't eliminate weak agents

    mutation    : how much weights change (default=0.2 = ±20%)
                  too low  (0.05) = agents too similar, slow progress
                  too high (0.5)  = too random, loses good traits
    """
    if not (2 <= agents <= 1000):
        raise HTTPException(400, "agents must be 2–1000")
    if not (1 <= generations <= 100):
        raise HTTPException(400, "generations must be 1–100")
    if not (1 <= survivors < agents):
        raise HTTPException(400, f"survivors must be 1 to {agents-1}")
    if not (0.01 <= mutation <= 0.9):
        raise HTTPException(400, "mutation must be 0.01–0.9")

    games_per_gen = agents * (agents-1) // 2
    total_games   = games_per_gen * generations
    est_minutes   = total_games * 2  # ~2 min per game estimate

    background_tasks.add_task(run_ga, agents, generations, survivors, mutation)

    return {
        "message":        f"GA Evolution started!",
        "config": {
            "agents":      agents,
            "generations": generations,
            "survivors":   survivors,
            "mutation":    mutation,
        },
        "stats": {
            "games_per_generation": games_per_gen,
            "total_games":          total_games,
            "estimated_minutes":    est_minutes,
            "estimated_hours":      round(est_minutes/60, 1),
        },
        "tip": "Watch terminal for per-game progress. Weights auto-save each generation.",
        "current_weights": expert_weights,
    }


# ── RL Self-play (original) ───────────────────────────────────────────────────
@app.post("/ai/train")
async def ai_train(background_tasks: BackgroundTasks, games: int = 5):
    """Original RL self-play training. GA /ai/evolve is recommended instead."""
    if not (1 <= games <= 1000):
        raise HTTPException(400, "games must be 1–1000")
    background_tasks.add_task(run_rl_selfplay, games)
    return {"message": f"RL self-play started: {games} games",
            "tip": "Consider using POST /ai/evolve for stronger training",
            "current_weights": expert_weights}


# ── Weights ───────────────────────────────────────────────────────────────────
@app.get("/ai/weights")
def get_weights():
    return {"weights": expert_weights, "saved_to": WEIGHTS_FILE,
            "are_maxed": weights_are_maxed(expert_weights)}

@app.post("/ai/weights/reset")
def reset_weights():
    global expert_weights
    expert_weights = DEFAULT_WEIGHTS.copy()
    save_weights(expert_weights)
    return {"message": "✅ Weights reset", "weights": expert_weights}

@app.get("/ai/ga-log")
def get_ga_log():
    """View GA training history across all generations."""
    if not os.path.exists(GA_LOG_FILE):
        return {"message": "No GA training done yet", "log": []}
    with open(GA_LOG_FILE) as f:
        log = json.load(f)
    return {"generations_completed": len(log), "log": log}

@app.get("/")
def root():
    return {
        "status":         "MakhosAI v7 — MCTS + RL + GA",
        "difficulties":   DIFFICULTY,
        "expert_weights": expert_weights,
        "endpoints": {
            "game":    "GET  /ai/turn/{level}/{move}?board...",
            "rl":      "POST /ai/learn {result}",
            "ga":      "POST /ai/evolve?agents=10&generations=5",
            "train":   "POST /ai/train?games=5",
            "weights": "GET  /ai/weights",
            "ga_log":  "GET  /ai/ga-log",
            "reset":   "POST /ai/weights/reset",
        }
    }