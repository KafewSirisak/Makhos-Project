"use client"

import { useRouter } from "next/navigation";
import Image from "next/image";

export default function Lobby() {
  const router = useRouter()

  const handlePlay = () => {
    router.push("/gameai") // หรือ "token"
  }


return(
  <div className="gamePage">

    {/* โปรไฟล์ */}
   <div className="profile">
        <img src="/profile.avif" className="avatar" width={200} height={200} alt="avatar" />
        <div className="info">
            <div className="name">Haowplee</div>
            <div className="id">12345678</div>
         </div>
    </div>

    {/* ปุ่มออก */}
   <div className="logoutBtn" onClick={() => router.push("/login")}>
        <Image src="/logout.png" width={100} height={100} alt="logout-btn" />
        <div className="iconCenter">
            <Image src="/logoutic.png" className="logoutic" width={40} height={40} alt="logout-icon" />
        </div>
    </div>

    {/* กระดาน */}
    <div className="board">
        <img src="/board.jpg"  alt="board" />
    </div>

    {/* เมนู */}
    <div className="menuRight">
    
      {/* เล่นออนไลน์ */}
      <div className="imgBtn" onClick={() => router.push("/online")}>
          <Image
            src="/btn.jpg"
            fill
            alt="เล่นออนไลน์" 
            style={{ objectFit: "cover" }}/>
          <span>เล่นออนไลน์</span>
      </div>

      {/* ปุ่มเล่นกับบอท*/}
      <div className="imgBtn" onClick={handlePlay}>
        <Image 
          src="/btn.jpg"
          fill
          alt="เล่น vs AI"
          style={{ objectFit: "cover" }}/>
        <span>เล่น vs AI</span>
      </div>

    </div>

      {/* เมนูล่าง */}
      <div className="bottomMenu">

    
        <div className="imgBtnsmall">
          <img src="/smallbtn.png"   alt="setting" />
          <div className="iconGroup">
            <img src="/setting.png"    alt="setting" />
            <span>ตั้งค่า</span>
          </div>
        </div>

      {/* ปุ่มเเจ้งระบบ */}
      <div className="imgBtnsmall">
        <img src="/smallbtn.png"   alt="notify" />

        <div className="iconGroup">
          <img src="/bell.png"    alt="bell" />
          <span>แจ้งระบบ</span>
        </div>
      </div>
    
    </div>

  </div>

)

}
