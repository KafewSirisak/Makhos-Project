"use client";

import { useState, useEffect, useRef } from "react";

type Board = (0 | 1 | 2)[];

const WINNING_LINES = [
  [0,1,2],[3,4,5],[6,7,8],
  [0,3,6],[1,4,7],[2,5,8],
  [0,4,8],[2,4,6],
];

function getWinner(board: Board): "X" | "O" | null {
  for (const [a,b,c] of WINNING_LINES) {
    if (board[a] !== 0 && board[a] === board[b] && board[a] === board[c])
      return board[a] === 1 ? "X" : "O";
  }
  return null;
}

function getWinLine(board: Board): number[] {
  for (const [a,b,c] of WINNING_LINES) {
    if (board[a] !== 0 && board[a] === board[b] && board[a] === board[c])
      return [a,b,c];
  }
  return [];
}

export default function TicTacToe() {
  const [board, setBoard] = useState<Board>(Array(9).fill(0) as Board);
  const [isPlayerTurn, setIsPlayerTurn] = useState(true);
  const [isThinking, setIsThinking] = useState(false);
  const [isPvP, setIsPvP] = useState(false);      // fallback mode
  const [pvpTurn, setPvpTurn] = useState<1 | 2>(1); // PvP: track whose turn
  const [mode, setMode] = useState<"ai" | "pvp" | "checking">("checking");

  const winner = getWinner(board);
  const winLine = getWinLine(board);
  const isDraw = !winner && board.every((c) => c !== 0);
  const gameOver = !!winner || isDraw;

  // On first load, ping Python server to check if it's alive
  useEffect(() => {
    fetch(process.env.NEXT_PUBLIC_BACKEND_URL + "/best-move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: [[0,0,0],[0,0,0],[0,0,0]] }),
      signal: AbortSignal.timeout(2000), // 2s timeout
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        setMode("ai");
      })
      .catch(() => {
        setMode("pvp"); // server unreachable → fall back to PvP
      });
  }, []);

  // AI turn
  useEffect(() => {
    if (mode !== "ai" || isPlayerTurn || gameOver) return;

    setIsThinking(true);

    const board3x3 = [
      [board[0], board[1], board[2]],
      [board[3], board[4], board[5]],
      [board[6], board[7], board[8]],
    ];

    fetch( process.env.NEXT_PUBLIC_BACKEND_URL + "/best-move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: board3x3 }),
      signal: AbortSignal.timeout(5000),
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data: { row: number; col: number }) => {
        const move = data.row * 3 + data.col;
        const next = [...board] as Board;
        next[move] = 2;
        setBoard(next);
        setIsPlayerTurn(true);
        setIsThinking(false);
      })
      .catch(() => {
        // Server dropped mid-game → switch to PvP
        setMode("pvp");
        setIsPlayerTurn(true);
        setIsThinking(false);
      });
  }, [isPlayerTurn, gameOver, mode]);

  function handleClick(i: number) {
    if (board[i] !== 0 || gameOver || isThinking) return;

    if (mode === "ai") {
      // vs AI: only allow click on player's turn
      if (!isPlayerTurn) return;
      const next = [...board] as Board;
      next[i] = 1;
      setBoard(next);
      setIsPlayerTurn(false);

    } else if (mode === "pvp") {
      // PvP: alternate between player 1 and 2
      const next = [...board] as Board;
      next[i] = pvpTurn;
      setBoard(next);
      setPvpTurn(pvpTurn === 1 ? 2 : 1);
    }
  }

  function checkConnection() {
    setMode("checking");
    fetch(process.env.NEXT_PUBLIC_BACKEND_URL + "/best-move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ board: [[0,0,0],[0,0,0],[0,0,0]] }),
      signal: AbortSignal.timeout(2000),
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        setMode("ai");
      })
      .catch(() => {
        setMode("pvp");
      });
  }

  function resetGame() {
    setBoard(Array(9).fill(0) as Board);
    setIsPlayerTurn(true);
    setIsThinking(false);
    setPvpTurn(1);
  }

  // Status text
  let statusText = "";
  if (mode === "checking") {
    statusText = "Connecting...";
  } else if (winner) {
    if (mode === "ai") statusText = winner === "X" ? "You win!" : "AI wins!";
    else statusText = `Player ${winner} wins!`;
  } else if (isDraw) {
    statusText = "It's a draw!";
  } else if (mode === "ai") {
    statusText = isThinking ? "AI is thinking..." : "Your turn (X)";
  } else {
    statusText = `Player ${pvpTurn === 1 ? "X" : "O"}'s turn`;
  }

  return (
    <main className="game-wrapper">
      <h1 className="game-title">Tic‑Tac‑Toe</h1>

      {/* Mode badge */}
      <span className={`mode-badge ${mode === "pvp" ? "mode-pvp" : mode === "ai" ? "mode-ai" : "mode-checking"}`}>
        {mode === "checking" ? "Connecting to AI..." : mode === "ai" ? "vs AI" : "PvP (AI offline)"}
      </span>

      <p className={[
        "status",
        winner === "X" ? "status-win" : "",
        winner === "O" && mode === "ai" ? "status-lose" : "",
        winner === "O" && mode === "pvp" ? "status-win" : "",
        isDraw ? "status-draw" : "",
      ].filter(Boolean).join(" ")}>
        {statusText}
      </p>

      <div className="board">
        {board.map((cell, i) => (
          <button
            key={i}
            className={[
              "cell",
              cell === 1 ? "cell-x" : cell === 2 ? "cell-o" : "",
              winLine.includes(i) ? "cell-win" : "",
              cell === 0 && !gameOver && !isThinking && (mode === "pvp" || isPlayerTurn) ? "cell-empty" : "",
            ].filter(Boolean).join(" ")}
            onClick={() => handleClick(i)}
            aria-label={`Cell ${i + 1}`}
          >
            {cell === 1 ? "X" : cell === 2 ? "O" : ""}
          </button>
        ))}
      </div>

      <div className="actions">
        <button className="btn btn-primary" onClick={resetGame}>
          New Game
        </button>
        <button className="btn btn-ghost" onClick={checkConnection} disabled={mode === "checking"}>
          {mode === "checking" ? "Connecting..." : "Connect AI"}
        </button>
      </div>
    </main>
  );
}