package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/adaptor"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

// ─── Types ────────────────────────────────────────────────────────────────────

type PlayerStatus string

const (
	StatusIdle    PlayerStatus = "idle"
	StatusWaiting PlayerStatus = "waiting"
	StatusPlaying PlayerStatus = "playing"
)

// รหัสช่องบนกระดาน (ฝั่ง client ต้องแปลงให้ตรงกับ type Piece — ดู SERVER_TO_PIECE ใน page.tsx)
const (
	cellEmpty = 0
	redMan    = 1
	blackMan  = 2
	redKing   = 3
	blackKing = 4
)

type Player struct {
	ID     string
	UserID uint
	Name   string
	Conn   *websocket.Conn
	Status PlayerStatus
	mu     sync.Mutex
	Closed atomic.Bool // true เมื่อ connection นี้หลุดแล้ว
}

type GameSession struct {
	mu                 sync.Mutex // ล็อกตอนเดินหมาก กันสองผู้เล่นแก้กระดานพร้อมกัน
	ID                 string
	RoomCode           string
	PlayerRed          *Player
	PlayerBlk          *Player
	Board              [8][8]int
	Turn               string
	StartedAt          time.Time
	TurnStartedAt      time.Time // เวลาที่เทิร์นปัจจุบันเริ่ม (ว่าง = ใช้ StartedAt) — ดู turntimer.go
	Done               bool
	RedDisconnectTimer *time.Timer
	BlkDisconnectTimer *time.Timer
	RedRejoined        bool // ช่องแดงถูก rejoin เข้ามาจากหน้า /online/play แล้วหรือยัง
	BlkRejoined        bool // ช่องดำเช่นเดียวกัน
}

type WSMessage struct {
	Type    string          `json:"type"`
	Payload json.RawMessage `json:"payload"`
}

// ─── Upgrader ─────────────────────────────────────────────────────────────────

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

// ─── Hub ─────────────────────────────────────────────────────────────────────

type Hub struct {
	mu          sync.RWMutex
	players     map[string]*Player
	sessions    map[string]*GameSession // sessionID → session
	rooms       map[string]*GameSession // roomCode  → session (รอเพื่อน)
	waitingPool []*Player
}

var hub = &Hub{
	players:  make(map[string]*Player),
	sessions: make(map[string]*GameSession),
	rooms:    make(map[string]*GameSession),
}

func (h *Hub) registerPlayer(p *Player) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.players[p.ID] = p
}

func (h *Hub) removePlayer(playerID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i, p := range h.waitingPool {
		if p.ID == playerID {
			h.waitingPool = append(h.waitingPool[:i], h.waitingPool[i+1:]...)
			break
		}
	}
	delete(h.players, playerID)
}

func (h *Hub) onlineCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.players)
}

func (h *Hub) getSession(sessionID string) (*GameSession, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	s, ok := h.sessions[sessionID]
	return s, ok
}

func (h *Hub) endSession(sessionID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if s, ok := h.sessions[sessionID]; ok {
		s.mu.Lock() // handleMove/handleTurnTimeout อ่าน Done ภายใต้ s.mu — ต้องเขียนภายใต้ล็อกเดียวกัน
		s.Done = true
		s.mu.Unlock()
		if s.RedDisconnectTimer != nil {
			s.RedDisconnectTimer.Stop()
		}
		if s.BlkDisconnectTimer != nil {
			s.BlkDisconnectTimer.Stop()
		}
		if s.RoomCode != "" {
			delete(h.rooms, s.RoomCode)
		}
		if s.PlayerRed != nil {
			s.PlayerRed.Status = StatusIdle
		}
		if s.PlayerBlk != nil {
			s.PlayerBlk.Status = StatusIdle
		}
	}
	delete(h.sessions, sessionID)
}

// generateRoomCode — สร้าง room code 6 หลัก
func generateRoomCode() string {
	return fmt.Sprintf("%06d", rand.Intn(1000000))
}

// ─── Board ────────────────────────────────────────────────────────────────────

func initBoard() [8][8]int {
	// ต้องตรงกับ createBoard() ใน app/lib/makhos.ts: หมากฝั่งละ 2 แถว บนช่องมืด (row+col เป็นเลขคี่)
	// ดำ = แถว 0-1 (บน), แดง = แถว 6-7 (ล่าง)
	var b [8][8]int
	for col := 0; col < 8; col++ {
		if (0+col)%2 == 1 {
			b[0][col] = blackMan
		}
		if (1+col)%2 == 1 {
			b[1][col] = blackMan
		}
		if (6+col)%2 == 1 {
			b[6][col] = redMan
		}
		if (7+col)%2 == 1 {
			b[7][col] = redMan
		}
	}
	return b
}

// ─── Send helpers ─────────────────────────────────────────────────────────────

func sendJSON(p *Player, msgType string, payload any) {
	if p == nil || p.Conn == nil {
		return
	}
	data, _ := json.Marshal(payload)
	msg := WSMessage{Type: msgType, Payload: data}
	raw, _ := json.Marshal(msg)
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.Conn.WriteMessage(websocket.TextMessage, raw); err != nil {
		log.Printf("write error to player %s: %v", p.ID, err)
	}
}

func broadcastSession(s *GameSession, msgType string, payload any) {
	sendJSON(s.PlayerRed, msgType, payload)
	sendJSON(s.PlayerBlk, msgType, payload)
}

// ─── WebSocket handler ────────────────────────────────────────────────────────

func gameWSHandler(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("upgrade error: %v", err)
		return
	}

	playerName := r.URL.Query().Get("name")
	if playerName == "" {
		playerName = "Anonymous"
	}
	playerID := uuid.NewString()

	p := &Player{
		ID:     playerID,
		Name:   playerName,
		Conn:   conn,
		Status: StatusIdle,
	}

	hub.registerPlayer(p)
	defer func() {
		conn.Close()
		hub.removePlayer(playerID)
		log.Printf("player %s disconnected", playerID)
	}()

	sendJSON(p, "connected", map[string]any{
		"playerID": playerID,
		"online":   hub.onlineCount(),
	})

	for {
		_, raw, err := conn.ReadMessage()
		if err != nil {
			p.Closed.Store(true)
			handleDisconnect(p)
			return
		}

		var msg WSMessage
		if err := json.Unmarshal(raw, &msg); err != nil {
			sendJSON(p, "error", map[string]string{"message": "invalid message format"})
			continue
		}
		log.Printf("ws recv from %s (%s): type=%s", p.Name, p.ID, msg.Type)

		switch msg.Type {
		case "create_room":
			handleCreateRoom(p)

		case "join_room":
			var body struct {
				RoomCode string `json:"roomCode"`
			}
			// msg.Payload คือ json.RawMessage — ต้อง Unmarshal ตรงๆ
			if err := json.Unmarshal(msg.Payload, &body); err != nil {
				// ลอง parse เป็น string ก่อน (กรณี payload เป็น escaped string)
				var raw string
				if err2 := json.Unmarshal(msg.Payload, &raw); err2 != nil {
					sendJSON(p, "error", map[string]string{"message": "invalid payload"})
					continue
				}
				if err3 := json.Unmarshal([]byte(raw), &body); err3 != nil {
					sendJSON(p, "error", map[string]string{"message": "invalid payload"})
					continue
				}
			}
			handleJoinRoom(p, body.RoomCode)

		case "rejoin":
			var body struct {
				SessionID string `json:"sessionId"`
			}
			if err := json.Unmarshal(msg.Payload, &body); err != nil {
				var raw string
				if err2 := json.Unmarshal(msg.Payload, &raw); err2 != nil {
					sendJSON(p, "error", map[string]string{"message": "invalid payload"})
					continue
				}
				if err3 := json.Unmarshal([]byte(raw), &body); err3 != nil {
					sendJSON(p, "error", map[string]string{"message": "invalid payload"})
					continue
				}
			}
			handleRejoin(p, body.SessionID)

		case "game_over":
			var body struct {
				SessionID string `json:"sessionId"`
				Winner    string `json:"winner"`
			}
			if err := json.Unmarshal(msg.Payload, &body); err == nil {
				handleClientGameOver(p, body.SessionID, body.Winner)
			}

		case "queue":
			handleQueue(p)

		case "move":
			var mv MovePayload
			if err := json.Unmarshal(msg.Payload, &mv); err != nil {
				sendJSON(p, "error", map[string]string{"message": "invalid move payload"})
				continue
			}
			handleMove(p, mv)

		case "forfeit":
			handleForfeit(p)

		case "timeout":
			var body struct {
				SessionID string `json:"sessionId"`
			}
			if err := json.Unmarshal(msg.Payload, &body); err == nil {
				handleTurnTimeout(p, body.SessionID)
			}

		case "ping":
			sendJSON(p, "pong", map[string]int64{"ts": time.Now().UnixMilli()})
		}
	}
}

func HandleGameWS(c fiber.Ctx) error {
	return adaptor.HTTPHandler(http.HandlerFunc(gameWSHandler))(c)
}

// ─── Room handlers ────────────────────────────────────────────────────────────

func handleCreateRoom(p *Player) {
	if p.Status != StatusIdle {
		sendJSON(p, "error", map[string]string{"message": "already in game or queue"})
		return
	}

	hub.mu.Lock()
	// สร้าง room code ที่ยังไม่ซ้ำ
	roomCode := generateRoomCode()
	for {
		if _, exists := hub.rooms[roomCode]; !exists {
			break
		}
		roomCode = generateRoomCode()
	}

	session := &GameSession{
		ID:        uuid.NewString(),
		RoomCode:  roomCode,
		PlayerRed: p,
		Board:     initBoard(),
		Turn:      "red",
	}
	hub.rooms[roomCode] = session
	hub.sessions[session.ID] = session
	p.Status = StatusWaiting
	hub.mu.Unlock()

	log.Printf("room %s created by %s", roomCode, p.Name)

	sendJSON(p, "room_created", map[string]any{
		"roomCode":  roomCode,
		"sessionID": session.ID,
	})
}

func handleJoinRoom(p *Player, roomCode string) {
	if p.Status != StatusIdle {
		sendJSON(p, "error", map[string]string{"message": "already in game or queue"})
		return
	}

	hub.mu.Lock()
	session, ok := hub.rooms[roomCode]
	if !ok {
		hub.mu.Unlock()
		sendJSON(p, "error", map[string]string{"message": "ไม่พบห้อง " + roomCode})
		return
	}
	if session.PlayerBlk != nil {
		hub.mu.Unlock()
		sendJSON(p, "error", map[string]string{"message": "ห้องเต็มแล้ว"})
		return
	}

	// เข้าห้องสำเร็จ
	session.PlayerBlk = p
	session.StartedAt = time.Now()
	p.Status = StatusPlaying
	session.PlayerRed.Status = StatusPlaying
	delete(hub.rooms, roomCode) // ลบออกจาก waiting rooms
	hub.mu.Unlock()

	log.Printf("room %s: %s vs %s — game start", roomCode, session.PlayerRed.Name, p.Name)

	sendJSON(session.PlayerRed, "game_start", map[string]any{
		"color":     "red",
		"opponent":  p.Name,
		"sessionID": session.ID,
		"board":     session.Board,
		"turn":      session.Turn,
		"roomCode":  roomCode,
	})
	sendJSON(session.PlayerBlk, "game_start", map[string]any{
		"color":     "black",
		"opponent":  session.PlayerRed.Name,
		"sessionID": session.ID,
		"board":     session.Board,
		"turn":      session.Turn,
		"roomCode":  roomCode,
	})
}

// handleRejoin — ใช้ตอนหน้า /online/play เปิด WebSocket connection ใหม่
// (connection เดิมตอนสร้าง/เข้าห้องถูกปิดไปตอนเปลี่ยนหน้าแล้ว) แล้วอยากต่อกลับเข้า session เดิม
// จับคู่ด้วยชื่อผู้เล่น (Name) เพราะตอนนี้ /ws/game ยังไม่ตรวจ JWT จริง
// ⚠️ ข้อจำกัด: ถ้ามีผู้เล่น 2 คนใช้ชื่อซ้ำกัน จะจับคู่ผิดได้ — ควรผูกกับ userId จริงในอนาคต
func handleRejoin(p *Player, sessionID string) {
	log.Printf("rejoin attempt: player=%s sessionID=%s", p.Name, sessionID)

	session, ok := hub.getSession(sessionID)
	if !ok {
		log.Printf("rejoin failed: session %s not found", sessionID)
		sendJSON(p, "error", map[string]string{"message": "ไม่พบเกมนี้ อาจจบไปแล้ว"})
		return
	}

	hub.mu.Lock()
	color := ""
	var opponentName string
	redName, blkName := "-", "-"
	if session.PlayerRed != nil {
		redName = session.PlayerRed.Name
	}
	if session.PlayerBlk != nil {
		blkName = session.PlayerBlk.Name
	}

	matchRed := session.PlayerRed != nil && session.PlayerRed.Name == p.Name
	matchBlk := session.PlayerBlk != nil && session.PlayerBlk.Name == p.Name

	// เลือกช่องที่จะเข้า — ถ้าชื่อซ้ำกันทั้งสองช่อง (เช่นทดสอบด้วยบัญชีเดียวกัน 2 เบราว์เซอร์)
	// ให้เลือกช่องที่ยังไม่ถูก rejoin ก่อน ถ้าถูก rejoin ครบแล้ว (เช่น refresh หน้า)
	// ให้เลือกช่องที่ connection เดิมหลุดไปแล้ว
	takeRed, takeBlk := false, false
	switch {
	case matchRed && matchBlk:
		switch {
		case !session.RedRejoined:
			takeRed = true
		case !session.BlkRejoined:
			takeBlk = true
		case session.PlayerRed.Closed.Load():
			takeRed = true
		case session.PlayerBlk.Closed.Load():
			takeBlk = true
		}
	case matchRed:
		takeRed = true
	case matchBlk:
		takeBlk = true
	}

	if takeRed {
		// แทนที่ทั้ง Player (เดิมแก้แค่ Conn/ID ทำให้ mutex คนละตัวเขียน conn เดียวกัน)
		session.PlayerRed = p
		session.RedRejoined = true
		color = "red"
		if session.RedDisconnectTimer != nil {
			session.RedDisconnectTimer.Stop()
			session.RedDisconnectTimer = nil
		}
		if session.PlayerBlk != nil {
			opponentName = session.PlayerBlk.Name
		}
	} else if takeBlk {
		session.PlayerBlk = p
		session.BlkRejoined = true
		color = "black"
		if session.BlkDisconnectTimer != nil {
			session.BlkDisconnectTimer.Stop()
			session.BlkDisconnectTimer = nil
		}
		if session.PlayerRed != nil {
			opponentName = session.PlayerRed.Name
		}
	}
	hub.mu.Unlock()

	if color == "" {
		log.Printf("rejoin failed: name mismatch — incoming=%q session.red=%q session.black=%q", p.Name, redName, blkName)
		sendJSON(p, "error", map[string]string{"message": "คุณไม่ได้อยู่ในเกมนี้"})
		return
	}
	p.Status = StatusPlaying
	log.Printf("rejoin success: player=%s color=%s sessionID=%s", p.Name, color, sessionID)

	// ส่ง game_start กลับไปเพื่อ sync สถานะปัจจุบันทั้งหมด (กระดาน, ตา, คู่แข่ง)
	session.mu.Lock()
	board, turn := session.Board, session.Turn
	session.mu.Unlock()

	sendJSON(p, "game_start", map[string]any{
		"color":     color,
		"opponent":  opponentName,
		"sessionID": session.ID,
		"board":     board,
		"turn":      turn,
		"roomCode":  session.RoomCode,
	})
}

// handleClientGameOver — client ฝั่งใดฝั่งหนึ่งตรวจพบว่าเกมจบแล้ว (หมากถูกกินหมด/เดินไม่ได้)
// แล้วแจ้งมาให้ broadcast บอกอีกฝั่งด้วย (เชื่อผลจาก client เป็นหลักในตอนนี้)
func handleClientGameOver(p *Player, sessionID, winnerColor string) {
	session, ok := hub.getSession(sessionID)
	if !ok || session.Done {
		return // จบไปแล้ว หรือไม่มี session นี้ — เงียบไว้ ไม่ต้อง error
	}

	var winnerName string
	if winnerColor == "red" && session.PlayerRed != nil {
		winnerName = session.PlayerRed.Name
	} else if winnerColor == "black" && session.PlayerBlk != nil {
		winnerName = session.PlayerBlk.Name
	}

	broadcastSession(session, "game_over", map[string]any{
		"reason": "finished",
		"winner": winnerName,
	})
	hub.endSession(sessionID)
}

func (h *Hub) tryMatchmake(p *Player) *GameSession {
	h.mu.Lock()
	defer h.mu.Unlock()

	if len(h.waitingPool) == 0 {
		p.Status = StatusWaiting
		h.waitingPool = append(h.waitingPool, p)
		return nil
	}

	opponent := h.waitingPool[0]
	h.waitingPool = h.waitingPool[1:]

	session := &GameSession{
		ID:        uuid.NewString(),
		PlayerRed: opponent,
		PlayerBlk: p,
		Board:     initBoard(),
		Turn:      "red",
		StartedAt: time.Now(),
	}
	opponent.Status = StatusPlaying
	p.Status = StatusPlaying
	h.sessions[session.ID] = session
	return session
}

func handleQueue(p *Player) {
	if p.Status != StatusIdle {
		sendJSON(p, "error", map[string]string{"message": "already in queue or game"})
		return
	}
	sendJSON(p, "queued", map[string]string{"message": "Looking for an opponent…"})

	session := hub.tryMatchmake(p)
	if session == nil {
		return
	}

	sendJSON(session.PlayerRed, "game_start", map[string]any{
		"color": "red", "opponent": session.PlayerBlk.Name,
		"sessionID": session.ID, "board": session.Board, "turn": session.Turn,
	})
	sendJSON(session.PlayerBlk, "game_start", map[string]any{
		"color": "black", "opponent": session.PlayerRed.Name,
		"sessionID": session.ID, "board": session.Board, "turn": session.Turn,
	})
}

// ─── Move ─────────────────────────────────────────────────────────────────────

type MovePayload struct {
	SessionID string   `json:"sessionId"`
	Path      [][2]int `json:"path"` // [[row,col], ...] จุดเริ่ม → จุดลงจอดของแต่ละจังหวะ
}

func pieceColour(pc int) string {
	switch pc {
	case redMan, redKing:
		return "red"
	case blackMan, blackKing:
		return "black"
	}
	return ""
}

func sign(x int) int {
	if x < 0 {
		return -1
	}
	if x > 0 {
		return 1
	}
	return 0
}

// applyPath เดินตาม path บนสำเนากระดาน พร้อมตรวจความถูกต้องพื้นฐาน
// (กฎเต็ม เช่น บังคับกิน ยังตรวจที่ client ด้วย getAllMoves)
// คืน errMsg ว่าง = สำเร็จ
func applyPath(board [8][8]int, colour string, path [][2]int) ([8][8]int, string) {
	if len(path) < 2 {
		return board, "เส้นทางไม่ถูกต้อง"
	}
	for _, pt := range path {
		if pt[0] < 0 || pt[0] > 7 || pt[1] < 0 || pt[1] > 7 {
			return board, "ตำแหน่งนอกกระดาน"
		}
	}

	cr, cc := path[0][0], path[0][1]
	piece := board[cr][cc]
	if piece == cellEmpty || pieceColour(piece) != colour {
		return board, "ไม่ใช่หมากของคุณ"
	}
	king := piece == redKing || piece == blackKing
	board[cr][cc] = cellEmpty

	for _, pt := range path[1:] {
		tr, tc := pt[0], pt[1]
		dr, dc := tr-cr, tc-cc
		dist := abs(dr)
		if dist == 0 || dist != abs(dc) {
			return board, "ต้องเดินทแยงเท่านั้น"
		}
		if board[tr][tc] != cellEmpty {
			return board, "ช่องปลายทางไม่ว่าง"
		}
		if !king && dist > 2 {
			return board, "เดินไกลเกินไป"
		}
		if !king && dist == 1 &&
			((colour == "red" && dr > 0) || (colour == "black" && dr < 0)) {
			return board, "หมากธรรมดาเดินถอยหลังไม่ได้"
		}

		sr, sc := sign(dr), sign(dc)
		capR, capC := -1, -1
		for i := 1; i < dist; i++ {
			r, c := cr+sr*i, cc+sc*i
			mid := board[r][c]
			if mid == cellEmpty {
				continue
			}
			if pieceColour(mid) == colour || capR != -1 {
				return board, "ทางถูกขวาง"
			}
			capR, capC = r, c
		}
		if !king && dist == 2 && capR == -1 {
			return board, "ต้องกระโดดข้ามหมากคู่ต่อสู้"
		}
		if capR != -1 {
			board[capR][capC] = cellEmpty
		}
		cr, cc = tr, tc
	}

	// เลื่อนขั้นเป็นคุนเมื่อจบที่แถวสุดท้าย
	if piece == redMan && cr == 0 {
		piece = redKing
	}
	if piece == blackMan && cr == 7 {
		piece = blackKing
	}
	board[cr][cc] = piece
	return board, ""
}

func handleMove(p *Player, mv MovePayload) {
	session, ok := hub.getSession(mv.SessionID)
	if !ok {
		sendJSON(p, "error", map[string]string{"message": "ไม่พบเกมนี้"})
		return
	}

	session.mu.Lock()
	defer session.mu.Unlock()

	if session.Done {
		sendJSON(p, "error", map[string]string{"message": "เกมจบแล้ว"})
		return
	}

	colour := ""
	if session.PlayerRed != nil && session.PlayerRed.ID == p.ID {
		colour = "red"
	} else if session.PlayerBlk != nil && session.PlayerBlk.ID == p.ID {
		colour = "black"
	} else {
		sendJSON(p, "error", map[string]string{"message": "you are not in this session"})
		return
	}

	// ปฏิเสธแล้วส่งกระดานจริงกลับไป sync (ไม่ใช้ type "error" เพราะ client จะล็อกหน้าจอ)
	reject := func(msg string) {
		sendJSON(p, "move_rejected", map[string]any{
			"message": msg,
			"board":   session.Board,
			"turn":    session.Turn,
		})
	}

	if session.Turn != colour {
		reject("ยังไม่ใช่ตาของคุณ")
		return
	}

	newBoard, errMsg := applyPath(session.Board, colour, mv.Path)
	if errMsg != "" {
		reject(errMsg)
		return
	}

	session.Board = newBoard
	session.switchTurn()

	broadcastSession(session, "move_made", map[string]any{
		"board": session.Board,
		"turn":  session.Turn,
		"path":  mv.Path,
		"by":    colour,
	})
}

// ─── Forfeit / Disconnect ─────────────────────────────────────────────────────

func findPlayerSession(p *Player) *GameSession {
	hub.mu.RLock()
	defer hub.mu.RUnlock()
	for _, s := range hub.sessions {
		if (s.PlayerRed != nil && s.PlayerRed.ID == p.ID) ||
			(s.PlayerBlk != nil && s.PlayerBlk.ID == p.ID) {
			return s
		}
	}
	return nil
}

func handleForfeit(p *Player) {
	session := findPlayerSession(p)
	if session == nil {
		return
	}

	winner := session.PlayerRed
	if session.PlayerRed != nil && session.PlayerRed.ID == p.ID {
		winner = session.PlayerBlk
	}
	if winner == nil {
		return
	}

	broadcastSession(session, "game_over", map[string]any{
		"reason": "forfeit",
		"winner": winner.Name,
	})
	hub.endSession(session.ID)
}

func handleDisconnect(p *Player) {
	session := findPlayerSession(p)
	if session == nil {
		return
	}

	// ถ้ายังรอเพื่อนอยู่ (PlayerBlk ยังไม่เข้า) — ลบห้องออกได้เลย ไม่ต้องรอ
	if session.PlayerBlk == nil {
		hub.mu.Lock()
		delete(hub.rooms, session.RoomCode)
		delete(hub.sessions, session.ID)
		hub.mu.Unlock()
		return
	}

	// มีคู่แข่งแล้ว — connection นี้อาจหลุดเพราะกำลังเปลี่ยนหน้าไป /online/play
	// เพื่อ rejoin เข้าเกมเดิม (ไม่ใช่หลุดจริง) ให้รอสักพักก่อนตัดสินว่าแพ้
	log.Printf("player %s disconnected mid-game (session %s) — waiting for rejoin", p.Name, session.ID)
	scheduleForfeitIfNoRejoin(session, p)
}

// scheduleForfeitIfNoRejoin — รอ 15 วินาทีให้ผู้เล่นที่หลุดกลับมา rejoin ก่อนตัดสินว่าแพ้จริง
// (ยกเลิก timer นี้อัตโนมัติถ้า handleRejoin สำเร็จก่อนครบเวลา)
func scheduleForfeitIfNoRejoin(session *GameSession, disconnected *Player) {
	const graceSec = 15

	hub.mu.Lock()
	color := ""
	if session.PlayerRed != nil && session.PlayerRed.ID == disconnected.ID {
		color = "red"
	} else if session.PlayerBlk != nil && session.PlayerBlk.ID == disconnected.ID {
		color = "black"
	}
	if color == "" {
		hub.mu.Unlock()
		return // rejoin ไปแล้วตั้งแต่ก่อนถึงตรงนี้ (Player ถูกแทนที่แล้ว) ไม่ต้องทำอะไรต่อ
	}
	disconnectedAtID := disconnected.ID
	hub.mu.Unlock()

	timer := time.AfterFunc(graceSec*time.Second, func() {
		hub.mu.RLock()
		s, ok := hub.sessions[session.ID]
		hub.mu.RUnlock()
		if !ok || s.Done {
			return
		}

		hub.mu.RLock()
		stillDisconnected := false
		if color == "red" && s.PlayerRed != nil && s.PlayerRed.ID == disconnectedAtID {
			stillDisconnected = true
		}
		if color == "black" && s.PlayerBlk != nil && s.PlayerBlk.ID == disconnectedAtID {
			stillDisconnected = true
		}
		hub.mu.RUnlock()
		if !stillDisconnected {
			return // rejoin สำเร็จไปแล้วในระหว่างนี้
		}

		winner := s.PlayerRed
		if color == "red" {
			winner = s.PlayerBlk
		}
		if winner == nil {
			return
		}
		log.Printf("session %s: %s ไม่ rejoin ภายในเวลาที่กำหนด — ตัดสินแพ้", s.ID, color)
		broadcastSession(s, "game_over", map[string]any{
			"reason": "disconnect",
			"winner": winner.Name,
		})
		hub.endSession(s.ID)
	})

	hub.mu.Lock()
	if color == "red" {
		if session.RedDisconnectTimer != nil {
			session.RedDisconnectTimer.Stop()
		}
		session.RedDisconnectTimer = timer
	} else {
		if session.BlkDisconnectTimer != nil {
			session.BlkDisconnectTimer.Stop()
		}
		session.BlkDisconnectTimer = timer
	}
	hub.mu.Unlock()
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}