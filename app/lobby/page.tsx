"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC } from "react"
import styles from "./page.module.css"

const Lobby: FC = () => {
  const router = useRouter()

  const goTo = (path: string): void => {
    router.push(path)
  }

  const players = [
    { name: "Haowplee", score: 1000 },
    { name: "TEP", score: 500 },
    { name: "LNW", score: 200 },
  ]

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
            <div className={styles.name}>Guest</div>
            <div className={styles.id}>ID: D456JYM2</div>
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
            {players.map((player, index) => (
              <div key={index} className={styles.rankingItem}>
                <div className={styles.rankLeft}>
                  <span className={`${styles.rank} ${index === 0 ? styles.gold :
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
          <Image
            src="/smallbtn.png"
            fill
            alt="notify"
            style={{ objectFit: "fill" }}
          />
          <div className={styles.iconGroup}>
            <Image src="/bell.png" width={24} height={24} alt="bell" />
            <span>แจ้งระบบ</span>
          </div>
        </div>

        <div className={styles.imgBtnsmall} onClick={() => goTo("/setting")}>
          <Image
            src="/smallbtn.png"
            fill
            alt="setting"
            style={{ objectFit: "fill" }}
          />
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