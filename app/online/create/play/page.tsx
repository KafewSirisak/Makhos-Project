"use client";

import { FC, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Board, Move, Piece, createBoard, getAllMoves, countPieces, isRed, isKing,
} from "@/app/lib/makhos";

const OnlineGamePage: FC = () => {
  const router = useRouter();

  // game state
  const [board, setBoard] = useState<Board>(createBoard());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [turn, setTurn] = useState<"red" | "black">("red");
  const [gameOver, setGameOver] = useState(false);

  // multiplayer state
  const [myColor, setMyColor] = useState<"red" | "black" | null>(null);
  const [status, setStatus] = useState<"connecting" | "playing" | "over">("connecting");
  const [opponentId, setOpponentId] = useState<number | null>(null);
  const [opponentName, setOpponentName] = useState("คู่ต่อสู้");
  const [myName, setMyName] = useState("คุณ");
  const [myId, setMyId] = useState<number | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);

  // refs เพื่อให้ใช้ใน callback ได้โดยไม่ต้อง re-render
  const myColorRef = useRef<"red" | "black" | null>(null);
  const myIdRef = useRef<number | null>(null);
  const opponentIdRef = useRef<number | null>(null);
  const turnRef = useRef<"red" | "black">("red");
  const sessionIdRef = useRef<string | null>(null);
  const myNameRef = useRef<string>("คุณ");
  const wsRef = useRef<WebSocket | null>(null);

  // ── Submit ELO ────────────────────────────────────────────────────────────
  const submitGameResult = useCallback(async (winner: "red" | "black") => {
    const uid = myIdRef.current;
    const color = myColorRef.current;
    const oid = opponentIdRef.current;
    if (!uid || !color || !oid) return; // opponentId ไม่รู้จริง (ระบบยังไม่ส่ง userId ของคู่แข่งมา) — ข้ามการบันทึก ELO
    const token = localStorage.getItem("token");
    const won = winner === color;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/game/result`, {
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

  // ── Check Game End (ตรวจฝั่ง client แล้วแจ้ง server ให้ broadcast ให้อีกฝั่งด้วย) ──
  const checkGameEnd = useCallback((b: Board): boolean => {
    const { red, black } = countPieces(b);
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;
    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;
    if (redLost || blackLost) {
      const winner = blackLost ? "red" : "black";
      wsRef.current?.send(JSON.stringify({
        type: "game_over",
        payload: { sessionId: sessionIdRef.current, winner },
      }));
      setGameOver(true);
      setStatus("over");
      submitGameResult(winner);
      return true;
    }
    return false;
  }, [submitGameResult]);

  // ── เปิด WebSocket แล้ว rejoin เข้า session เดิม ─────────────────────────────
  const connectWebSocket = useCallback((name: string, sessionId: string) => {
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "";
    const wsUrl = backendUrl.replace(/^http/, "ws");
    const ws = new WebSocket(`${wsUrl}/ws/game?name=${encodeURIComponent(name)}`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "rejoin", payload: { sessionId } }));
    };

    ws.onmessage = (e) => {
      const raw = JSON.parse(e.data);
      const type: string = raw.type;
      const data = typeof raw.payload === "string" ? JSON.parse(raw.payload) : raw.payload;

      if (type === "game_start") {
        myColorRef.current = data.color;
        setMyColor(data.color);
        setOpponentName(data.opponent || "คู่ต่อสู้");
        if (data.board) setBoard(data.board);
        const t = data.turn ?? "red";
        turnRef.current = t;
        setTurn(t);
        setStatus("playing");
      }

      if (type === "move_made") {
        setBoard(data.board);
        turnRef.current = data.turn;
        setTurn(data.turn);
        checkGameEnd(data.board);
      }

      if (type === "game_over") {
        setGameOver(true);
        setStatus("over");
        const winnerColor: "red" | "black" =
          data.winner === myNameRef.current
            ? (myColorRef.current ?? "red")
            : (myColorRef.current === "red" ? "black" : "red");
        submitGameResult(winnerColor);
      }

      if (type === "error") {
        console.error("WS error:", data?.message);
        setWsError(data?.message ?? "เกิดข้อผิดพลาด");
      }
    };

    ws.onclose = () => {
      // ไม่ต้อง set state ซ้ำถ้าจบเกมแบบปกติไปแล้ว
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitGameResult, checkGameEnd]);

  // ── ดึง user info แล้วค่อยเปิด WebSocket ──────────────────────────────────
  useEffect(() => {
    const token = localStorage.getItem("token");
    const sessionId = sessionStorage.getItem("sessionId");
    const storedOpponent = sessionStorage.getItem("opponent");

    if (!sessionId) {
      router.push("/online");
      return;
    }
    sessionIdRef.current = sessionId;
    if (storedOpponent) setOpponentName(storedOpponent);

    if (!token) {
      setWsError("กรุณาเข้าสู่ระบบก่อนเล่นออนไลน์");
      return;
    }

    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`/me returned ${r.status}`)))
      .then(d => {
        setMyId(d.id);
        myIdRef.current = d.id;
        const name = d.name ?? "คุณ";
        setMyName(name);
        myNameRef.current = name;
        connectWebSocket(name, sessionId);
      })
      .catch((err) => {
        console.error("โหลดข้อมูลผู้เล่นไม่สำเร็จ:", err);
        setWsError("โหลดข้อมูลผู้เล่นไม่สำเร็จ");
      });

    return () => wsRef.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        const [fr, fc] = move.path[0];
        const [tr, tc] = move.path[move.path.length - 1];

        setSelected(null);
        setValidMoves([]);

        wsRef.current?.send(JSON.stringify({
          type: "move",
          payload: {
            sessionId: sessionIdRef.current,
            fromRow: fr, fromCol: fc,
            toRow: tr, toCol: tc,
          },
        }));
        // รอ server ส่ง "move_made" กลับมาแล้วค่อย setBoard (server เป็นฝ่ายอัปเดตกระดานจริง)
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
    if (wsError) return <Overlay emoji="⚠️" text="เชื่อมต่อไม่สำเร็จ" sub={wsError} />;
    if (status === "connecting") return <Overlay emoji="🔌" text="กำลังเชื่อมต่อ..." />;
    if (status === "over" && !wsError) return <Overlay emoji="🏁" text="เกมจบแล้ว" />;
    return null;
  };

  return (
    <div style={s.page}>
      {renderOverlay()}
      <div style={s.container}>

        {/* โปรไฟล์ฝั่งตรงข้าม (บน) */}
        <Profile name={opponentName} id={opponentId ? `#${opponentId}` : "..."} active={status === "playing" && turn !== myColor && !gameOver} />

        {status === "playing" && (
          <span style={{
            padding: "4px 14px", borderRadius: 12, fontSize: 13, fontWeight: 700,
            background: myTurn ? "rgba(0,200,100,0.2)" : "rgba(255,100,100,0.2)",
            color: myTurn ? "#00e676" : "#ff5252",
          }}>
            {myTurn ? "🟢 เทิร์นของคุณ" : "🔴 รอคู่ต่อสู้..."}
          </span>
        )}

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
                      background: isDark ? (selCell ? "#a0522d" : "#6B3A2A") : "#F0D9B5",
                      boxShadow: isDark
                        ? "inset 0 2px 4px rgba(0,0,0,0.4)"
                        : "inset 0 1px 2px rgba(255,255,255,0.3)",
                      outline: selCell ? "3px solid #e6c50a" : "none",
                      cursor: myTurn ? "pointer" : "default",
                    }}
                  >
                    {destCell && !piece && (
                      <div style={{
                        width: 44, height: 44, borderRadius: "50%",
                        position: "absolute",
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

        {/* โปรไฟล์ตัวเอง (ล่าง) */}
        <Profile name={myName} id={myId ? `#${myId}` : "..."} active={myTurn} />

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

/* ── Piece ───────────────────────────────────────────────────────────────── */
const PieceView: FC<{ piece: Piece; selected?: boolean }> = ({ piece, selected }) => {
  const red = isRed(piece);
  const king = isKing(piece);

  return (
    <div style={{
      width: 44, height: 44, borderRadius: "50%",
      background: red
        ? "radial-gradient(circle at 35% 30%, #ff8a80, #c62828)"
        : "radial-gradient(circle at 35% 30%, #616161, #111111)",
      boxShadow: red
        ? `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #7f0000, inset 0 2px 4px rgba(255,150,150,0.4)${selected ? ", 0 0 12px #FFD700" : ""}`
        : `0 4px 8px rgba(0,0,0,0.6), 0 2px 0 #000, inset 0 2px 4px rgba(255,255,255,0.1)${selected ? ", 0 0 12px #FFD700" : ""}`,
      border: red ? "2px solid #b71c1c" : "2px solid #333",
      display: "flex", alignItems: "center", justifyContent: "center",
      position: "relative",
      transform: selected ? "translateY(-4px) scale(1.1)" : "translateY(0) scale(1)",
      transition: "transform 0.15s, box-shadow 0.15s",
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
const Profile: FC<{ name: string; id: string; active?: boolean }> = ({ name, id, active }) => (
  <div style={{
    ...s.profileBox,
    boxShadow: active
      ? "0 4px 16px rgba(0,0,0,0.5), 0 0 0 2px #00e676"
      : s.profileBox.boxShadow,
  }}>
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