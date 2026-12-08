package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"sync"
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

type Player struct {
	ID     string
	UserID uint
	Name   string
	Conn   *websocket.Conn
	Status PlayerStatus
	mu     sync.Mutex
}

type GameSession struct {
	ID        string
	RoomCode  string
	PlayerRed *Player
	PlayerBlk *Player
	Board     [8][8]int
	Turn      string
	StartedAt time.Time
	Done      bool
	RedDisconnectTimer *time.Timer
	BlkDisconnectTimer *time.Timer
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
		s.Done = true
		if s.RedDisconnectTimer != nil { s.RedDisconnectTimer.Stop() }
		if s.BlkDisconnectTimer != nil { s.BlkDisconnectTimer.Stop() }
		if s.RoomCode != "" {
			delete(h.rooms, s.RoomCode)
		}
		if s.PlayerRed != nil { s.PlayerRed.Status = StatusIdle }
		if s.PlayerBlk != nil { s.PlayerBlk.Status = StatusIdle }
	}
	delete(h.sessions, sessionID)
}

// generateRoomCode — สร้าง room code 6 หลัก
func generateRoomCode() string {
	return fmt.Sprintf("%06d", rand.Intn(1000000))
}

// ─── Board ────────────────────────────────────────────────────────────────────

func initBoard() [8][8]int {
	var b [8][8]int
	for row := 0; row < 3; row++ {
		for col := 0; col < 8; col++ {
			if (row+col)%2 == 1 { b[row][col] = 2 }
		}
	}
	for row := 5; row < 8; row++ {
		for col := 0; col < 8; col++ {
			if (row+col)%2 == 1 { b[row][col] = 1 }
		}
	}
	return b
}

// ─── Send helpers ─────────────────────────────────────────────────────────────

func sendJSON(p *Player, msgType string, payload any) {
	if p == nil || p.Conn == nil { return }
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
	if playerName == "" { playerName = "Anonymous" }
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
	if session.PlayerRed != nil { redName = session.PlayerRed.Name }
	if session.PlayerBlk != nil { blkName = session.PlayerBlk.Name }

	if session.PlayerRed != nil && session.PlayerRed.Name == p.Name {
		session.PlayerRed.Conn = p.Conn
		session.PlayerRed.ID = p.ID
		color = "red"
		if session.RedDisconnectTimer != nil {
			session.RedDisconnectTimer.Stop()
			session.RedDisconnectTimer = nil
		}
		if session.PlayerBlk != nil {
			opponentName = session.PlayerBlk.Name
		}
	} else if session.PlayerBlk != nil && session.PlayerBlk.Name == p.Name {
		session.PlayerBlk.Conn = p.Conn
		session.PlayerBlk.ID = p.ID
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
	sendJSON(p, "game_start", map[string]any{
		"color":     color,
		"opponent":  opponentName,
		"sessionID": session.ID,
		"board":     session.Board,
		"turn":      session.Turn,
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
	if session == nil { return }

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
	SessionID string `json:"sessionId"`
	FromRow   int    `json:"fromRow"`
	FromCol   int    `json:"fromCol"`
	ToRow     int    `json:"toRow"`
	ToCol     int    `json:"toCol"`
}

func handleMove(p *Player, mv MovePayload) {
	session, ok := hub.getSession(mv.SessionID)
	if !ok {
		sendJSON(p, "error", map[string]string{"message": "session not found"})
		return
	}
	if session.Done {
		sendJSON(p, "error", map[string]string{"message": "game already over"})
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

	if session.Turn != colour {
		sendJSON(p, "error", map[string]string{"message": "not your turn"})
		return
	}

	piece := session.Board[mv.FromRow][mv.FromCol]
	if piece == 0 {
		sendJSON(p, "error", map[string]string{"message": "no piece at source"})
		return
	}

	session.Board[mv.ToRow][mv.ToCol] = piece
	session.Board[mv.FromRow][mv.FromCol] = 0

	if abs(mv.ToRow-mv.FromRow) == 2 {
		midRow := (mv.FromRow + mv.ToRow) / 2
		midCol := (mv.FromCol + mv.ToCol) / 2
		session.Board[midRow][midCol] = 0
	}

	if session.Turn == "red" {
		session.Turn = "black"
	} else {
		session.Turn = "red"
	}

	broadcastSession(session, "move_made", map[string]any{
		"board": session.Board,
		"turn":  session.Turn,
		"move": map[string]int{
			"fromRow": mv.FromRow, "fromCol": mv.FromCol,
			"toRow": mv.ToRow, "toCol": mv.ToCol,
		},
		"by": colour,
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
	if session == nil { return }

	winner := session.PlayerRed
	if session.PlayerRed != nil && session.PlayerRed.ID == p.ID {
		winner = session.PlayerBlk
	}
	if winner == nil { return }

	broadcastSession(session, "game_over", map[string]any{
		"reason": "forfeit",
		"winner": winner.Name,
	})
	hub.endSession(session.ID)
}

func handleDisconnect(p *Player) {
	session := findPlayerSession(p)
	if session == nil { return }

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
		return // rejoin ไปแล้วตั้งแต่ก่อนถึงตรงนี้ (ID ถูกแทนที่แล้ว) ไม่ต้องทำอะไรต่อ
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
	if x < 0 { return -x }
	return x
}