"use client"

import { FC, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"

type Player = "red" | "white"

const WhoFirstPage: FC = () => {
  const router = useRouter()

  // fix เป็น normal ตรง ๆ
  const level = "normal"

  const [selected, setSelected] = useState<Player | null>(null)

  const handleSelect = (value: Player): void => {
    setSelected(value)
    console.log("เลือก:", value)

    // ✅ path ถูกต้อง
    router.push(`/level/easy?player=${value}`)
  }

  return (
    <div className="containerf">
      <div className="panel">

        <div className="titleText">เลือกเล่น ({level})</div>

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