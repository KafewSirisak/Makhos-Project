"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState } from "react"
import styles from "./page.module.css"

interface LeaderboardEntry {
  userId: number
  userName: string
  totalScore: number
}

interface User {
  name: string
  id: string
  score: number
}

const RankingPage: FC = () => {
  const router = useRouter()
  const [user, setUser] = useState<User>({ name: "", id: "", score: 0 })
  const [players, setPlayers] = useState<LeaderboardEntry[]>([
    { userId: 1, userName: "Haowplee", totalScore: 1000 },
    { userId: 2, userName: "TEP", totalScore: 500 },
    { userId: 3, userName: "LNW", totalScore: 200 },
  ])
  const [selected, setSelected] = useState<LeaderboardEntry | null>(null)

  useEffect(() => {
    const token = localStorage.getItem("token")
    if (!token) {
      router.push("/lobby")
      return
    }

    fetch(process.env.NEXT_PUBLIC_BACKEND_URL +"/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => setUser({ name: data.name, id: String(data.id), score: data.score ?? 0 }))
      .catch(() => router.push("/lobby"))
  }, [])

  return (
    <div className={styles.gamePage}>

      {/* ===== แถวบน ===== */}
      <div className={styles.topBar}>
        <div className={styles.backBtn} onClick={() => router.push("/lobby")}>
          <Image src="/btnre.png" width={80} height={80} alt="back" />
          <div className={styles.iconCenter}>
            <Image src="/retrun.png" width={34} height={34} alt="back-icon" />
          </div>
        </div>
      </div>

      {/* ===== กลาง ===== */}
      <div className={styles.centerLayout}>

        {/* อันดับ */}
        <div className={styles.rankingBox}>
          <div className={styles.rankingHeader}>
            <Image src="/crown.png" width={88} height={78} alt="crown" />
            <span>อันดับ</span>
          </div>
          <div className={styles.rankingList}>
            {players.map((player, index) => (
              <div
                key={player.userId}
                className={`${styles.rankingItem} ${selected?.userId === player.userId ? styles.selected : ""}`}
                onClick={() => setSelected(player)}
              >
                <div className={styles.rankLeft}>
                  <span className={`${styles.rank} ${
                    index === 0 ? styles.gold :
                    index === 1 ? styles.silver :
                    styles.bronze
                  }`}>
                    {index + 1}
                  </span>
                  <span className={styles.playerName}>{player.userName}</span>
                </div>
                <span className={styles.score}>{player.totalScore}</span>
              </div>
            ))}
          </div>
        </div>

        {/* โปรไฟล์ที่เลือก */}
        <div className={styles.profileBox}>
          <Image
            src="/profile.avif"
            width={140}
            height={140}
            alt="avatar"
            className={styles.profileAvatar}
          />
          <div className={styles.profileName}>
            {selected ? selected.userName : "-"}
          </div>
          <div className={styles.profileScore}>
            แต้มทั้งหมด : {selected ? selected.totalScore : "-"}
          </div>
        </div>

      </div>

      {/* ===== ปุ่มล่าง ===== */}
      <div className={styles.bottomMenu}>
        <div className={styles.imgBtn} onClick={() => router.push("/ranking/play")}>
          <Image src="/btn.jpg" fill alt="เริ่มจัดอันดับ" style={{ objectFit: "cover" }} />
          <span>เริ่มจัดอันดับ</span>
        </div>
      </div>

    </div>
  )
}

export default RankingPage