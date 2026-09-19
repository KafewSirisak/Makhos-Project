package main

import (
	"encoding/base64"
	"io"
	"strings"
	"math"
	"os"
	"log"

	"github.com/KafewSirisak/Makhos-Project/Server/database"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
)

// ── JWT helper ────────────────────────────────────────────────────────────────

func getUserIDFromToken(c fiber.Ctx) (uint, error) {
	authHeader := c.Get("Authorization")
	if authHeader == "" {
		return 0, fiber.ErrUnauthorized
	}
	tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
	token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
		return database.JwtKey, nil
	})
	if err != nil || !token.Valid {
		return 0, fiber.ErrUnauthorized
	}
	claims := token.Claims.(jwt.MapClaims)
	return uint(claims["user_id"].(float64)), nil
}

// ── Elo Calculation Helper ────────────────────────────────────────────────────

func calculateELO(playerElo, opponentElo int, won bool) int {
	k := 32.0
	expected := 1.0 / (1.0 + math.Pow(10, float64(opponentElo-playerElo)/400.0))
	result := 0.0
	if won {
		result = 1.0
	}
	newElo := float64(playerElo) + k*(result-expected)
	return int(math.Round(newElo))
}

// ── Main ──────────────────────────────────────────────────────────────────────

func main() {
	app := fiber.New(fiber.Config{
		BodyLimit: 10 * 1024 * 1024, // 10MB สำหรับรูปภาพ
	})

	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found or cannot load .env")
	}

	app.Use(cors.New(cors.Config{
		AllowOrigins: []string{
			"https://makhosb.wattanapong.com",
			"http://localhost:3000",
		},
		AllowHeaders: []string{"Origin, Content-Type, Accept, Authorization"},
	}))

	app.Use("/app", static.New("./app"))

	database.ConnectDB()
	database.DB.AutoMigrate(&database.User{}, &database.GameResult{}, &database.Feedback{}, &database.GameStats{})

	// ── Auth ──────────────────────────────────────────────────────────────────

	app.Post("/register", func(c fiber.Ctx) error {
		user := new(database.User)
		if err := c.Bind().Body(user); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "The information submitted is incorrect."})
		}
		hashedPassword, err := bcrypt.GenerateFromPassword([]byte(user.Password), bcrypt.DefaultCost)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "An error occurred encrypting the password"})
		}
		user.Password = string(hashedPassword)
		user.Provider = "local"
		if err := database.DB.Create(&user).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Cannot Register (Email may be duplicated)"})
		}
		return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "Register Successful"})
	})

	app.Post("/login", database.Login)
	app.Post("/auth/social-sync", database.SocialSync)

	// ── User ──────────────────────────────────────────────────────────────────

	// GET /me
	app.Get("/me", func(c fiber.Ctx) error {
		userID, err := getUserIDFromToken(c)
		if err != nil {
			return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
		}
		var user database.User
		if err := database.DB.First(&user, userID).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "user not found"})
		}
		return c.JSON(fiber.Map{
			"id":     user.ID,
			"name":   user.Name,
			"email":  user.Email,
			"avatar": user.Avatar,
		})
	})

	// GET /user/stats — สถิติ + ประวัติการแข่ง
	app.Get("/user/stats", func(c fiber.Ctx) error {
		userID, err := getUserIDFromToken(c)
		if err != nil {
			return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
		}
		stats, history, err := database.GetUserStats(userID)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "ดึงข้อมูลไม่ได้"})
		}
		return c.JSON(fiber.Map{
			"stats":        stats,
			"matchHistory": history,
		})
	})

	// PUT /user/update — แก้ชื่อ + รูป (multipart)
	app.Put("/user/update", func(c fiber.Ctx) error {
		userID, err := getUserIDFromToken(c)
		if err != nil {
			return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
		}

		// แก้ชื่อ
		name := c.FormValue("name")
		if name != "" {
			if err := database.UpdateUserName(userID, name); err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "บันทึกชื่อไม่ได้"})
			}
		}

		// แก้รูป
		file, err := c.FormFile("avatar")
		if err == nil {
			f, err := file.Open()
			if err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "อ่านไฟล์ไม่ได้"})
			}
			defer f.Close()

			data, err := io.ReadAll(f)
			if err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "อ่านข้อมูลไม่ได้"})
			}

			// แปลงเป็น base64 data URL
			mimeType := file.Header.Get("Content-Type")
			if mimeType == "" { mimeType = "image/jpeg" }
			b64 := "data:" + mimeType + ";base64," + base64.StdEncoding.EncodeToString(data)

			if err := database.UpdateUserAvatar(userID, b64); err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "บันทึกรูปไม่ได้"})
			}
		}

		return c.JSON(fiber.Map{"message": "อัปเดตสำเร็จ"})
	})

	// ── Leaderboard ───────────────────────────────────────────────────────────

	app.Get("/leaderboard", func(c fiber.Ctx) error {
		entries, err := database.GetLeaderboard(10)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "ดึงข้อมูลไม่ได้"})
		}
		return c.JSON(entries)
	})

	// ── Game Result ───────────────────────────────────────────────────────────

	app.Post("/game/result", func(c fiber.Ctx) error {
		type Body struct {
			UserID     uint `json:"userId"`
			OpponentID uint `json:"opponentId"` // 0 = AI
			Won        bool `json:"won"`
		}
		var b Body
		if err := c.Bind().Body(&b); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "ข้อมูลไม่ถูกต้อง"})
		}

		var player database.User
		if err := database.DB.First(&player, b.UserID).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "ไม่พบ user"})
		}

		// ถ้า OpponentID = 0 ให้ใช้ ELO ของ AI (fixed 1200)
		// ถ้ามี OpponentID จริงให้ดึงจาก DB
		const aiElo = 1200
		opponentElo := aiElo
		if b.OpponentID != 0 {
			var opponent database.User
			if err := database.DB.First(&opponent, b.OpponentID).Error; err == nil {
				opponentElo = opponent.EloScore
			}
		}

		// คำนวณ ELO
		oldElo := player.EloScore
		newElo := calculateELO(player.EloScore, opponentElo, b.Won)
		delta := newElo - oldElo

		// อัพเดท ELO ลง DB
		database.DB.Model(&player).Update("elo_score", newElo)

		// บันทึก match history
		database.DB.Create(&database.GameResult{
			UserID:     b.UserID,
			OpponentID: b.OpponentID,
			Won:        b.Won,
			EloDelta:   delta,
		})

		return c.JSON(fiber.Map{
			"message": "บันทึกสำเร็จ",
			"oldElo":  oldElo,
			"newElo":  newElo,
			"delta":   delta,
		})
	})

	// POST /game/stats — บันทึกสถิติละเอียดต่อเกม (เวลาที่ใช้, จำนวนหมากที่กิน, combo ฯลฯ)
	app.Post("/game/stats", func(c fiber.Ctx) error {
		type Body struct {
			UserID         uint    `json:"userId"`
			OpponentID     uint    `json:"opponentId"`
			Won            string  `json:"won"` // "win" | "lose" | "draw"
			TotalTime      int     `json:"totalTime"`
			AvgTimePerMove float64 `json:"avgTimePerMove"`
			PiecesCaptured int     `json:"piecesCaptured"`
			KingsCaptured  int     `json:"kingsCaptured"`
			KingsPromoted  int     `json:"kingsPromoted"`
			Combos         int     `json:"combos"`
			PerfectGame    bool    `json:"perfectGame"`
			StreakCount    int     `json:"streakCount"`
			TotalScore     int     `json:"totalScore"`
			OldElo         int     `json:"oldElo"`
			NewElo         int     `json:"newElo"`
			EloDelta       int     `json:"eloDelta"`
		}
		var b Body
		if err := c.Bind().Body(&b); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "ข้อมูลไม่ถูกต้อง"})
		}
		if b.Won != "win" && b.Won != "lose" && b.Won != "draw" {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": `won ต้องเป็น "win", "lose" หรือ "draw"`})
		}

		stats := database.GameStats{
			GameID:         uuid.NewString(),
			UserID:         b.UserID,
			OpponentID:     b.OpponentID,
			Won:            b.Won,
			TotalTime:      b.TotalTime,
			AvgTimePerMove: b.AvgTimePerMove,
			PiecesCaptured: b.PiecesCaptured,
			KingsCaptured:  b.KingsCaptured,
			KingsPromoted:  b.KingsPromoted,
			Combos:         b.Combos,
			PerfectGame:    b.PerfectGame,
			StreakCount:    b.StreakCount,
			TotalScore:     b.TotalScore,
			OldElo:         b.OldElo,
			NewElo:         b.NewElo,
			EloDelta:       b.EloDelta,
		}
		if err := database.SaveGameStats(&stats); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "บันทึกสถิติไม่สำเร็จ"})
		}

		return c.Status(fiber.StatusCreated).JSON(fiber.Map{
			"message": "บันทึกสถิติสำเร็จ",
			"gameId":  stats.GameID,
		})
	})

	// ── Feedback ──────────────────────────────────────────────────────────────

	app.Post("/feedback", func(c fiber.Ctx) error {
		message := c.FormValue("message")
		if strings.TrimSpace(message) == "" {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "กรุณากรอกข้อความ",
			})
		}

		// userId ไม่บังคับ — ถ้ามี token แนบมาก็ผูก feedback กับ user นั้น ถ้าไม่มีก็ส่งแบบ guest ได้ (userId = 0)
		var userID uint
		if id, err := getUserIDFromToken(c); err == nil {
			userID = id
		}

		imagePath := ""
		if file, err := c.FormFile("image"); err == nil {
			f, err := file.Open()
			if err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "อ่านไฟล์ไม่ได้"})
			}
			defer f.Close()

			data, err := io.ReadAll(f)
			if err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "อ่านข้อมูลรูปไม่ได้"})
			}

			mimeType := file.Header.Get("Content-Type")
			if mimeType == "" {
				mimeType = "image/jpeg"
			}
			imagePath = "data:" + mimeType + ";base64," + base64.StdEncoding.EncodeToString(data)
		}

		feedback := database.Feedback{
			UserID:    userID,
			Message:   message,
			ImagePath: imagePath,
		}

		if err := database.DB.Create(&feedback).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "ไม่สามารถบันทึก Feedback ได้",
			})
		}

		return c.Status(fiber.StatusCreated).JSON(fiber.Map{
			"message": "ส่ง Feedback สำเร็จ ขอบคุณสำหรับคำแนะนำ",
		})
	})

	// ── Multiplayer ───────────────────────────────────────────────────────────

	app.Get("/multiplayer/status", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"online": hub.onlineCount()})
	})

	app.Get("/ws/game", HandleGameWS)

	app.Listen(":" + os.Getenv("PORT"))
}
