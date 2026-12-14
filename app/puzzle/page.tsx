"use client";

import { FC, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useProgress } from "@/app/lib/puzzle/progress";
import { PUZZLES } from "@/app/lib/puzzle/registry";
import styles from "./page.module.css";

interface LevelData {
  id: number;
  stars: 0 | 1 | 2 | 3;
  unlocked: boolean;
}

const TOTAL_LEVELS = 10; // จำนวนด่านทั้งหมด เลื่อนดูได้ถึงด่านสุดท้าย
const NODE_SIZE = 300; // ขนาดปุ่ม cir.png
const SPACING_X = 300; // ระยะห่างแนวนอนระหว่างด่าน
const AMPLITUDE = 220; // ความสูง-ต่ำของเส้นทาง (wave)
const BASE_Y = 260;

// คำนวณตำแหน่งของแต่ละด่านให้เป็นเส้นโค้งขึ้น-ลงคล้ายภาพตัวอย่าง
function getPos(index: number) {
  return {
    x: 100 + index * SPACING_X,
    y: BASE_Y + Math.sin(index * 1.15) * AMPLITUDE,
  };
}

// TODO: ของจริงให้ดึงจาก backend หรือ localStorage แทนตรงนี้
function generateLevels(count: number, lastCompleted: number): LevelData[] {
  return Array.from({ length: count }, (_, i) => {
    const id = i + 1;
    const unlocked = id <= lastCompleted + 1; // ปลดล็อคด่านถัดจากด่านล่าสุดที่ผ่าน
    const stars: 0 | 1 | 2 | 3 = id <= lastCompleted ? 3 : 0;
    return { id, unlocked, stars };
  });
}

const Puzzle: FC = () => {
  const router = useRouter();

  // ตัวอย่าง: ผู้เล่นผ่านมาแล้ว 3 ด่าน จากทั้งหมด 10 ด่าน
  // ด่านที่มีข้อมูลโจทย์จริง (PUZZLES) อ่านดาวจากความคืบหน้าที่เก็บไว้ ด่านอื่นยังเป็นค่าตัวอย่างเดิม
  const progress = useProgress();
  const levels = useMemo(
    () =>
      generateLevels(TOTAL_LEVELS, 3).map((l) =>
        PUZZLES[l.id] ? { ...l, unlocked: true, stars: (progress[l.id] ?? 0) as LevelData["stars"] } : l,
      ),
    [progress],
  );
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const positions = useMemo(() => levels.map((_, i) => getPos(i)), [levels]);

  const mapWidth = positions[positions.length - 1].x + 200;
  const mapHeight = BASE_Y * 2;

  // เส้นเชื่อมด่าน เป็นเส้นโค้ง bezier แบบประ
  const pathD = useMemo(() => {
    let d = "";
    for (let i = 0; i < positions.length - 1; i++) {
      const a = positions[i];
      const b = positions[i + 1];
      const midX = (a.x + b.x) / 2;
      if (i === 0) d += `M ${a.x} ${a.y} `;
      d += `C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y} `;
    }
    return d;
  }, [positions]);

  const handleSelectLevel = (level: LevelData) => {
    if (!level.unlocked) return;
    if (!PUZZLES[level.id]) {
      // ยังไม่มีข้อมูลโจทย์ของด่านนี้ (beta เปิดให้เล่นเฉพาะด่านที่มีใน PUZZLES)
      setNotice(`ด่าน ${level.id} เร็วๆ นี้`);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 1800);
      return;
    }
    router.push(`/puzzle/${level.id}`);
  };

  return (
    <div className={styles.puzzlePage}>
      {/* ===== พื้นหลัง ===== */}
      <img src="/pglobby.jpg" className={styles.background} alt="" />

      {/* ===== ปุ่มย้อนกลับ ===== */}
      <button className={styles.backButton} onClick={() => router.push("/lobby")}>
        <img src="/btnre.png" className={styles.backButtonBg} alt="" />
        <img src="/retrun.png" className={styles.backIcon} alt="ย้อนกลับ" />
      </button>

      {notice && <div className={styles.notice}>{notice}</div>}

      {/* ===== พื้นที่เลื่อนแมพด่าน ===== */}
      <div className={styles.scrollArea}>
        <div
          className={styles.map}
          style={{ width: mapWidth, height: mapHeight }}
        >
          {/* เส้นเชื่อมด่าน */}
          <svg
            className={styles.pathSvg}
            width={mapWidth}
            height={mapHeight}
            viewBox={`0 0 ${mapWidth} ${mapHeight}`}
          >
            <path
              d={pathD}
              stroke="#f6f6f6"
              strokeWidth={8}
              strokeDasharray="5 20"
              strokeLinecap="round"
              fill="none"
              opacity={0.58}
            />
          </svg>

          {/* ปุ่มด่านแต่ละด่าน */}
          {levels.map((level, i) => {
            const { x, y } = positions[i];
            return (
              <button
                key={level.id}
                className={`${styles.node} ${
                  !level.unlocked ? styles.locked : ""
                }`}
                style={{ left: x - NODE_SIZE / 2, top: y - NODE_SIZE / 2 }}
                onClick={() => handleSelectLevel(level)}
                disabled={!level.unlocked}
              >
                <img
                  src="/cir.png"
                  className={styles.nodeImage}
                  alt={`ด่าน ${level.id}`}
                />

                {level.unlocked ? (
                  <span className={styles.levelNumber}>{level.id}</span>
                ) : (
                  <svg
                    className={styles.lockIcon}
                    viewBox="0 0 24 24"
                    width={26}
                    height={26}
                  >
                    <path
                      fill="#fff"
                      d="M12 1a5 5 0 00-5 5v3H6a2 2 0 00-2 2v9a2 2 0 002 2h12a2 2 0 002-2v-9a2 2 0 00-2-2h-1V6a5 5 0 00-5-5zm-3 8V6a3 3 0 116 0v3H9z"
                    />
                  </svg>
                )}

                {/* ดาว 3 ดวง แสดงคะแนนของด่านที่ปลดล็อคแล้ว */}
                {level.unlocked && (
                  <div className={styles.stars}>
                    {[1, 2, 3].map((s) => (
                      <svg
                        key={s}
                        width={80}
                        height={80}
                        viewBox="0 0 24 24"
                        className={styles.star}
                      >
                        <path
                          fill={
                            level.stars >= s
                              ? "#FFD700"
                              : "rgba(255,255,255,0.25)"
                          }
                          stroke="#7a4a12"
                          strokeWidth={1}
                          d="M12 2l2.9 6.26 6.9.6-5.2 4.53 1.57 6.77L12 16.9l-6.17 3.26 1.57-6.77L2.2 8.86l6.9-.6L12 2z"
                        />
                      </svg>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Puzzle;
