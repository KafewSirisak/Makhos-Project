/**
 * notation.ts — เลขช่อง 1–32 (แบบเดียวกับภาพโจทย์) ↔ พิกัดกระดานของ makhos.ts
 * ===========================================================================
 * ช่องมืด = (row+col)%2===1 นับจากบนซ้าย แถวละ 4 ช่อง
 *   row = floor((n-1)/4),  col = 2*((n-1)%4) + (row เป็นเลขคู่ ? 1 : 0)
 * สีส้มในภาพ = "red" (อยู่ล่าง เดินขึ้น) สีขาว = "black" (เดินลง)
 *
 * ไฟล์นี้ไม่ใช้ DOM และ import แบบมีนามสกุล .ts จึงรันได้ทั้งใน Next และ Node
 */
import { applyMove, getAllMoves } from "../makhos.ts";
import type { Board, Move, Piece } from "../makhos.ts";

export type Side = "red" | "black";

/** ตำแหน่งเริ่มของโจทย์ เป็นเลขช่อง 1–32 */
export interface PositionSquares {
  red: number[];
  redKings: number[];
  black: number[];
  blackKings: number[];
}

export function squareToRC(n: number): [number, number] {
  if (!Number.isInteger(n) || n < 1 || n > 32) {
    throw new RangeError(`เลขช่องต้องเป็น 1–32 แต่ได้ ${n}`);
  }
  const row = Math.floor((n - 1) / 4);
  const col = 2 * ((n - 1) % 4) + (row % 2 === 0 ? 1 : 0);
  return [row, col];
}

export function rcToSquare(row: number, col: number): number {
  if ((row + col) % 2 !== 1 || row < 0 || row > 7 || col < 0 || col > 7) {
    throw new RangeError(`(${row},${col}) ไม่ใช่ช่องมืดบนกระดาน`);
  }
  return row * 4 + (row % 2 === 0 ? (col - 1) / 2 : col / 2) + 1;
}

export function boardFromSquares(p: PositionSquares): Board {
  const board: Board = Array.from({ length: 8 }, () => Array<Piece>(8).fill(null));
  const seen = new Set<number>();
  const put = (squares: number[], piece: Piece) => {
    for (const n of squares) {
      if (seen.has(n)) throw new Error(`ช่อง ${n} ถูกวางหมากซ้ำ`);
      seen.add(n);
      const [r, c] = squareToRC(n);
      board[r][c] = piece;
    }
  };
  put(p.red, "red");
  put(p.redKings, "red_king");
  put(p.black, "black");
  put(p.blackKings, "black_king");
  return board;
}

/** "30-25" (เดินธรรมดา) หรือ "21x14x27" (กิน: ช่องต้น x ช่องที่ลงแต่ละจังหวะ) */
export function formatMove(move: Move): string {
  const sep = move.captures.length > 0 ? "x" : "-";
  return move.path.map(([r, c]) => rcToSquare(r, c)).join(sep);
}

export function findMove(moves: Move[], notation: string): Move | undefined {
  return moves.find((m) => formatMove(m) === notation);
}

/** ใช้ตาเดินแบบ notation กับกระดาน (ฝั่งที่เดินต้องมีตานั้นจริงตามกฎ ไม่งั้น throw) */
export function playNotation(board: Board, side: Side, notation: string): Board {
  const legal = getAllMoves(board, side);
  const move = findMove(legal, notation);
  if (!move) {
    throw new Error(
      `${side} เดิน ${notation} ไม่ได้ตามกฎ (เดินได้: ${legal.map(formatMove).join(", ") || "ไม่มี"})`,
    );
  }
  return applyMove(board, move);
}

const KEY_CHAR: Record<NonNullable<Piece>, string> = {
  red: "r",
  red_king: "R",
  black: "b",
  black_king: "B",
};

/**
 * คีย์ตำแหน่งสำหรับตาราง/แคช: 32 ตัวอักษรตามเลขช่อง 1–32 ('.' = ว่าง) + ":" + ฝั่งที่เดิน (r/b)
 * ไม่รวมตัวนับเสมอหรือประวัติซ้ำ (ตั้งใจ ดูแผน)
 */
export function boardKey(board: Board, toMove: Side): string {
  let s = "";
  for (let n = 1; n <= 32; n++) {
    const [r, c] = squareToRC(n);
    const p = board[r][c];
    s += p ? KEY_CHAR[p] : ".";
  }
  return `${s}:${toMove === "red" ? "r" : "b"}`;
}
