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
