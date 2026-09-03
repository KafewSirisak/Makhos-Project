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
