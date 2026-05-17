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

const Lobby: FC = () => {
  const router = useRouter()
  const [userName, setUserName] = useState("Guest")
  const [userId, setUserId] = useState("")
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])

  useEffect(() => {
    // รับ token จาก social login ที่ส่งมาใน URL
    const params = new URLSearchParams(window.location.search)
    const urlToken = params.get("token")
    if (urlToken) {
      localStorage.setItem("token", urlToken)
      window.history.replaceState({}, "", "/lobby")
    }

    // ดึงข้อมูล user จาก JWT
    const token = urlToken || localStorage.getItem("token")
    if (token) {
      fetch("http://localhost:8000/me", {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.name) setUserName(data.name)
          if (data.id)   setUserId(String(data.id))
        })
        .catch(() => {})
    }

    // ดึง leaderboard
    fetch("http://localhost:8000/leaderboard")
      .then((r) => r.json())
      .then((data: LeaderboardEntry[]) => {
        const sorted = [...data].sort((a, b) => b.totalScore - a.totalScore)
        setLeaderboard(sorted)
      })
      .catch(() => {})
  }, [])

  const goTo = (path: string): void => {
    router.push(path)
  }

  return (
    <div className={styles.gamePage}>

      {/* ===== แถวบน ===== */}
      <div className={styles.topBar}>

        {/* โปรไฟล์ */}
        <div className={styles.profile}>
          <Image
            src="/profile.avif"
            className={styles.avatar}
            width={60}
            height={60}
            alt="avatar"
          />
          <div className={styles.info}>
            <div className={styles.name}>{userName}</div>
            <div className={styles.id}>ID: {userId || "-"}</div>
          </div>
        </div>

        {/* โลโก้ */}
        <div className={styles.logoWrapper}>
          <Image
            src="/logo.jpg"
            alt="Makhos Logo"
            width={220}
            height={90}
            className={styles.logo}
          />
        </div>

        {/* ปุ่มออก */}
        <div className={styles.logoutBtn} onClick={() => goTo("/login")}>
          <Image src="/logout.png" width={80} height={80} alt="logout-btn" />
          <div className={styles.iconCenter}>
            <Image
              src="/logoutic.png"
              width={34}
              height={34}
              alt="logout-icon"
            />
          </div>
        </div>

      </div>

      {/* ===== กลาง ===== */}
      <div className={styles.centerLayout}>

        {/* อันดับ */}
        <div className={styles.rankingBox}>
          <div className={styles.rankingHeader}>
            <Image src="/crown.png" width={88} height={78} alt="crown" />
            <span>จัดอันดับ</span>
          </div>
          <div className={styles.rankingList}>
            {leaderboard.length === 0 ? (
              <div style={{ textAlign: "center", padding: "16px", color: "#888" }}>
                ยังไม่มีข้อมูล
              </div>
            ) : (
              leaderboard.map((entry, index) => (
                <div key={entry.userId} className={styles.rankingItem}>
                  <div className={styles.rankLeft}>
                    <span className={`${styles.rank} ${
                      index === 0 ? styles.gold :
                      index === 1 ? styles.silver :
                      styles.bronze
                    }`}>
                      {index + 1}
                    </span>
                    <span className={styles.playerName}>{entry.userName}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                    <span className={styles.score}>{entry.totalScore}</span>
                    <span style={{ fontSize: 11, color: "#888" }}>
                      ✅{entry.wins} ❌{entry.losses}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ปุ่มเมนู */}
        <div className={styles.menuRight}>
          <div className={styles.imgBtn} onClick={() => goTo("/online")}>
            <Image src="/btn.jpg" fill alt="เล่นออนไลน์" style={{ objectFit: "cover" }} />
            <span>เล่นออนไลน์</span>
          </div>
          <div className={styles.imgBtn} onClick={() => goTo("/gameai")}>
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