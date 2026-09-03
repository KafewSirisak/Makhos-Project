"use client";

import { FC, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Board, Move, Piece, createBoard, getAllMoves, applyMove,
  countPieces, boardToQuery, numberBoardToBoard,
  isRed, isBlack, isKing,
} from "@/app/lib/makhos";

const LEVEL = "expert";

const Home: FC = () => {
  const router = useRouter();
  const [time, setTime] = useState(0);
  const [board, setBoard] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [turn, setTurn] = useState<"red" | "black">("red");
  const [aiThinking, setAiThinking] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [capturedRed, setCapturedRed] = useState<Piece[]>([]);
  const [capturedBlack, setCapturedBlack] = useState<Piece[]>([]);
  const isExpert = LEVEL === "expert";

  useEffect(() => {
    if (gameOver) return;
    const t = setInterval(() => setTime(p => p + 1), 1000);
    return () => clearInterval(t);
  }, [gameOver]);

  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  const notifyAIResult = async (aiWon: boolean) => {
    if (!isExpert) return;
    try {
      await fetch(process.env.NEXT_PUBLIC_AI_URL + "/ai/learn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: aiWon ? "win" : "lose" }),
      });
    } catch (e) {
      console.warn("[Expert RL] Could not send learn signal:", e);
    }
  };

  const checkGameEnd = (b: Board): boolean => {
    const { red, black } = countPieces(b);
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;
    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;
    if (redLost || blackLost) {
      const humanWon = blackLost;
      setGameOver(true);
      notifyAIResult(!humanWon);
      setTimeout(() => router.push(`/level/${LEVEL}/result?result=${humanWon ? "win" : "lose"}`), 800);
      return true;
    }
    return false;
  };

  const callAI = async (boardAfterHuman: Board, from: [number, number], to: [number, number]) => {
    setAiThinking(true);
    try {
      const playerMove = `${from[0]}${from[1]}${to[0]}${to[1]}`;
      const query = boardToQuery(boardAfterHuman);
      const res = await fetch(`${process.env.NEXT_PUBLIC_AI_URL}/ai/turn/${LEVEL}/${playerMove}?${query}`);
      if (!res.ok) throw new Error(`AI ${res.status}`);
      const data = await res.json();
      const newBoard = numberBoardToBoard(data.board, boardAfterHuman);

      // track captured red pieces
      const before = countPieces(boardAfterHuman);
      const after = countPieces(newBoard);
      const diff = before.red - after.red;
      if (diff > 0) setCapturedRed(p => [...p, ...Array(diff).fill("r")]);

      setBoard(newBoard);
      if (!checkGameEnd(newBoard)) setTurn("red");
    } catch (err) {
      console.error("[AI] failed:", err);
      setTurn("red");
    } finally {
      setAiThinking(false);
    }
  };

  const handleClick = (row: number, col: number) => {
    if (aiThinking || turn !== "red" || gameOver) return;
    const piece = board[row][col];
    if (piece && isRed(piece)) {
      const allMoves = getAllMoves(board, "red");
      const pieceMoves = allMoves.filter(m => m.path[0][0] === row && m.path[0][1] === col);
      setSelected([row, col]);
      setValidMoves(pieceMoves);
      return;
    }
    if (selected) {
      const move = validMoves.find(m => {
        const [tr, tc] = m.path[m.path.length - 1];
        return tr === row && tc === col;
      });
      if (move) {
        const before = countPieces(board);
        const newBoard = applyMove(board, move);
        const after = countPieces(newBoard);
        const diff = before.black - after.black;
        if (diff > 0) setCapturedBlack(p => [...p, ...Array(diff).fill("b")]);
        setBoard(newBoard);
        setSelected(null);
        setValidMoves([]);
        if (!checkGameEnd(newBoard)) {
          setTurn("black");
          const [fr, fc] = move.path[0];
          const [tr, tc] = move.path[move.path.length - 1];
          callAI(newBoard, [fr, fc], [tr, tc]);
        }
        return;
      }
      setSelected(null);
      setValidMoves([]);
    }
  };

  const isSelected = (r: number, c: number) => selected?.[0] === r && selected?.[1] === c;
  const isValidDest = (r: number, c: number) =>
    validMoves.some(m => m.path[m.path.length - 1][0] === r && m.path[m.path.length - 1][1] === c);

  return (
    <div style={s.page}>
      <div style={s.container}>

        {/* ช่องเก็บหมากดำ (บน) */}
        <CapturedBar pieces={capturedBlack} color="black" />

        {/* Timer */}
        <div style={s.timerBox}>
          <span style={s.timerText}>
            {`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`}
          </span>
          {aiThinking && <span style={s.thinkingBadge}>🤖 AI คิดอยู่...</span>}
        </div>

        {/* กระดาน */}
        <div style={s.boardWrapper}>
          <div style={s.board}>
            {board.map((rowArr, row) =>
              rowArr.map((piece, col) => {
                const isDark = (row + col) % 2 === 1;
                const selCell = isSelected(row, col);
                const destCell = isValidDest(row, col);
                return (
                  <div
                    key={`${row}-${col}`}
                    onClick={() => handleClick(row, col)}
                    style={{
                      ...s.cell,
                      background: isDark
                        ? selCell ? "#a0522d" : "#6B3A2A"
                        : "#F0D9B5",
                      boxShadow: isDark ? "inset 0 2px 4px rgba(0,0,0,0.4)" : "inset 0 1px 2px rgba(255,255,255,0.3)",
                      outline: selCell ? "3px solid #e6c50a" : "none",
                      cursor: turn === "red" && !aiThinking && !gameOver ? "pointer" : "default",
                    }}
                  >
                    {destCell && !piece && (
                      <div style={{
                        ...s.destDot,
                        background: isRed(board[selected?.[0] ?? 0][selected?.[1] ?? 0] as Piece)
                          ? "radial-gradient(circle at 35% 30%, #ff8a80, #c62828)"
                          : "radial-gradient(circle at 35% 30%, #616161, #111111)",
                        opacity: 0.5,
                      }} />
                    )}
                    {piece && <PieceView piece={piece} selected={selCell} />}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ช่องเก็บหมากแดง (ล่าง) */}
        <CapturedBar pieces={capturedRed} color="red" />

      </div>

      <Profile position="left" name="AI" id="AI-BOT" />
      <Profile position="right" name="User" id="12345678" />
    </div>
  );
};

/* ── Captured Bar ───────────────────────────────────────────────────────── */
const CapturedBar: FC<{ pieces: Piece[]; color: "red" | "black" }> = ({ pieces, color }) => (
  <div style={s.capturedBar}>
    <span style={{ color: "#fff", fontSize: 13, marginRight: 8, opacity: 0.7 }}>
      {color === "black" ? "⚫ กินได้" : "🔴 กินได้"}
    </span>
    <div style={s.capturedPieces}>
      {pieces.map((_, i) => (
        <div key={i} style={{
          ...s.capturedPiece,
          background: color === "red"
            ? "radial-gradient(circle at 35% 35%, #ff6b6b, #c0392b)"
            : "radial-gradient(circle at 35% 35%, #555, #111)",
          boxShadow: color === "red"
            ? "0 2px 4px rgba(0,0,0,0.5), inset 0 1px 2px rgba(255,150,150,0.3)"
            : "0 2px 4px rgba(0,0,0,0.5), inset 0 1px 2px rgba(255,255,255,0.1)",
        }} />
      ))}
    </div>
  </div>
);

/* ── Piece ───────────────────────────────────────────────────────────────── */
const PieceView: FC<{ piece: Piece; selected: boolean }> = ({ piece, selected }) => {
  const red = isRed(piece);
  const king = isKing(piece);

  const base: React.CSSProperties = {
    width: 44, height: 44, borderRadius: "50%",
    position: "relative",
    background: red
      ? "radial-gradient(circle at 35% 30%, #ff8a80, #c62828)"
      : "radial-gradient(circle at 35% 30%, #616161, #111111)",
    boxShadow: red
      ? `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #7f0000, inset 0 2px 4px rgba(255,150,150,0.4)${selected ? ", 0 0 12px #FFD700" : ""}`
      : `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #000, inset 0 2px 4px rgba(255,255,255,0.1)${selected ? ", 0 0 12px #FFD700" : ""}`,
    border: red ? "2px solid #b71c1c" : "2px solid #333",
    transform: selected ? "translateY(-4px) scale(1.1)" : "translateY(0) scale(1)",
    transition: "transform 0.15s, box-shadow 0.15s",
    display: "flex", alignItems: "center", justifyContent: "center",
  };

  return (
    <div style={base}>
      {king && <span style={{ fontSize: 18, lineHeight: 1, userSelect: "none" }}>♛</span>}
      {/* Shine */}
      <div style={{
        position: "absolute", top: 6, left: 8,
        width: 14, height: 8, borderRadius: "50%",
        background: "rgba(255,255,255,0.25)",
        transform: "rotate(-20deg)",
      }} />
    </div>
  );
};

/* ── Timer & Profile ────────────────────────────────────────────────────── */
const Profile: FC<{ name: string; id: string; position: "left" | "right" }> = ({ name, id, position }) => (
  <div style={position === "left" ? s.profileLeft : s.profileRight}>
    <div style={s.profileBox}>
      <div style={s.avatar}>
        <Image src="/profile.avif" alt="profile" fill style={{ objectFit: "cover", borderRadius: "50%" }} />
      </div>
      <div style={s.info}>
        <div style={s.name}>{name}</div>
        <div style={s.pid}>{id}</div>
      </div>
    </div>
  </div>
);

export default Home;

/* ── Styles ─────────────────────────────────────────────────────────────── */
const s: Record<string, React.CSSProperties> = {
  page: {
    height: "100vh", width: "100vw",
    backgroundImage: "url('/pglobby.jpg')",
    backgroundSize: "cover", backgroundPosition: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    backgroundBlendMode: "darken",
    position: "relative",
    fontFamily: "Sarabun, sans-serif",
  },
  container: {
    display: "flex", flexDirection: "column",
    alignItems: "center", justifyContent: "center",
    height: "100%", gap: 12,
  },
  boardWrapper: {
    borderRadius: 8,
    boxShadow: "0 8px 32px rgba(0,0,0,0.8), 0 0 0 6px #5C4033, 0 0 0 10px #3E2723",
    overflow: "hidden",
  },
  board: {
    display: "grid",
    gridTemplateColumns: "repeat(8, 62px)",
    gridTemplateRows: "repeat(8, 62px)",
  },
  cell: {
    width: 62, height: 62,
    display: "flex", justifyContent: "center", alignItems: "center",
    position: "relative", transition: "background 0.1s",
  },
  destDot: {
    width: 44, height: 44, borderRadius: "50%",
    position: "absolute",
    boxShadow: "0 4px 8px rgba(0,0,0,0.4)",
    border: "2px solid rgba(255,255,255,0.1)",
  },
  destOverlay: {
    position: "absolute", inset: 0,
    background: "rgba(0,255,136,0.25)",
    borderRadius: 2, zIndex: 1,
    pointerEvents: "none",
  },
  capturedBar: {
    display: "flex", alignItems: "center",
    background: "rgba(0,0,0,0.4)",
    borderRadius: 12, padding: "6px 16px",
    width: 500, minHeight: 40,
  },
  capturedPieces: {
    display: "flex", flexWrap: "wrap", gap: 4,
  },
  capturedPiece: {
    width: 22, height: 22, borderRadius: "50%",
  },
  timerBox: {
    display: "flex", alignItems: "center", gap: 12,
    background: "rgba(0,0,0,0.5)",
    padding: "8px 24px", borderRadius: 20,
  },
  timerText: {
    color: "#fff", fontWeight: 900, fontSize: 24,
    fontFamily: "monospace",
    textShadow: "0 2px 8px rgba(0,0,0,0.8)",
  },
  thinkingBadge: {
    background: "rgba(255,200,0,0.2)",
    color: "#FFD700", padding: "4px 12px",
    borderRadius: 12, fontSize: 13, fontWeight: 700,
  },
  profileLeft: { position: "absolute", top: 20, left: 20 },
  profileRight: { position: "absolute", bottom: 20, right: 20 },
  profileBox: {
    display: "flex", alignItems: "center", gap: 10,
    padding: "10px 20px",
    background: "linear-gradient(135deg, #c07a2c, #7a3d0e)",
    borderRadius: 50,
    boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
    border: "1.5px solid rgba(255,200,80,0.3)",
  },
  avatar: {
    position: "relative", width: 56, height: 56,
    borderRadius: "50%", overflow: "hidden",
    border: "2px solid rgba(255,220,100,0.5)",
  },
  info: { display: "flex", flexDirection: "column" },
  name: { fontWeight: 800, color: "#fff", fontSize: 16 },
  pid: { fontSize: 12, color: "rgba(255,220,140,0.8)" },
};