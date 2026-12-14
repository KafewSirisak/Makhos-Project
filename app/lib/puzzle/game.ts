/**
 * game.ts — สถานะเกม puzzle แบบ immutable (ไม่มี React/DOM จึงทดสอบใน Node ได้)
 * ผู้เล่น = red เดินก่อนเสมอ, บอท = black
 */
import { applyMove, getAllMoves } from "../makhos.ts";
import type { Board, Move } from "../makhos.ts";
import { boardFromSquares, boardKey, findMove, rcToSquare } from "./notation.ts";
import type { PositionSquares, Side } from "./notation.ts";
import { advanceDrawState, initialDrawState, judge } from "./rules.ts";
import type { DrawState, PuzzleRules, StarThresholds, Verdict } from "./rules.ts";
import { chooseBlackMove } from "./solver.ts";

export interface PuzzleData {
  id: number;
  version: number;
  title: string;
  goal: "win";
  toMove: "red";
  position: PositionSquares;
  stars: StarThresholds;
  rules: PuzzleRules;
  mainLine: { red: string; black?: string }[];
}

/** ตารางคำตอบบอทที่ build-table.ts สร้างไว้ล่วงหน้า (คีย์ = boardKey(board,"black")) */
export interface BotTable {
  puzzleId: number;
  puzzleVersion: number;
  playerMoveDepth: number;
  horizon: number;
  entries: Record<string, string>;
}

export interface GameState {
  board: Board;
  toMove: Side;
  /** จำนวนตาที่ผู้เล่น (red) เดินไปแล้ว */
  moves: number;
  draw: DrawState;
  status: Verdict;
  /** ตาล่าสุด (เลขช่อง) ไว้ไฮไลต์ */
  last: { from: number; to: number } | null;
}

/** ค่าของตัวคิดสดตอนผู้เล่นเดินเลยตารางไปแล้ว */
export const LIVE_HORIZON = 6;
/** งบ node ของตัวคิดสด (~150 ms บนเครื่องทั่วไป แต่ผลไม่ขึ้นกับความเร็วเครื่อง) */
export const LIVE_MAX_NODES = 12000;

export function createGame(p: PuzzleData): GameState {
  const board = boardFromSquares(p.position);
  return {
    board,
    toMove: p.toMove,
    moves: 0,
    draw: initialDrawState(board, p.toMove),
    status: "playing",
    last: null,
  };
}

/** เดินหนึ่ง ply ของฝ่ายที่ถึงตา (move ต้องมาจาก getAllMoves ของฝ่ายนั้น) */
export function applyPly(g: GameState, move: Move, p: PuzzleData): GameState {
  if (g.status !== "playing") throw new Error(`เกมจบแล้ว (${g.status})`);
  const mover = g.toMove;
  const next: Side = mover === "red" ? "black" : "red";
  const board = applyMove(g.board, move);
  const draw = advanceDrawState(g.draw, g.board, move, board, next);
  const [fr, fc] = move.path[0];
  const [tr, tc] = move.path[move.path.length - 1];
  return {
    board,
    toMove: next,
    moves: g.moves + (mover === "red" ? 1 : 0),
    draw,
    status: judge(board, next, draw, p.rules),
    last: { from: rcToSquare(fr, fc), to: rcToSquare(tr, tc) },
  };
}

/**
 * ตาของบอท: 1) มีทางเดียว (ถูกบังคับกิน) → เดินเลย  2) ค้นตาราง  3) คิดสด
 * ตาที่ตารางให้มาแต่ผิดกฎ (ตารางเก่า/ไม่ตรงเวอร์ชัน) จะถูกข้าม แล้วคิดสดแทน
 */
export function chooseBotMove(g: GameState, table?: BotTable): Move {
  const legal = getAllMoves(g.board, "black");
  if (legal.length === 0) throw new Error("บอทไม่มีตาเดิน");
  if (legal.length === 1) return legal[0];
  const hit = table?.entries[boardKey(g.board, "black")];
  if (hit) {
    const m = findMove(legal, hit);
    if (m) return m;
  }
  const live = chooseBlackMove(g.board, { horizon: LIVE_HORIZON, maxNodes: LIVE_MAX_NODES });
  return live ? live.move : legal[0];
}
