/**
 * solver.ts — solver แบบ AND-OR สำหรับ puzzle (ผู้เล่น = red ต้องชนะ, บอท = black ป้องกัน)
 *
 * redWins(b, m): red เป็นฝ่ายเดิน, "บังคับชนะได้ภายใน m ตาของ red หรือไม่"
 *   ทุกคำตอบของ black ต้องแพ้หมด จึงนับว่าบังคับชนะ
 *
 * หมายเหตุ: solver ไม่รวมกฎเสมอ (ตัวนับ/ซ้ำ) เพราะเส้นทางสั้น ≤ ~8 ตา ไม่ชนเพดานเสมอ
 * และตารางบอทไม่ผูกกับประวัติ (ดูแผน) ผลการตัดสินเสมอทำที่ game.ts
 *
 * บอท: เลือกคำตอบที่ทำให้ red ชนะ "ช้าที่สุดหรือชนะไม่ได้" ถ้าเท่ากันใช้วัสดุ (จำนวนหมาก/king)
 * แล้วตัดสินด้วยลำดับตัวอักษรของ notation → ผลเหมือนเดิมทุกครั้ง ไม่สุ่ม
 */
import { applyMove, countPieces, getAllMoves, isBlack, isKing, isRed } from "../makhos.ts";
import type { Board, Move } from "../makhos.ts";
import { boardKey, formatMove } from "./notation.ts";

class SearchBudgetExceeded extends Error {}

/**
 * งบการค้นหาวัดเป็นจำนวน node (ไม่ใช่เวลา) เพื่อให้บอทตอบเหมือนเดิมทุกครั้งในทุกเครื่อง
 * maxNodes ไม่ใส่ = ไม่จำกัด (ใช้ตอน build ตาราง/พิสูจน์ par)
 */
export function createSearch(maxNodes?: number) {
  const memo = new Map<string, boolean>();
  let nodes = 0;

  const redWins = (b: Board, m: number): boolean => {
    if (maxNodes !== undefined && ++nodes > maxNodes) throw new SearchBudgetExceeded();
    const key = `${boardKey(b, "red")}|${m}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;

    let result = false;
    for (const mv of getAllMoves(b, "red")) {
      const nb = applyMove(b, mv);
      const replies = getAllMoves(nb, "black");
      if (countPieces(nb).black === 0 || replies.length === 0) {
        result = true;
        break;
      }
      if (m === 1) continue;
      if (replies.every((r) => redWins(applyMove(nb, r), m - 1))) {
        result = true;
        break;
      }
    }
    memo.set(key, result);
    return result;
  };

  return { redWins };
}

/** จำนวนตาของ red ที่น้อยที่สุดที่บังคับชนะได้ (≤ maxMoves) ไม่มี → null */
export function winDepth(board: Board, maxMoves: number): number | null {
  const { redWins } = createSearch();
  for (let m = 1; m <= maxMoves; m++) if (redWins(board, m)) return m;
  return null;
}

/** ตาเปิดของ red ที่บังคับชนะได้ภายใน m ตา (รวมตานั้นเอง) */
export function winningFirstMoves(board: Board, m: number): Move[] {
  const { redWins } = createSearch();
  return getAllMoves(board, "red").filter((mv) => {
    const nb = applyMove(board, mv);
    const replies = getAllMoves(nb, "black");
    if (countPieces(nb).black === 0 || replies.length === 0) return true;
    return m > 1 && replies.every((r) => redWins(applyMove(nb, r), m - 1));
  });
}

function materialForBlack(b: Board): number {
  let score = 0;
  for (const row of b) {
    for (const p of row) {
      if (!p) continue;
      const v = isKing(p) ? 250 : 100;
      score += isBlack(p) ? v : isRed(p) ? -v : 0;
    }
  }
  return score;
}

export interface BotChoice {
  move: Move;
  /** red บังคับชนะได้เร็วสุดกี่ตาหลังคำตอบนี้ (null = ไม่พบภายใน horizon / หมดเวลา) */
  depth: number | null;
}

export interface BotOptions {
  /** ค้นหาลึกสุดกี่ตาของ red */
  horizon: number;
  /** งบ node ถ้าเกินจะเลือกจากข้อมูลที่พิสูจน์ได้ถึงตอนนั้น (กำหนดตายตัว ไม่ขึ้นกับความเร็วเครื่อง) */
  maxNodes?: number;
}

export function chooseBlackMove(board: Board, opts: BotOptions): BotChoice | null {
  const replies = getAllMoves(board, "black")
    .map((move) => ({ move, name: formatMove(move), after: applyMove(board, move) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (replies.length === 0) return null;
  if (replies.length === 1) return { move: replies[0].move, depth: null };

  const pick = (list: typeof replies, depth: number | null): BotChoice => {
    let best = list[0];
    let bestScore = materialForBlack(best.after);
    for (const r of list) {
      const s = materialForBlack(r.after);
      if (s > bestScore) {
        best = r;
        bestScore = s;
      }
    }
    return { move: best.move, depth };
  };

  // ถ้ามีคำตอบที่ทำให้ red ไม่มีหมาก/เดินไม่ได้ ถือว่า black ชนะ เลือกเลย
  const knockouts = replies.filter(
    (r) => countPieces(r.after).red === 0 || getAllMoves(r.after, "red").length === 0,
  );
  if (knockouts.length > 0) return pick(knockouts, null);

  const { redWins } = createSearch(opts.maxNodes);
  let remaining = replies;
  try {
    for (let m = 1; m <= opts.horizon; m++) {
      const winners = remaining.filter((r) => redWins(r.after, m));
      if (winners.length === remaining.length) return pick(remaining, m);
      if (winners.length > 0) remaining = remaining.filter((r) => !winners.includes(r));
    }
  } catch (e) {
    if (!(e instanceof SearchBudgetExceeded)) throw e;
  }
  return pick(remaining, null);
}
