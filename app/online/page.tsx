"use client";

import { FC, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const PlayOnlinePage: FC = () => {
  const router = useRouter();
  const ws = useRef<WebSocket | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(0);
  const [userName, setUserName] = useState("Player");
  const [avatar, setAvatar] = useState("/profile.avif");

  useEffect(() => {
    const token = localStorage.getItem("token")
    if (token) {
      fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(d => {
          if (d.name) setUserName(d.name)
          if (d.avatar) setAvatar(d.avatar)
        })
        .catch((err) => console.error("Failed to load user:", err))
    }
    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/multiplayer/status`)
      .then(r => r.json())
      .then(d => setOnline(d.online))
      .catch(() => {})
  }, [])

  const connectAndJoin = () => {
    if (!roomCode.trim()) { setError("กรุณากรอกหมายเลขห้อง"); return; }
    setJoining(true);
    setError("");

    const wsUrl = (process.env.NEXT_PUBLIC_BACKEND_URL || "").replace(/^http/, "ws");
    const socket = new WebSocket(
      `${wsUrl}/ws/game?name=${encodeURIComponent(userName)}`
    );
    ws.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({
        type: "join_room",
        payload: { roomCode: roomCode.trim() },
      }));
    };

    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      const type = msg.type;
      const data = typeof msg.payload === "string"
        ? JSON.parse(msg.payload) : msg.payload;

      if (type === "game_start") {
        sessionStorage.setItem("sessionId", data.sessionID);
        sessionStorage.setItem("myColor", "black");
        sessionStorage.setItem("opponent", data.opponent);
            
        // ไปหน้ารอก่อน ไม่ใช่ play เลย
        router.push(`/online/join?roomCode=${roomCode.trim()}&opponent=${data.opponent}`);
      }
      if (type === "error") {
        setError(data.message);
        setJoining(false);
        socket.close();
      }
    };

    socket.onclose = () => { setJoining(false); };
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
        <span style={{ color: "#aaa", fontSize: 14 }}>ออนไลน์: {online} คน</span>
      </div>

      <div className={styles.content}>
        <div className={styles.profileCard}>
          <img src={avatar} width={120} height={120} alt="avatar" className={styles.avatar} style={{ borderRadius: "50%", objectFit: "cover" }} />
          <div className={styles.profileInfo}>
            <span className={styles.profileName}>{userName}</span>
          </div>
        </div>

        <div className={styles.menuRight}>
          <div className={styles.searchWrapper}>
            <input
              className={styles.searchInput}
              type="text"
              placeholder="หมายเลขห้อง 6 หลัก"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value)}
              maxLength={6}
              onKeyDown={(e) => e.key === "Enter" && connectAndJoin()}
            />
            <button
              className={styles.searchBtn}
              onClick={connectAndJoin}
              disabled={joining}
            >
              {joining ? "⏳" : "🔍"}
            </button>
          </div>

          {error && (
            <div style={{ color: "#e74c3c", fontSize: 13, textAlign: "center" }}>
              {error}
            </div>
          )}

          <div className={styles.imgBtn} onClick={() => router.push("/online/create")}>
            <Image src="/btng.jpg" fill alt="สร้างห้อง" style={{ objectFit: "cover" }} />
            <span>สร้างห้อง</span>
          </div>

          <div className={styles.imgBtn} onClick={() => router.push("/online/play")}>
            <Image src="/btng.jpg" fill alt="เล่นเลย" style={{ objectFit: "cover" }} />
            <span>เล่นเลย</span>
          </div>

        </div>
      </div>
    </div>
  );
};

export default PlayOnlinePage;