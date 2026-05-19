package main

import (
	"encoding/base64"
	"io"
	"strings"

	"github.com/KafewSirisak/Makhos-Project/Server/database"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/golang-jwt/jwt/v5"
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

func main() {
	app := fiber.New(fiber.Config{
		BodyLimit: 10 * 1024 * 1024, // 10MB สำหรับรูปภาพ
	})

	app.Use(cors.New(cors.Config{
		AllowOrigins: []string{"http://localhost:3000"},
		AllowHeaders: []string{"Origin, Content-Type, Accept, Authorization"},
	}))

	app.Use("/app", static.New("./app"))

	database.ConnectDB()
	database.DB.AutoMigrate(&database.User{}, &database.GameResult{})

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

	app.Post("/game/result", func(c fiber.Ctx) error {
		type Body struct {
			UserID   uint   `json:"userId"`
			UserName string `json:"userName"`
			Won      bool   `json:"won"`
			Score    int    `json:"score"`
		}
		var b Body
		if err := c.Bind().Body(&b); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "ข้อมูลไม่ถูกต้อง"})
		}
		if err := database.SaveGameResult(b.UserID, b.UserName, b.Won, b.Score); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "บันทึกไม่ได้"})
		}
		return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "บันทึกสำเร็จ"})
	})

	// ── Multiplayer ───────────────────────────────────────────────────────────

	app.Get("/multiplayer/status", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"online": hub.onlineCount()})
	})

	app.Get("/ws/game", HandleGameWS)

	app.Listen(":8000")
}