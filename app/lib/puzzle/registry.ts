/**
 * registry.ts — ด่านที่เล่นได้ทั้งหมด (id → ข้อมูลโจทย์ + ตารางบอท)
 * เพิ่มด่านใหม่: วาง puzzles/level-XX.json → รัน scripts/puzzle/build-table.ts → เพิ่มบรรทัดที่นี่
 */
import level04 from "@/puzzles/level-04.json";
import table04 from "@/puzzles/generated/level-04.table.json";
import type { BotTable, PuzzleData } from "./game";

export interface PuzzleEntry {
  puzzle: PuzzleData;
  table: BotTable;
}

export const PUZZLES: Record<number, PuzzleEntry> = {
  4: { puzzle: level04 as PuzzleData, table: table04 as BotTable },
};
