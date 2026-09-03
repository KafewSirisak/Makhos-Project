"use client"

import { FC, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"

type Player = "red" | "white"

const WhoFirstPage: FC = () => {
  const router = useRouter()

  //fix เป็น hard ตรง ๆ
  const level = "hard"

  const [selected, setSelected] = useState<Player | null>(null)

  const handleSelect = (value: Player): void => {
    setSelected(value)
    console.log("เลือก:", value)

    // ✅ path ถูกต้อง
    // router.push(`/level/easy?player=${value}`)
    router.push(`/level/${level}?player=${value}`)
  }

  return (
    <div className="containerf">

      {/* ปุ่มย้อน */}
      <div
        className="retrunBtn"
        onClick={() => router.push("/gameai")}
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
      
      <div className="panel">

        <div className="titleText">เลือกเล่น</div>

        {/* ปุ่มแดง */}
        <button
          className={`btn redBtn ${selected === "red" ? "active" : ""}`}
          onClick={() => handleSelect("red")}
        >
          <Image src="/wood.png" alt="wood" fill />
          <Image
            src="/red.png"
            alt="red"
            width={90}
            height={90}
            className="cap"
          />
        </button>

        {/* ปุ่มขาว */}
        <button
          className={`btn whiteBtn ${selected === "white" ? "active" : ""}`}
          onClick={() => handleSelect("white")}
        >
          <Image src="/wood.png" alt="wood" fill />
          <Image
            src="/white.png"
            alt="white"
            width={90}
            height={90}
            className="cap"
          />
        </button>

      </div>
    </div>
  )
}

export default WhoFirstPage