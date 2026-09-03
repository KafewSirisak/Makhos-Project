"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState, useRef } from "react"
import styles from "./page.module.css"

interface User { name: string; id: string }
interface Stats {
  current: number; history: number; best: number
  totalGames: number; winRate: string; wins: number; losses: number
}
interface MatchHistoryItem { ID: number; Won: boolean; Score: number }

const ProfilePage: FC = () => {
  const router = useRouter()
  const [user, setUser] = useState<User>({ name: "", id: "" })
  const [avatar, setAvatar] = useState<string>("/profile.avif")
  const [showPopup, setShowPopup] = useState(false)
  const [showNameInput, setShowNameInput] = useState(false)
  const [newName, setNewName] = useState("")
  const [saving, setSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [stats, setStats] = useState<Stats>({
    current: 0, history: 0, best: 0,
    totalGames: 0, winRate: "0.0", wins: 0, losses: 0,
  })
  const [matchHistory, setMatchHistory] = useState<MatchHistoryItem[]>([])

  const fetchAll = (token: string) => {
    // ดึงข้อมูล user + avatar
    fetch("http://localhost:8000/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        setUser({ name: data.name, id: String(data.id) })
        // avatar เป็น base64 data URL หรือ path
        if (data.avatar) {
          setAvatar(data.avatar)
        } else {
          setAvatar("/profile.avif")
        }
      })
      .catch(() => router.push("/lobby"))

    // ดึงสถิติ + ประวัติ
    fetch("http://localhost:8000/user/stats", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        setStats(data.stats)
        setMatchHistory(data.matchHistory || [])
      })
      .catch(() => {})
  }

  useEffect(() => {
    const token = localStorage.getItem("token")
    if (!token) { router.push("/lobby"); return }
    fetchAll(token)
  }, [])

  // อัปโหลดชื่อหรือรูปไปยัง Go
  const uploadUpdate = async (nameValue?: string, fileValue?: File) => {
    const token = localStorage.getItem("token")
    if (!token) return
    setSaving(true)

    const formData = new FormData()
    if (nameValue) formData.append("name", nameValue)
    if (fileValue) formData.append("avatar", fileValue)

    try {
      const res = await fetch("http://localhost:8000/user/update", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      if (res.ok) {
        fetchAll(token) // รีโหลดข้อมูลใหม่
      } else {
        alert("บันทึกไม่สำเร็จ")
      }
    } catch {
      alert("เชื่อมต่อ server ไม่ได้")
    } finally {
      setSaving(false)
    }
  }

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      // preview ทันที
      const url = URL.createObjectURL(file)
      setAvatar(url)
      uploadUpdate(undefined, file)
      setShowPopup(false)
    }
  }

  const handleNameSave = () => {
    if (newName.trim() && newName.trim() !== user.name) {
      uploadUpdate(newName.trim(), undefined)
    }
    setShowNameInput(false)
    setShowPopup(false)
  }

  return (
    <div
      className={styles.gamePage}
      onClick={() => { setShowPopup(false); setShowNameInput(false) }}
    >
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
        {saving && <span style={{ color: "#f0c040", fontSize: 14 }}>กำลังบันทึก...</span>}
      </div>

      {/* ===== กลาง ===== */}
      <div className={styles.centerLayout}>

        {/* โปรไฟล์ซ้าย */}
        <div className={styles.profileCard} onClick={e => e.stopPropagation()}>

          <div
            className={styles.editIcon}
            onClick={() => { setShowPopup(!showPopup); setShowNameInput(false) }}
          >
            ✏️
          </div>

          {showPopup && (
            <div className={styles.popup}>
              <div className={styles.popupItem} onClick={() => fileInputRef.current?.click()}>
                เปลี่ยนโปรไฟล์
              </div>
              <div className={styles.popupItem} onClick={() => {
                setShowNameInput(true)
                setShowPopup(false)
                setNewName(user.name)
              }}>
                เปลี่ยนชื่อ
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleAvatarChange}
          />

          <div className={styles.avatarRow}>
            {/* ใช้ img tag ธรรมดาเพราะ src เป็น base64 / blob URL */}
            <img
              src={avatar}
              width={90}
              height={90}
              alt="avatar"
              className={styles.avatar}
              style={{ borderRadius: "50%", objectFit: "cover" }}
            />
            <div className={styles.nameBox}>
              <span className={styles.label}>ชื่อ</span>
              {showNameInput ? (
                <div className={styles.nameInputRow}>
                  <input
                    className={styles.nameInput}
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    placeholder={user.name}
                    autoFocus
                    onKeyDown={e => e.key === "Enter" && handleNameSave()}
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
              <div className={styles.badge}>{stats.current || "-"}</div>
              <span>ปัจจุบัน</span>
            </div>
            <div className={styles.rankBadge}>
              <div className={styles.badge}>{stats.history || "-"}</div>
              <span>ประวัติ</span>
            </div>
            <div className={styles.rankBadge}>
              <div className={styles.badge}>{stats.best || "-"}</div>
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
            {matchHistory.length > 0 ? (
              matchHistory.map((match) => (
                <div key={match.ID} className={styles.historyItem}>
                  <span className={match.Won ? styles.win : styles.lose}>
                    {match.Won ? "ชนะ" : "แพ้"}
                  </span>
                  <span className={match.Score > 0 ? styles.scorePos : styles.scoreNeg}>
                    {match.Score > 0 ? `+${match.Score}` : match.Score}
                  </span>
                </div>
              ))
            ) : (
              <div style={{ color: "#aaa", padding: 16, textAlign: "center" }}>
                ยังไม่มีประวัติการแข่ง
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}

export default ProfilePage