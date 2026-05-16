<<<<<<< HEAD
"use client";

import { FC, useState, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import styles from "./page.module.css";

const NotifyPage: FC = () => {
  const router = useRouter();
  const [message, setMessage] = useState<string>("");
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [imageFile, setImageFile] = useState<File | null>(null);

  const handleSubmit = (): void => {
    if (!message.trim()) return;
    setSubmitted(true);
    setMessage("");
    setImageFile(null);
  };

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>): void => {
    if (e.target.files && e.target.files[0]) {
      setImageFile(e.target.files[0]);
    }
  };

  return (
    <div className={styles.container}>

      {/* Header */}
      <div className={styles.header}>

        {/* ปุ่มย้อนกลับ */}
        <div className={styles.backBtn} onClick={() => router.back()}>
          <Image src="/btnre.png" fill alt="back" style={{ objectFit: "fill" }} />
          <div className={styles.backIcon}>
            <Image src="/retrun.png" width={32} height={32} alt="return" />
          </div>
        </div>

        {/* โลโก้ + ชื่อ */}
        <div className={styles.headerCenter}>
          <Image src="/logo.jpg" alt="Makhos Logo" width={160} height={65} className={styles.logo} />
          <div className={styles.divider} />
          <span className={styles.headerTitle}>Feedback</span>
        </div>

        <div className={styles.headerRight} />
      </div>

      {/* Form */}
      <div className={styles.formWrapper}>
        <p className={styles.subtitle}>
          Your suggestion matters. What can we improve on?
        </p>

        <textarea
          className={styles.textarea}
          placeholder="Your suggestion matters..."
          value={message}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setMessage(e.target.value)}
          rows={6}
        />

        {/* Upload */}
        <label className={styles.uploadBtn}>
          <input
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            style={{ display: "none" }}
          />
          <span>Upload image to help</span>
          {imageFile && <span className={styles.fileName}>{imageFile.name}</span>}
        </label>

        {/* Submit */}
        <button className={styles.submitBtn} onClick={handleSubmit}>
          submit
        </button>

        {/* Thank you message */}
        {submitted && (
          <p className={styles.thankYou}>
            "Thank you for your feedback. Your comments are extremely valuable to our website."
          </p>
        )}
      </div>

    </div>
  );
};

export default NotifyPage;
=======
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
>>>>>>> c4f0864a8c960b8756c30d0c1ee21feecf7657b5
