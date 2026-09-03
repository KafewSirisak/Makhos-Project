"use client";

import { FC, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const SystemSettings: FC = () => {
    const items = [
        { key: "highlight", label: "ไฮไลต์ตัวเลือกหมาก" },
        { key: "path", label: "ไฮไลต์ช่องเดิน" },
        { key: "queen", label: "ไฮไลต์แม่หมากเสมอ" },
    ];
    const [states, setStates] = useState<Record<string, boolean>>({
        highlight: true, path: true, queen: true,
    });

    return (
        <>
            {items.map((item) => (
                <div key={item.key} className={styles.infoRowsy}>
                    <span className={styles.settingLabel}>{item.label}</span>
                    <div className={styles.toggleGroup}>
                        <button
                            className={`${styles.toggleBtn} ${states[item.key] ? styles.toggleOn : ""}`}
                            onClick={() => setStates(s => ({ ...s, [item.key]: true }))}
                        >ON</button>
                        <div className={styles.toggleDivider} />
                        <button
                            className={`${styles.toggleBtn} ${!states[item.key] ? styles.toggleOn : ""}`}
                            onClick={() => setStates(s => ({ ...s, [item.key]: false }))}
                        >OFF</button>
                    </div>
                </div>
            ))}
        </>
    );
};

const SoundSettings: FC = () => {
  const [music, setMusic] = useState(100);
  const [effect, setEffect] = useState(100);

  return (
    <>
      {[
        { label: "ระดับเสียงดนตรี", value: music, set: setMusic },
        { label: "ระดับเสียงเอฟเฟกต์", value: effect, set: setEffect },
      ].map((item) => (
        <div key={item.label} className={styles.infoRowso}>
          <span className={styles.settingLabel}>{item.label}</span>
          <div className={styles.sliderWrapper}>
            <input
              type="range"
              min={0}
              max={100}
              value={item.value}
              onChange={(e) => item.set(Number(e.target.value))}
              className={styles.slider}
              style={{
                background: `linear-gradient(to right, #f5a623 ${item.value}%, #555 ${item.value}%)`
              }}
            />
            <span className={styles.sliderValue}>{item.value}%</span>
          </div>
        </div>
      ))}
    </>
  );
};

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

            {/* ปุ่มย้อนกลับ */}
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
                <div className={styles.panelsy}>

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

                    {activeMenu === "system" && <SystemSettings />}

                    {activeMenu === "sound" && <SoundSettings />}

                </div>
            </div>
        </div>
    );
};

export default SettingPage;