package main

import (
	"log"
	"os"
	"strings"

	"github.com/KafewSirisak/Makhos-Project/Server/database"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/golang-jwt/jwt/v5"
	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
)

func main() {
	app := fiber.New()

	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found or cannot load .env")
	}

	app.Use(cors.New(cors.Config{
		AllowOrigins: []string{os.Getenv("APP_ALLOW_URL"), "http://localhost:6060", "http://localhost:3000"},
		AllowHeaders: []string{"Origin, Content-Type, Accept, Authorization"},
	}))

	app.Use("/app", static.New("./app"))

	database.ConnectDB()
	database.DB.AutoMigrate(&database.User{}, &database.GameResult{}, &database.Feedback{})

	// ── Auth ──────────────────────────────────────────────────────────────────

	app.Post("/register", func(c fiber.Ctx) error {
		user := new(database.User)
		if err := c.Bind().Body(user); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "The information submitted is incorrect.",
			})
		}
		hashedPassword, err := bcrypt.GenerateFromPassword([]byte(user.Password), bcrypt.DefaultCost)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "An error occurred encrypting the password",
			})
		}
		user.Password = string(hashedPassword)
		user.Provider = "local"
		if err := database.DB.Create(&user).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "Cannot Register (Email may be duplicated)",
			})
		}
		return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "Register Successful"})
	})

	app.Post("/login", database.Login)
	app.Post("/auth/social-sync", database.SocialSync)

	// GET /me — ดึงข้อมูล user จาก JWT token
	app.Get("/me", func(c fiber.Ctx) error {
		authHeader := c.Get("Authorization")
		if authHeader == "" {
			return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
		}

		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")

		token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
			return database.JwtKey, nil
		})
		if err != nil || !token.Valid {
			return c.Status(401).JSON(fiber.Map{"error": "invalid token"})
		}

		claims := token.Claims.(jwt.MapClaims)
		userID := uint(claims["user_id"].(float64))

		var user database.User
		if err := database.DB.First(&user, userID).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "user not found"})
		}

		return c.JSON(fiber.Map{
			"id":    user.ID,
			"name":  user.Name,
			"email": user.Email,
		})
	})

	// ── Leaderboard ───────────────────────────────────────────────────────────

	app.Get("/leaderboard", func(c fiber.Ctx) error {
		entries, err := database.GetLeaderboard(10)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "ดึงข้อมูลไม่ได้",
			})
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

	// ── Feedback ──────────────────────────────────────────────────────────────

	app.Post("/feedback", func(c fiber.Ctx) error {
		type FeedbackRequest struct {
			UserID  uint   `json:"userId"`
			Message string `json:"message"`
		}

		var req FeedbackRequest
		if err := c.Bind().Body(&req); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "ข้อมูลไม่ถูกต้อง",
			})
		}

		feedback := database.Feedback{
			UserID:  req.UserID,
			Message: req.Message,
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
