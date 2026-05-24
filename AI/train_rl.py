import copy, json, os, random, math, time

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
    "expert": {"max_sims": 999999, "time_limit": 5.0,  "ucb_c": 1.0,  "rollout_depth": 2},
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

def run_rl_selfplay(num_games: int):
    """Original RL self-play — kept for compatibility."""
    global expert_weights
    wins = losses = draws = 0
    for i in range(num_games):
        print(f"[RL] Starting game {i+1}/{num_games}...")
        board = initial_board(); turn = RED
        rd    = DIFFICULTY["hard"]["rollout_depth"]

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


if __name__ == "__main__":
    run_rl_selfplay(1000)