"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState } from "react"
import styles from "./page.module.css"

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL

interface LeaderboardEntry {
  userId: number
  userName: string
  totalScore: number
  wins: number
  losses: number
}

interface User {
  name: string
  id: string
  score: number
  avatar: string
}

const Lobby: FC = () => {
  const router = useRouter()
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false)
  const [user, setUser] = useState<User>({ name: "Guest", id: "", score: 0, avatar: "/profile.avif" })
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])

  useEffect(() => {
    // รับ token จาก URL (Auth0 redirect)
    const params = new URLSearchParams(window.location.search)
    const urlToken = params.get("token")
    if (urlToken) {
      localStorage.setItem("token", urlToken)
      window.history.replaceState({}, "", "/lobby")
    }

    const token = urlToken || localStorage.getItem("token")
    if (!token) {
      setIsLoggedIn(false)
      return
    }

    // ✅ ดึงข้อมูลล่าสุดทุกครั้งที่เข้าหน้านี้ (ไม่ใช้ของเก่าจาก localStorage)
    fetch(`${BACKEND_URL}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => {
        if (res.ok) return res.json()
        throw new Error("not logged in")
      })
      .then(data => {
        setIsLoggedIn(true)
        setUser({
          name: data.name,
          id: String(data.id),
          score: 0,
          avatar: data.avatar || "/profile.avif",
        })
        localStorage.setItem("userName", data.name)
        localStorage.setItem("userId", String(data.id))
      })
      .catch(() => setIsLoggedIn(false))

    // ดึง leaderboard
    fetch(`${BACKEND_URL}/leaderboard`)
      .then(r => r.json())
      .then((data: LeaderboardEntry[]) => {
        const sorted = [...data].sort((a, b) => b.totalScore - a.totalScore)
        setLeaderboard(sorted)
      })
      .catch(() => {})
  }, [])

  const goTo = (path: string): void => { router.push(path) }

  const handleLogout = (): void => {
    localStorage.removeItem("token")
    localStorage.removeItem("userName")
    localStorage.removeItem("userId")
    router.push("/login")
  }

  const players = leaderboard.length > 0
    ? leaderboard.map(e => ({ name: e.userName, score: e.totalScore }))
    : [
        { name: "Haowplee", score: 1000 },
        { name: "TEP", score: 500 },
        { name: "LNW", score: 200 },
      ]

  return (
    <div className={styles.gamePage}>

      {/* ===== แถวบน ===== */}
      <div className={styles.topBar}>

        <div
          className={styles.profile}
          onClick={() => isLoggedIn && goTo("/profile")}
          style={{ cursor: isLoggedIn ? "pointer" : "default" }}
        >
          <img
            src={isLoggedIn ? user.avatar : "/profile.avif"}
            className={styles.avatar}
            width={60}
            height={60}
            alt="avatar"
            style={{ borderRadius: "50%", objectFit: "cover" }}
          />
          <div className={styles.info}>
            <div className={styles.name}>{isLoggedIn ? user.name : "Guest"}</div>
            <div className={styles.id}>ID: {isLoggedIn ? user.id : "-"}</div>
            {isLoggedIn && (
              <div className={styles.scoreRow}>
                <span className={styles.scoreLabel}>แต้มการเล่น</span>
                <span className={styles.scoreValue}>{user.score}</span>
              </div>
            )}
          </div>
        </div>

        <div className={styles.logoWrapper}>
          <Image
            src="/logo.jpg"
            alt="Makhos Logo"
            width={220}
            height={90}
            className={styles.logo}
          />
        </div>

        <div
          className={styles.logoutBtn}
          onClick={isLoggedIn ? handleLogout : () => goTo("/login")}
        >
          <Image src="/logout.png" width={80} height={80} alt="logout-btn" />
          <div className={styles.iconCenter}>
            <Image src="/logoutic.png" width={34} height={34} alt="logout-icon" />
          </div>
        </div>

      </div>

      {/* ===== กลาง ===== */}
      <div className={styles.centerLayout}>

        <div className={styles.rankingBox}>
          <div className={styles.rankingHeader}>
            <Image src="/crown.png" width={88} height={78} alt="crown" />
            <span>จัดอันดับ</span>
          </div>
          <div className={styles.rankingList}>
            {players.map((player, index) => (
              <div key={index} className={styles.rankingItem}>
                <div className={styles.rankLeft}>
                  <span className={`${styles.rank} ${
                    index === 0 ? styles.gold :
                    index === 1 ? styles.silver :
                    styles.bronze
                  }`}>
                    {index + 1}
                  </span>
                  <span className={styles.playerName}>{player.name}</span>
                </div>
                <span className={styles.score}>{player.score}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={isLoggedIn ? styles.menuRightlo : styles.menuRight}>
          <div
            className={isLoggedIn ? styles.imgBtnlo : styles.imgBtn}
            onClick={() => goTo("/online")}
          >
            <Image src="/btn.jpg" fill alt="เล่นออนไลน์" style={{ objectFit: "cover" }} />
            <span>เล่นออนไลน์</span>
          </div>

          {isLoggedIn && (
            <div className={styles.imgBtnlo} onClick={() => goTo("/ranking")}>
              <Image src="/btn.jpg" fill alt="จัดอันดับ" style={{ objectFit: "cover" }} />
              <span>จัดอันดับ</span>
            </div>
          )}

          <div
            className={isLoggedIn ? styles.imgBtnlo : styles.imgBtn}
            onClick={() => goTo("/gameai")}
          >
            <Image src="/btn.jpg" fill alt="เล่น vs AI" style={{ objectFit: "cover" }} />
            <span>เล่น vs AI</span>
          </div>

          {/* ✅ ปุ่มใหม่: หมากกล — แสดงทั้งล็อกอินและไม่ล็อกอิน */}
          <div
            className={isLoggedIn ? styles.imgBtnlo : styles.imgBtn}
            onClick={() => goTo("/puzzle")}
          >
            <Image src="/btn.jpg" fill alt="หมากกล" style={{ objectFit: "cover" }} />
            <span>หมากกล</span>
          </div>
        </div>

      </div>

      {/* ===== แถวล่าง ===== */}
      <div className={styles.bottomMenu}>

        <div className={styles.imgBtnsmall} onClick={() => goTo("/notify")}>
          <Image src="/smallbtnw .png" fill alt="notify" style={{ objectFit: "fill" }} />
          <div className={styles.iconGroup}>
            <Image src="/bell.png" width={24} height={24} alt="bell" />
            <span>แจ้งระบบ</span>
          </div>
        </div>

        <div className={styles.imgBtnsmall} onClick={() => goTo("/setting")}>
          <Image src="/smallbtnw.png" fill alt="setting" style={{ objectFit: "fill" }} />
          <div className={styles.iconGroup}>
            <Image src="/setting.png" width={24} height={24} alt="setting" />
            <span>ตั้งค่า</span>
          </div>
        </div>

      </div>

    </div>
  )
}

export default Lobby