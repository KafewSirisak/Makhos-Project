"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";

export default function HomePage() {
  const router = useRouter();

  return (
    <div className="container">
      <div className="overlay">

        {/* โลโก้ */}
        <Image
          src="/logo.jpg"
          alt="Makhos Logo"
          width={320}
          height={140}
          className="logo"
        />

        {/* ปุ่ม */}
        <div className="buttons">

          <div className="imgBtn" onClick={() => router.push("/lobby")}>
            <Image
              src="/btn.jpg"
              alt="Play"
              width={260}
              height={90}
            />
            <span>Play</span>
          </div>

          <div className="imgBtn" onClick={() => router.push("/login")}>
            <Image
              src="/btn.jpg"
              alt="Login"
              width={260}
              height={90}
            />
            <span>Log In</span>
          </div>

        </div>
      </div>
    </div>
  );
}