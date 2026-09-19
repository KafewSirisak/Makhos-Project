"use client";

import { FC } from "react";
import Image from "next/image";
import styles from "./page.module.css";

// ===== มี account และ login แล้ว =====
const UserComponent: FC = () => {
  return (
    <div className={styles.buttons}>
      <a href="/lobby" className={styles.imgBtn}>
        <Image src="/btn.jpg" alt="เล่นเลย" width={260} height={90} />
        <span>เล่นเลย</span>
      </a>
    </div>
  );
};

// ===== ยังไม่ได้ login (guest) =====
const AnonymousComponent: FC = () => {
  return (
    <div className={styles.buttons}>
      <a href="/lobby" className={styles.imgBtn}>
        <Image src="/btn.jpg" alt="เล่นเลย" width={260} height={90} />
        <span>เล่นเลย</span>
      </a>
      <a href="/login/logingame" className={styles.imgBtn}>
        <Image src="/btn.jpg" alt="เข้าสู่ระบบ" width={260} height={90} />
        <span>เข้าสู่ระบบ</span>
      </a>
    </div>
  );
};

// ===== หน้าหลัก =====
const HomePage: FC = () => {
  const isLoggedIn: boolean = false; // TODO: เชื่อม cookie/session ทีหลัง

  return (
    <div className={styles.container}>
      <div className={styles.overlay}>

        <Image
          src="/logo.jpg"
          alt="Makhos Logo"
          width={500}
          height={460}
          className={styles.logo}
          priority
        />

        {isLoggedIn ? <UserComponent /> : <AnonymousComponent />}

      </div>
    </div>
  );
};

export default HomePage; 