"use client";

import { FC, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Board,
  Move,
  Piece,
  createBoard,
  getAllMoves,
  applyMove,
  countPieces,
  boardToQuery,
  numberBoardToBoard,
  isRed,
  isBlack,
  isKing,
} from "@/app/lib/makhos";

// ─── Change only this line per level ──────────────────────────────────────────
const LEVEL = "normal";
// easy | normal | hard | expert
// ──────────────────────────────────────────────────────────────────────────────

const Home: FC = () => {
  const router = useRouter();

  const [time, setTime] = useState(0);
  const [board, setBoard] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [turn, setTurn] = useState<"red" | "black">("red"); // red first
  const [aiThinking, setAiThinking] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  // For expert only — used to call /ai/learn after game ends
  const isExpert = LEVEL === "expert";

  /* ── Timer ─────────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (gameOver) return;
    const t = setInterval(() => setTime((p) => p + 1), 1000);
    return () => clearInterval(t);
  }, [gameOver]);

  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  /* ── Notify AI of result (expert only) ─────────────────────────────────── */
  const notifyAIResult = async (aiWon: boolean) => {
    if (!isExpert) return;
    try {
      await fetch("http://localhost:3001/ai/learn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: aiWon ? "win" : "lose" }),
      });
    } catch (e) {
      console.warn("[Expert RL] Could not send learn signal:", e);
    }
  };

  /* ── Check game end ─────────────────────────────────────────────────────── */
  const checkGameEnd = (b: Board): boolean => {
    const { red, black } = countPieces(b);
    // Also check if current player has no moves
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;

    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;

    if (redLost || blackLost) {
      const humanWon = blackLost;
      const result = humanWon ? "win" : "lose";
      setGameOver(true);
      notifyAIResult(!humanWon);
      setTimeout(
        () => router.push(`/level/${LEVEL}/result?result=${result}`),
        800,
      );
      return true;
    }
    return false;
  };

  /* ── Call AI ────────────────────────────────────────────────────────────── */
  const callAI = async (
    boardAfterHuman: Board,
    from: [number, number],
    to: [number, number],
  ) => {
    setAiThinking(true);
    try {
      const playerMove = `${from[0]}${from[1]}${to[0]}${to[1]}`;
      const query = boardToQuery(boardAfterHuman);
      const url = `http://localhost:3001/ai/turn/${LEVEL}/${playerMove}?${query}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`AI ${res.status}`);
      const data = await res.json();
      console.log("[AI]", data);
      const newBoard = numberBoardToBoard(data.board, boardAfterHuman);
      setBoard(newBoard);
      if (!checkGameEnd(newBoard)) setTurn("red");
    } catch (err) {
      console.error("[AI] failed:", err);
      setTurn("red");
    } finally {
      setAiThinking(false);
    }
  };

  /* ── Handle click ───────────────────────────────────────────────────────── */
  const handleClick = (row: number, col: number) => {
    if (aiThinking || turn !== "red" || gameOver) return;

    const piece = board[row][col];

    /* Clicked own piece → select it and compute its legal moves */
    if (piece && isRed(piece)) {
      const allMoves = getAllMoves(board, "red");
      const pieceMoves = allMoves.filter(
        (m) => m.path[0][0] === row && m.path[0][1] === col,
      );
      setSelected([row, col]);
      setValidMoves(pieceMoves);
      return;
    }

    /* Clicked a destination → check if it matches a valid move */
    if (selected) {
      const move = validMoves.find((m) => {
        const [tr, tc] = m.path[m.path.length - 1];
        return tr === row && tc === col;
      });

      if (move) {
        const newBoard = applyMove(board, move);
        setBoard(newBoard);
        setSelected(null);

        const next_turn = turn === "red" ? "black" : "red";
        console.log(next_turn);
        setTurn(next_turn);

        // if (next_turn === "black") {
        //   setTimeout(() => {
        //     // AI เดินแบบสุ่ม
            
        //   }, 1000);
        // }
        setValidMoves([]);

        if (!checkGameEnd(newBoard)) {
          const [fr, fc] = move.path[0];
          const [tr, tc] = move.path[move.path.length - 1];
          callAI(newBoard, [fr, fc], [tr, tc]);
        }

        return;
      }

      /* Clicked somewhere else → deselect */
      setSelected(null);
      setValidMoves([]);
    }
  };

  /* ── Highlight helpers ──────────────────────────────────────────────────── */
  const isSelected = (r: number, c: number) =>
    selected?.[0] === r && selected?.[1] === c;
  const isValidDest = (r: number, c: number) =>
    validMoves.some(
      (m) =>
        m.path[m.path.length - 1][0] === r &&
        m.path[m.path.length - 1][1] === c,
    );

  const { red, black } = countPieces(board);

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <Timer minutes={minutes} seconds={seconds} />

        {aiThinking && (
          <div style={styles.thinkingBadge}>🤖 AI is thinking...</div>
        )}

        {/* Board */}
        <div style={styles.board}>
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
                    ...styles.cell,
                    background: isDark ? "#8B5A2B" : "#DEB887",
                    outline: selCell
                      ? "3px solid yellow"
                      : destCell
                        ? "3px solid lime"
                        : "none",
                    cursor:
                      turn === "red" && !aiThinking && !gameOver
                        ? "pointer"
                        : "default",
                  }}
                >
                  {/* Valid destination dot */}
                  {destCell && !piece && <div style={styles.destDot} />}

                  {/* Piece */}
                  {piece && <PieceView piece={piece} />}
                </div>
              );
            }),
          )}
        </div>

        <div style={{ color: "white", fontWeight: "bold" }}>
          🔴 Red: {red} | ⚫ Black: {black}
        </div>

        <div
          style={{
            color: turn === "red" ? "#ff6b6b" : "#aaa",
            fontWeight: "bold",
          }}
        >
          {gameOver
            ? "Game Over"
            : aiThinking
              ? "⚫ AI is thinking..."
              : turn === "red"
                ? "🔴 Your turn"
                : "⚫ AI's turn"}
        </div>

        <Timer minutes={minutes} seconds={seconds} />
      </div>

      <Profile position="left" name="user1" id="12345678" />
      <Profile position="right" name="user2" id="12345678" />
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────────────────────
   PIECE RENDERER
   Normal piece = single circle
   Makhos (king) = two stacked circles
───────────────────────────────────────────────────────────────────────────── */
const PieceView: FC<{ piece: Piece }> = ({ piece }) => {
  const color = isRed(piece) ? "#e53935" : "#222";
  const border = isRed(piece) ? "2px solid #b71c1c" : "2px solid #555";

  if (isKing(piece)) {
    return (
      <div style={{ position: "relative", width: 44, height: 44 }}>
        {/* Bottom disc */}
        <div
          style={{
            ...styles.piece,
            background: color,
            border,
            position: "absolute",
            top: 6,
            left: 2,
          }}
        />
        {/* Top disc (offset) */}
        <div
          style={{
            ...styles.piece,
            background: color,
            border,
            position: "absolute",
            top: 0,
            left: 2,
            boxShadow: "0 2px 6px rgba(0,0,0,0.5)",
          }}
        />
        {/* Crown indicator */}
        <div
          style={{
            position: "absolute",
            top: 2,
            left: 10,
            fontSize: 14,
            zIndex: 2,
          }}
        >
          ♛
        </div>
      </div>
    );
  }

  return <div style={{ ...styles.piece, background: color, border }} />;
};

/* ─────────────────────────────────────────────────────────────────────────────
   SUB-COMPONENTS
───────────────────────────────────────────────────────────────────────────── */
const Timer: FC<{ minutes: number; seconds: number }> = ({
  minutes,
  seconds,
}) => (
  <div style={styles.timer}>
    <Image src="/timer.png" alt="timer" fill style={{ objectFit: "cover" }} />
    <span style={styles.timerText}>
      {`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`}
    </span>
  </div>
);

const Profile: FC<{ name: string; id: string; position: "left" | "right" }> = ({
  name,
  id,
  position,
}) => (
  <div style={position === "left" ? styles.profileLeft : styles.profileRight}>
    <div style={styles.profileBox}>
      <div style={styles.avatar}>
        <Image
          src="/profile.avif"
          alt="profile"
          fill
          style={{ objectFit: "cover", borderRadius: "50%" }}
        />
      </div>
      <div style={styles.info}>
        <div style={styles.name}>{name}</div>
        <div style={styles.id}>ID: {id}</div>
      </div>
    </div>
  </div>
);

export default Home;

/* ─────────────────────────────────────────────────────────────────────────────
   STYLES
───────────────────────────────────────────────────────────────────────────── */
const styles: Record<string, React.CSSProperties> = {
  page: {
    height: "100vh",
    backgroundImage: "url('/pglobby.jpg')",
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    backgroundBlendMode: "darken",
    position: "relative",
  },
  container: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    gap: "10px",
  },
  board: {
    display: "grid",
    gridTemplateColumns: "repeat(8, 60px)",
    gridTemplateRows: "repeat(8, 60px)",
    border: "6px solid #5C4033",
  },
  cell: {
    width: "60px",
    height: "60px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  piece: { width: "40px", height: "40px", borderRadius: "50%" },
  destDot: {
    width: "16px",
    height: "16px",
    borderRadius: "50%",
    background: "rgba(0,255,0,0.5)",
    position: "absolute",
  },
  timer: {
    position: "relative",
    width: "200px",
    height: "100px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
  },
  timerText: {
    position: "relative",
    zIndex: 1,
    color: "white",
    fontWeight: "bold",
  },
  thinkingBadge: {
    background: "rgba(0,0,0,0.7)",
    color: "#fff",
    padding: "6px 18px",
    borderRadius: "20px",
    fontSize: "14px",
  },
  profileLeft: { position: "absolute", top: "20px", left: "20px" },
  profileRight: { position: "absolute", bottom: "20px", right: "20px" },
  profileBox: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "12px 20px",
    background: "linear-gradient(135deg, #c07a2c, #8a4d12)",
    borderRadius: "50px",
  },
  avatar: {
    position: "relative",
    width: "70px",
    height: "70px",
    borderRadius: "50%",
    overflow: "hidden",
  },
  info: { display: "flex", flexDirection: "column" },
  name: { fontWeight: "bold" },
  id: { fontSize: "14px" },
};
