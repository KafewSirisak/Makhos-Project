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
  const [isSending, setIsSending] = useState<boolean>(false); // เพิ่มสถานะกำลังส่ง

  const handleSubmit = async (): Promise<void> => {
    if (!message.trim() || isSending) return;

    setIsSending(true);
    setSubmitted(false);

    // ใช้ FormData สำหรับส่งข้อความพร้อมอัปโหลดไฟล์ข้อมูล
    const formData = new FormData();
    formData.append("userId", "1"); // ใส่ ID ของยูสเซอร์ (ในอนาคตดึงมาจากระบบ Auth)
    formData.append("message", message);
    if (imageFile) {
      formData.append("image", imageFile);
    }

    try {
      const response = await fetch("http://localhost:8000/feedback", {
        method: "POST",
        body: formData, // ส่ง formData ไปตรงๆ ไม่ต้องตั้ง Content-Type Header เอง (Browser จะจัดการให้)
      });

      if (response.ok) {
        setSubmitted(true);
        setMessage("");
        setImageFile(null);
        
        // หายไปหลังจาก 4 วินาที
        setTimeout(() => setSubmitted(false), 4000);
      } else {
        alert("เกิดข้อผิดพลาดจากระบบ ไม่สามารถส่งได้");
      }
    } catch (error) {
      console.error("Failed to send feedback:", error);
      alert("ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้");
    } finally {
      setIsSending(false);
    }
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
          disabled={isSending}
        />

        {/* Upload */}
        <label className={styles.uploadBtn}>
          <input
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            style={{ display: "none" }}
            disabled={isSending}
          />
          <span>Upload image to help</span>
          {imageFile && <span className={styles.fileName}>{imageFile.name}</span>}
        </label>

        {/* Submit */}
        <button 
          className={styles.submitBtn} 
          onClick={handleSubmit}
          disabled={isSending || !message.trim()}
        >
          {isSending ? "submitting..." : "submit"}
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