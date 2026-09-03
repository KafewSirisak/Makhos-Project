package database
 
import (
	"strings"
	"time"
 
	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)
 
var JwtKey = []byte("secret_key")
 
type LoginInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}
 
func Login(c fiber.Ctx) error {
	var input LoginInput
 
	if err := c.Bind().Body(&input); err != nil {
		return c.Status(400).JSON(fiber.Map{
			"error": "Invalid input",
		})
	}
 
	var user User
	if err := DB.Where("email = ?", input.Email).First(&user).Error; err != nil {
		return c.Status(401).JSON(fiber.Map{
			"error": "User not found",
		})
	}
 
	err := bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(input.Password))
	if err != nil {
		return c.Status(401).JSON(fiber.Map{
			"error": "Wrong password",
		})
	}
 
	claims := jwt.MapClaims{
		"user_id": user.ID,
		"exp":     time.Now().Add(time.Hour * 72).Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	t, _ := token.SignedString(JwtKey)
 
	return c.JSON(fiber.Map{
		"token": t,
	})
}
 
// ── Social Login Sync ─────────────────────────────────────────────────────────
 
type SocialSyncInput struct {
	Sub   string `json:"sub"`   // Auth0 ID เช่น "google-oauth2|12345"
	Email string `json:"email"`
	Name  string `json:"name"`
}
 
// SyncSocialUser — หา user จาก sub ถ้าไม่มีสร้างใหม่ ถ้ามีอัปเดตชื่อ
func SyncSocialUser(sub, email, name, provider string) (*User, error) {
	var user User
 
	err := DB.Where("sub = ?", sub).First(&user).Error
	if err != nil {
		// ไม่มี — สร้างใหม่
		user = User{
			Name:     name,
			Email:    email,
			Sub:      sub,
			Provider: provider,
		}
		if err := DB.Create(&user).Error; err != nil {
			return nil, err
		}
	} else {
		// มีอยู่แล้ว — อัปเดตชื่อ
	}
 
	return &user, nil
}
 
// SocialSync — Fiber handler สำหรับ POST /auth/social-sync
func SocialSync(c fiber.Ctx) error {
	var input SocialSyncInput
	if err := c.Bind().Body(&input); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "ข้อมูลไม่ถูกต้อง"})
	}
 
	// หา provider จาก sub prefix
	provider := "social"
	switch {
	case strings.HasPrefix(input.Sub, "google"):
		provider = "google"
	case strings.HasPrefix(input.Sub, "facebook"):
		provider = "facebook"
	case strings.HasPrefix(input.Sub, "line"):
		provider = "line"
	}
 
	user, err := SyncSocialUser(input.Sub, input.Email, input.Name, provider)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "บันทึกไม่ได้"})
	}
 
	// สร้าง JWT เหมือน login ปกติ
	claims := jwt.MapClaims{
		"user_id": user.ID,
		"exp":     time.Now().Add(time.Hour * 72).Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	t, _ := token.SignedString(JwtKey)
 
	return c.JSON(fiber.Map{
		"status": "success",
		"userId": user.ID,
		"name":   user.Name,
		"token":  t,
	})
}