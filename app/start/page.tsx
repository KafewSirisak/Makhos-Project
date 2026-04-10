"use client";

import { FC } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

const HomePage: FC = () => {
  const router = useRouter(); //เปลี่ยนหน้า

  const handleNavigate = (path: string): void => {
    router.push(path);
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

          <div
            className="imgBtn"
            onClick={(): void => handleNavigate("/lobby")} //คลิกไปหน้า lobby
          >
            <Image
              src="/btn.jpg"
              alt="เล่นเลย"
              width={260}
              height={90}
            />
            <span>เล่นเลย</span>
          </div>

          <div
            className="imgBtn"
            onClick={(): void => handleNavigate("/login")}
          >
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
};

export default HomePage;