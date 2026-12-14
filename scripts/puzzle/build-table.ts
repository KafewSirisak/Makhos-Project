/**
 * build-table.ts — ตรวจโจทย์ แล้วสร้างตารางคำตอบบอทล่วงหน้า
 *
 *   node scripts/puzzle/build-table.ts puzzles/level-04.json [playerMoveDepth=4] [horizon=8]
 *
 * ตรวจ: เฉลยหลักเล่นผ่านกฎจริงถึงชนะ, par ที่ solver พิสูจน์ได้ = จำนวนตาของเฉลย = เพดานดาว 3
 * สร้าง: แจกแจงตำแหน่งที่ไปถึงได้ภายใน N ตาแรกของผู้เล่น (ทุกตาที่เดินได้) โดยบอทตอบด้วย
 *        chooseBlackMove เสมอ เก็บ "ตำแหน่ง(ก่อนบอทเดิน) → ตาที่บอทเดิน" เฉพาะตำแหน่งที่บอทมีให้เลือก > 1
 *        (ตำแหน่งที่ถูกบังคับกินทางเดียว game.ts เดินเองได้ จึงไม่เก็บ)
 * ผลลัพธ์: puzzles/generated/level-XX.table.json (สร้างโดยสคริปต์ ห้ามแก้มือ)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { applyMove, countPieces, getAllMoves } from "../../app/lib/makhos.ts";
import type { Board } from "../../app/lib/makhos.ts";
import type { BotTable, PuzzleData } from "../../app/lib/puzzle/game.ts";
import { boardFromSquares, boardKey, formatMove, playNotation } from "../../app/lib/puzzle/notation.ts";
import { chooseBlackMove, winDepth, winningFirstMoves } from "../../app/lib/puzzle/solver.ts";

const [puzzleArg, depthArg, horizonArg] = process.argv.slice(2);
if (!puzzleArg) {
  console.error("usage: node scripts/puzzle/build-table.ts <puzzle.json> [playerMoveDepth=4] [horizon=8]");
  process.exit(2);
}
const playerMoveDepth = Number(depthArg ?? 4);
const horizon = Number(horizonArg ?? 8);

const puzzlePath = resolve(puzzleArg);
const puzzle: PuzzleData = JSON.parse(readFileSync(puzzlePath, "utf8"));
const start = boardFromSquares(puzzle.position);

/* ── 1) ตรวจโจทย์ ─────────────────────────────────────────────── */
let board: Board = start;
for (const [i, step] of puzzle.mainLine.entries()) {
  board = playNotation(board, "red", step.red);
  if (step.black !== undefined) {
    const replies = getAllMoves(board, "black").map(formatMove);
    if (replies.length !== 1 || replies[0] !== step.black) {
      throw new Error(`ตาที่ ${i + 1}: คำตอบของ black ไม่ตรง/ไม่ใช่ทางเดียว (${replies.join(", ")})`);
    }
    board = playNotation(board, "black", step.black);
  }
}
if (countPieces(board).black !== 0 && getAllMoves(board, "black").length !== 0) {
  throw new Error("เฉลยหลักจบแล้วฝั่งขาวยังไม่แพ้");
}
const par = winDepth(start, Math.max(puzzle.stars.two, puzzle.mainLine.length));
console.log(`เฉลยหลัก: ${puzzle.mainLine.length} ตา, par ที่ solver พิสูจน์ = ${par}, เพดานดาว 3 = ${puzzle.stars.three}`);
if (par !== puzzle.mainLine.length || par !== puzzle.stars.three) {
  throw new Error("par ไม่ตรงกับเฉลยหลัก/เพดานดาว 3 — ตรวจข้อมูลโจทย์");
}
console.log(
  `ตาเปิดที่ชนะบังคับภายใน ${par} ตา: ${winningFirstMoves(start, par).map(formatMove).join(", ")}`,
);

/* ── 2) สร้างตาราง ───────────────────────────────────────────── */
const entries: Record<string, string> = {};
const visited = new Set<string>();
let positions = 0;
let worstMs = 0;
const t0 = Date.now();

function expand(b: Board, playerMovesLeft: number): void {
  for (const mv of getAllMoves(b, "red")) {
    const nb = applyMove(b, mv);
    if (countPieces(nb).black === 0 || getAllMoves(nb, "black").length === 0) continue; // ชนะแล้ว
    const key = boardKey(nb, "black");
    if (visited.has(key)) continue;
    visited.add(key);
    positions++;

    const legal = getAllMoves(nb, "black");
    const t = Date.now();
    const choice = chooseBlackMove(nb, { horizon });
    worstMs = Math.max(worstMs, Date.now() - t);
    if (!choice) continue;
    if (legal.length > 1) entries[key] = formatMove(choice.move);

    const after = applyMove(nb, choice.move);
    if (getAllMoves(after, "red").length === 0) continue; // red แพ้แล้ว
    if (playerMovesLeft > 1) expand(after, playerMovesLeft - 1);
  }
}
expand(start, playerMoveDepth);

const sorted: Record<string, string> = {};
for (const k of Object.keys(entries).sort()) sorted[k] = entries[k];
const table: BotTable = {
  puzzleId: puzzle.id,
  puzzleVersion: puzzle.version,
  playerMoveDepth,
  horizon,
  entries: sorted,
};

const outDir = resolve(dirname(puzzlePath), "generated");
mkdirSync(outDir, { recursive: true });
const outPath = resolve(outDir, basename(puzzlePath).replace(/\.json$/, ".table.json"));
writeFileSync(outPath, JSON.stringify(table) + "\n");

const kb = (JSON.stringify(table).length / 1024).toFixed(1);
console.log(
  `ตาราง: ${Object.keys(sorted).length} รายการ (ตำแหน่งที่เยี่ยมชม ${positions}), ` +
    `${kb} KB, ใช้เวลา ${((Date.now() - t0) / 1000).toFixed(1)} s, ` +
    `ตัวคิดสดช้าสุด ${worstMs} ms/ตำแหน่ง`,
);
console.log(`เขียนที่ ${outPath}`);
