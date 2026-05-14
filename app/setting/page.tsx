"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const SettingPage: FC = () => {
    const router = useRouter();
    const [activeMenu, setActiveMenu] = useState("info");

    const menus = [
        { key: "info", label: "ข้อมูลรวม" },
        { key: "system", label: "ตั้งค่าระบบ" },
        { key: "sound", label: "ตั้งค่าเสียง" },
    ];

    return (
        <div className={styles.container}>

            {/* ปุ่มย้อนกลับ + หัวข้อ */}
            <div className={styles.topBar}>
                <div className={styles.backBtn} onClick={() => router.back()}>
                    <Image src="/btnre.png" fill alt="back" style={{ objectFit: "cover" }} />
                    <div className={styles.backIcon}>
                        <Image src="/retrun.png" width={32} height={32} alt="return" />
                    </div>
                </div>
            </div>

            {/* เนื้อหา */}
            <div className={styles.content}>

                {/* เมนูซ้าย */}
                <div className={styles.sidebar}>
                    {menus.map((m) => (
                        <div
                            key={m.key}
                            className={`${styles.menuItem} ${activeMenu === m.key ? styles.menuActive : ""}`}
                            onClick={() => setActiveMenu(m.key)}
                        >
                            {m.label}
                        </div>
                    ))}
                </div>

                {/* ฝั่งขวา */}
                <div className={styles.panel}>

                    {activeMenu === "info" && (
                        <>
                            <div className={styles.infoRow}>
                                <span className={styles.label}>ชื่อ :</span>
                                <span className={styles.value}>Haowplee</span>
                            </div>
                            <div className={styles.infoRow}>
                                <span className={styles.label}>ID บัญชี :</span>
                                <span className={styles.value}>D456JYM2</span>
                                <button className={styles.copyBtn} onClick={() => navigator.clipboard.writeText("D456JYM2")}>
                                    📋
                                </button>
                            </div>
                        </>
                    )}

                    {activeMenu === "system" && (
                        <>
                            {[
                                "ไฮไลต์ตัวเลือกหมาก",
                                "ไฮไลต์ช่องเดิน",
                                "ไฮไลต์แม่หมากเสมอ",
                            ].map((item) => (
                                <div key={item} className={styles.infoRowsy}>
                                    <span className={styles.settingLabel}>{item}</span>
                                    <div className={styles.toggleGroup}>
                                        <button className={`${styles.toggleBtn} ${styles.toggleOn}`}>ON</button>
                                        <div className={styles.toggleDivider} />
                                        <button className={`${styles.toggleBtn} ${styles.toggleOff}`}>OFF</button>
                                    </div>
                                </div>
                            ))}
                        </>
                    )}

                    {activeMenu === "sound" && (
                        <div className={styles.placeholder}>ตั้งค่าเสียง</div>
                    )}

                    {activeMenu === "manual" && (
                        <div className={styles.placeholder}>คู่มือการเล่น</div>
                    )}

                </div>
            </div>
        </div>
    );
};

export default SettingPage;