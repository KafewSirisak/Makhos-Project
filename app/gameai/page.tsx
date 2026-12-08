"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useEffect, useState } from "react"

const Lobby: FC = () => {
  const router = useRouter()
  const [userName, setUserName] = useState("ผู้เล่น")
  const [userId, setUserId] = useState("-")
  const [avatar, setAvatar] = useState("/profile.avif")

  useEffect(() => {
    const token = localStorage.getItem("token")
    if (!token) return

    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`/me returned ${r.status}`)))
      .then(data => {
        setUserName(data.name || "ผู้เล่น")
        setUserId(String(data.id ?? "-"))
        if (data.avatar) setAvatar(data.avatar)
      })
      .catch((err) => console.error("Failed to load profile:", err))
  }, [])

  return (
    <div className="gamePage">

      {/* โปรไฟล์ */}
      <div className="profileg">
        {/* ใช้ img ธรรมดาเพราะ avatar อาจเป็น base64 data URL */}
        <img
          src={avatar}
          className="avatar"
          width={200}
          height={200}
          alt="avatar"
          style={{ borderRadius: "50%", objectFit: "cover" }}
        />
        <div className="info">
          <div className="name">{userName}</div>
          <div className="id">ID : {userId}</div>
        </div>
      </div>

      {/* ปุ่มย้อน */}
      <div
        className="retrunBtn"
        onClick={() => router.push("/lobby")}
      >
        <Image src="/btnre.png" width={150} height={150} alt="return-btn" />
        <div className="iconre">
          <Image
            src="/retrun.png"
            className="logoutic"
            width={40}
            height={40}
            alt="return-icon"
          />
        </div>
      </div>

      {/* กระดาน */}
      <div className="boardg">
        <Image
          src="/board.jpg"
          alt="board"
          width={800}
          height={600}
        />
      </div>

      {/* เมนู */}
      <div className="menuRightg">

        {[
          { label: "ง่าย", level: "easy" },
          { label: "ธรรมดา", level: "normal" },
          { label: "ยาก", level: "hard" },
          { label: "เทพ", level: "expert" },
        ].map((item) => (
          <div
            key={item.level}
            className="imgBtng"
            // เลือกระดับแล้วไปหน้าเลือกฝั่งก่อน ที่นั่นจะส่ง ?player=red|white ต่อเข้าเกม
            onClick={() => router.push(`/level/${item.level}/first`)}
          >
            <Image
              src="/btng.jpg"
              fill
              alt={item.label}
              style={{ objectFit: "cover" }}
            />
            <span>{item.label}</span>
          </div>
        ))}

      </div>

    </div>
  )
}

export default Lobby