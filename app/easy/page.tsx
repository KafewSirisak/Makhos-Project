"use client";

import React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

type Piece = "red" | "black" | null;

export default function Home() {
  const router = useRouter();
  const size = 8;

  const createBoard = (): Piece[][] => {
    const board: Piece[][] = [];

    for (let row = 0; row < size; row++) {
      const currentRow: Piece[] = [];

      for (let col = 0; col < size; col++) {
        const isDark = (row + col) % 2 === 1;

        if (isDark && row < 2) currentRow.push("black");
        else if (isDark && row > 5) currentRow.push("red");
        else currentRow.push(null);
      }

      board.push(currentRow);
    }

    return board;
  };

  const boardState = createBoard();

  return (
    <div style={styles.page}>
      <div style={styles.container}>

        {/* timer บน */}
        <div style={styles.timer}>
            <Image
                src="/timer.png"
                alt="timer-bg"
                fill
                style={{ objectFit: "cover" }}
            />
            <span style={styles.timerText}>00:30</span>
        </div>

        {/* กระดาน */}
        <div style={styles.board}>
          {boardState.map((rowArr, row) =>
            rowArr.map((piece, col) => {
              const isDark = (row + col) % 2 === 1;

              return (
                <div
                  key={`${row}-${col}`}
                  style={{
                    ...styles.cell,
                    background: isDark ? "#8B5A2B" : "#DEB887",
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

        {/* Timer ล่าง */}
        <div style={styles.timer}>
            <Image
                src="/timer.png"
                alt="timer-bg"
                fill
                style={{ objectFit: "cover" }}
            />
            <span style={styles.timerText}>00:30</span>
        </div>
      </div>

      {/* โปรไฟล์ซ้าย */}
      <div style={styles.profileLeft}>
        <div style={styles.profileBox}>
          <div style={styles.avatar}>
            <Image
              src="/profile.avif"
              alt="profile"
              fill
              style={{
                objectFit: "cover",
                borderRadius: "50%",
              }}
            />
          </div>

          <div style={styles.info}>
            <div style={styles.name}>user1</div>
            <div style={styles.id}>ID: 12345678</div>
          </div>
        </div>
      </div>

      {/* โปรไฟล์ขวา */}
      <div style={styles.profileRight}>
        <div style={styles.profileBox}>
          <div style={styles.avatar}>
            <Image
              src="/profile.avif"
              alt="profile"
              fill
              style={{
                objectFit: "cover",
                borderRadius: "50%",
              }}
            />
          </div>

          <div style={styles.info}>
            <div style={styles.name}>user2</div>
            <div style={styles.id}>ID: 12345678</div>
          </div>
        </div>
      </div>
    </div>
  );
}

type Styles = {
  [key: string]: React.CSSProperties;
};

/* ------------ CSS ------------ */
const styles: Styles = {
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
    boxShadow: "0 0 20px rgba(0,0,0,0.7)",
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
    boxShadow: "0 2px 5px rgba(0,0,0,0.5)",
  },

  timer: {
  position: "relative", // ⭐ สำคัญ
  width: "200px",
  height: "100px",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
},

timerText: {
  position: "relative",
  zIndex: 1, // ⭐ ให้อยู่บนรูป
  color: "white",
  fontWeight: "bold",
  fontSize: "16px",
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
    minWidth: "200px",
    maxWidth: "240px",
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
    maxWidth: "120px",
  },

  name: {
    fontWeight: "bold",
    fontSize: "16px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },

  id: {
    fontSize: "14px",
    opacity: 0.8,
  },
};