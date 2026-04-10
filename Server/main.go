package main

import (
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/KafewSirisak/Makhos-Project/Server/database" // ตรวจสอบชื่อ module ให้ตรงกับ go.mod
	"golang.org/x/crypto/bcrypt"
)

func main() {
	app := fiber.New()

	// เปิด CORS เพื่อให้ Next.js เชื่อมต่อได้
	app.Use(cors.New(cors.Config{
		AllowOrigins: []string{"http://localhost:3000"},
		AllowHeaders: []string{"Origin, Content-Type, Accept, Authorization"},
	}))

	app.Use("/app", static.New("./app"))

	// เชื่อมต่อ Database และ AutoMigrate
	database.ConnectDB()
	database.DB.AutoMigrate(&database.User{})

	// --- Route สำหรับ Register ---
	app.Post("/register", func(c fiber.Ctx) error {
		user := new(database.User)

		// ใช้ Bind().Body() สำหรับ Fiber v3
		if err := c.Bind().Body(user); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"error": "The information submitted is incorrect.",
			})
		}

		// Hash รหัสผ่านก่อนบันทึก
		hashedPassword, err := bcrypt.GenerateFromPassword([]byte(user.Password), bcrypt.DefaultCost)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "เกิดข้อผิดพลาดในการเข้ารหัสรหัสผ่าน",
			})
		}
		user.Password = string(hashedPassword)

		// บันทึกลงฐานข้อมูลโดยใช้ database.DB
		if err := database.DB.Create(&user).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"error": "Cannot Regeister (Email may be duplicates)",
			})
		}

		return c.Status(fiber.StatusCreated).JSON(fiber.Map{
			"message": "Register Successful",
		})
	})

	// --- Route สำหรับ Login ---
	app.Post("/login", database.Login)

	app.Listen(":8000")
}