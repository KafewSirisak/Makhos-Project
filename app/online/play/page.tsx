"use client";

import { FC, useEffect, useRef, useState, useCallback } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Board, Move, Piece, createBoard, getAllMoves, applyMove,
  countPieces, isRed, isKing,
} from "@/app/lib/makhos";

// ── WebSocket message types ───────────────────────────────────────────────────
type WsMsg =
  | { type: "waiting" }
  | { type: "matched"; color: "red" | "black"; opponentId: number; opponentName: string }
  | { type: "move"; from: [number, number]; to: [number, number] }
  | { type: "game_over"; winner: "red" | "black" }
  | { type: "opponent_disconnected" };

// ── Main Component ────────────────────────────────────────────────────────────
const Home: FC = () => {
  const router = useRouter();

  // game state
  const [board, setBoard] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [turn, setTurn] = useState<"red" | "black">("red");
  const [gameOver, setGameOver] = useState(false);
  const [capturedRed, setCapturedRed] = useState<Piece[]>([]);
  const [capturedBlack, setCapturedBlack] = useState<Piece[]>([]);

  // multiplayer state
  const [myColor, setMyColor] = useState<"red" | "black" | null>(null);
  const [status, setStatus] = useState<"connecting" | "waiting" | "playing" | "over">("connecting");
  const [opponentId, setOpponentId] = useState<number | null>(null);
  const [opponentName, setOpponentName] = useState("คู่ต่อสู้");
  const [myName, setMyName] = useState("คุณ");
  const [myId, setMyId] = useState<number | null>(null);
  const [disconnected, setDisconnected] = useState(false);

  // refs เพื่อให้ใช้ใน callback ได้โดยไม่ต้อง re-render
  const myColorRef = useRef<"red" | "black" | null>(null);
  const myIdRef = useRef<number | null>(null);
  const opponentIdRef = useRef<number | null>(null);
  const turnRef = useRef<"red" | "black">("red");

  // timer
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (status !== "playing" || gameOver) return;
    const t = setInterval(() => setTime(p => p + 1), 1000);
    return () => clearInterval(t);
  }, [status, gameOver]);
  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  const wsRef = useRef<WebSocket | null>(null);

  // ── ดึง user info ──────────────────────────────────────────────────────────
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    fetch("http://localhost:8000/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(d => {
        setMyId(d.id);
        myIdRef.current = d.id;
        setMyName(d.name ?? "คุณ");
      })
      .catch(console.error);
  }, []);

  // ── Submit ELO ────────────────────────────────────────────────────────────
  const submitGameResult = useCallback(async (winner: "red" | "black") => {
    const uid = myIdRef.current;
    const color = myColorRef.current;
    const oid = opponentIdRef.current;
    if (!uid || !color || !oid) return;
    const token = localStorage.getItem("token");
    const won = winner === color;
    try {
      const res = await fetch("http://localhost:8000/game/result", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token ?? ""}`,
        },
        body: JSON.stringify({ userId: uid, opponentId: oid, won }),
      });
      const data = await res.json();
      const delta: number = data.delta ?? 0;
      const sign = delta >= 0 ? "+" : "";
      setTimeout(() => {
        router.push(`/multiplayer/result?result=${won ? "win" : "lose"}&eloDelta=${sign}${delta}`);
      }, 1000);
    } catch (e) {
      console.error("[ELO] failed:", e);
    }
  }, [router]);

  // ── Check Game End ────────────────────────────────────────────────────────
  const checkGameEnd = useCallback((b: Board): boolean => {
    const { red, black } = countPieces(b);
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;
    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;
    if (redLost || blackLost) {
      const winner = blackLost ? "red" : "black";
      wsRef.current?.send(JSON.stringify({ type: "game_over", winner }));
      setGameOver(true);
      setStatus("over");
      submitGameResult(winner);
      return true;
    }
    return false;
  }, [submitGameResult]);

  // ── เปิด WebSocket ─────────────────────────────────────────────────────────
  useEffect(() => {
    const token = localStorage.getItem("token");
    const ws = new WebSocket(`ws://localhost:8000/ws/game?token=${token ?? ""}`);
    wsRef.current = ws;

    ws.onopen = () => setStatus("waiting");

    ws.onmessage = (e) => {
      const msg: WsMsg = JSON.parse(e.data);

      if (msg.type === "waiting") {
        setStatus("waiting");
      }

      if (msg.type === "matched") {
        myColorRef.current = msg.color;
        opponentIdRef.current = msg.opponentId;
        setMyColor(msg.color);
        setOpponentId(msg.opponentId);
        setOpponentName(msg.opponentName ?? "คู่ต่อสู้");
        setStatus("playing");
      }

      if (msg.type === "move") {
        const currentTurn = turnRef.current;
        const opColor = currentTurn === "red" ? "black" : "red";

        setBoard(prev => {
          const allMoves = getAllMoves(prev, opColor);
          const matched = allMoves.find(m =>
            m.path[0][0] === msg.from[0] &&
            m.path[0][1] === msg.from[1] &&
            m.path[m.path.length - 1][0] === msg.to[0] &&
            m.path[m.path.length - 1][1] === msg.to[1]
          );
          if (!matched) return prev;

          const before = countPieces(prev);
          const newBoard = applyMove(prev, matched);
          const after = countPieces(newBoard);

          if (opColor === "black") {
            const diff = before.red - after.red;
            if (diff > 0) setCapturedRed(p => [...p, ...Array(diff).fill("r")]);
          } else {
            const diff = before.black - after.black;
            if (diff > 0) setCapturedBlack(p => [...p, ...Array(diff).fill("b")]);
          }

          return newBoard;
        });

        const nextTurn = currentTurn === "red" ? "black" : "red";
        turnRef.current = nextTurn;
        setTurn(nextTurn);
      }

      if (msg.type === "game_over") {
        setGameOver(true);
        setStatus("over");
        submitGameResult(msg.winner);
      }

      if (msg.type === "opponent_disconnected") {
        setDisconnected(true);
        setGameOver(true);
        setStatus("over");
      }
    };

    ws.onclose = () => {
      setDisconnected(prev => {
        if (!prev) return true;
        return prev;
      });
    };

    return () => ws.close();
  }, [submitGameResult]);

  // ── Handle Click ──────────────────────────────────────────────────────────
  const handleClick = (row: number, col: number) => {
    if (gameOver || status !== "playing" || !myColor) return;
    if (turn !== myColor) return;

    const piece = board[row][col];
    const isMyPiece = myColor === "red"
      ? piece && isRed(piece)
      : piece && !isRed(piece);

    if (isMyPiece) {
      const allMoves = getAllMoves(board, myColor);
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

        if (myColor === "red") {
          const diff = before.black - after.black;
          if (diff > 0) setCapturedBlack(p => [...p, ...Array(diff).fill("b")]);
        } else {
          const diff = before.red - after.red;
          if (diff > 0) setCapturedRed(p => [...p, ...Array(diff).fill("r")]);
        }

        setBoard(newBoard);
        setSelected(null);
        setValidMoves([]);

        const [fr, fc] = move.path[0];
        const [tr, tc] = move.path[move.path.length - 1];
        wsRef.current?.send(JSON.stringify({ type: "move", from: [fr, fc], to: [tr, tc] }));

        if (!checkGameEnd(newBoard)) {
          const nextTurn = myColor === "red" ? "black" : "red";
          turnRef.current = nextTurn;
          setTurn(nextTurn);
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

  const myTurn = myColor !== null && turn === myColor && status === "playing" && !gameOver;

  const renderOverlay = () => {
    if (status === "connecting") return <Overlay emoji="🔌" text="กำลังเชื่อมต่อ..." />;
    if (status === "waiting") return <Overlay emoji="⏳" text="รอคู่ต่อสู้..." sub="กำลังค้นหาคู่แข่ง" />;
    if (disconnected && status !== "over") return <Overlay emoji="❌" text="คู่ต่อสู้ออกจากเกม" sub="เกมจบลงแล้ว" />;
    return null;
  };

  return (
    <div style={s.page}>
      {renderOverlay()}
      <div style={s.container}>
        <CapturedBar pieces={capturedBlack} color="black" />

        <div style={s.timerBox}>
          <span style={s.timerText}>
            {`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`}
          </span>
          {status === "playing" && (
            <span style={{
              ...s.turnBadge,
              background: myTurn ? "rgba(0,200,100,0.2)" : "rgba(255,100,100,0.2)",
              color: myTurn ? "#00e676" : "#ff5252",
            }}>
              {myTurn ? "🟢 เทิร์นของคุณ" : "🔴 รอคู่ต่อสู้..."}
            </span>
          )}
        </div>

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
                      background: isDark ? (selCell ? "#a0522d" : "#6B3A2A") : "#F0D9B5",
                      boxShadow: isDark ? "inset 0 2px 4px rgba(0,0,0,0.4)" : "inset 0 1px 2px rgba(255,255,255,0.3)",
                      outline: selCell ? "3px solid #e6c50a" : "none",
                      cursor: myTurn ? "pointer" : "default",
                    }}
                  >
                    {destCell && !piece && (
                      <div style={{
                        ...s.destDot,
                        background: myColor === "red"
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

        <CapturedBar pieces={capturedRed} color="red" />
      </div>

      <Profile position="left" name={opponentName} id={opponentId ? `#${opponentId}` : "..."} color={myColor === "red" ? "black" : "red"} />
      <Profile position="right" name={myName} id={myId ? `#${myId}` : "..."} color={myColor ?? "red"} />
    </div>
  );
};

/* ── Overlay ─────────────────────────────────────────────────────────────── */
const Overlay: FC<{ emoji: string; text: string; sub?: string }> = ({ emoji, text, sub }) => (
  <div style={s.overlay}>
    <div style={s.overlayBox}>
      <div style={{ fontSize: 48 }}>{emoji}</div>
      <div style={{ color: "#fff", fontSize: 22, fontWeight: 800 }}>{text}</div>
      {sub && <div style={{ color: "rgba(255,255,255,0.6)", fontSize: 14 }}>{sub}</div>}
    </div>
  </div>
);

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
const Profile: FC<{ name: string; id: string; position: "left" | "right"; color: "red" | "black" }> = ({ name, id, position, color }) => (
  <div style={position === "left" ? s.profileLeft : s.profileRight}>
    <div style={s.profileBox}>
      <div style={s.avatar}>
        <Image src="/profile.avif" alt="profile" fill style={{ objectFit: "cover", borderRadius: "50%" }} />
        <div style={{
          position: "absolute", bottom: 0, right: 0,
          width: 16, height: 16, borderRadius: "50%",
          background: color === "red" ? "#c62828" : "#111",
          border: "2px solid #fff",
        }} />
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
  overlay: {
    position: "fixed", inset: 0, zIndex: 50,
    background: "rgba(0,0,0,0.75)",
    display: "flex", alignItems: "center", justifyContent: "center",
  },
  overlayBox: {
    display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 20, padding: "40px 60px",
    backdropFilter: "blur(12px)",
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
  capturedBar: {
    display: "flex", alignItems: "center",
    background: "rgba(0,0,0,0.4)",
    borderRadius: 12, padding: "6px 16px",
    width: 500, minHeight: 40,
  },
  capturedPieces: { display: "flex", flexWrap: "wrap", gap: 4 },
  capturedPiece: { width: 22, height: 22, borderRadius: "50%" },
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
  turnBadge: {
    padding: "4px 12px", borderRadius: 12, fontSize: 13, fontWeight: 700,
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