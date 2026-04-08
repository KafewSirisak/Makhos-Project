"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC } from "react"

const Lobby: FC = () => {
  const router = useRouter()

  const handlePlay = (): void => {
    router.push("/gameai")
  }

  const goTo = (path: string): void => {
    router.push(path)
  }

  const players = [
    { name: "Haowplee", score: 1000 },
    { name: "TEP", score: 500 },
    { name: "LNW", score: 200 },
  ]

  return (
    <div className="gamePage">

      {/* โปรไฟล์ */}
      <div className="profile">
        <Image
          src="/profile.avif"
          className="avatar"
          width={200}
          height={200}
          alt="avatar"
        />
        <div className="info">
          <div className="name">Haowplee</div>
          <div className="id">12345678</div>
        </div>
      </div>

      {/* ปุ่มออก */}
      <div
        className="logoutBtn"
        onClick={(): void => goTo("/login")}
      >
        <Image src="/logout.png" width={100} height={100} alt="logout-btn" />
        <div className="iconCenter">
          <Image
            src="/logoutic.png"
            className="logoutic"
            width={40}
            height={40}
            alt="logout-icon"
          />
        </div>
      </div>

      {/* กระดาน */}
      <div className="board">
        <Image
          src="/board.jpg"
          alt="board"
          width={800}
          height={600}
        />
      </div>

      {/* กล่องจัดอันดับ */}
      <div className="rankingBox">
        <div className="rankingHeader">
          <Image
            src="/crown.png" 
            width={120}
            height={100}
            alt="crown"
          />
          <span>อันดับ</span>
        </div>

        <hr />

        <div className="rankingList">
          {players.map((player, index) => (
            <div key={index} className="rankingItem">
              <div className="left">
                <span className="rank">{index + 1}</span>
                <span>{player.name}</span>
              </div>
              <span className="score">{player.score}</span>
            </div>
          ))}
        </div>
      </div>

      {/* เมนู */}
      <div className="menuRight">

        <div
          className="imgBtn"
          onClick={(): void => goTo("/online")}
        >
          <Image
            src="/btn.jpg"
            fill
            alt="เล่นออนไลน์"
            style={{ objectFit: "cover" }}
          />
          <span>เล่นออนไลน์</span>
        </div>

        <div
          className="imgBtn"
          onClick={handlePlay}
        >
          <Image
            src="/btn.jpg"
            fill
            alt="เล่น vs AI"
            style={{ objectFit: "cover" }}
          />
          <span>เล่น vs AI</span>
        </div>

      </div>

      {/* เมนูล่าง */}
      <div className="bottomMenu">

        <div className="imgBtnsmall">
          <Image
            src="/smallbtn.png"
            width={120}
            height={60}
            alt="setting"
          />
          <div className="iconGroup">
            <Image
              src="/setting.png"
              width={30}
              height={30}
              alt="setting"
            />
            <span>ตั้งค่า</span>
          </div>
        </div>

        <div className="imgBtnsmall">
          <Image
            src="/smallbtn.png"
            width={120}
            height={60}
            alt="notify"
          />
          <div className="iconGroup">
            <Image
              src="/bell.png"
              width={30}
              height={30}
              alt="bell"
            />
            <span>แจ้งระบบ</span>
          </div>
        </div>

      </div>

    </div>
  )
}

export default Lobby