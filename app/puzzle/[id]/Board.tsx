"use client";

import type { FC } from "react";
import { isKing, isRed } from "@/app/lib/makhos";
import type { Board as BoardState, Piece } from "@/app/lib/makhos";
import { rcToSquare } from "@/app/lib/puzzle/notation";

/**
 * กระดาน puzzle (ปรับจาก app/level/[level]/page.tsx แบบคัดลอก ยังไม่รื้อไฟล์เดิมของทีม)
 * สีตามภาพโจทย์: ฝั่งผู้เล่น (red) = ส้ม, ฝั่งบอท (black) = ขาว
 * ผู้เล่นอยู่ล่างเสมอ จึงไม่ต้องพลิกกระดาน
 */
interface BoardProps {
  board: BoardState;
  selected: [number, number] | null;
  /** ช่องปลายทางที่เลือกได้ของหมากที่เลือกอยู่ ("r,c") */
  destinations: Set<string>;
  /** หมากที่เดินได้ในตานี้ ("r,c") ไฮไลต์ขอบเขียวให้เห็นว่ามีกินบังคับ/เดินได้ตัวไหน */
  movable: Set<string>;
  /** ช่อง (1–32) ของตาล่าสุด */
  last: { from: number; to: number } | null;
  interactive: boolean;
  onCell: (row: number, col: number) => void;
}

const CELL = 62;

const Board: FC<BoardProps> = ({ board, selected, destinations, movable, last, interactive, onCell }) => (
  <div style={styles.frame}>
    <div style={styles.grid}>
      {Array.from({ length: 8 }, (_, row) =>
        Array.from({ length: 8 }, (_, col) => {
          const piece = board[row][col];
          const dark = (row + col) % 2 === 1;
          const k = `${row},${col}`;
          const sq = dark ? rcToSquare(row, col) : null;
          const isSel = selected?.[0] === row && selected?.[1] === col;
          const isDest = destinations.has(k);
          const isLast = sq !== null && last !== null && (sq === last.from || sq === last.to);
          return (
            <div
              key={k}
              onClick={() => onCell(row, col)}
              style={{
                ...styles.cell,
                background: dark ? (isSel ? "#a0522d" : isLast ? "#8a4a30" : "#6B3A2A") : "#F0D9B5",
                boxShadow: dark ? "inset 0 2px 4px rgba(0,0,0,0.4)" : "inset 0 1px 2px rgba(255,255,255,0.3)",
                outline: isSel ? "3px solid #e6c50a" : "none",
                cursor: interactive && dark ? "pointer" : "default",
              }}
            >
              {sq !== null && <span style={styles.label}>{sq}</span>}
              {isDest && !piece && <div style={styles.destDot} />}
              {piece && <PieceView piece={piece} selected={isSel} movable={interactive && movable.has(k)} />}
            </div>
          );
        }),
      )}
    </div>
  </div>
);

const PieceView: FC<{ piece: NonNullable<Piece>; selected: boolean; movable: boolean }> = ({
  piece,
  selected,
  movable,
}) => {
  const mine = isRed(piece);
  const glow = selected ? ", 0 0 12px #FFD700" : "";
  return (
    <div
      style={{
        width: 44,
        height: 44,
        borderRadius: "50%",
        position: "relative",
        background: mine
          ? "radial-gradient(circle at 35% 30%, #ffc27a, #e0731a)"
          : "radial-gradient(circle at 35% 30%, #ffffff, #b9b9b9)",
        boxShadow: mine
          ? `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #8a4308, inset 0 2px 4px rgba(255,220,170,0.5)${glow}`
          : `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #6f6f6f, inset 0 2px 4px rgba(255,255,255,0.6)${glow}`,
        border: movable ? "2px dashed #3ddc6a" : mine ? "2px solid #b85a10" : "2px solid #8d8d8d",
        transform: selected ? "translateY(-4px) scale(1.1)" : "none",
        transition: "transform 0.15s, box-shadow 0.15s",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 2,
      }}
    >
      {isKing(piece) && (
        <span style={{ fontSize: 20, lineHeight: 1, userSelect: "none", color: mine ? "#5a2a00" : "#444" }}>♛</span>
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  frame: {
    borderRadius: 8,
    boxShadow: "0 8px 32px rgba(0,0,0,0.8), 0 0 0 6px #5C4033, 0 0 0 10px #3E2723",
    overflow: "hidden",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: `repeat(8, ${CELL}px)`,
    gridTemplateRows: `repeat(8, ${CELL}px)`,
  },
  cell: {
    width: CELL,
    height: CELL,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
    transition: "background 0.1s",
  },
  label: {
    position: "absolute",
    top: 2,
    right: 4,
    fontSize: 10,
    color: "rgba(255,235,200,0.55)",
    userSelect: "none",
    pointerEvents: "none",
    zIndex: 1,
  },
  destDot: {
    width: 22,
    height: 22,
    borderRadius: "50%",
    background: "rgba(61,220,106,0.75)",
    boxShadow: "0 0 8px rgba(61,220,106,0.9)",
    zIndex: 1,
  },
};

export default Board;
