"use client";

import { FC, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const CreateRoomPage: FC = () => {
  const router = useRouter();
  const [seconds, setSeconds] = useState(0);
  const [opponent, setOpponent] = useState<{ name: string } | null>(null);
  const [roomId] = useState(() => Math.floor(100000 + Math.random() * 900000).toString());

  // จับเวลา
  useEffect(() => {
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${m}.${sec}`;
  };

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
        <span className={styles.roomId}>เลขห้อง : {roomId}</span>
      </div>

      {/* เวลา */}
      <div className={styles.timer}>เวลา {formatTime(seconds)}</div>

      {/* VS */}
      <div className={styles.vsLayout}>

        {/* ผู้เล่น 1 */}
        <div className={styles.playerCard}>
          <Image src="/profile.avif" width={100} height={100} alt="avatar" className={styles.avatar} />
            <span className={styles.playerName}>Haowplee</span>
        </div>

        {/* VS */}
        <div className={styles.vs}>VS</div>

        {/* ผู้เล่น 2 */}
        <div className={styles.playerCard}>
          {opponent ? (
            <>
              <Image src="/profile.avif" width={100} height={100} alt="avatar" className={styles.avatar} />
                <span className={styles.playerName}>{opponent.name}</span>
            </>
          ) : (
            <div className={styles.waiting}>
              <div className={styles.waitingIcon}>?</div>
              <span className={styles.waitingText}>รอผู้เล่น...</span>
            </div>
          )}
        </div>

      </div>

      {/* ปุ่มเล่นเลย */}
      <div className={styles.playBtn} onClick={() => router.push("/online/create/play")}>
        <span>เล่นเลย</span>
      </div>

    </div>
  );
};

export default CreateRoomPage;