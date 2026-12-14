import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyMove, getAllMoves } from "../../app/lib/makhos.ts";
import type { Board } from "../../app/lib/makhos.ts";
import {
  boardFromSquares,
  formatMove,
  playNotation,
} from "../../app/lib/puzzle/notation.ts";
import type { PositionSquares } from "../../app/lib/puzzle/notation.ts";
import {
  advanceDrawState,
  hudTarget,
  initialDrawState,
  judge,
  starsFor,
} from "../../app/lib/puzzle/rules.ts";
import { chooseBlackMove, winDepth, winningFirstMoves } from "../../app/lib/puzzle/solver.ts";
import { applyPly, chooseBotMove, createGame } from "../../app/lib/puzzle/game.ts";
import type { PuzzleData } from "../../app/lib/puzzle/game.ts";

const puzzle: PuzzleData = JSON.parse(
  readFileSync(new URL("../../puzzles/level-04.json", import.meta.url), "utf8"),
);
const start = (): Board => boardFromSquares(puzzle.position);

/* ───────────── solver ───────────── */

test("par ของด่าน 4 = 4 ตาพอดี (ไม่มีทางชนะบังคับที่ 1–3 ตา)", () => {
  assert.equal(winDepth(start(), 3), null);
  assert.equal(winDepth(start(), 8), 4);
  assert.equal(winDepth(start(), 8), puzzle.stars.three);
});

test("ตาเปิดที่ชนะบังคับภายใน 4–6 ตา มีเฉพาะ 30-25", () => {
  for (const m of [4, 5, 6]) {
    assert.deepEqual(winningFirstMoves(start(), m).map(formatMove), ["30-25"], `m=${m}`);
  }
  assert.deepEqual(winningFirstMoves(start(), 3), []);
});

test("บอท: ตำแหน่งเดิมได้คำตอบเดิมเสมอ (ไม่สุ่ม) และเลือกคำตอบที่ red ชนะช้าสุด", () => {
  // red เดินนอกเฉลยตั้งแต่ตาแรก แล้วให้บอทตอบ
  const b = playNotation(start(), "red", "26-23");
  const a = chooseBlackMove(b, { horizon: 6 });
  const again = chooseBlackMove(b, { horizon: 6 });
  assert.ok(a && again);
  assert.equal(formatMove(a.move), formatMove(again.move));

  // ทุกคำตอบอื่นต้องไม่ดีกว่า: red ชนะเร็วกว่า (หรือเท่ากัน) เมื่อเทียบกับคำตอบที่บอทเลือก
  const depthAfter = (mv: ReturnType<typeof getAllMoves>[number]) =>
    winDepth(applyMove(b, mv), 6) ?? Infinity;
  const chosen = depthAfter(a.move);
  for (const alt of getAllMoves(b, "black")) {
    assert.ok(depthAfter(alt) <= chosen, `${formatMove(alt)} ดีกว่าที่บอทเลือก`);
  }
});

test("บอท: ถ้าถูกบังคับกินมีทางเดียวก็เดินทางนั้นทันที", () => {
  const b = playNotation(start(), "red", "30-25");
  const r = chooseBlackMove(b, { horizon: 6 });
  assert.equal(r && formatMove(r.move), "21x30");
});

/* ───────────── rules ───────────── */

test("ดาว: ขอบ 4/5/8/9 ตา", () => {
  const t = puzzle.stars;
  assert.deepEqual([1, 4, 5, 8, 9, 40].map((n) => starsFor(n, t)), [3, 3, 2, 2, 1, 1]);
});

test("HUD: 0/4, 3/4, 4/8, 8 แล้วไม่มีเป้า", () => {
  const t = puzzle.stars;
  assert.deepEqual(hudTarget(0, t), { target: 4, stars: 3 });
  assert.deepEqual(hudTarget(3, t), { target: 4, stars: 3 });
  assert.deepEqual(hudTarget(4, t), { target: 8, stars: 2 });
  assert.deepEqual(hudTarget(7, t), { target: 8, stars: 2 });
  assert.deepEqual(hudTarget(8, t), { target: null, stars: 1 });
});

// king 2 ตัวไล่กันไปมา ไม่มีการกินและไม่ใช่หมากธรรมดา → ไม่คืบหน้า
const KINGS: PositionSquares = { red: [], redKings: [1], black: [], blackKings: [32] };

test("เสมอเมื่อไม่คืบหน้าครบ 10 ply (นับทั้งสองฝ่าย) และรีเซ็ตเมื่อเดินหมากธรรมดา", () => {
  const rules = { drawNoProgress: 10, repetition: 99 }; // ปิดกฎซ้ำเพื่อทดสอบเฉพาะตัวนับ
  let board = boardFromSquares(KINGS);
  let draw = initialDrawState(board, "red");
  const cycle: ["red" | "black", string][] = [
    ["red", "1-6"], ["black", "32-27"], ["red", "6-1"], ["black", "27-32"],
  ];
  for (let ply = 1; ply <= 10; ply++) {
    const [side, mv] = cycle[(ply - 1) % 4];
    const move = getAllMoves(board, side).find((m) => formatMove(m) === mv);
    assert.ok(move, `ply ${ply}: ${side} ${mv} ต้องเดินได้`);
    const after = applyMove(board, move);
    const next = side === "red" ? "black" : "red";
    draw = advanceDrawState(draw, board, move, after, next);
    board = after;
    assert.equal(draw.noProgress, ply);
    assert.equal(judge(board, next, draw, rules), ply >= 10 ? "draw" : "playing");
  }

  // เดินหมากธรรมดา 1 ตา → ตัวนับกลับเป็น 0
  const pawn = boardFromSquares({ red: [30], redKings: [1], black: [], blackKings: [32] });
  const mv = getAllMoves(pawn, "red").find((m) => formatMove(m) === "30-25");
  assert.ok(mv);
  const afterPawn = advanceDrawState(
    { noProgress: 9, seen: {} }, pawn, mv, applyMove(pawn, mv), "black",
  );
  assert.equal(afterPawn.noProgress, 0);
});

test("เสมอเมื่อตำแหน่งเดิมซ้ำครบ 3 ครั้ง", () => {
  const rules = { drawNoProgress: 99, repetition: 3 };
  let board = boardFromSquares(KINGS);
  let toMove: "red" | "black" = "red";
  let draw = initialDrawState(board, toMove);
  const cycle: [("red" | "black"), string][] = [
    ["red", "1-6"], ["black", "32-27"], ["red", "6-1"], ["black", "27-32"],
  ];
  let verdict = "playing";
  for (let lap = 0; lap < 2 && verdict === "playing"; lap++) {
    for (const [side, mv] of cycle) {
      const move = getAllMoves(board, side).find((m) => formatMove(m) === mv)!;
      const after = applyMove(board, move);
      toMove = side === "red" ? "black" : "red";
      draw = advanceDrawState(draw, board, move, after, toMove);
      board = after;
      verdict = judge(board, toMove, draw, rules);
      if (verdict !== "playing") break;
    }
  }
  assert.equal(verdict, "draw");
});

test("แพ้เมื่อ red หมากหมด หรือเดินไม่ได้", () => {
  const rules = puzzle.rules;
  const none = boardFromSquares({ red: [], redKings: [], black: [10], blackKings: [] });
  assert.equal(judge(none, "red", initialDrawState(none, "red"), rules), "lost");
  // red ที่ช่อง 1 (แถวบนสุด) เดินขึ้นไม่ได้ และไม่มีอะไรให้กิน
  const stuck = boardFromSquares({ red: [1], redKings: [], black: [10], blackKings: [] });
  assert.equal(judge(stuck, "red", initialDrawState(stuck, "red"), rules), "lost");
});

/* ───────────── game flow ───────────── */

function playLine(moves: string[]) {
  let g = createGame(puzzle);
  for (const mv of moves) {
    const move = getAllMoves(g.board, "red").find((m) => formatMove(m) === mv);
    assert.ok(move, `red ${mv} ต้องเดินได้`);
    g = applyPly(g, move, puzzle);
    if (g.status !== "playing") break;
    g = applyPly(g, chooseBotMove(g), puzzle);
  }
  return g;
}

test("เล่นตามเฉลยหลัก 4 ตา → ชนะ ได้ 3 ดาว", () => {
  const g = playLine(["30-25", "7-3", "3-21", "21x14x27x20x11"]);
  assert.equal(g.status, "won");
  assert.equal(g.moves, 4);
  assert.equal(starsFor(g.moves, puzzle.stars), 3);
});

/** เล่นอิสระ: ผู้เล่นเลือกตาที่ (ply*3)%จำนวนตา ตลอดทาง (กำหนดตายตัว) จนจบหรือครบ maxMoves */
function playFree(maxMoves: number) {
  let g = createGame(puzzle);
  const log: string[] = [];
  while (g.status === "playing" && g.moves < maxMoves) {
    const legal = getAllMoves(g.board, "red");
    const move = legal[(g.moves * 3) % legal.length];
    log.push(formatMove(move));
    g = applyPly(g, move, puzzle);
    if (g.status !== "playing") break;
    const reply = chooseBotMove(g);
    log.push(formatMove(reply));
    g = applyPly(g, reply, puzzle);
  }
  return { g, log };
}

test("เดินอิสระนอกเฉลย: เกมไม่พัง จบด้วยสถานะที่ถูกต้อง และผลซ้ำได้ทุกครั้ง", () => {
  const a = playFree(12);
  const b = playFree(12);
  assert.ok(a.log.length >= 2, "ต้องเล่นได้อย่างน้อยหนึ่งคู่ตา");
  assert.deepEqual(a.log, b.log);
  assert.deepEqual(a.g.board, b.g.board);
  assert.equal(a.g.status, b.g.status);
});

test("บอทตอบในเวลาที่รับได้ (< 500 ms ต่อตา) แม้ผู้เล่นเดินนอกเฉลย", () => {
  let g = createGame(puzzle);
  let worst = 0;
  for (let i = 0; i < 6 && g.status === "playing"; i++) {
    const legal = getAllMoves(g.board, "red");
    g = applyPly(g, legal[(i * 3) % legal.length], puzzle);
    if (g.status !== "playing") break;
    const t = Date.now();
    const reply = chooseBotMove(g);
    worst = Math.max(worst, Date.now() - t);
    g = applyPly(g, reply, puzzle);
  }
  assert.ok(worst < 500, `ช้าเกิน: ${worst} ms`);
});
