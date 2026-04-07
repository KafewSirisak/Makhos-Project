"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"

export default function Lobby(){
    const router = useRouter()

return(
  <div className="gamePage">

    {/* โปรไฟล์ */}
   <div className="profileg">
        <img src="/profile.avif" className="avatar" width={200} height={200} alt="avatar" />
        <div className="info">
            <div className="name">Haowplee</div>
            <div className="id">12345678</div>
         </div>
    </div>

    {/* ปุ่มย้อน */}
   <div className="retrunBtn" onClick={() => router.push("/lobby")}>
        <Image src="/btnre.png" width={150} height={150} alt="logout-btn" />
        <div className="iconre">
            <Image src="/retrun.png" className="logoutic" width={40} height={40} alt="logout-icon" />
        </div>
    </div>

    {/* กระดาน */}
    <div className="boardg">
        <img src="/board.jpg"  alt="board" />
    </div>

    {/* เมนู */}
    <div className="menuRightg">
    
      {/* เล่นออนไลน์ */}
        <div className="imgBtng" onClick={() => router.push("/first")}>
            <Image
                src="/btng.jpg"
                fill
                alt="Easy" 
                style={{ objectFit: "cover" }}/>
            <span>ง่าย</span>
        </div>

        {/* ปุ่มเล่นกับบอท*/}
        <div className="imgBtng" onClick={() => router.push("/first")}>
            <Image src="/btng.jpg"
              fill
              alt="Normal"
              style={{ objectFit: "cover" }}/>
            <span>ธรรมดา</span>
        </div>

        {/* ปุ่มเล่นกับบอท*/}
        <div className="imgBtng" onClick={() => router.push("/first")}>
            <Image src="/btng.jpg"
              fill
              alt="Hard"
              style={{ objectFit: "cover" }}/>
            <span>ยาก</span>
        </div>

        {/* ปุ่มเล่นกับบอท*/}
        <div className="imgBtng" onClick={() => router.push("/first")}>
            <Image src="/btng.jpg"
              fill
              alt="Expert"
              style={{ objectFit: "cover" }}/>
            <span>เทพ</span>
        </div>
    </div>

      
  </div>

)

}
