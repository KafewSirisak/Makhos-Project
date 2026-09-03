"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Board, Piece, createBoard, isRed, isKing,
} from "@/app/lib/makhos";

const OnlineGamePage: FC = () => {
  const router = useRouter();
  const [board] = useState<Board>(createBoard());

  return (
    <div style={s.page}>
      <div style={s.container}>

        {/* โปรไฟล์ฝั่งตรงข้าม (บน) */}
        <Profile name="TEP" id="87654321" />

        {/* กระดาน */}
        <div style={s.boardWrapper}>
          <div style={s.board}>
            {board.map((rowArr, row) =>
              rowArr.map((piece, col) => {
                const isDark = (row + col) % 2 === 1;
                return (
                  <div
                    key={`${row}-${col}`}
                    style={{
                      ...s.cell,
                      background: isDark ? "#6B3A2A" : "#F0D9B5",
                      boxShadow: isDark
                        ? "inset 0 2px 4px rgba(0,0,0,0.4)"
                        : "inset 0 1px 2px rgba(255,255,255,0.3)",
                    }}
                  >
                    {piece && <PieceView piece={piece} />}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* โปรไฟล์ตัวเอง (ล่าง) */}
        <Profile name="Haowplee" id="12345678" />

      </div>

      {/* ปุ่มออก */}
      <div style={s.backBtn} onClick={() => router.back()}>
        <Image src="/btnre.png" fill alt="back" style={{ objectFit: "cover" }} />
        <div style={s.backIcon}>
          <Image src="/retrun.png" width={32} height={32} alt="return" />
        </div>
      </div>

    </div>
  );
};

/* ── Piece ───────────────────────────────────────────────────────────────── */
const PieceView: FC<{ piece: Piece }> = ({ piece }) => {
  const red = isRed(piece);
  const king = isKing(piece);

  return (
    <div style={{
      width: 44, height: 44, borderRadius: "50%",
      background: red
        ? "radial-gradient(circle at 35% 30%, #ff8a80, #c62828)"
        : "radial-gradient(circle at 35% 30%, #616161, #111111)",
      boxShadow: red
        ? "0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #7f0000, inset 0 2px 4px rgba(255,150,150,0.4)"
        : "0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #000, inset 0 2px 4px rgba(255,255,255,0.1)",
      border: red ? "2px solid #b71c1c" : "2px solid #333",
      display: "flex", alignItems: "center", justifyContent: "center",
      position: "relative",
    }}>
      {king && <span style={{ fontSize: 18, userSelect: "none" }}>♛</span>}
      <div style={{
        position: "absolute", top: 6, left: 8,
        width: 14, height: 8, borderRadius: "50%",
        background: "rgba(255,255,255,0.25)",
        transform: "rotate(-20deg)",
      }} />
    </div>
  );
};

/* ── Profile ─────────────────────────────────────────────────────────────── */
const Profile: FC<{ name: string; id: string }> = ({ name, id }) => (
  <div style={s.profileBox}>
    <div style={s.avatar}>
      <Image src="/profile.avif" alt="profile" fill
        style={{ objectFit: "cover", borderRadius: "50%" }} />
    </div>
    <div style={s.info}>
      <div style={s.name}>{name}</div>
      <div style={s.pid}>{id}</div>
    </div>
  </div>
);

export default OnlineGamePage;

/* ── Styles ──────────────────────────────────────────────────────────────── */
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
    height: "100%", gap: 16,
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
    position: "relative",
  },
  profileBox: {
    display: "flex", alignItems: "center", gap: 10,
    padding: "10px 24px",
    background: "linear-gradient(135deg, #c07a2c, #7a3d0e)",
    borderRadius: 50,
    boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
    border: "1.5px solid rgba(255,200,80,0.3)",
  },
  avatar: {
    position: "relative", width: 52, height: 52,
    borderRadius: "50%", overflow: "hidden",
    border: "2px solid rgba(255,220,100,0.5)",
  },
  info: { display: "flex", flexDirection: "column" },
  name: { fontWeight: 800, color: "#fff", fontSize: 16 },
  pid: { fontSize: 12, color: "rgba(255,220,140,0.8)" },
  backBtn: {
    position: "absolute", top: 20, left: 20,
    width: 60, height: 60, cursor: "pointer",
  },
  backIcon: {
    position: "absolute", top: "50%", left: "50%",
    transform: "translate(-50%, -50%)", zIndex: 2,
  },
};