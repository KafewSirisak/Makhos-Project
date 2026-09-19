"use client";

import { FC, useEffect, useRef, useState, useCallback } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Board, Move, Piece, createBoard, getAllMoves,
  countPieces, isRed, isKing,
} from "@/app/lib/makhos";

<<<<<<< HEAD
type Color = "red" | "black";

// ── กติกาใหม่: เวลาและคะแนน ───────────────────────────────────────────────────
const TURN_LIMIT = 60;          // เวลาต่อเทิร์น (วินาที)
const TIMEOUT_GRACE_MS = 3000;  // รอข้อความ timeout จากคู่ต่อสู้ก่อนข้ามเทิร์นเอง

const SCORE = {
  CAPTURE_NORMAL: 5,            // กินหมากธรรมดา
  CAPTURE_KING: 15,             // กินหมากคิง
  CAPTURE_MULTI_PER_PIECE: 10,  // กินหลายตัวในตาเดียว (ต่อตัว)
  PROMOTE_TO_KING: 20,          // เปลี่ยนหมากเป็นคิง
  WIN_NO_PIECE_LOST: 50,        // ชนะโดยไม่เสียหมากเลย
} as const;

// ── WebSocket message types ───────────────────────────────────────────────────
type WsMsg =
  | { type: "waiting" }
  | { type: "matched"; color: Color; opponentId: number; opponentName: string }
  | { type: "move"; from: [number, number]; to: [number, number] }
  | { type: "timeout"; color: Color }
  | { type: "game_over"; winner: Color }
  | { type: "opponent_disconnected" };

// ── คำนวณคะแนนของการเดิน 1 ตา (เทียบกระดานก่อน/หลัง) ─────────────────────────
const ownerOf = (p: Piece): Color => (isRed(p) ? "red" : "black");

const scoreMove = (before: Board, after: Board, move: Move, mover: Color): number => {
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

  const [fr, fc] = move.path[0];
  const [tr, tc] = move.path[move.path.length - 1];
  const from = before[fr][fc];
  const to = after[tr][tc];
  if (from && to && !isKing(from) && isKing(to)) points += SCORE.PROMOTE_TO_KING;

  return points;
};

=======
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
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
<<<<<<< HEAD
  const turnRef = useRef<Color>("red");
  const boardRef = useRef<Board>(board);
  const gameOverRef = useRef(false);
  const scoresRef = useRef<Record<Color, number>>({ red: 0, black: 0 });
  const lostRef = useRef<Record<Color, number>>({ red: 0, black: 0 }); // จำนวนหมากที่ถูกกิน
  const finalizedRef = useRef(false);
  const graceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
=======
  const turnRef = useRef<"red" | "black">("red");
  const sessionIdRef = useRef<string | null>(null);
  const myNameRef = useRef<string>("คุณ");
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661

  useEffect(() => { gameOverRef.current = gameOver; }, [gameOver]);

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

<<<<<<< HEAD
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

  const switchTurn = useCallback(() => {
    const next: Color = turnRef.current === "red" ? "black" : "red";
    turnRef.current = next;
    setTurn(next);
  }, []);

  // เดินหมาก 1 ตา: อัปเดตกระดาน / หมากที่ถูกกิน / คะแนน (ใช้ทั้งฝั่งเราและฝั่งคู่ต่อสู้)
  const commitMove = useCallback((move: Move, mover: Color): Board => {
    const before = boardRef.current;
    const after = applyMove(before, move);
    const victim: Color = mover === "red" ? "black" : "red";

    const lost = countPieces(before)[victim] - countPieces(after)[victim];
    if (lost > 0) {
      if (victim === "black") setCapturedBlack(p => [...p, ...Array(lost).fill("b")]);
      else setCapturedRed(p => [...p, ...Array(lost).fill("r")]);
      lostRef.current = { ...lostRef.current, [victim]: lostRef.current[victim] + lost };
    }

    const pts = scoreMove(before, after, move, mover);
    if (pts > 0) {
      addScore(mover, pts);
      showNotice(`${mover === myColorRef.current ? "คุณ" : "คู่ต่อสู้"} +${pts} คะแนน`);
    }

    boardRef.current = after;
    setBoard(after);
    return after;
  }, [addScore, showNotice]);

  // โบนัสคนชนะ (คิดครั้งเดียวต่อเกม)
  const finalizeScores = useCallback((winner: Color) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    if (lostRef.current[winner] === 0) addScore(winner, SCORE.WIN_NO_PIECE_LOST);
  }, [addScore]);

  // ── หมดเวลาเทิร์น ──────────────────────────────────────────────────────────
  const handleTurnTimeout = useCallback(() => {
    const timedOut = turnRef.current;

    if (timedOut === myColorRef.current) {
      // เทิร์นของเราหมดเวลา → ข้ามเทิร์น แล้วแจ้งคู่ต่อสู้
      wsRef.current?.send(JSON.stringify({ type: "timeout", color: timedOut }));
      setSelected(null);
      setValidMoves([]);
      showNotice("หมดเวลา! ข้ามเทิร์นของคุณ");
      switchTurn();
    } else {
      // เทิร์นคู่ต่อสู้หมดเวลา → รอข้อความ timeout จากเขา ถ้าไม่มาก็ข้ามเทิร์นเอง
      graceRef.current = setTimeout(() => {
        if (turnRef.current === timedOut && !gameOverRef.current) {
          showNotice("คู่ต่อสู้หมดเวลา ถึงตาคุณ");
          switchTurn();
        }
      }, TIMEOUT_GRACE_MS);
    }
  }, [showNotice, switchTurn]);

  // นับถอยหลัง 60 วินาทีต่อเทิร์น (รีเซ็ตทุกครั้งที่เปลี่ยนเทิร์น)
  useEffect(() => {
    if (status !== "playing" || gameOver) return;
    const deadline = Date.now() + TURN_LIMIT * 1000;
    setTurnTime(TURN_LIMIT);

    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTurnTime(left);
      if (left === 0) {
        clearInterval(t);
        handleTurnTimeout();
      }
    }, 250);

    return () => {
      clearInterval(t);
      if (graceRef.current) clearTimeout(graceRef.current);
    };
  }, [turn, status, gameOver, handleTurnTimeout]);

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

=======
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
  // ── Submit ELO ────────────────────────────────────────────────────────────
  const submitGameResult = useCallback(async (winner: Color) => {
    const uid = myIdRef.current;
    const color = myColorRef.current;
    const oid = opponentIdRef.current;
    if (!uid || !color || !oid) return; // opponentId ไม่รู้ (ดูหมายเหตุด้านล่าง) — ข้ามการบันทึก ELO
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

  // ── Check Game End (ตรวจฝั่ง client แล้วแจ้ง server ให้ broadcast ให้อีกฝั่งด้วย) ──
  const checkGameEnd = useCallback((b: Board): boolean => {
    const { red, black } = countPieces(b);
    const redMoves = getAllMoves(b, "red").length;
    const blackMoves = getAllMoves(b, "black").length;
    const redLost = red === 0 || redMoves === 0;
    const blackLost = black === 0 || blackMoves === 0;
    if (redLost || blackLost) {
<<<<<<< HEAD
      const winner: Color = blackLost ? "red" : "black";
      wsRef.current?.send(JSON.stringify({ type: "game_over", winner }));
      finalizeScores(winner);
=======
      const winner = blackLost ? "red" : "black";
      wsRef.current?.send(JSON.stringify({
        type: "game_over",
        payload: { sessionId: sessionIdRef.current, winner },
      }));
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
      setGameOver(true);
      setStatus("over");
      submitGameResult(winner);
      return true;
    }
    return false;
  }, [submitGameResult, finalizeScores]);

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
        if (data.board) setBoard(data.board);
        const t = data.turn ?? "red";
        turnRef.current = t;
        setTurn(t);
        setStatus("playing");
      }

<<<<<<< HEAD
      if (msg.type === "move") {
        // ผู้เดินคือเจ้าของเทิร์นปัจจุบัน (ต้องไม่ใช่เรา)
        const mover = turnRef.current;
        if (mover === myColorRef.current) return;

        const prev = boardRef.current;
        const matched = getAllMoves(prev, mover).find(m =>
          m.path[0][0] === msg.from[0] &&
          m.path[0][1] === msg.from[1] &&
          m.path[m.path.length - 1][0] === msg.to[0] &&
          m.path[m.path.length - 1][1] === msg.to[1]
        );
        if (!matched) return;

        commitMove(matched, mover);
        switchTurn();
      }

      if (msg.type === "timeout") {
        // คู่ต่อสู้หมดเวลาในเทิร์นของเขา → ข้ามเทิร์น (กันซ้ำด้วยการเช็กเจ้าของเทิร์น)
        if (msg.color !== myColorRef.current && turnRef.current === msg.color) {
          showNotice("คู่ต่อสู้หมดเวลา ถึงตาคุณ");
          switchTurn();
        }
      }

      if (msg.type === "game_over") {
        finalizeScores(msg.winner);
=======
      if (type === "move_made") {
        setBoard(prev => {
          const before = countPieces(prev);
          const after = countPieces(data.board);
          if (data.by === "red") {
            const diff = before.black - after.black;
            if (diff > 0) setCapturedBlack(p => [...p, ...Array(diff).fill("b")]);
          } else {
            const diff = before.red - after.red;
            if (diff > 0) setCapturedRed(p => [...p, ...Array(diff).fill("r")]);
          }
          return data.board;
        });
        turnRef.current = data.turn;
        setTurn(data.turn);
        checkGameEnd(data.board);
      }

      if (type === "game_over") {
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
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
      setDisconnected(prev => {
        if (!prev) return true;
        return prev;
      });
    };
<<<<<<< HEAD

    return () => ws.close();
  }, [submitGameResult, commitMove, switchTurn, showNotice, finalizeScores]);

  // ── Handle Click ──────────────────────────────────────────────────────────
=======
  }, [submitGameResult, checkGameEnd]);
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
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
<<<<<<< HEAD
        const newBoard = commitMove(move, myColor);
        setSelected(null);
        setValidMoves([]);

        const [fr, fc] = move.path[0];
        const [tr, tc] = move.path[move.path.length - 1];
        wsRef.current?.send(JSON.stringify({ type: "move", from: [fr, fc], to: [tr, tc] }));

        if (!checkGameEnd(newBoard)) switchTurn();
=======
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
        // หมายเหตุ: ไม่ apply board เองที่นี่ — รอ server ส่ง "move_made" กลับมาแล้วค่อย setBoard
        // (server เป็นฝ่ายอัปเดตกระดานจริง กัน desync ระหว่างผู้เล่น 2 ฝั่ง)
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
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