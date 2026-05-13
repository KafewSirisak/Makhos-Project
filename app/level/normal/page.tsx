"use client";

import { FC, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

type Piece = "red" | "black" | null;
type Board = Piece[][];

const SIZE = 8;

/* ---------- สร้างกระดาน ---------- */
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

const Home: FC = () => {
  const router = useRouter();

  const [time, setTime] = useState<number>(0);
  const [boardState, setBoardState] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [turn, setTurn] = useState<"red" | "black">("red");

  /* ---------- timer ---------- */
  useEffect(() => {
    const timer = setInterval(() => {
      setTime((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  /* ---------- นับหมาก ---------- */
  const countPieces = (board: Board) => {
    let red = 0;
    let black = 0;

    board.forEach((row) => {
      row.forEach((cell) => {
        if (cell === "red") red++;
        if (cell === "black") black++;
      });
    });

    return { red, black };
  };

  /* ---------- เช็คจบเกม ---------- */
  const checkGameEnd = (board: Board) => {
    const { red, black } = countPieces(board);

    if (red === 0 || black === 0) {
      const result = red > black ? "win" : "lose"; // 🔴 คือผู้เล่น
      setTimeout(() => {
        router.push(`/level/normal/result?result=${result}`);
      }, 800);
    }
  };

  /* ---------- click ---------- */
  const handleClick = (row: number, col: number) => {
    const piece = boardState[row][col];

    // เลือกหมาก
    if (piece && piece === turn) {
      setSelected({ row, col });
      return;
    }

    if (selected) {
      const newBoard = boardState.map((r) => [...r]);

      const from = selected;
      const to = { row, col };

      const movingPiece = newBoard[from.row][from.col];
      if (!movingPiece) return;

      const dr = to.row - from.row;
      const dc = to.col - from.col;

      // เดิน
      if (Math.abs(dr) === 1 && Math.abs(dc) === 1 && !newBoard[to.row][to.col]) {
        newBoard[to.row][to.col] = movingPiece;
        newBoard[from.row][from.col] = null;

        setBoardState(newBoard);
        setSelected(null);
        const next_turn = turn === "red" ? "black" : "red";
        console.log(next_turn);
        setTurn(next_turn);

        if (next_turn === "black") {
          setTimeout(() => {
            // AI เดินแบบสุ่ม
            
          }, 1000);
        }
        
        checkGameEnd(newBoard);
        return;
      }

      // กิน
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
          setTurn(turn === "red" ? "black" : "red");

          checkGameEnd(newBoard);
        }
      }
    }
  };

  const { red, black } = countPieces(boardState);

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <Timer minutes={minutes} seconds={seconds} />

        {/* กระดาน */}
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
            })
          )}
        </div>

        {/* จำนวนหมาก */}
        <div style={{ color: "white", fontWeight: "bold" }}>
          🔴 Red: {red} | ⚫ Black: {black}
        </div>

        <Timer minutes={minutes} seconds={seconds} />
      </div>

      <Profile position="left" name="user1" id="12345678" />
      <Profile position="right" name="user2" id="12345678" />
    </div>
  );
};

/* ---------- Timer ---------- */
const Timer: FC<{ minutes: number; seconds: number }> = ({ minutes, seconds }) => (
  <div style={styles.timer}>
    <Image src="/timer.png" alt="timer-bg" fill style={{ objectFit: "cover" }} />
    <span style={styles.timerText}>
      {`${minutes.toString().padStart(2, "0")}:${seconds
        .toString()
        .padStart(2, "0")}`}
    </span>
  </div>
);

/* ---------- Profile ---------- */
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

/* ---------- Styles ---------- */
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
    cursor: "pointer",
  },
  piece: {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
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
  profileLeft: {
    position: "absolute",
    top: "20px",
    left: "20px",
  },
  profileRight: {
    position: "absolute",
    bottom: "20px",
    right: "20px",
  },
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
  info: {
    display: "flex",
    flexDirection: "column",
  },
  name: {
    fontWeight: "bold",
  },
  id: {
    fontSize: "14px",
  },
};                           