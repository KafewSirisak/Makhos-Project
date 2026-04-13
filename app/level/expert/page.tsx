"use client";

import { FC, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

// ✅ EXPERT — depth=4, no random mistakes, uses RL learned weights
const LEVEL = "expert";

type Piece = "red" | "black" | null;
type Board = Piece[][];
const SIZE = 8;

const createBoard = (): Board => {
  const board: Board = [];
  for (let row = 0; row < SIZE; row++) {
    const currentRow: Piece[] = [];
    for (let col = 0; col < SIZE; col++) {
      const isDark = (row + col) % 2 === 1;
      if (isDark && row < 2) currentRow.push("black");
      else if (isDark && row > 5) currentRow.push("red");
      else currentRow.push(null);
    }
    board.push(currentRow);
  }
  return board;
};

const boardToQuery = (board: Board): string =>
  board
    .flatMap((row, r) =>
      row.map((cell, c) => {
        const val = cell === "red" ? 1 : cell === "black" ? 2 : 0;
        return `[${r}][${c}]=${val}`;
      }),
    )
    .join("&");

const numberBoardToBoard = (
  nb: number[][] | undefined,
  fallback: Board,
): Board => {
  if (!nb || !Array.isArray(nb)) {
    console.error("[AI] Unexpected board format:", nb);
    return fallback;
  }
  return nb.map((row) =>
    row.map((cell) => (cell === 1 ? "red" : cell === 2 ? "black" : null)),
  );
};

const Home: FC = () => {
  const router = useRouter();
  const [time, setTime] = useState<number>(0);
  const [boardState, setBoardState] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(
    null,
  );
  const [turn, setTurn] = useState<"red" | "black">("red");
  const [aiThinking, setAiThinking] = useState(false);
  const [gameOver, setGameOver] = useState(false);

  useEffect(() => {
    if (gameOver) return;
    const timer = setInterval(() => setTime((p) => p + 1), 1000);
    return () => clearInterval(timer);
  }, [gameOver]);

  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  const countPieces = (board: Board) => {
    let red = 0,
      black = 0;
    board.forEach((row) =>
      row.forEach((cell) => {
        if (cell === "red") red++;
        if (cell === "black") black++;
      }),
    );
    return { red, black };
  };

  // ✅ EXPERT ONLY — tell AI the result so it can update its weights
  const notifyAIResult = async (aiWon: boolean) => {
    try {
      await fetch("http://localhost:3001/ai/learn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: aiWon ? "win" : "lose" }),
      });
      console.log(
        `[Expert RL] AI learned from game — AI ${aiWon ? "won ✅" : "lost ❌"}`,
      );
    } catch (e) {
      console.warn("[Expert RL] Could not send learn signal:", e);
    }
  };

  const checkGameEnd = (board: Board): boolean => {
    const { red, black } = countPieces(board);
    if (red === 0 || black === 0) {
      const humanWon = red > black;
      const result = humanWon ? "win" : "lose";
      setGameOver(true);
      notifyAIResult(!humanWon); // ✅ AI learns here
      setTimeout(
        () => router.push(`/level/${LEVEL}/result?result=${result}`),
        800,
      );
      return true;
    }
    return false;
  };

  const callAI = async (
    boardAfterHuman: Board,
    from: { row: number; col: number },
    to: { row: number; col: number },
  ) => {
    setAiThinking(true);
    try {
      const playerMove = `${from.row}${from.col}${to.row}${to.col}`;
      const query = boardToQuery(boardAfterHuman);
      const url = `http://localhost:3001/ai/turn/${LEVEL}/${playerMove}?${query}`;
      const res = await fetch(url, { method: "GET" });
      if (!res.ok) throw new Error(`AI error: ${res.status}`);
      const data = await res.json();
      console.log("[AI] Response:", data);
      const newBoard = numberBoardToBoard(data.board, boardAfterHuman);
      setBoardState(newBoard);
      if (!checkGameEnd(newBoard)) setTurn("red");
    } catch (err) {
      console.error("[AI] Fetch failed:", err);
      setTurn("red");
    } finally {
      setAiThinking(false);
    }
  };

  const handleClick = (row: number, col: number) => {
    if (aiThinking || turn !== "red" || gameOver) return;
    const piece = boardState[row][col];
    if (piece === "red") {
      setSelected({ row, col });
      return;
    }
    if (!selected) return;

    const newBoard = boardState.map((r) => [...r]);
    const from = selected;
    const to = { row, col };
    const movingPiece = newBoard[from.row][from.col];
    if (!movingPiece) return;

    const dr = to.row - from.row;
    const dc = to.col - from.col;

    if (Math.abs(dr) === 1 && Math.abs(dc) === 1 && !newBoard[to.row][to.col]) {
      newBoard[to.row][to.col] = movingPiece;
      newBoard[from.row][from.col] = null;
      setBoardState(newBoard);
      setSelected(null);
      if (!checkGameEnd(newBoard)) {
        setTurn("black");
        callAI(newBoard, from, to);
      }
      return;
    }

    if (Math.abs(dr) === 2 && Math.abs(dc) === 2) {
      const midRow = (from.row + to.row) / 2;
      const midCol = (from.col + to.col) / 2;
      const middlePiece = newBoard[midRow][midCol];
      if (
        middlePiece &&
        middlePiece !== movingPiece &&
        !newBoard[to.row][to.col]
      ) {
        newBoard[to.row][to.col] = movingPiece;
        newBoard[from.row][from.col] = null;
        newBoard[midRow][midCol] = null;
        setBoardState(newBoard);
        setSelected(null);
        if (!checkGameEnd(newBoard)) {
          setTurn("black");
          callAI(newBoard, from, to);
        }
      }
    }
  };

  const { red, black } = countPieces(boardState);

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <Timer minutes={minutes} seconds={seconds} />
        {aiThinking && (
          <div style={styles.thinkingBadge}>🤖 AI is thinking...</div>
        )}
        <div style={styles.board}>
          {boardState.map((rowArr, row) =>
            rowArr.map((piece, col) => {
              const isDark = (row + col) % 2 === 1;
              return (
                <div
                  key={`${row}-${col}`}
                  onClick={() => handleClick(row, col)}
                  style={{
                    ...styles.cell,
                    background: isDark ? "#8B5A2B" : "#DEB887",
                    outline:
                      selected?.row === row && selected?.col === col
                        ? "3px solid yellow"
                        : "none",
                    cursor:
                      turn === "red" && !aiThinking && !gameOver
                        ? "pointer"
                        : "not-allowed",
                  }}
                >
                  {piece && (
                    <div
                      style={{
                        ...styles.piece,
                        background: piece === "red" ? "#e53935" : "#222",
                      }}
                    />
                  )}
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

const Timer: FC<{ minutes: number; seconds: number }> = ({
  minutes,
  seconds,
}) => (
  <div style={styles.timer}>
    <Image
      src="/timer.png"
      alt="timer-bg"
      fill
      style={{ objectFit: "cover" }}
    />
    <span style={styles.timerText}>
      {`${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`}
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
  },
  piece: {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    transition: "opacity 0.3s",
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
