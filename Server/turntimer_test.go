package main

import (
	"testing"
	"time"
)

// สร้าง session ทดสอบ (Player ไม่มี Conn → sendJSON ข้ามไปเอง จึงไม่ต้องใช้ WebSocket จริง)
func newTimerSession(t *testing.T, turnAge time.Duration) (*GameSession, *Player, *Player) {
	t.Helper()
	red := &Player{ID: "red-1", Name: "red"}
	blk := &Player{ID: "blk-1", Name: "black"}
	s := &GameSession{
		ID:            "sess-timer-test",
		PlayerRed:     red,
		PlayerBlk:     blk,
		Board:         initBoard(),
		Turn:          "red",
		StartedAt:     time.Now().Add(-turnAge),
		TurnStartedAt: time.Now().Add(-turnAge),
	}
	hub.mu.Lock()
	hub.sessions[s.ID] = s
	hub.mu.Unlock()
	t.Cleanup(func() {
		hub.mu.Lock()
		delete(hub.sessions, s.ID)
		hub.mu.Unlock()
	})
	return s, red, blk
}

func TestTurnTimeoutBeforeLimitIsIgnored(t *testing.T) {
	s, red, _ := newTimerSession(t, 10*time.Second)
	handleTurnTimeout(red, s.ID)
	if s.Turn != "red" {
		t.Fatalf("turn changed before the limit: got %q", s.Turn)
	}
}

func TestTurnTimeoutAfterLimitSkipsTurn(t *testing.T) {
	s, red, _ := newTimerSession(t, turnLimit+time.Second)
	handleTurnTimeout(red, s.ID)
	if s.Turn != "black" {
		t.Fatalf("expected turn to pass to black, got %q", s.Turn)
	}
	if s.turnElapsed() > time.Second {
		t.Fatalf("turn clock was not reset, elapsed=%v", s.turnElapsed())
	}
}

// ทั้งสองฝั่งส่ง timeout มาพร้อมกัน — ต้องข้ามแค่ครั้งเดียว
func TestTurnTimeoutFromBothPlayersSkipsOnce(t *testing.T) {
	s, red, blk := newTimerSession(t, turnLimit+time.Second)
	handleTurnTimeout(red, s.ID)
	handleTurnTimeout(blk, s.ID)
	if s.Turn != "black" {
		t.Fatalf("double timeout must skip once: got turn %q", s.Turn)
	}
}

func TestTurnTimeoutIgnoresOutsidersAndFinishedGames(t *testing.T) {
	s, _, _ := newTimerSession(t, turnLimit+time.Second)
	handleTurnTimeout(&Player{ID: "stranger"}, s.ID)
	if s.Turn != "red" {
		t.Fatalf("a player outside the session changed the turn: %q", s.Turn)
	}

	s.Done = true
	handleTurnTimeout(s.PlayerRed, s.ID)
	if s.Turn != "red" {
		t.Fatalf("a finished game changed turn: %q", s.Turn)
	}

	// session ที่ไม่มีอยู่ ต้องไม่ panic
	handleTurnTimeout(s.PlayerRed, "no-such-session")
}

func TestSwitchTurnAlternatesAndResetsClock(t *testing.T) {
	s := &GameSession{Turn: "red", TurnStartedAt: time.Now().Add(-time.Hour)}
	s.switchTurn()
	if s.Turn != "black" || s.turnElapsed() > time.Second {
		t.Fatalf("after switch: turn=%q elapsed=%v", s.Turn, s.turnElapsed())
	}
	s.switchTurn()
	if s.Turn != "red" {
		t.Fatalf("second switch: turn=%q", s.Turn)
	}
}
