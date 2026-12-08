"use client";

import { FC, useEffect, useRef, useState, useCallback } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Board, Move, Piece, createBoard, getAllMoves,
  countPieces, isRed, isKing, numberBoardToBoard,
} from "@/app/lib/makhos";

type Color = "red" | "black";

// ── กติกาใหม่: เวลาและคะแนน ───────────────────────────────────────────────────
// TURN_LIMIT ต้องเท่ากับ turnLimit ใน Server/turntimer.go (server เป็นคนตัดสินว่าหมดเวลาจริง)
const TURN_LIMIT = 60;          // เวลาต่อเทิร์น (วินาที)

const SCORE = {
  CAPTURE_NORMAL: 5,            // กินหมากธรรมดา
  CAPTURE_KING: 15,             // กินหมากคิง
  CAPTURE_MULTI_PER_PIECE: 10,  // กินหลายตัวในตาเดียว (ต่อตัว)
  PROMOTE_TO_KING: 20,          // เปลี่ยนหมากเป็นคิง
  WIN_NO_PIECE_LOST: 50,        // ชนะโดยไม่เสียหมากเลย
} as const;

// ── แปลงกระดานจาก server (ตัวเลข) → Piece ของ client ─────────────────────────
// server: 0=ว่าง 1=แดง 2=ดำ 3=แดงคุน 4=ดำคุน (ตรงกับ numberBoardToBoard ใน makhos.ts)
const fromServerBoard = (b: number[][]): Board =>
  numberBoardToBoard(b, createBoard());

// ── คำนวณคะแนนของการเดิน 1 ตา (เทียบกระดานก่อน/หลังที่ server ยืนยันแล้ว) ──────────
const ownerOf = (p: Piece): Color => (isRed(p) ? "red" : "black");

const countKings = (b: Board, color: Color): number =>
  b.flat().filter(p => p && isKing(p) && ownerOf(p) === color).length;

const scoreMove = (before: Board, after: Board, mover: Color): number => {
  const captured: Piece[] = [];
  for (let r = 0; r < before.length; r++) {
    for (let c = 0; c < before[r].length; c++) {
      const p = before[r][c];
      if (p && ownerOf(p) !== mover && !after[r][c]) captured.push(p);
    }
  }

  const multi = captured.length >= 2;
  let points = 0;
  for (const p of captured) {
    const normalValue = multi ? SCORE.CAPTURE_MULTI_PER_PIECE : SCORE.CAPTURE_NORMAL;
    points += isKing(p) ? SCORE.CAPTURE_KING : normalValue;
  }

  // คุนของผู้เดินเพิ่มขึ้น = มีหมากเลื่อนขั้น (1 ตาเลื่อนขั้นได้ไม่เกิน 1 ตัว)
  if (countKings(after, mover) > countKings(before, mover)) points += SCORE.PROMOTE_TO_KING;

  return points;
};

// ── Main Component ────────────────────────────────────────────────────────────
const Home: FC = () => {
  const router = useRouter();

  // game state
  const [board, setBoard] = useState<Board>(() => createBoard());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Move[]>([]);
  const [turn, setTurn] = useState<Color>("red");
  const [gameOver, setGameOver] = useState(false);
  const [capturedRed, setCapturedRed] = useState<Piece[]>([]);
  const [capturedBlack, setCapturedBlack] = useState<Piece[]>([]);

  // score + per-turn timer
  const [scores, setScores] = useState<Record<Color, number>>({ red: 0, black: 0 });
  const [turnTime, setTurnTime] = useState(TURN_LIMIT);
  const [notice, setNotice] = useState<string | null>(null);

  // multiplayer state
  const [myColor, setMyColor] = useState<Color | null>(null);
  const [status, setStatus] = useState<"connecting" | "waiting" | "playing" | "over">("connecting");
  const [opponentId, setOpponentId] = useState<number | null>(null);
  const [opponentName, setOpponentName] = useState("คู่ต่อสู้");
  const [myName, setMyName] = useState("คุณ");
  const [myId, setMyId] = useState<number | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);

  // refs เพื่อให้ใช้ใน callback ได้โดยไม่ต้อง re-render
  const myColorRef = useRef<Color | null>(null);
  const myIdRef = useRef<number | null>(null);
  const opponentIdRef = useRef<number | null>(null);
  const turnRef = useRef<Color>("red");
  const boardRef = useRef<Board>(board);
  const gameOverRef = useRef(false);
  const scoresRef = useRef<Record<Color, number>>({ red: 0, black: 0 });
  const lostRef = useRef<Record<Color, number>>({ red: 0, black: 0 }); // จำนวนหมากที่ถูกกิน
  const finalizedRef = useRef(false);  // โบนัสคนชนะ คิดครั้งเดียวต่อเกม
  const submittedRef = useRef(false);  // ส่งผล ELO ครั้งเดียวต่อเกม
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const myNameRef = useRef<string>("คุณ");

  // timer ทั้งเกม
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (status !== "playing" || gameOver) return;
    const t = setInterval(() => setTime(p => p + 1), 1000);
    return () => clearInterval(t);
  }, [status, gameOver]);
  const minutes = Math.floor(time / 60);
  const seconds = time % 60;

  const wsRef = useRef<WebSocket | null>(null);

  // ── helpers ────────────────────────────────────────────────────────────────
  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2500);
  }, []);

  const addScore = useCallback((color: Color, pts: number) => {
    if (pts <= 0) return;
    scoresRef.current = { ...scoresRef.current, [color]: scoresRef.current[color] + pts };
    setScores(scoresRef.current);
  }, []);

  // รับกระดานที่ server ยืนยันแล้วหลังมีการเดิน: อัปเดตกระดาน / หมากที่ถูกกิน / คะแนน
  // (ใช้กับทั้งการเดินของเราและของคู่ต่อสู้ — ทั้งสองฝั่งได้กระดานเดียวกันจึงคิดคะแนนตรงกัน)
  const applyServerMove = useCallback((after: Board, mover: Color) => {
    const before = boardRef.current;
    const victim: Color = mover === "red" ? "black" : "red";

    const lost = countPieces(before)[victim] - countPieces(after)[victim];
    if (lost > 0) {
      if (victim === "black") setCapturedBlack(p => [...p, ...Array(lost).fill("b")]);
      else setCapturedRed(p => [...p, ...Array(lost).fill("r")]);
      lostRef.current = { ...lostRef.current, [victim]: lostRef.current[victim] + lost };
    }

    const pts = scoreMove(before, after, mover);
    if (pts > 0) {
      addScore(mover, pts);
      showNotice(`${mover === myColorRef.current ? "คุณ" : "คู่ต่อสู้"} +${pts} คะแนน`);
    }

    boardRef.current = after;
    setBoard(after);
  }, [addScore, showNotice]);

  // โบนัสคนชนะ (คิดครั้งเดียวต่อเกม)
  const finalizeScores = useCallback((winner: Color) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    if (lostRef.current[winner] === 0) addScore(winner, SCORE.WIN_NO_PIECE_LOST);
  }, [addScore]);

  // ── นับถอยหลัง 60 วินาทีต่อเทิร์น (รีเซ็ตทุกครั้งที่เปลี่ยนเทิร์น) ──────────────────
  // หมดเวลา → ขอให้ server ข้ามเทิร์น (server ตรวจเวลาเองแล้วแจ้ง "turn_skipped" ให้ทั้งสองฝั่ง)
  // ทั้งสองฝั่งส่งคำขอได้ ฝั่งที่ช้ากว่าจะถูก server เมิน ถ้าคำขอหายจะลองส่งซ้ำทุก 3 วินาที
  useEffect(() => {
    if (status !== "playing" || gameOver) return;
    const deadline = Date.now() + TURN_LIMIT * 1000;
    setTurnTime(TURN_LIMIT);
    let lastRequest = 0;

    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTurnTime(left);
      if (left === 0 && Date.now() - lastRequest >= 3000) {
        lastRequest = Date.now();
        wsRef.current?.send(JSON.stringify({
          type: "timeout",
          payload: { sessionId: sessionIdRef.current },
        }));
      }
    }, 250);

    return () => clearInterval(t);
  }, [turn, status, gameOver]);

  // ── Submit ELO ────────────────────────────────────────────────────────────
  const submitGameResult = useCallback(async (winner: Color) => {
    if (submittedRef.current) return;
    const uid = myIdRef.current;
    const color = myColorRef.current;
    const oid = opponentIdRef.current;
    if (!uid || !color || !oid) return; // opponentId ไม่รู้ (ดูหมายเหตุด้านล่าง) — ข้ามการบันทึก ELO
    submittedRef.current = true;
    const token = localStorage.getItem("token");
    const won = winner === color;
    const myScore = scoresRef.current[color];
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
        router.push(
          `/multiplayer/result?result=${won ? "win" : "lose"}&eloDelta=${sign}${delta}&score=${myScore}`
        );
      }, 1000);
    } catch (e) {
      console.error("[ELO] failed:", e);
    }
  }, [router]);

  // ── จบเกม (เรียกซ้ำได้ ทำงานครั้งเดียว) ──────────────────────────────────────────
  const endGame = useCallback((winner: Color) => {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    finalizeScores(winner);
    setGameOver(true);
    setStatus("over");
    submitGameResult(winner);
  }, [finalizeScores, submitGameResult]);

  // ── Check Game End (ตรวจฝั่ง client แล้วแจ้ง server ให้ broadcast ให้อีกฝั่งด้วย) ──
  const checkGameEnd = useCallback((b: Board): boolean => {
    const { red, black } = countPieces(b);
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;
    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;
    if (redLost || blackLost) {
      const winner: Color = blackLost ? "red" : "black";
      wsRef.current?.send(JSON.stringify({
        type: "game_over",
        payload: { sessionId: sessionIdRef.current, winner },
      }));
      endGame(winner);
      return true;
    }
    return false;
  }, [endGame]);

  // ── เปิด WebSocket แล้ว rejoin เข้า session เดิม (session ถูกสร้างไว้แล้วตอนหน้าสร้าง/เข้าร่วมห้อง) ──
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
        if (data.board) {
          const fb = fromServerBoard(data.board);
          boardRef.current = fb;
          setBoard(fb);
        }
        const t: Color = data.turn ?? "red";
        turnRef.current = t;
        setTurn(t);
        setStatus("playing");
      }

      if (type === "move_made") {
        // server เป็นผู้ตัดสินกระดานและเทิร์น — client แค่แสดงผลและคิดคะแนนจากกระดานที่ได้รับ
        // (ไม่ทำ side effect ใน setBoard(prev => …) เพราะ React Strict Mode เรียกซ้ำ 2 รอบใน dev)
        const nb = fromServerBoard(data.board);
        applyServerMove(nb, data.by);
        turnRef.current = data.turn;
        setTurn(data.turn);
        checkGameEnd(nb);
      }

      // server ปฏิเสธการเดิน — sync กระดานกลับ ไม่ล็อกหน้าจอ
      if (type === "move_rejected") {
        console.warn("move rejected:", data?.message);
        const fb = fromServerBoard(data.board);
        boardRef.current = fb;
        setBoard(fb);
        turnRef.current = data.turn;
        setTurn(data.turn);
        setSelected(null);
        setValidMoves([]);
      }

      // หมดเวลาเทิร์น — server ข้ามเทิร์นให้แล้ว
      if (type === "turn_skipped") {
        turnRef.current = data.turn;
        setTurn(data.turn);
        setSelected(null);
        setValidMoves([]);
        showNotice(
          data.skipped === myColorRef.current
            ? "หมดเวลา! ข้ามเทิร์นของคุณ"
            : "คู่ต่อสู้หมดเวลา ถึงตาคุณ"
        );
      }

      if (type === "game_over") {
        const winnerColor: Color =
          data.winner === myNameRef.current
            ? (myColorRef.current ?? "red")
            : (myColorRef.current === "red" ? "black" : "red");
        endGame(winnerColor);
      }

      if (type === "error") {
        console.error("WS error:", data?.message);
        setWsError(data?.message ?? "เกิดข้อผิดพลาด");
      }
    };

    ws.onclose = () => {
      setDisconnected(prev => {
        if (!prev) return true;
        return prev;
      });
    };
  }, [applyServerMove, checkGameEnd, endGame, showNotice]);

  // ── ดึง user info แล้วค่อยเปิด WebSocket (ต้องรู้ชื่อตัวเองก่อน เพราะ backend จับคู่ session ด้วยชื่อ) ──
  useEffect(() => {
    const token = localStorage.getItem("token");
    const sessionId = sessionStorage.getItem("sessionId");
    const storedOpponent = sessionStorage.getItem("opponent");

    if (!sessionId) {
      // เข้าหน้านี้ตรงๆ โดยไม่ได้ผ่านหน้าสร้าง/เข้าร่วมห้องมาก่อน
      router.push("/online");
      return;
    }
    sessionIdRef.current = sessionId;
    if (storedOpponent) setOpponentName(storedOpponent);

    if (!token) {
      setWsError("กรุณาเข้าสู่ระบบก่อนเล่นออนไลน์");
      return;
    }

    // กัน React Strict Mode (dev) รัน effect 2 รอบแล้วเปิด WebSocket ซ้ำ
    let cancelled = false;

    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`/me returned ${r.status}`)))
      .then(d => {
        if (cancelled) return;
        setMyId(d.id);
        myIdRef.current = d.id;
        const name = d.name ?? "คุณ";
        setMyName(name);
        myNameRef.current = name;
        connectWebSocket(name, sessionId);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("โหลดข้อมูลผู้เล่นไม่สำเร็จ:", err);
        setWsError("โหลดข้อมูลผู้เล่นไม่สำเร็จ");
      });

    return () => {
      cancelled = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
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
        setSelected(null);
        setValidMoves([]);

        // ส่ง path ทั้งเส้น เพื่อให้ server จัดการกินหลายตัว/คุน/เลื่อนขั้นได้ถูกต้อง
        wsRef.current?.send(JSON.stringify({
          type: "move",
          payload: {
            sessionId: sessionIdRef.current,
            path: move.path,
          },
        }));
        // หมายเหตุ: ไม่ apply board เองที่นี่ — รอ server ส่ง "move_made" กลับมาแล้วค่อย setBoard
        // (server เป็นฝ่ายอัปเดตกระดานจริง กัน desync ระหว่างผู้เล่น 2 ฝั่ง)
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
  const clockRunning = status === "playing" && !gameOver;
  const secondsFor = (c: Color) => (clockRunning && turn === c ? turnTime : TURN_LIMIT);
  const isActive = (c: Color) => clockRunning && turn === c;

  // ฝั่งดำหมุนกระดาน 180° ให้หมากของตัวเองอยู่ข้างล่างเหมือนฝั่งแดง
  const flip = myColor === "black";
  const bottomColor: "red" | "black" = flip ? "black" : "red";
  const topColor: "red" | "black" = flip ? "red" : "black";
  const capturedOf = (c: "red" | "black") => (c === "red" ? capturedRed : capturedBlack);

  const renderOverlay = () => {
    if (wsError) return <Overlay emoji="⚠️" text="เชื่อมต่อไม่สำเร็จ" sub={wsError} />;
    if (status === "connecting") return <Overlay emoji="🔌" text="กำลังเชื่อมต่อ..." />;
    if (status === "waiting") return <Overlay emoji="⏳" text="รอคู่ต่อสู้..." sub="กำลังค้นหาคู่แข่ง" />;
    if (disconnected && status !== "over") return <Overlay emoji="❌" text="คู่ต่อสู้ออกจากเกม" sub="เกมจบลงแล้ว" />;
    return null;
  };

  const opponentColor: Color = myColor === "red" ? "black" : "red";
  const meColor: Color = myColor ?? "red";

  return (
    <div style={s.page}>
      {renderOverlay()}
      {notice && <div style={s.notice}>{notice}</div>}
      <div style={s.container}>
        <CapturedBar pieces={capturedOf(topColor)} color={topColor} />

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
            {Array.from({ length: 8 }, (_, dr) =>
              Array.from({ length: 8 }, (_, dc) => {
                // dr/dc = ตำแหน่งที่แสดงบนจอ, row/col = ตำแหน่งจริงบนกระดาน (ใช้กับ logic และส่งให้ server)
                // หมุน 180° ช่องมืดยังเป็นช่องมืดเหมือนเดิม เพราะ (7-r)+(7-c) กับ r+c เป็นคู่/คี่เหมือนกัน
                const row = flip ? 7 - dr : dr;
                const col = flip ? 7 - dc : dc;
                const piece = board[row][col];
                const isDark = (row + col) % 2 === 1;
                const selCell = isSelected(row, col);
                const destCell = isValidDest(row, col);
                return (
                  <div
                    key={`${dr}-${dc}`}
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

        <CapturedBar pieces={capturedOf(bottomColor)} color={bottomColor} />
      </div>

      <Profile
        position="left"
        name={opponentName}
        id={opponentId ? `#${opponentId}` : "..."}
        color={opponentColor}
        score={scores[opponentColor]}
        seconds={secondsFor(opponentColor)}
        active={isActive(opponentColor)}
      />
      <Profile
        position="right"
        name={myName}
        id={myId ? `#${myId}` : "..."}
        color={meColor}
        score={scores[meColor]}
        seconds={secondsFor(meColor)}
        active={isActive(meColor)}
      />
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
const CapturedBar: FC<{ pieces: Piece[]; color: Color }> = ({ pieces, color }) => (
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
const Profile: FC<{
  name: string;
  id: string;
  position: "left" | "right";
  color: Color;
  score: number;
  seconds: number;
  active: boolean;
}> = ({ name, id, position, color, score, seconds, active }) => {
  const urgent = active && seconds <= 10;
  return (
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
          <div style={s.score}>⭐ {score} คะแนน</div>
        </div>
        <div style={{
          ...s.turnChip,
          background: urgent ? "#c62828" : active ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.25)",
          border: active ? "1.5px solid #ffd54f" : "1.5px solid transparent",
          opacity: active ? 1 : 0.55,
        }}>
          <span style={s.turnChipNum}>{seconds}</span>
          <span style={s.turnChipUnit}>วิ</span>
        </div>
      </div>
    </div>
  );
};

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
  notice: {
    position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)",
    zIndex: 40,
    background: "rgba(0,0,0,0.75)",
    border: "1px solid rgba(255,200,80,0.4)",
    color: "#ffd54f", fontWeight: 700, fontSize: 15,
    padding: "8px 20px", borderRadius: 20,
    boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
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
  score: { fontSize: 13, fontWeight: 700, color: "#ffe082", marginTop: 2 },
  turnChip: {
    display: "flex", alignItems: "baseline", justifyContent: "center", gap: 2,
    minWidth: 54, padding: "6px 10px", borderRadius: 14,
    transition: "background 0.2s, opacity 0.2s",
  },
  turnChipNum: {
    color: "#fff", fontWeight: 900, fontSize: 22,
    fontFamily: "monospace", fontVariantNumeric: "tabular-nums",
  },
  turnChipUnit: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: 700 },
};