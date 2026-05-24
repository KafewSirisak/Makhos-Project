import copy, json, os, random, math, time
from board import *
from minimax import *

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
