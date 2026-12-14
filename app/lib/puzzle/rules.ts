/**
 * rules.ts — กฎของโหมด puzzle ที่อยู่เหนือกฎการเดินใน makhos.ts
 *   - กฎเสมอ: ไม่มีการกิน/ไม่เลื่อนหมากธรรมดาครบ N ply, หรือตำแหน่งซ้ำครบ M ครั้ง
 *   - ใน puzzle "เสมอ = แพ้" (ผู้เล่นต้องชนะเท่านั้น) ฝั่งผู้เล่นคือ red เสมอ
 *   - ดาวจากจำนวนตาของผู้เล่นตอนชนะ
 *
 * "ตา" ของกฎเสมอนับเป็น ply (ทั้งสองฝ่ายรวมกัน) ตามถ้อยคำเอกสารเกณฑ์ ("40 ตา")
 * ปรับได้ที่ rules.drawNoProgress ในไฟล์ข้อมูลของแต่ละด่าน
 */
import { countPieces, getAllMoves, isKing } from "../makhos.ts";
import type { Board, Move } from "../makhos.ts";
import { boardKey } from "./notation.ts";
import type { Side } from "./notation.ts";

export interface PuzzleRules {
  /** ไม่มีการกิน/ไม่เลื่อนหมากธรรมดากี่ ply ถึงเสมอ */
  drawNoProgress: number;
  /** ตำแหน่งเดิม (กระดาน + ฝั่งที่เดิน) ซ้ำกี่ครั้งถึงเสมอ */
  repetition: number;
}

export interface DrawState {
  noProgress: number;
  seen: Record<string, number>;
}

export type Verdict = "playing" | "won" | "lost" | "draw";

export function initialDrawState(board: Board, toMove: Side): DrawState {
  return { noProgress: 0, seen: { [boardKey(board, toMove)]: 1 } };
}

/** ตาที่ "คืบหน้า" = มีการกิน หรือเลื่อนหมากธรรมดา (ที่ไม่ใช่ king) */
export function isProgressMove(boardBefore: Board, move: Move): boolean {
  if (move.captures.length > 0) return true;
  const [r, c] = move.path[0];
  return !isKing(boardBefore[r][c]);
}

export function advanceDrawState(
  state: DrawState,
  boardBefore: Board,
  move: Move,
  boardAfter: Board,
  nextToMove: Side,
): DrawState {
  const progress = isProgressMove(boardBefore, move);
  // ตำแหน่งที่เคยเห็นก่อนการกิน/เลื่อนหมากธรรมดาไม่มีทางกลับมาซ้ำอีก จึงล้างได้
  const seen = progress ? {} : { ...state.seen };
  const key = boardKey(boardAfter, nextToMove);
  seen[key] = (seen[key] ?? 0) + 1;
  return { noProgress: progress ? 0 : state.noProgress + 1, seen };
}

/** ตัดสินสถานะหลังเดินเสร็จ (board = กระดานใหม่, toMove = ฝ่ายที่ต้องเดินต่อ) */
export function judge(
  board: Board,
  toMove: Side,
  draw: DrawState,
  rules: PuzzleRules,
): Verdict {
  const { red, black } = countPieces(board);
  if (black === 0) return "won";
  if (toMove === "black" && getAllMoves(board, "black").length === 0) return "won";
  if (red === 0) return "lost";
  if (toMove === "red" && getAllMoves(board, "red").length === 0) return "lost";
  if (draw.noProgress >= rules.drawNoProgress) return "draw";
  if ((draw.seen[boardKey(board, toMove)] ?? 0) >= rules.repetition) return "draw";
  return "playing";
}

export interface StarThresholds {
  three: number;
  two: number;
}

/** ชนะด้วยจำนวนตา movesUsed ได้กี่ดาว */
export function starsFor(movesUsed: number, t: StarThresholds): 1 | 2 | 3 {
  if (movesUsed <= t.three) return 3;
  if (movesUsed <= t.two) return 2;
  return 1;
}

/**
 * ตัวนับบน HUD: "x / เป้า" โดยเป้าคือเพดานตาของดาวที่ยังเอื้อมถึง ถ้าชนะที่ตาถัดไป
 * (เช่น เดินแล้ว 4 ตายังไม่ชนะ → 4 / 8 ได้สูงสุด 2 ดาว; เกิน 8 → ไม่มีเป้า เหลือ 1 ดาว)
 */
export function hudTarget(
  movesUsed: number,
  t: StarThresholds,
): { target: number | null; stars: 1 | 2 | 3 } {
  const stars = starsFor(movesUsed + 1, t);
  return { target: stars === 3 ? t.three : stars === 2 ? t.two : null, stars };
}
