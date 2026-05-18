"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState, useRef } from "react"
import styles from "./page.module.css"

interface User {
  name: string
  id: string
}

const ProfilePage: FC = () => {
  const router = useRouter()
  const [user, setUser] = useState<User>({ name: "", id: "" })
  const [showPopup, setShowPopup] = useState<boolean>(false)
  const [newName, setNewName] = useState<string>("")
  const [showNameInput, setShowNameInput] = useState<boolean>(false)
  const [avatar, setAvatar] = useState<string>("/profile.avif")
  const fileInputRef = useRef<HTMLInputElement>(null)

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
      .then(data => setUser({ name: data.name, id: String(data.id) }))
      .catch(() => router.push("/lobby"))
  }, [])

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const url = URL.createObjectURL(file)
      setAvatar(url)
      setShowPopup(false)
    }
  }

  const handleNameSave = () => {
    if (newName.trim()) {
      setUser(prev => ({ ...prev, name: newName.trim() }))
      // TODO: ส่งไป API ทีหลัง
    }
    setShowNameInput(false)
    setShowPopup(false)
  }

  // TODO: ดึงจาก API ทีหลัง
  const stats = {
    current: 1,
    history: 1,
    best: 1,
    totalGames: 33,
    winRate: 99.8,
    wins: 32,
    losses: 1,
  }

  // TODO: ดึงจาก API ทีหลัง
  const matchHistory = [
    { result: "ชนะ", score: 75 },
    { result: "ชนะ", score: 85 },
    { result: "ชนะ", score: 35 },
    { result: "แพ้", score: -25 },
  ]

  return (
  <div className={styles.gamePage} onClick={() => { setShowPopup(false); setShowNameInput(false) }}>

    {/*เบลอ */}
    {(showPopup || showNameInput) && (
      <div className={styles.overlay} onClick={() => { setShowPopup(false); setShowNameInput(false) }} />
    )}

      {/* ===== แถวบน ===== */}
      <div className={styles.topBar}>
        <div className={styles.backBtn} onClick={() => router.push("/lobby")}>
          <Image src="/btnre.png" width={72} height={72} alt="back" />
          <div className={styles.iconCenter}>
            <Image src="/retrun.png" width={34} height={34} alt="back-icon" />
          </div>
        </div>
      </div>

      {/* ===== กลาง ===== */}
      <div className={styles.centerLayout}>

        {/* โปรไฟล์ซ้าย */}
        <div className={styles.profileCard} onClick={e => e.stopPropagation()}>

          {/* ดินสอ */}
          <div className={styles.editIcon} onClick={() => { setShowPopup(!showPopup); setShowNameInput(false) }}>
            ✏️
          </div>

          {/* Popup */}
          {showPopup && (
            <div className={styles.popup}>
              <div className={styles.popupItem} onClick={() => fileInputRef.current?.click()}>
                เปลี่ยนโปรไฟล์
              </div>
              <div className={styles.popupItem} onClick={() => { setShowNameInput(true); setShowPopup(false) }}>
                เปลี่ยนชื่อ
              </div>
            </div>
          )}

          {/* input file รูป (ซ่อน) */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleAvatarChange}
          />

          {/* รูปและชื่อ */}
          <div className={styles.avatarRow}>
            <Image
              src={avatar}
              width={90}
              height={90}
              alt="avatar"
              className={styles.avatar}
            />
            <div className={styles.nameBox}>
              <span className={styles.label}>ชื่อ</span>

              {/* เปลี่ยนชื่อ */}
              {showNameInput ? (
                <div className={styles.nameInputRow}>
                  <input
                    className={styles.nameInput}
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    placeholder={user.name}
                    autoFocus
                  />
                  <button className={styles.saveBtn} onClick={handleNameSave}>✓</button>
                </div>
              ) : (
                <div className={styles.nameValue}>{user.name}</div>
              )}

              <span className={styles.label}>ID</span>
              <div className={styles.idValue}>ID : {user.id}</div>
            </div>
          </div>

          <div className={styles.divider} />

          {/* อันดับ */}
          <div className={styles.rankRow}>
            <div className={styles.rankBadge}>
              <div className={styles.badge}>{stats.current}</div>
              <span>ปัจจุบัน</span>
            </div>
            <div className={styles.rankBadge}>
              <div className={styles.badge}>{stats.history}</div>
              <span>ประวัติ</span>
            </div>
            <div className={styles.rankBadge}>
              <div className={styles.badge}>{stats.best}</div>
              <span>สุดยอดในตำนาน</span>
            </div>
          </div>

          <div className={styles.divider} />

          {/* สถิติ */}
          <div className={styles.statsGrid}>
            <div className={styles.statItem}>
              <div className={styles.statValue}>{stats.totalGames}</div>
              <div className={styles.statLabel}>เล่นทั้งหมด</div>
            </div>
            <div className={styles.statItem}>
              <div className={styles.statValue}>{stats.winRate}%</div>
              <div className={styles.statLabel}>อัตราการชนะ</div>
            </div>
            <div className={styles.statItem}>
              <div className={styles.statValue}>{stats.wins}</div>
              <div className={styles.statLabel}>ชนะ</div>
            </div>
            <div className={styles.statItem}>
              <div className={styles.statValue}>{stats.losses}</div>
              <div className={styles.statLabel}>แพ้</div>
            </div>
          </div>

        </div>

        {/* ประวัติขวา */}
        <div className={styles.historyBox}>
          <div className={styles.historyTitle}>ประวัติการแข่งขัน</div>
          <div className={styles.historyList}>
            {/* TODO: ดึงจาก API ทีหลัง */}
            {matchHistory.map((match, index) => (
              <div key={index} className={styles.historyItem}>
                <span className={match.result === "ชนะ" ? styles.win : styles.lose}>
                  {match.result}
                </span>
                <span className={match.score > 0 ? styles.scorePos : styles.scoreNeg}>
                  {match.score}
                </span>
              </div>
            ))}
          </div>
        </div>

      </div>

    </div>
  )
}

export default ProfilePage