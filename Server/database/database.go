package database

import (
	"fmt"
	"log"
	"os"
	"time"

	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var DB *gorm.DB

func ConnectDB() {

	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found or cannot load .env")
	}

	dsn := "host=localhost user=" + os.Getenv("DB_USER") + " password=" + os.Getenv("DB_PASSWORD") + " dbname=makhos port=5432 sslmode=disable"

	var err error
	DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatal("Cannot Connect Database:", err)
	}

	fmt.Println("Database Connected Complete!")
}

// ── Models ────────────────────────────────────────────────────────────────────

type User struct {
	ID       uint `gorm:"primaryKey;autoIncrement"`
	Name     string
	Email    string `gorm:"unique"`
	Password string
	Sub      string `gorm:"uniqueIndex;default:null"` // Auth0 ID
	Provider string // "local", "google", "facebook", "github"
}

type GameResult struct {
	ID        uint `gorm:"primaryKey;autoIncrement"`
	UserID    uint `gorm:"index"`
	User      User `gorm:"foreignKey:UserID"`
	Won       bool
	Score     int
	CreatedAt time.Time
}

type LeaderboardEntry struct {
	UserID     uint   `json:"userId"`
	UserName   string `json:"userName"`
	TotalScore int    `json:"totalScore"`
	Wins       int    `json:"wins"`
	Losses     int    `json:"losses"`
}

type Feedback struct {
	ID        uint   `gorm:"primaryKey;autoIncrement"`
	UserID    uint   `gorm:"index"` // เก็บ ID ผู้ใช้ที่ส่ง (ถ้ามี)
	Message   string `gorm:"type:text"`
	CreatedAt time.Time
}

// ── User functions ────────────────────────────────────────────────────────────

func createUser(db *gorm.DB, user *User) error {
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(user.Password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	user.Password = string(hashedPassword)
	return db.Create(user).Error
}

// ── GameResult functions ──────────────────────────────────────────────────────

func SaveGameResult(userID uint, userName string, won bool, score int) error {
	result := GameResult{
		UserID: userID,
		Won:    won,
		Score:  score,
	}
	return DB.Create(&result).Error
}

func GetLeaderboard(limit int) ([]LeaderboardEntry, error) {
	var entries []LeaderboardEntry
	err := DB.Model(&GameResult{}).
		Select(`
			game_results.user_id,
			users.name AS user_name,
			SUM(game_results.score) AS total_score,
			SUM(CASE WHEN game_results.won THEN 1 ELSE 0 END) AS wins,
			SUM(CASE WHEN game_results.won THEN 0 ELSE 1 END) AS losses
		`).
		Joins("JOIN users ON users.id = game_results.user_id").
		Group("game_results.user_id, users.name").
		Order("total_score DESC").
		Limit(limit).
		Scan(&entries).Error
	return entries, err
}
