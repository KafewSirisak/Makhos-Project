import test from "node:test";
import assert from "node:assert/strict";
import { getAllMoves, countPieces } from "../../app/lib/makhos.ts";
import { boardFromSquares, formatMove, playNotation, squareToRC } from "../../app/lib/puzzle/notation.ts";
import { completedMove, matchingMoves, nextSquares, previewBoard } from "../../app/lib/puzzle/chain.ts";
import type { Sq } from "../../app/lib/puzzle/chain.ts";

// ตำแหน่งก่อนตาที่ 4 ของด่าน 4: king แดงที่ 21 กินรวด 21x14x27x20x11 (4 ตัว)
function beforeFinalCapture() {
  let b = boardFromSquares({ red: [7, 22, 26, 30], redKings: [], black: [16, 21, 24], blackKings: [31] });
  for (const [side, mv] of [
    ["red", "30-25"], ["black", "21x30"], ["red", "7-3"], ["black", "30x23"], ["red", "3-21"], ["black", "31x17"],
  ] as const) b = playNotation(b, side, mv);
  return b;
}
const sq = (n: number): Sq => squareToRC(n);

test("ไล่กินทีละช่อง: ช่องถัดไปมีทางเดียวทุกก้าว และครบสายเมื่อคลิกช่อง 11", () => {
  const b = beforeFinalCapture();
  const moves = getAllMoves(b, "red");
  assert.deepEqual(moves.map(formatMove), ["21x14x27x20x11"]);

  const route = [21, 14, 27, 20, 11];
  let chain: Sq[] = [sq(21)];
  for (let i = 1; i < route.length; i++) {
    const cands = matchingMoves(moves, chain);
    assert.ok(cands.length > 0);
    assert.equal(completedMove(cands, chain), undefined, `ก้าว ${i}: ยังไม่ครบสาย`);
    const next = nextSquares(cands, chain);
    const [r, c] = sq(route[i]);
    assert.deepEqual([...next], [`${r},${c}`]);
    chain = [...chain, sq(route[i])];
  }
  const done = completedMove(matchingMoves(moves, chain), chain);
  assert.ok(done);
  assert.equal(formatMove(done), "21x14x27x20x11");
});

test("กระดานตัวอย่างระหว่างไล่กิน: หมากย้ายตาม ตัวที่ถูกกินหายไปทีละตัว และกระดานจริงไม่ถูกแก้", () => {
  const b = beforeFinalCapture();
  const moves = getAllMoves(b, "red");
  const before = countPieces(b);

  let chain: Sq[] = [sq(21), sq(14)];
  let pv = previewBoard(b, chain, matchingMoves(moves, chain));
  assert.equal(countPieces(pv).black, before.black - 1); // กิน 17 ไปตัวเดียว
  const [r14, c14] = sq(14);
  const [r21, c21] = sq(21);
  assert.equal(pv[r14][c14], "red_king");
  assert.equal(pv[r21][c21], null);

  chain = [sq(21), sq(14), sq(27)];
  pv = previewBoard(b, chain, matchingMoves(moves, chain));
  assert.equal(countPieces(pv).black, before.black - 2);

  assert.deepEqual(countPieces(b), before, "กระดานจริงต้องไม่เปลี่ยน");
  assert.equal(previewBoard(b, [sq(21)], matchingMoves(moves, [sq(21)])), b); // ยังไม่ขยับ = กระดานเดิม
});

test("เดินธรรมดา/กินตัวเดียวจบในคลิกเดียว (ก้าวแรกครบสายทันที)", () => {
  const b = boardFromSquares({ red: [30], redKings: [], black: [], blackKings: [32] });
  const moves = getAllMoves(b, "red");
  const chain: Sq[] = [sq(30), sq(25)];
  assert.equal(formatMove(completedMove(matchingMoves(moves, chain), chain)!), "30-25");
});

test("หลายสายที่แยกกันตรงกลาง: ก้าวแรกเลือกได้หลายช่อง และสายที่ไม่ตรงถูกตัดทิ้ง", () => {
  // king แดง 22 กินได้สองทาง: ขึ้นซ้าย (ศัตรู 17) หรือขึ้นขวา (ศัตรู 18 -> ลง 15)
  const b = boardFromSquares({ red: [], redKings: [22], black: [17, 18], blackKings: [] });
  const moves = getAllMoves(b, "red");
  const start: Sq[] = [sq(22)];
  const first = nextSquares(matchingMoves(moves, start), start);
  assert.ok(first.size >= 2, `ควรมีหลายทางเลือก: ${[...first].join(" ")}`);
  const pick = [sq(22), moves[0].path[1] as Sq];
  const narrowed = matchingMoves(moves, pick);
  assert.ok(narrowed.length >= 1 && narrowed.length <= moves.length);
  assert.ok(narrowed.every((m) => m.path[1][0] === pick[1][0] && m.path[1][1] === pick[1][1]));
});
