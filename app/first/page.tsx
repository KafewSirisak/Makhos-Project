'use client'

import Image from 'next/image'
import { useState } from 'react'
import { useRouter } from "next/navigation";

export default function WhoFirstPage() {
  const router = useRouter();

  const handlePlay = () => {
    router.push("/easy")
  };

  const [selected, setSelected] = useState<string | null>(null)

  const handleSelect = (value: string) => {
    setSelected(value)
    console.log('เลือก:', value)
  }

  return (
    <div className="containerf">
      <div className="panel">

        {/* ข้อความด้านบน */}
        <div className="titleText">เลือกเล่น</div>

        {/* ปุ่มแดง */}
        <button
          className="btn redBtn"
          onClick={() => {
            handleSelect('red')
            handlePlay()
          }}
        >
          <Image src="/wood.png" alt="wood" fill />
          <Image src="/red.png" alt="red" width={90} height={90} className="cap" />
        </button>

        {/* ปุ่มขาว */}
        <button
          className="btn whiteBtn"
          onClick={() => handleSelect('white')}
        >
          <Image src="/wood.png" alt="wood" fill />
          <Image src="/white.png" alt="white" width={90} height={0} className="cap" />
        </button>

      </div>
    </div>
  )
}