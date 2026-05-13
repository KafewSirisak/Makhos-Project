"use client"

import { FC } from "react"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"

const ResultPage: FC = () => {
  const router = useRouter()
  const searchParams = useSearchParams()

  // รับค่าผลลัพธ์จาก URL
  const result = searchParams.get("result") // win | lose

  const isWin = result === "win"

  
  return (
    <div className="containerf">
      <div className="panel1">

        {/* ข้อความ */}
        <div className="titleText-result">
          {isWin ? "🎉 คุณชนะ!" : "💀 คุณแพ้!"}
        </div>

        <div className="button-container">
          {/* ปุ่มเล่นใหม่ */}
          <button
            className="button-result"
            onClick={() => router.push("/gameai")}
          >
            {/* <Image src="/again.png" alt="again" fill className="btn-bg" /> */}
            <span className="btn-text">เล่นอีกครั้ง</span>
          </button>

          {/* ปุ่มกลับหน้าหลัก */}
          <button
            className="button-result"
            onClick={() => router.push("/lobby")}
          >
            {/* <Image src="/again.png" alt="again" fill className="btn-bg" /> */}
            <span className="btn-text">กลับสู่หน้าหลัก</span>
          </button>
        </div>
        

      </div>
    </div>
  )
}

export default ResultPage