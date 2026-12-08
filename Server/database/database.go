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
        log.Fatal("Error loading .env file")
    }

    dbHost := os.Getenv("DB_HOST")
    if dbHost == "" {
        dbHost = "localhost"
    }
    dbPort := os.Getenv("DB_PORT")
    if dbPort == "" {
        dbPort = "5432"
    }
    dbName := os.Getenv("DB_NAME")
    if dbName == "" {
        dbName = "makhos"
    }

    dsn := fmt.Sprintf(
        "host=%s user=%s password=%s dbname=%s port=%s sslmode=disable",
        dbHost,
        os.Getenv("DB_USER"),
        os.Getenv("DB_PASSWORD"),
        dbName,
        dbPort,
    )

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
	Sub      string `gorm:"uniqueIndex;default:null"`
	Provider string
	Avatar   string
	EloScore int `gorm:"default:1000"` // ← เพิ่มอันนี้
}

type GameResult struct {
	ID         uint `gorm:"primaryKey;autoIncrement"`
	UserID     uint `gorm:"index"`
	User       User `gorm:"foreignKey:UserID"`
	Won        bool
	Score      int
	CreatedAt  time.Time
	EloDelta   int  `json:"eloDelta"`
	OpponentID uint `json:"opponentId"`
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
	UserID    uint   `gorm:"index"` // เก็บ ID ผู้ใช้ที่ส่ง (ถ้ามี, 0 = guest)
	Message   string `gorm:"type:text"`
	ImagePath string `gorm:"type:text" json:"imagePath"` // base64 data URL ของรูปที่แนบ (ถ้ามี)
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

func UpdateUserName(userID uint, name string) error {
	return DB.Model(&User{}).Where("id = ?", userID).Update("name", name).Error
}

func UpdateUserAvatar(userID uint, avatar string) error {
	return DB.Model(&User{}).Where("id = ?", userID).Update("avatar", avatar).Error
}

// ── Stats ─────────────────────────────────────────────────────────────────────

type UserStats struct {
	TotalGames int    `json:"totalGames"`
	Wins       int    `json:"wins"`
	Losses     int    `json:"losses"`
	WinRate    string `json:"winRate"`
	TotalScore int    `json:"totalScore"`
	Current    int    `json:"current"`
	History    int    `json:"history"`
	Best       int    `json:"best"`
}

type MatchHistoryItem struct {
	ID    uint `json:"ID"`
	Won   bool `json:"Won"`
	Score int  `json:"Score"`
}

func GetUserStats(userID uint) (UserStats, []MatchHistoryItem, error) {
	var results []GameResult
	if err := DB.Where("user_id = ?", userID).Order("id DESC").Find(&results).Error; err != nil {
		return UserStats{}, nil, err
	}

	var wins, losses, totalScore int
	history := make([]MatchHistoryItem, 0, len(results))
	for _, r := range results {
		if r.Won {
			wins++
		} else {
			losses++
		}
		totalScore += r.Score
		history = append(history, MatchHistoryItem{ID: r.ID, Won: r.Won, Score: r.Score})
	}

	total := wins + losses
	winRate := "0.0"
	if total > 0 {	
		winRate = fmt.Sprintf("%.1f", float64(wins)/float64(total)*100)
	}

	// rank — ดึง rank จาก leaderboard
	rank := 0
	entries, _ := GetLeaderboard(100)
	for i, e := range entries {
		if e.UserID == userID {
			rank = i + 1
			break
		}
	}
	if rank == 0 {
		rank = 1
	}

	stats := UserStats{
		TotalGames: total,
		Wins:       wins,
		Losses:     losses,
		WinRate:    winRate,
		TotalScore: totalScore,
		Current:    rank,
		History:    rank,
		Best:       rank,
	}
	return stats, history, nil
}

// ── GameResult functions ──────────────────────────────────────────────────────

func SaveGameResult(userID uint, userName string, won bool, score int) error {
	result := GameResult{UserID: userID, Won: won, Score: score}
	return DB.Create(&result).Error
}

// ── GameStats ───────────────────────────────────────────

type GameStats struct {
	ID              uint      `gorm:"primaryKey;autoIncrement"`
	GameID          string    `gorm:"type:uuid;uniqueIndex;not null" json:"gameId"`
	UserID          uint      `gorm:"index;not null" json:"userId"`
	OpponentID      uint      `json:"opponentId"`
	Won             string    `gorm:"type:varchar(10)" json:"won"` // "win" | "lose" | "draw"
	TotalTime       int       `json:"totalTime"`      // วินาที
	AvgTimePerMove  float64   `json:"avgTimePerMove"` // วินาที
	PiecesCaptured  int       `json:"piecesCaptured"`
	KingsCaptured   int       `json:"kingsCaptured"`
	KingsPromoted   int       `json:"kingsPromoted"`
	Combos          int       `json:"combos"`
	PerfectGame     bool      `json:"perfectGame"`
	StreakCount     int       `json:"streakCount"`
	TotalScore      int       `json:"totalScore"`
	OldElo          int       `json:"oldElo"`
	NewElo          int       `json:"newElo"`
	EloDelta        int       `json:"eloDelta"`
	CreatedAt       time.Time
}

func SaveGameStats(g *GameStats) error {
	return DB.Create(g).Error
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
