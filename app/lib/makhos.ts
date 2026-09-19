/**
 * makhos.ts — Shared Makhos (Thai Checkers) game logic
 * =====================================================
 * Used by all level page.tsx files.
 * Put this file at:  app/lib/makhos.ts
 *
 * Piece values (must match MakhosAI.py):
 *   null        = empty
 *   "red"       = normal red piece   (human, bottom, moves UP)
 *   "black"     = normal black piece (AI,    top,    moves DOWN)
 *   "red_king"  = makhos red
 *   "black_king"= makhos black
 */

export type Piece = "red" | "black" | "red_king" | "black_king" | null;
export type Board = Piece[][];

// ─────────────────────────────────────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────────────────────────────────────

export const isRed = (p: Piece) => p === "red" || p === "red_king";
export const isBlack = (p: Piece) => p === "black" || p === "black_king";
export const isKing = (p: Piece) => p === "red_king" || p === "black_king";
export const isEmpty = (p: Piece) => p === null;

export const isEnemy = (a: Piece, b: Piece): boolean => {
  if (!a || !b) return false;
  return (isRed(a) && isBlack(b)) || (isBlack(a) && isRed(b));
};

export const isSameSide = (a: Piece, b: Piece): boolean => {
  if (!a || !b) return false;
  return (isRed(a) && isRed(b)) || (isBlack(a) && isBlack(b));
};

// ─────────────────────────────────────────────────────────────────────────────
//  BOARD CREATION
//  Makhos starting position — 2 zigzag rows of 8 pieces on dark squares.
//  Dark square = (row+col) % 2 === 1
//  Black: rows 0-1 (top)    Red: rows 6-7 (bottom)
// ─────────────────────────────────────────────────────────────────────────────

export const createBoard = (): Board => {
  const board: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let col = 0; col < 8; col++) {
    if ((0 + col) % 2 === 1) board[0][col] = "black";
    if ((1 + col) % 2 === 1) board[1][col] = "black";
    if ((6 + col) % 2 === 1) board[6][col] = "red";
    if ((7 + col) % 2 === 1) board[7][col] = "red";
  }
  return board;
};

// ─────────────────────────────────────────────────────────────────────────────
//  MOVE TYPE
// ─────────────────────────────────────────────────────────────────────────────

export interface Move {
  path: [number, number][]; // [from, ...landings]
  captures: [number, number][]; // squares of captured pieces
  isKing: boolean; // does this move end with a promotion?
}

// ─────────────────────────────────────────────────────────────────────────────
//  CAPTURE CHAINS — NORMAL PIECE  (forward only)
// ─────────────────────────────────────────────────────────────────────────────

function getNormalCaptureChains(
  board: Board,
  r: number,
  c: number,
  piece: Piece,
  capturedSoFar: [number, number][],
): [number, number][][] {
  const forward = isBlack(piece) ? 1 : -1;
  const found: [number, number][][] = [];

  for (const dc of [-1, 1]) {
    const mr = r + forward,
      mc = c + dc; // enemy square
    const lr = r + 2 * forward,
      lc = c + 2 * dc; // landing

    if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
    if (capturedSoFar.some(([cr, cc]) => cr === mr && cc === mc)) continue;
    if (!isEnemy(piece, board[mr][mc])) continue;
    if (board[lr][lc] !== null) continue;

    const newCaptured: [number, number][] = [...capturedSoFar, [mr, mc]];

    // If promotes on landing — stop chain
    const promotes = (lr === 0 && isRed(piece)) || (lr === 7 && isBlack(piece));
    if (promotes) {
      found.push(newCaptured);
      continue;
    }

    const further = getNormalCaptureChains(board, lr, lc, piece, newCaptured);
    if (further.length > 0) found.push(...further);
    else found.push(newCaptured);
  }
  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
//  CAPTURE CHAINS — MAKHOS (king)  (any diagonal direction)
// ─────────────────────────────────────────────────────────────────────────────

function getKingCaptureChains(
  board: Board,
  r: number,
  c: number,
  piece: Piece,
  capturedSoFar: [number, number][],
): [number, number][][] {
  const found: [number, number][][] = [];

  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      let dist = 1;
      while (true) {
        const mr = r + dr * dist,
          mc = c + dc * dist;
        if (mr < 0 || mr > 7 || mc < 0 || mc > 7) break;

        const cell = board[mr][mc];
        if (cell === null) {
          dist++;
          continue;
        }
        if (isSameSide(piece, cell)) break;

        if (isEnemy(piece, cell)) {
          if (capturedSoFar.some(([cr, cc]) => cr === mr && cc === mc)) break;

          // Landing = 1 square past enemy
          const lr = mr + dr,
            lc = mc + dc;
          if (lr < 0 || lr > 7 || lc < 0 || lc > 7) break;
          if (board[lr][lc] !== null) break;

          const newCaptured: [number, number][] = [...capturedSoFar, [mr, mc]];
          const further = getKingCaptureChains(
            board,
            lr,
            lc,
            piece,
            newCaptured,
          );
          if (further.length > 0) found.push(...further);
          else found.push(newCaptured);
          break; // can't slide past captured piece
        }
        break;
      }
    }
  }
  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
//  BUILD MOVE OBJECTS FROM CAPTURE CHAINS
// ─────────────────────────────────────────────────────────────────────────────

function buildMovesFromChains(
  board: Board,
  r: number,
  c: number,
  piece: Piece,
  chains: [number, number][][],
): Move[] {
  return chains.map((chain) => {
    const path: [number, number][] = [[r, c]];
    let cr = r,
      cc = c;

    for (const [mr, mc] of chain) {
      if (isKing(piece)) {
        const dr = mr > cr ? 1 : -1;
        const dc = mc > cc ? 1 : -1;
        path.push([mr + dr, mc + dc]);
        cr = mr + dr;
        cc = mc + dc;
      } else {
        const dr = mr - cr,
          dc = mc - cc;
        path.push([cr + 2 * dr, cc + 2 * dc]);
        cr = cr + 2 * dr;
        cc = cc + 2 * dc;
      }
    }

    const [finalR] = path[path.length - 1];
    const promotes =
      (finalR === 0 && isRed(piece)) || (finalR === 7 && isBlack(piece));

    return { path, captures: chain, isKing: isKing(piece) || promotes };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  GET ALL LEGAL MOVES FOR A PLAYER
//  If any capture exists → only capture moves returned (mandatory capture rule)
// ─────────────────────────────────────────────────────────────────────────────

export function getAllMoves(board: Board, player: "red" | "black"): Move[] {
  const captureMoves: Move[] = [];
  const regularMoves: Move[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (player === "red" && !isRed(piece)) continue;
      if (player === "black" && !isBlack(piece)) continue;

      if (isKing(piece)) {
        // Makhos captures
        const chains = getKingCaptureChains(board, r, c, piece, []);
        if (chains.length > 0) {
          captureMoves.push(
            ...buildMovesFromChains(board, r, c, piece, chains),
          );
        }
        // Makhos regular moves (slide any distance)
        for (const dr of [-1, 1]) {
          for (const dc of [-1, 1]) {
            let dist = 1;
            while (true) {
              const nr = r + dr * dist,
                nc = c + dc * dist;
              if (nr < 0 || nr > 7 || nc < 0 || nc > 7) break;
              if (board[nr][nc] !== null) break;
              regularMoves.push({
                path: [
                  [r, c],
                  [nr, nc],
                ],
                captures: [],
                isKing: true,
              });
              dist++;
            }
          }
        }
      } else {
        // Normal captures (forward only)
        const chains = getNormalCaptureChains(board, r, c, piece, []);
        if (chains.length > 0) {
          captureMoves.push(
            ...buildMovesFromChains(board, r, c, piece, chains),
          );
        }
        // Normal regular moves (1 square forward)
        const forward = isBlack(piece) ? 1 : -1;
        for (const dc of [-1, 1]) {
          const nr = r + forward,
            nc = c + dc;
          if (
            nr >= 0 &&
            nr < 8 &&
            nc >= 0 &&
            nc < 8 &&
            board[nr][nc] === null
          ) {
            const promotes =
              (nr === 0 && isRed(piece)) || (nr === 7 && isBlack(piece));
            regularMoves.push({
              path: [
                [r, c],
                [nr, nc],
              ],
              captures: [],
              isKing: promotes,
            });
          }
        }
      }
    }
  }

  return captureMoves.length > 0 ? captureMoves : regularMoves;
}

// ─────────────────────────────────────────────────────────────────────────────
//  APPLY MOVE TO BOARD  (returns new board, does not mutate)
// ─────────────────────────────────────────────────────────────────────────────

export function applyMove(board: Board, move: Move): Board {
  const nb: Board = board.map((row) => [...row]);
  const [fr, fc] = move.path[0];
  const [tr, tc] = move.path[move.path.length - 1];
  const piece = nb[fr][fc];

  nb[tr][tc] = move.isKing ? (isRed(piece) ? "red_king" : "black_king") : piece;
  nb[fr][fc] = null;

  for (const [cr, cc] of move.captures) {
    nb[cr][cc] = null;
  }
  return nb;
}

// ─────────────────────────────────────────────────────────────────────────────
//  COUNT PIECES
// ─────────────────────────────────────────────────────────────────────────────

export function countPieces(board: Board): { red: number; black: number } {
  let red = 0,
    black = 0;
  board.forEach((row) =>
    row.forEach((cell) => {
      if (isRed(cell)) red++;
      else if (isBlack(cell)) black++;
    }),
  );
  return { red, black };
}

// ─────────────────────────────────────────────────────────────────────────────
//  BOARD ↔ API CONVERSION
//  API uses numbers: 0=empty 1=red 2=black 3=red_king 4=black_king
// ─────────────────────────────────────────────────────────────────────────────

export function boardToQuery(board: Board): string {
  return board
    .flatMap((row, r) =>
      row.map((cell, c) => {
        const val =
          cell === "red"
            ? 1
            : cell === "black"
              ? 2
              : cell === "red_king"
                ? 3
                : cell === "black_king"
                  ? 4
                  : 0;
        return `[${r}][${c}]=${val}`;
      }),
    )
    .join("&");
}

export function numberBoardToBoard(
  nb: number[][] | undefined,
  fallback: Board,
): Board {
  if (!nb || !Array.isArray(nb)) {
    console.error("[Makhos] Invalid board from API:", nb);
    return fallback;
  }
  return nb.map((row) =>
    row.map((cell) =>
      cell === 1
        ? "red"
        : cell === 2
          ? "black"
          : cell === 3
            ? "red_king"
            : cell === 4
              ? "black_king"
              : null,
    ),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  BOARD MIRROR — ใช้ตอนผู้เล่นเลือกเล่นหมากดำ (AI ต้องเล่นแดง)
//  AI service ประเมินกระดานจากมุมของ "ดำ" เสมอ (v8 ไม่มีทางสั่งให้เล่นแดงได้เลย)
//  ก่อนส่งกระดานให้ AI จึงพลิกแถว + สลับสี เพื่อให้ AI มองว่าตัวเองเป็นดำเหมือนเดิม
//  แล้วพลิกกลับตอนรับผลลัพธ์ เป็นทรานส์ฟอร์มเดียวกับ makhos_engine.mirror_board()
//  ฝั่ง Python และเป็น involution (พลิกสองครั้งได้ของเดิม) จึงใช้ฟังก์ชันเดียว
//  ได้ทั้งขาไปและขากลับ
// ─────────────────────────────────────────────────────────────────────────────

const SWAP_COLOR: Record<string, Piece> = {
  red: "black",
  black: "red",
  red_king: "black_king",
  black_king: "red_king",
};

export const swapColor = (p: Piece): Piece => (p ? SWAP_COLOR[p] : null);

export function mirrorBoard(board: Board): Board {
  return Array.from({ length: 8 }, (_, r) => board[7 - r].map(swapColor));
}

export const mirrorCoord = ([r, c]: [number, number]): [number, number] => [
  7 - r,
  c,
];
