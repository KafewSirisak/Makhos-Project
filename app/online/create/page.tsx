"use client";

import { FC, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const CreateRoomPage: FC = () => {
  const router = useRouter();
  const ws = useRef<WebSocket | null>(null);

  const [seconds, setSeconds] = useState(0);
  const [roomCode, setRoomCode] = useState("");
  const [opponent, setOpponent] = useState<string | null>(null);
  const [status, setStatus] = useState<"connecting" | "waiting" | "ready">("connecting");
  const [userName, setUserName] = useState("Player");
  const [avatar, setAvatar] = useState("/profile.avif");

  // ดึงชื่อ user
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
  }, [])

  // จับเวลา
  useEffect(() => {
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // เชื่อม WebSocket และสร้างห้อง
  useEffect(() => {
    if (!userName || userName === "Player") return;

    const wsUrl = (process.env.NEXT_PUBLIC_BACKEND_URL || "").replace(/^http/, "ws");
    const socket = new WebSocket(
      `${wsUrl}/ws/game?name=${encodeURIComponent(userName)}`
    );
    ws.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "create_room", payload: {} }));
    };

    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      const type = msg.type;
      const data = typeof msg.payload === "string"
        ? JSON.parse(msg.payload) : msg.payload;

      if (type === "room_created") {
        setRoomCode(data.roomCode);
        setStatus("waiting");
      }
      if (type === "game_start") {
        setOpponent(data.opponent);
        setStatus("ready");
        // เก็บข้อมูลเกมไว้ใน sessionStorage
        sessionStorage.setItem("sessionId", data.sessionID);
        sessionStorage.setItem("myColor", "red");
        sessionStorage.setItem("opponent", data.opponent);
        // พาเข้าเกมทันที ไม่ต้องรอกดปุ่ม "เล่นเลย!" เอง (อีกฝั่งก็ auto เข้าเกมพร้อมกันเหมือนกัน)
        router.push("/online/play");
      }
    };

    socket.onclose = () => {
      if (status !== "ready") setStatus("connecting");
    };

    return () => socket.close();
  }, [userName]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${m}.${sec}`;
  };

  const handlePlay = () => {
    if (status === "ready") {
      router.push(`/online/play`);
    }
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
        {roomCode ? (
          <span className={styles.roomId}>เลขห้อง : {roomCode}</span>
        ) : (
          <span className={styles.roomId}>กำลังสร้างห้อง...</span>
        )}
      </div>

      <div className={styles.timer}>เวลา {formatTime(seconds)}</div>

      <div className={styles.vsLayout}>
        <div className={styles.playerCard}>
          <img src={avatar} width={100} height={100} alt="avatar" className={styles.avatar} style={{ borderRadius: "50%", objectFit: "cover" }} />
          <span className={styles.playerName}>{userName}</span>
        </div>

        <div className={styles.vs}>VS</div>

        <div className={styles.playerCard}>
          {opponent ? (
            <>
              <Image src="/profile.avif" width={100} height={100} alt="avatar" className={styles.avatar} />
              <span className={styles.playerName}>{opponent}</span>
            </>
          ) : (
            <div className={styles.waiting}>
              <div className={styles.waitingIcon}>?</div>
              <span className={styles.waitingText}>
                {status === "connecting" ? "กำลังเชื่อมต่อ..." : "รอผู้เล่น..."}
              </span>
            </div>
          )}
        </div>
      </div>

      <div
        className={styles.playBtn}
        onClick={handlePlay}
        style={{
          opacity: status === "ready" ? 1 : 0.4,
          cursor: status === "ready" ? "pointer" : "not-allowed",
        }}
      >
        <span>{status === "ready" ? "เล่นเลย!" : "รอเพื่อนเข้าห้อง..."}</span>
      </div>
    </div>
  );
};

export default CreateRoomPage;