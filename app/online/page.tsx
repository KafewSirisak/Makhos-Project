"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const PlayOnlinePage: FC = () => {
  const router = useRouter();
  const [roomId, setRoomId] = useState("");

  return (
    <div className={styles.container}>

      {/* Header */}
      <div className={styles.topBar}>
        <div className={styles.backBtn} onClick={() => router.back()}>
          <Image src="/btnre.png" fill alt="back" style={{ objectFit: "cover" }} />
          <div className={styles.backIcon}>
            <Image src="/retrun.png" width={32} height={32} alt="return" />
          </div>
        </div>
      </div>

      {/* เนื้อหา */}
      <div className={styles.content}>

        {/* โปรไฟล์ซ้าย */}
        <div className={styles.profileCard}>
          <Image src="/profile.avif" width={120} height={120} alt="avatar" className={styles.avatar} />
          <div className={styles.profileInfo}>
            <span className={styles.profileName}>Haowplee</span>
            <span className={styles.profileId}>12345678</span>
          </div>
        </div>

        {/* เมนูขวา */}
        <div className={styles.menuRight}>

          {/* ค้นหาห้อง */}
          <div className={styles.searchWrapper}>
            <input
              className={styles.searchInput}
              type="text"
              placeholder="หมายเลขห้อง"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
            />
            <button className={styles.searchBtn}>🔍</button>
          </div>

          {/* สร้างห้อง */}
          <div className={styles.imgBtn} onClick={() => router.push("/online/create")}>
            <Image src="/btng.jpg" fill alt="สร้างห้อง" style={{ objectFit: "cover" }} />
            <span>สร้างห้อง</span>
          </div>

          {/* เล่นเลย */}
          <div className={styles.imgBtn} onClick={() => router.push("/playonline/quick")}>
            <Image src="/btng.jpg" fill alt="เล่นเลย" style={{ objectFit: "cover" }} />
            <span>เล่นเลย</span>
          </div>

        </div>
      </div>
    </div>
  );
};

export default PlayOnlinePage;