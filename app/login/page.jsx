"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";

export default function HomePage() {
  const router = useRouter();

  const handlePlay = () => {
    const isLogin = localStorage.getItem("login");

    if (isLogin) {
      router.push("/lobby");   // login แล้ว → เข้า lobby
    } else {
      router.push("/login");   // ยังไม่ login → ไป login
    }
  };

  return (
    
    <div className="container">
      <div className="overlay">

        {/* โลโก้ */}
        <Image
          src="/logo.jpg"
          alt="Makhos Logo"
          width={400}
          height={340}
          className="logo"
        />

        {/* ปุ่ม */}
        <div className="buttons">

          <div className="imgBtn" onClick={() => router.push("/lobby")}>
            <Image
              src="/btn.jpg"
              alt="เล่นเลย"
              width={260}
              height={90}
            />
            <span>เล่นเลย</span>
          </div>

          <div className="imgBtn" onClick={() => router.push("/login")}>
            <Image
              src="/btn.jpg"
              alt="เข้าสู่ระบบ"
              width={260}
              height={90}
            />
            <span>เข้าสู่ระบบ</span>
          </div>

        </div>
      </div>
    </div>
  );
}