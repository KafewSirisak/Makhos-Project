"use client"

import { FC, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"

const ResultContent: FC = () => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const result = searchParams.get("result")
  const isWin = result === "win"

  return (
    <div className="containerf">
      <div className="panel1">
        <div className="titleText-result">
          {isWin ? "🎉 คุณชนะ!" : "💀 คุณแพ้!"}
        </div>
        <div className="button-container">
          <button className="button-result" onClick={() => router.push("/gameai")}>
            <span className="btn-text">เล่นอีกครั้ง</span>
          </button>
          <button className="button-result" onClick={() => router.push("/lobby")}>
            <span className="btn-text">กลับสู่หน้าหลัก</span>
          </button>
        </div>
      </div>
    </div>
  )
}

const ResultPage: FC = () => (
  <Suspense fallback={<div>กำลังโหลด...</div>}>
    <ResultContent />
  </Suspense>
)

export default ResultPage