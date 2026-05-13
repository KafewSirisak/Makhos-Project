# Tic-Tac-Toe

A Tic-Tac-Toe web game built with **Next.js** (frontend) and **Python FastAPI** (AI backend). The AI uses the **Minimax algorithm** ported from a pygame version. If the Python server is offline, the game automatically falls back to **Player vs Player** mode.

---

## Project Structure

```
khongjing/
├── app/
│   ├── page.tsx          # Entry point — renders TicTacToe component
│   └── globals.css       # All styles
├── components/
│   └── TicTacToe.tsx     # Game UI + logic + AI/PvP mode switching
├── main.py               # Python FastAPI server — runs Minimax AI
├── package.json
└── tsconfig.json
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React, TypeScript |
| Styling | CSS (globals.css) |
| AI Backend | Python, FastAPI, Uvicorn |
| Algorithm | Minimax (ported from pygame) |

---

## How It Works

### Game Modes

The game has two modes that switch automatically:

- **vs AI** — your moves are sent to the Python server, which runs Minimax and returns the best move
- **PvP fallback** — if Python is offline, two players can play on the same screen

A badge at the top shows the current mode. You can manually trigger a reconnect with the **Connect AI** button at any time.

### AI — Minimax Algorithm

The AI (`main.py`) is ported directly from `AllInOne.py` (the original pygame version). The logic is identical:

- Player `1` = Human (X), Player `2` = AI (O)
- AI always maximizes its score, human always minimizes
- `+inf` = AI wins, `-inf` = Human wins, `0` = Draw
- The AI is **unbeatable** — the best result a human can achieve is a draw

### Data Flow

```
User clicks cell
  → TicTacToe.tsx sends POST /best-move
  → { board: [[0,1,0],[0,0,0],[0,0,0]] }   ← 3x3 grid

main.py runs best_move() → minimax()
  → returns { row: 1, col: 1 }

TicTacToe.tsx places AI move on board
```

---

## Getting Started

### Requirements

- Node.js 18+
- Python 3.9+

### 1. Install frontend dependencies

```bash
cd khongjing
npm install
```

### 2. Install Python dependencies

```bash
pip install fastapi uvicorn
```

### 3. Run the Python AI server

Open a terminal inside the `khongjing` folder:

```bash
py main.py
```

You should see:
```
INFO:     Uvicorn running on http://0.0.0.0:8000
```

If `py` does not work, try:
```bash
py -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Run the Next.js frontend

Open a **second terminal** inside the `khongjing` folder:

```bash
npm run dev
```

Then open http://localhost:3000 in your browser.

> **Note:** Both terminals must be running at the same time for vs AI mode to work.

---

## How to Play

| Action | Description |
|---|---|
| Click a cell | Place your mark (you are always X) |
| **New Game** | Reset the board, keep current mode |
| **Connect AI** | Try to reconnect to the Python server |

### Win Conditions

Three of the same mark in a row — horizontal, vertical, or diagonal. Winning cells are highlighted in **green**.

---

## Troubleshooting

**Python server won't start**

Make sure you are inside the `khongjing` folder before running `py main.py`. Use `py` instead of `python` on Windows if `python` does not work.

**Game shows "PvP (AI offline)" even when Python is running**

Click the **Connect AI** button to manually re-check the connection. Make sure Python is running on port `8000` and Next.js is on port `3000`.

**Python version error**

`list[list[int]]` type hints require Python 3.9+. Check your version:
```bash
py --version
```

---

## Origin

The Minimax AI logic was originally written as a pygame desktop game (`Game.py`). This project ports that logic into a web app — the Python functions `check_win`, `is_board_full`, `minimax`, and `best_move` are unchanged, just wrapped in a FastAPI endpoint instead of a pygame loop.