"""
concurrency.py — what happens when more than one player is online.

v8 declares its search endpoint `async def` and then runs a multi-second
blocking minimax inside it. An `async def` endpoint runs ON the single asyncio
event loop, so for the whole duration of that search the process cannot touch
any other request: a second player waits for the first player's search to
finish before their own even starts, and the health check hangs too.

v9 declares the same endpoint as a plain `def`, which FastAPI runs in a worker
threadpool, so searches overlap.

This script starts both servers, fires N simultaneous move requests at each,
and also times a trivial GET / while the searches are in flight.

Run:  python AI/bench/concurrency.py
      (needs nothing running beforehand; it starts and stops both servers)
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
AI_DIR = os.path.dirname(HERE)
sys.path.insert(0, AI_DIR)

import MakhosAI as v8          # noqa: E402
import makhos_engine as v9     # noqa: E402

PYTHON = sys.executable
N_CLIENTS = 4
LEVEL = "hard"     # depth 7 on v8: slow enough to see the blocking, not absurd


def board_query(board):
    parts = []
    for r in range(8):
        for c in range(8):
            parts.append(f"[{r}][{c}]={board[r][c]}")
    return "&".join(parts)


def make_position(plies=10):
    import random
    rng = random.Random(42)
    board = v9.initial_board()
    turn = v9.RED
    for _ in range(plies):
        moves = v9.get_all_moves(board, turn)
        if not moves:
            break
        board = v9.apply_move(board, rng.choice(moves))
        turn = v9.BLACK if turn == v9.RED else v9.RED
    return board


def wait_ready(port, timeout=40):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.4)
    return False


def start_server(module, port):
    proc = subprocess.Popen(
        [PYTHON, "-m", "uvicorn", f"{module}:app", "--host", "127.0.0.1",
         "--port", str(port), "--log-level", "warning"],
        cwd=AI_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    if not wait_ready(port):
        proc.terminate()
        raise RuntimeError(f"{module} did not start on port {port}")
    return proc


def fetch(url, timeout=180):
    t = time.perf_counter()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            r.read()
            ok = True
    except Exception as e:
        ok = False
        print(f"    request failed: {e}")
    return time.perf_counter() - t, ok


def probe_health(port, stop_at):
    """Repeatedly time GET / while searches are running."""
    worst = 0.0
    samples = 0
    while time.perf_counter() < stop_at:
        dt, _ = fetch(f"http://127.0.0.1:{port}/", timeout=180)
        worst = max(worst, dt)
        samples += 1
        time.sleep(0.05)
    return worst, samples


def measure(port, label):
    board = make_position()
    q = board_query(board)
    url = f"http://127.0.0.1:{port}/ai/turn/{LEVEL}/6453?{q}"

    # 1. one request alone — the baseline
    solo, ok = fetch(url)
    print(f"  [{label}] single request        : {solo:.2f}s (ok={ok})")

    # 2. N at once + health probe alongside
    with ThreadPoolExecutor(max_workers=N_CLIENTS + 1) as pool:
        t0 = time.perf_counter()
        health = pool.submit(probe_health, port, t0 + max(solo * 1.2, 1.5))
        futures = [pool.submit(fetch, url) for _ in range(N_CLIENTS)]
        results = [f.result() for f in futures]
        wall = time.perf_counter() - t0
        worst_health, health_samples = health.result()

    times = [dt for dt, _ in results]
    print(f"  [{label}] {N_CLIENTS} at once           : wall {wall:.2f}s  "
          f"slowest client {max(times):.2f}s")
    print(f"  [{label}] worst GET / latency   : {worst_health:.2f}s "
          f"({health_samples} probes)")

    return {
        "label": label,
        "level": LEVEL,
        "clients": N_CLIENTS,
        "solo_s": round(solo, 3),
        "concurrent_wall_s": round(wall, 3),
        "slowest_client_s": round(max(times), 3),
        "fastest_client_s": round(min(times), 3),
        # Every client's finish time, sorted. This is the interesting shape:
        # a rising staircase means requests were queued one behind another;
        # a flat line means they shared the CPU and finished together.
        "all_client_s": sorted(round(t, 3) for t in times),
        # If requests were served in parallel this is ~1; if they queued up
        # one after another it approaches N_CLIENTS.
        "serialisation_factor": round(wall / solo, 2) if solo else None,
        "worst_healthcheck_s": round(worst_health, 3),
        # How many GET / probes completed while the searches were in flight.
        # A blocked event loop starves this, so a low count is itself a symptom.
        "healthcheck_samples": health_samples,
        "all_ok": all(ok for _, ok in results),
    }


def main():
    out = {}
    print(f"level={LEVEL}  clients={N_CLIENTS}\n")

    for module, port, label in (("MakhosAI", 3101, "v8"),
                                ("MakhosAI_v9", 3102, "v9")):
        print(f"starting {module} on :{port} ...")
        proc = start_server(module, port)
        try:
            out[label] = measure(port, label)
        finally:
            proc.terminate()
            proc.wait(timeout=10)
        print()

    path = os.path.join(HERE, "results_concurrency.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
