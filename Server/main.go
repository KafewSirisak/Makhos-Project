package main

import (
    "github.com/gofiber/fiber/v3"
    "github.com/gofiber/fiber/v3/middleware/static"
	"github.com/KafewSirisak/Makhos-Project/database"
)

func main() {
	app := fiber.New()

	app.Get("/", func (c fiber.Ctx) error {
		return c.SendString("Hello, World")
	})

	app.Use("/app", static.New("./app"))


	database.ConnectDB()
	database.DB.AutoMigrate(&database.User{})

	app.Listen(":8000")
}