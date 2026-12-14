import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAllMoves, countPieces } from "../../app/lib/makhos.ts";
import {
  boardFromSquares,
  boardKey,
  formatMove,
  playNotation,
  rcToSquare,
  squareToRC,
} from "../../app/lib/puzzle/notation.ts";
import type { PositionSquares } from "../../app/lib/puzzle/notation.ts";

interface PuzzleFile {
  position: PositionSquares;
  mainLine: { red: string; black?: string }[];
  stars: { three: number; two: number };
}

const puzzle: PuzzleFile = JSON.parse(
  readFileSync(new URL("../../puzzles/level-04.json", import.meta.url), "utf8"),
);

test("squareToRC / rcToSquare เป็นของกลับกันครบทั้ง 32 ช่อง และเป็นช่องมืดเสมอ", () => {
  for (let n = 1; n <= 32; n++) {
    const [r, c] = squareToRC(n);
    assert.equal((r + c) % 2, 1, `ช่อง ${n} ต้องเป็นช่องมืด`);
    assert.equal(rcToSquare(r, c), n);
  }
  assert.deepEqual(squareToRC(1), [0, 1]);
  assert.deepEqual(squareToRC(5), [1, 0]);
  assert.deepEqual(squareToRC(32), [7, 6]);
});

test("ช่องนอก 1–32 และช่องสว่างถูกปฏิเสธ", () => {
  assert.throws(() => squareToRC(0));
  assert.throws(() => squareToRC(33));
  assert.throws(() => rcToSquare(0, 0));
});

test("ตำแหน่งเริ่มด่าน 4 ตรงกับภาพ (แดง 7,22,26,30 / ขาว 16,21,24 + king 31)", () => {
  const b = boardFromSquares(puzzle.position);
  assert.deepEqual(countPieces(b), { red: 4, black: 4 });
  assert.equal(b[1][4], "red"); // 7
  assert.equal(b[7][4], "black_king"); // 31
  assert.equal(b[3][6], "black"); // 16
});

test("วางหมากซ้ำช่องเดียวกันต้อง throw", () => {
  assert.throws(() =>
    boardFromSquares({ red: [1], redKings: [], black: [1], blackKings: [] }),
  );
});

test("เฉลยหลัก: ทุกตาตอบโต้ของขาวถูกบังคับ (ทางเดียว) และตาที่ 4 ชนะ", () => {
  let board = boardFromSquares(puzzle.position);
  puzzle.mainLine.forEach((step, i) => {
    board = playNotation(board, "red", step.red);
    if (step.black !== undefined) {
      const replies = getAllMoves(board, "black").map(formatMove);
      assert.deepEqual(replies, [step.black], `ตาที่ ${i + 1}: ขาวต้องมีทางเดียว`);
      board = playNotation(board, "black", step.black);
    }
  });
  assert.equal(puzzle.mainLine.length, puzzle.stars.three);
  assert.equal(countPieces(board).black, 0);
  assert.equal(getAllMoves(board, "black").length, 0);
});

test("เฉลยที่เดินผิดกฎต้อง throw พร้อมบอกตาที่เดินได้", () => {
  const b = boardFromSquares(puzzle.position);
  assert.throws(() => playNotation(b, "red", "30-26"), /เดินได้/);
});

test("boardKey: 32 ตัวอักษร + ฝั่งที่เดิน และต่างกันเมื่อฝั่งหรือกระดานต่าง", () => {
  const b = boardFromSquares(puzzle.position);
  const k = boardKey(b, "red");
  assert.match(k, /^[.rRbB]{32}:r$/);
  assert.equal(k[6], "r"); // ช่อง 7
  assert.equal(k[30], "B"); // ช่อง 31
  assert.notEqual(k, boardKey(b, "black"));
  assert.notEqual(k, boardKey(playNotation(b, "red", "30-25"), "red"));
});
