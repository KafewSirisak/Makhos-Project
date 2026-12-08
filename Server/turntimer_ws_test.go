package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// ทดสอบ protocol จริงผ่าน WebSocket: สร้างห้อง → เข้าห้อง → หมดเวลา → เดินหมาก
// (ลำดับเดียวกับที่ app/online/play/page.tsx ใช้)

type wsClient struct {
	t    *testing.T
	conn *websocket.Conn
	msgs chan WSMessage // goroutine คอยอ่านแล้วส่งเข้า channel (อ่านพร้อม timeout ตรงๆ จะทำให้ connection ใช้ต่อไม่ได้)
}

func dialPlayer(t *testing.T, srv *httptest.Server, name string) *wsClient {
	t.Helper()
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/?name=" + name
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial %s: %v", name, err)
	}
	t.Cleanup(func() { conn.Close() })
	c := &wsClient{t: t, conn: conn, msgs: make(chan WSMessage, 64)}
	go func() {
		defer close(c.msgs)
		for {
			var m WSMessage
			if err := conn.ReadJSON(&m); err != nil {
				return
			}
			c.msgs <- m
		}
	}()
	c.expect("connected", time.Second)
	return c
}

func (c *wsClient) send(msgType string, payload any) {
	c.t.Helper()
	raw, _ := json.Marshal(payload)
	if err := c.conn.WriteJSON(WSMessage{Type: msgType, Payload: raw}); err != nil {
		c.t.Fatalf("send %s: %v", msgType, err)
	}
}

// expect อ่านข้อความจนเจอ type ที่ต้องการ (ข้ามข้อความอื่น) คืน payload
func (c *wsClient) expect(msgType string, within time.Duration) map[string]any {
	c.t.Helper()
	timer := time.After(within)
	for {
		select {
		case m, ok := <-c.msgs:
			if !ok {
				c.t.Fatalf("connection closed while waiting for %q", msgType)
			}
			if m.Type != msgType {
				continue
			}
			var out map[string]any
			json.Unmarshal(m.Payload, &out)
			return out
		case <-timer:
			c.t.Fatalf("timed out waiting for %q", msgType)
		}
	}
}

// expectNone ยืนยันว่าภายในเวลาที่กำหนดไม่มีข้อความ type นี้เข้ามา
func (c *wsClient) expectNone(msgType string, within time.Duration) {
	c.t.Helper()
	timer := time.After(within)
	for {
		select {
		case m, ok := <-c.msgs:
			if !ok {
				return
			}
			if m.Type == msgType {
				c.t.Fatalf("unexpected %q message: %s", msgType, m.Payload)
			}
		case <-timer:
			return
		}
	}
}

func TestTimeoutAndMoveOverWebSocket(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(gameWSHandler))
	defer srv.Close()

	red := dialPlayer(t, srv, "alice")
	red.send("create_room", nil)
	created := red.expect("room_created", time.Second)
	roomCode := created["roomCode"].(string)
	sessionID := created["sessionID"].(string)

	blk := dialPlayer(t, srv, "bob")
	blk.send("join_room", map[string]string{"roomCode": roomCode})
	red.expect("game_start", time.Second)
	blk.expect("game_start", time.Second)

	session, ok := hub.getSession(sessionID)
	if !ok {
		t.Fatal("session not registered")
	}
	t.Cleanup(func() { hub.endSession(sessionID) })

	// 1) ขอ timeout ทันที ต้องถูกเมิน (เวลายังไม่ครบ)
	red.send("timeout", map[string]string{"sessionId": sessionID})
	red.expectNone("turn_skipped", 300*time.Millisecond)

	// 2) ย้อนนาฬิกาเทิร์นไป 61 วินาที แล้วขอ timeout → ทั้งสองฝั่งต้องได้ turn_skipped
	session.mu.Lock()
	session.TurnStartedAt = time.Now().Add(-61 * time.Second)
	session.mu.Unlock()
	blk.send("timeout", map[string]string{"sessionId": sessionID}) // ฝั่งที่ "ไม่ใช่" เจ้าของเทิร์นขอได้เช่นกัน
	for _, c := range []*wsClient{red, blk} {
		got := c.expect("turn_skipped", time.Second)
		if got["turn"] != "black" || got["skipped"] != "red" {
			t.Fatalf("turn_skipped payload = %v", got)
		}
	}

	// 3) ดำเดินได้ (เทิร์นตรงกับ server) → move_made, เทิร์นกลับเป็นแดง
	blk.send("move", map[string]any{
		"sessionId": sessionID,
		"path":      [][2]int{{1, 0}, {2, 1}},
	})
	for _, c := range []*wsClient{red, blk} {
		got := c.expect("move_made", time.Second)
		if got["turn"] != "red" || got["by"] != "black" {
			t.Fatalf("move_made payload = %v", got)
		}
	}

	// 4) แดงยังไม่ถึงเวลา → ขอ timeout ต้องถูกเมินอีกครั้ง (นาฬิการีเซ็ตหลังเดิน)
	red.send("timeout", map[string]string{"sessionId": sessionID})
	blk.expectNone("turn_skipped", 300*time.Millisecond)
}
