"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState } from "react"
import styles from "./page.module.css"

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
}

const Lobby: FC = () => {
  const router = useRouter()
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false)
  const [user, setUser] = useState<User>({ name: "Guest", id: "", score: 0 })
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])

  useEffect(() => {
<<<<<<< HEAD
    fetch("http://localhost:3000/login", { credentials: "include" })
      .then(res => {
        if (res.ok) return res.json()
        throw new Error("not logged in")
      })
      .then(data => {
        setIsLoggedIn(true)
        setUser(data)
      })
=======
    // เช็ค token จาก URL ก่อน (Auth0 redirect)
    const params = new URLSearchParams(window.location.search)
    const urlToken = params.get("token")
    if (urlToken) {
      localStorage.setItem("token", urlToken)
      // เอา token ออกจาก URL
      window.history.replaceState({}, "", "/lobby")
    }

    const token = localStorage.getItem("token")
    if (!token) {
      setIsLoggedIn(false)
      return
    }

    fetch("http://localhost:8000/me", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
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
        })
        // เก็บไว้ใน localStorage
        localStorage.setItem("userName", data.name)
        localStorage.setItem("userId", String(data.id))
      })

>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
      .catch(() => setIsLoggedIn(false))
  }, [])

  const goTo = (path: string): void => {
    router.push(path)
  }

  const handleLogout = (): void => {
<<<<<<< HEAD
    fetch("http://localhost:3000/logout", {
      method: "POST",
      credentials: "include",
    }).finally(() => {
      router.push("/login")
    })
=======
    localStorage.removeItem("token")
    router.push("/login")
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
  }

  const players = leaderboard.length > 0
    ? leaderboard.map(e => ({ name: e.userName, score: e.totalScore }))
    : [
<<<<<<< HEAD
        { name: "Haowplee", score: 1000 },
        { name: "TEP", score: 500 },
        { name: "LNW", score: 200 },
      ]
=======
      { name: "Haowplee", score: 1000 },
      { name: "TEP", score: 500 },
      { name: "LNW", score: 200 },
    ]
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519

  return (
    <div className={styles.gamePage}>

      {/* ===== แถวบน ===== */}
      <div className={styles.topBar}>

<<<<<<< HEAD
        <div className={styles.profile}>
=======
        <div className={styles.profile} onClick={() => isLoggedIn && goTo("/profile")}
          style={{ cursor: isLoggedIn ? "pointer" : "default" }}
        >
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
          <Image
            src="/profile.avif"
            className={styles.avatar}
            width={60}
            height={60}
            alt="avatar"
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
<<<<<<< HEAD
                  <span className={`${styles.rank} ${
                    index === 0 ? styles.gold :
                    index === 1 ? styles.silver :
                    styles.bronze
                  }`}>
=======
                  <span className={`${styles.rank} ${index === 0 ? styles.gold :
                    index === 1 ? styles.silver :
                      styles.bronze
                    }`}>
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
                    {index + 1}
                  </span>
                  <span className={styles.playerName}>{player.name}</span>
                </div>
                <span className={styles.score}>{player.score}</span>
              </div>
            ))}
          </div>
        </div>

<<<<<<< HEAD
        <div className={styles.menuRight}>
          <div className={styles.imgBtn} onClick={() => goTo("/online")}>
=======
        <div className={isLoggedIn ? styles.menuRightlo : styles.menuRight}>
          <div className={isLoggedIn ? styles.imgBtnlo : styles.imgBtn} onClick={() => goTo("/online")}>
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
            <Image src="/btn.jpg" fill alt="เล่นออนไลน์" style={{ objectFit: "cover" }} />
            <span>เล่นออนไลน์</span>
          </div>

          {isLoggedIn && (
<<<<<<< HEAD
            <div className={styles.imgBtn} onClick={() => goTo("/ranking")}>
=======
            <div className={styles.imgBtnlo} onClick={() => goTo("/ranking")}>
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
              <Image src="/btn.jpg" fill alt="จัดอันดับ" style={{ objectFit: "cover" }} />
              <span>จัดอันดับ</span>
            </div>
          )}

<<<<<<< HEAD
          <div className={styles.imgBtn} onClick={() => goTo("/gameai")}>
=======
          <div className={isLoggedIn ? styles.imgBtnlo : styles.imgBtn} onClick={() => goTo("/gameai")}>
>>>>>>> 778d6db607bf46df97bbf2cdfc509d48fda18519
            <Image src="/btn.jpg" fill alt="เล่น vs AI" style={{ objectFit: "cover" }} />
            <span>เล่น vs AI</span>
          </div>
        </div>

      </div>

      {/* ===== แถวล่าง ===== */}
      <div className={styles.bottomMenu}>

        <div className={styles.imgBtnsmall} onClick={() => goTo("/notify")}>
          <Image src="/smallbtn.png" fill alt="notify" style={{ objectFit: "fill" }} />
          <div className={styles.iconGroup}>
            <Image src="/bell.png" width={24} height={24} alt="bell" />
            <span>แจ้งระบบ</span>
          </div>
        </div>

        <div className={styles.imgBtnsmall} onClick={() => goTo("/setting")}>
          <Image src="/smallbtn.png" fill alt="setting" style={{ objectFit: "fill" }} />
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