/**
 * chain.ts — การไล่กินทีละตัวของผู้เล่น
 *
 * Move จาก getAllMoves มี path = [ช่องเริ่ม, ช่องที่ลงจังหวะที่ 1, 2, ...] (กินจนสุดสายเสมอ)
 * ผู้เล่นคลิกทีละช่อง: chain = [ช่องเริ่ม, ลงตัวที่ 1, ...] จนตรงกับ path ของ move ใดสมบูรณ์จึงเดินจริง
 * ระหว่างทางโชว์ "กระดานตัวอย่าง" (หมากย้ายไปช่องล่าสุด ตัวที่ถูกกินหายไป) แต่ยังไม่แตะสถานะเกม
 *
 * ช่องที่ลงเหมือนกันถึงจังหวะที่ k ย่อมกินหมากชุดเดียวกัน (ระหว่างสองช่องบนเส้นทแยงมีศัตรูได้ตัวเดียว)
 * จึงใช้ captures ของ move ตัวใดก็ได้ที่ตรงกับ prefix มาสร้างกระดานตัวอย่าง
 */
import type { Board, Move } from "../makhos.ts";

export type Sq = [number, number];

const same = (a: Sq, b: Sq) => a[0] === b[0] && a[1] === b[1];

/** move ที่ path ขึ้นต้นด้วย chain (และยาวกว่าหรือเท่ากับ chain) */
export function matchingMoves(moves: Move[], chain: Sq[]): Move[] {
  if (chain.length === 0) return [];
  return moves.filter(
    (m) => m.path.length >= chain.length && chain.every((sq, i) => same(m.path[i] as Sq, sq)),
  );
}

/** ช่องถัดไปที่คลิกได้ ("r,c") */
export function nextSquares(candidates: Move[], chain: Sq[]): Set<string> {
  const out = new Set<string>();
  for (const m of candidates) {
    if (m.path.length > chain.length) {
      const [r, c] = m.path[chain.length];
      out.add(`${r},${c}`);
    }
  }
  return out;
}

/** ถ้า chain ครบสายของ move ใดพอดี คืน move นั้น */
export function completedMove(candidates: Move[], chain: Sq[]): Move | undefined {
  return candidates.find((m) => m.path.length === chain.length);
}

/** กระดานตัวอย่างระหว่างไล่กิน: หมากย้ายไปช่องล่าสุดของ chain, ตัวที่ถูกกินแล้วหายไป */
export function previewBoard(board: Board, chain: Sq[], candidates: Move[]): Board {
  if (chain.length < 2 || candidates.length === 0) return board;
  const steps = chain.length - 1;
  const nb: Board = board.map((row) => [...row]);
  const [or, oc] = chain[0];
  const piece = nb[or][oc];
  nb[or][oc] = null;
  for (const [cr, cc] of candidates[0].captures.slice(0, steps)) nb[cr][cc] = null;
  const [lr, lc] = chain[steps];
  nb[lr][lc] = piece;
  return nb;
}
