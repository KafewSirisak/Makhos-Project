package main

import "time"

// ─── เวลาต่อเทิร์น ────────────────────────────────────────────────────────────
//
// ผู้เล่นมีเวลาเทิร์นละ turnLimit ถ้าหมดเวลา เทิร์นจะถูกข้ามไปให้อีกฝ่าย
// server เป็นคนตัดสินว่าหมดเวลาจริงหรือไม่ (client แค่ "ขอ" ให้ข้าม) เพื่อไม่ให้
// turn บน server กับบนหน้าจอของสองฝั่งไม่ตรงกัน และกัน client ที่โกงเวลา
//
// ⚠️ turnLimit ต้องเท่ากับ TURN_LIMIT ใน app/online/play/page.tsx

const (
	turnLimit          = 60 * time.Second
	turnLimitTolerance = 1 * time.Second // เผื่อความต่างของนาฬิกา/เน็ตหน่วง
)

// switchTurn สลับเทิร์น และเริ่มนับเวลาเทิร์นใหม่ (ต้องถือ session.mu อยู่)
func (s *GameSession) switchTurn() {
	if s.Turn == "red" {
		s.Turn = "black"
	} else {
		s.Turn = "red"
	}
	s.TurnStartedAt = time.Now()
}

// turnElapsed คืนเวลาที่เทิร์นปัจจุบันผ่านไปแล้ว (ต้องถือ session.mu อยู่)
func (s *GameSession) turnElapsed() time.Duration {
	start := s.TurnStartedAt
	if start.IsZero() {
		start = s.StartedAt
	}
	if start.IsZero() {
		return 0
	}
	return time.Since(start)
}

// handleTurnTimeout — client ฝั่งใดฝั่งหนึ่งแจ้งว่าเทิร์นหมดเวลา
// ข้ามเทิร์นก็ต่อเมื่อ (1) ผู้ส่งอยู่ในเกมนี้ (2) เทิร์นผ่านมานานถึง turnLimit จริง
// ทั้งสองฝั่งส่งมาพร้อมกันได้ — ฝั่งที่มาทีหลังจะไม่ผ่านข้อ (2) เพราะเทิร์นถูกรีเซ็ตแล้ว
func handleTurnTimeout(p *Player, sessionID string) {
	session, ok := hub.getSession(sessionID)
	if !ok {
		return
	}

	session.mu.Lock()
	defer session.mu.Unlock()

	if session.Done {
		return
	}
	inGame := (session.PlayerRed != nil && session.PlayerRed.ID == p.ID) ||
		(session.PlayerBlk != nil && session.PlayerBlk.ID == p.ID)
	if !inGame {
		return
	}
	if session.turnElapsed() < turnLimit-turnLimitTolerance {
		return // ยังไม่หมดเวลาจริง
	}

	skipped := session.Turn
	session.switchTurn()

	broadcastSession(session, "turn_skipped", map[string]any{
		"turn":    session.Turn,
		"skipped": skipped,
	})
}
