"use client";

import { FC, useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import styles from "../create/page.module.css";

const JoinRoomContent: FC = () => {
  const router = useRouter();
  const params = useSearchParams();
  const opponent = params.get("opponent") || "???";
  const roomCode = params.get("roomCode") || "";
  const [seconds, setSeconds] = useState(0);
  const [userName, setUserName] = useState("Player");

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      fetch("http://localhost:8000/me", {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(r => r.json())
        .then(d => { if (d.name) setUserName(d.name); })
        .catch(() => {});
    }
  }, []);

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
      <div className={styles.topBar}>
        <div className={styles.backBtn} onClick={() => router.back()}>
          <Image src="/btnre.png" fill alt="back" style={{ objectFit: "cover" }} />
          <div className={styles.backIcon}>
            <Image src="/retrun.png" width={32} height={32} alt="return" />
          </div>
        </div>
        <span className={styles.roomId}>เลขห้อง : {roomCode}</span>
      </div>

      <div className={styles.timer}>เวลา {formatTime(seconds)}</div>

      <div className={styles.vsLayout}>
        {/* ฝั่งตรงข้าม (red) */}
        <div className={styles.playerCard}>
          <Image src="/profile.avif" width={100} height={100} alt="avatar" className={styles.avatar} />
          <span className={styles.playerName}>{opponent}</span>
        </div>

        <div className={styles.vs}>VS</div>

        {/* ฝั่งเรา (black) */}
        <div className={styles.playerCard}>
          <Image src="/profile.avif" width={100} height={100} alt="avatar" className={styles.avatar} />
          <span className={styles.playerName}>{userName}</span>
        </div>
      </div>

      <div
        className={styles.playBtn}
        onClick={() => router.push("/online/play")}
      >
        <span>เล่นเลย!</span>
      </div>
    </div>
  );
};

const JoinRoomPage: FC = () => (
  <Suspense fallback={<div>กำลังโหลด...</div>}>
    <JoinRoomContent />
  </Suspense>
);

export default JoinRoomPage;