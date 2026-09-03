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

// ─── Matchmaking ──────────────────────────────────────────────────────────────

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

	// ถ้ายังรอเพื่อนอยู่ (PlayerBlk ยังไม่เข้า) — ลบห้องออก
	if session.PlayerBlk == nil {
		hub.mu.Lock()
		delete(hub.rooms, session.RoomCode)
		delete(hub.sessions, session.ID)
		hub.mu.Unlock()
		return
	}

	winner := session.PlayerRed
	if session.PlayerRed != nil && session.PlayerRed.ID == p.ID {
		winner = session.PlayerBlk
	}
	if winner == nil { return }

	broadcastSession(session, "game_over", map[string]any{
		"reason": "disconnect",
		"winner": winner.Name,
	})
	hub.endSession(session.ID)
}

func abs(x int) int {
	if x < 0 { return -x }
	return x
}