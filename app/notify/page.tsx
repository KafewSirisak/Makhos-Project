"use client"

import { useRouter } from "next/navigation"
import Image from "next/image"
import { FC, useState } from "react"
import styles from "./notify.module.css" // อย่าลืมสร้างไฟล์ CSS นี้ด้วย

const NotifyPage: FC = () => {
  const router = useRouter()
  const [feedback, setFeedback] = useState("")
  const [status, setStatus] = useState<"idle" | "sending" | "success">("idle")

  // ในไฟล์ app/notify/page.tsx

const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!feedback.trim()) return;

  setStatus("sending");

  try {
    const response = await fetch("http://localhost:8000/feedback", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: 1, // ในอนาคตให้ใช้ ID จริงจาก Auth ของคุณ
        message: feedback,
      }),
    });

    if (response.ok) {
      setStatus("success");
      setFeedback("");
      setTimeout(() => setStatus("idle"), 3000);
    } else {
      throw new Error("Failed to send");
    }
  } catch (error) {
    console.error(error);
    alert("เกิดข้อผิดพลาดในการส่งข้อมูล กรุณาลองใหม่ครับ");
    setStatus("idle");
  }
};
  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <button className={styles.backBtn} onClick={() => router.back()}>
            ← กลับ
          </button>
          <h2>แจ้งระบบ / Feedback</h2>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <label htmlFor="feedback">พบปัญหาหรือมีข้อเสนอแนะ? บอกเราได้ที่นี่:</label>
          <textarea
            id="feedback"
            className={styles.textarea}
            placeholder="พิมพ์ข้อความของคุณ..."
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            disabled={status === "sending"}
            required
          />

          <button 
            type="submit" 
            className={styles.submitBtn}
            disabled={status !== "idle" || !feedback.trim()}
          >
            {status === "sending" ? "กำลังส่ง..." : 
             status === "success" ? "ส่งสำเร็จ! ขอบคุณครับ" : "ส่งข้อมูล"}
          </button>
        </form>
      </div>

      {/* พื้นหลังตกแต่งให้เหมือนหน้า Lobby */}
      <div className={styles.bgDecoration}>
        <Image src="/logo.jpg" alt="Logo" width={150} height={60} opacity={0.2} />
      </div>
    </div>
  )
}

export default NotifyPage