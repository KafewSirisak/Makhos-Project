"use client";

import { FC, use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getAllMoves } from "@/app/lib/makhos";
import type { Move } from "@/app/lib/makhos";
import { completedMove, matchingMoves, nextSquares, previewBoard } from "@/app/lib/puzzle/chain";
import type { Sq } from "@/app/lib/puzzle/chain";
import { applyPly, chooseBotMove, createGame } from "@/app/lib/puzzle/game";
import type { BotTable, GameState, PuzzleData } from "@/app/lib/puzzle/game";
import { saveStars } from "@/app/lib/puzzle/progress";
import { PUZZLES } from "@/app/lib/puzzle/registry";
import { hudTarget, starsFor } from "@/app/lib/puzzle/rules";
import Board from "./Board";

// หน่วงก่อนบอทเดิน ให้ตาผู้เล่นมองทันว่าตัวเองเดินอะไร (การคำนวณของบอทเองเร็วมาก)
const BOT_DELAY_MS = 450;

const Page = ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = use(params);
  const entry = PUZZLES[Number(id)];
  if (!entry) return <NotFound />;
  return <PuzzleGame key={id} puzzle={entry.puzzle} table={entry.table} />;
};

const NotFound: FC = () => {
  const router = useRouter();
  return (
    <div style={s.page}>
      <div style={s.center}>
        <div style={s.panel}>
          <h2 style={s.panelTitle}>ยังไม่มีด่านนี้</h2>
          <p style={s.panelText}>ด่านนี้ยังไม่เปิดให้เล่น เร็วๆ นี้</p>
          <button style={s.btn} onClick={() => router.push("/puzzle")}>กลับแผนที่</button>
        </div>
      </div>
    </div>
  );
};

const PuzzleGame: FC<{ puzzle: PuzzleData; table: BotTable }> = ({ puzzle, table }) => {
  const router = useRouter();
  const [game, setGame] = useState<GameState>(() => createGame(puzzle));
  // chain = ช่องที่ผู้เล่นคลิกไล่มาแล้ว [ช่องเริ่ม, ลงตัวที่ 1, ลงตัวที่ 2, ...] ว่าง = ยังไม่ได้เลือกหมาก
  const [chain, setChain] = useState<Sq[]>([]);
  const [thinking, setThinking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // ชนะแล้วจำดาวที่ดีที่สุดไว้ (ใช้ในแผนที่)
  useEffect(() => {
    if (game.status === "won") saveStars(puzzle.id, starsFor(game.moves, puzzle.stars));
  }, [game.status, game.moves, puzzle]);

  const playing = game.status === "playing";
  const myTurn = playing && game.toMove === "red" && !thinking;

  const myMoves = useMemo(
    () => (myTurn ? getAllMoves(game.board, "red") : []),
    [myTurn, game.board],
  );
  const midChain = chain.length > 1; // กำลังไล่กินอยู่ (ลงไปแล้วอย่างน้อยหนึ่งตัว)
  // ระหว่างไล่กินไม่ต้องไฮไลต์หมากตัวอื่น
  const movable = useMemo(
    () => new Set(midChain ? [] : myMoves.map((m) => `${m.path[0][0]},${m.path[0][1]}`)),
    [myMoves, midChain],
  );
  const candidates = useMemo(() => matchingMoves(myMoves, chain), [myMoves, chain]);
  const destinations = useMemo(() => nextSquares(candidates, chain), [candidates, chain]);
  const shownBoard = useMemo(
    () => previewBoard(game.board, chain, candidates),
    [game.board, chain, candidates],
  );
  const selectedSq = chain.length > 0 ? chain[chain.length - 1] : null;

  const play = (move: Move) => {
    const afterMe = applyPly(game, move, puzzle);
    setGame(afterMe);
    setChain([]);
    if (afterMe.status !== "playing") return;
    setThinking(true);
    timer.current = setTimeout(() => {
      setGame(applyPly(afterMe, chooseBotMove(afterMe, table), puzzle));
      setThinking(false);
    }, BOT_DELAY_MS);
  };

  const onCell = (row: number, col: number) => {
    if (!myTurn) return;
    const key = `${row},${col}`;

    // คลิกช่องถัดไปของสายที่กำลังเลือก → ต่อ chain (ครบสายของ move ใดก็เดินจริง)
    if (chain.length > 0 && destinations.has(key)) {
      const next: Sq[] = [...chain, [row, col]];
      const nextCandidates = matchingMoves(candidates, next);
      const done = completedMove(nextCandidates, next);
      if (done) play(done);
      else setChain(next);
      return;
    }

    if (midChain) {
      // กินค้างอยู่: คลิกที่หมากที่กำลังกิน = ยกเลิกกลับไปเลือกใหม่ คลิกที่อื่นไม่ทำอะไร (กันพลาด)
      const last = chain[chain.length - 1];
      if (last[0] === row && last[1] === col) setChain([chain[0]]);
      return;
    }

    setChain(movable.has(key) ? [[row, col]] : []);
  };

  const restart = () => {
    if (timer.current) clearTimeout(timer.current);
    setGame(createGame(puzzle));
    setChain([]);
    setThinking(false);
  };

  const hud = hudTarget(game.moves, puzzle.stars);
  const wonStars = game.status === "won" ? starsFor(game.moves, puzzle.stars) : null;
  const shownStars = wonStars ?? hud.stars;

  return (
    <div style={s.page}>
      <button style={s.back} onClick={() => router.push("/puzzle")}>← แผนที่</button>

      <div style={s.hud}>
        <span style={s.hudTitle}>{puzzle.title}</span>
        <span style={s.hudCount}>
          {game.moves}
          {hud.target !== null && wonStars === null ? ` / ${hud.target}` : ""}
        </span>
        <Stars filled={shownStars} />
      </div>

      <div style={s.center}>
        <Board
          board={shownBoard}
          selected={selectedSq}
          destinations={destinations}
          movable={movable}
          last={game.last}
          interactive={myTurn}
          onCell={onCell}
        />
        <div style={s.status}>
          {thinking
            ? "บอทกำลังเดิน..."
            : myTurn
              ? midChain
                ? "กินต่อ! กดช่องที่จะลงต่อไป (กดที่หมากเพื่อยกเลิก)"
                : myMoves.some((m) => m.captures.length > 0)
                  ? "ต้องกิน! เลือกหมากที่มีขอบเขียว แล้วกดไล่กินทีละตัว"
                  : "ตาของคุณ — ต้องชนะให้ได้"
              : ""}
        </div>
        <div style={s.noProgress}>
          ไม่คืบหน้า {game.draw.noProgress} / {puzzle.rules.drawNoProgress} (ครบ = เสมอ = แพ้)
        </div>
      </div>

      <div style={s.tools}>
        <button style={s.btn} onClick={restart}>↻ เริ่มใหม่</button>
        <button style={{ ...s.btn, ...s.btnLocked }} disabled title="เร็วๆ นี้">🔒 ย้อนตา</button>
        <button style={{ ...s.btn, ...s.btnLocked }} disabled title="เร็วๆ นี้">🔒 คำใบ้</button>
      </div>

      {(game.status === "won" || game.status === "lost" || game.status === "draw") && (
        <div style={s.overlay}>
          <div style={s.panel}>
            {game.status === "won" ? (
              <>
                <h2 style={s.panelTitle}>ชนะ!</h2>
                <Stars filled={wonStars ?? 1} big />
                <p style={s.panelText}>ใช้ {game.moves} ตา</p>
              </>
            ) : game.status === "draw" ? (
              <>
                <h2 style={s.panelTitle}>เสมอ = แพ้</h2>
                <p style={s.panelText}>
                  {game.draw.noProgress >= puzzle.rules.drawNoProgress
                    ? `ไม่มีการกิน/เดินหมากธรรมดาครบ ${puzzle.rules.drawNoProgress} ตา`
                    : `ตำแหน่งซ้ำครบ ${puzzle.rules.repetition} ครั้ง`}
                  {" "}— ด่านนี้ต้องชนะเท่านั้น
                </p>
              </>
            ) : (
              <>
                <h2 style={s.panelTitle}>แพ้</h2>
                <p style={s.panelText}>หมากหมดหรือเดินไม่ได้ ลองใหม่อีกครั้ง</p>
              </>
            )}
            <div style={s.panelButtons}>
              <button style={s.btn} onClick={restart}>เล่นอีกครั้ง</button>
              <button style={s.btn} onClick={() => router.push("/puzzle")}>กลับแผนที่</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Stars: FC<{ filled: number; big?: boolean }> = ({ filled, big }) => (
  <span style={{ display: "inline-flex", gap: 4 }} aria-label={`${filled} ดาว`}>
    {[1, 2, 3].map((n) => (
      <svg key={n} width={big ? 56 : 28} height={big ? 56 : 28} viewBox="0 0 24 24">
        <path
          fill={n <= filled ? "#FFD700" : "rgba(255,255,255,0.25)"}
          stroke="#7a4a12"
          strokeWidth={1}
          d="M12 2l2.9 6.26 6.9.6-5.2 4.53 1.57 6.77L12 16.9l-6.17 3.26 1.57-6.77L2.2 8.86l6.9-.6L12 2z"
        />
      </svg>
    ))}
  </span>
);

export default Page;

const s: Record<string, React.CSSProperties> = {
  page: {
    position: "relative",
    height: "100vh",
    width: "100vw",
    overflow: "hidden",
    backgroundImage: "url('/pglobby.jpg')",
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    backgroundBlendMode: "darken",
    fontFamily: "Sarabun, sans-serif",
    color: "#fff",
  },
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    gap: 12,
  },
  back: {
    position: "absolute", top: 20, left: 20, zIndex: 10,
    background: "rgba(0,0,0,0.5)", color: "#fff", border: "1.5px solid rgba(255,200,80,0.4)",
    borderRadius: 20, padding: "8px 18px", fontSize: 16, cursor: "pointer",
  },
  hud: {
    position: "absolute", top: 16, right: 24, zIndex: 10,
    display: "flex", alignItems: "center", gap: 14,
    background: "rgba(0,0,0,0.5)", borderRadius: 20, padding: "6px 20px",
  },
  hudTitle: { fontSize: 15, opacity: 0.8 },
  hudCount: { fontSize: 26, fontWeight: 900, fontFamily: "monospace" },
  status: { minHeight: 24, fontSize: 16, fontWeight: 700, color: "#ffe9a8", textShadow: "0 1px 4px #000" },
  noProgress: { fontSize: 12, opacity: 0.7 },
  tools: {
    position: "absolute", bottom: 20, left: 20, display: "flex", gap: 10, zIndex: 10,
  },
  btn: {
    background: "linear-gradient(135deg, #c07a2c, #7a3d0e)", color: "#fff",
    border: "1.5px solid rgba(255,200,80,0.4)", borderRadius: 24,
    padding: "10px 22px", fontSize: 16, fontWeight: 700, cursor: "pointer",
    boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
  },
  btnLocked: { opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.6)" },
  overlay: {
    position: "absolute", inset: 0, zIndex: 20,
    background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center",
  },
  panel: {
    background: "linear-gradient(135deg, #5a2f10, #2b1608)", border: "2px solid rgba(255,200,80,0.5)",
    borderRadius: 20, padding: "28px 44px", textAlign: "center",
    display: "flex", flexDirection: "column", alignItems: "center", gap: 12, maxWidth: 420,
    boxShadow: "0 12px 40px rgba(0,0,0,0.7)",
  },
  panelTitle: { margin: 0, fontSize: 34, fontWeight: 900 },
  panelText: { margin: 0, fontSize: 17, opacity: 0.9 },
  panelButtons: { display: "flex", gap: 12, marginTop: 8 },
};
