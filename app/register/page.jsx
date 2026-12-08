"use client";
import { useState } from "react";
import styles from "./page.module.css";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null); // { type: "success" | "error", text: string }

  async function handleRegister(e) {
    e.preventDefault();
    setMessage(null);
    setLoading(true);

    try {
      const res = await fetch(process.env.NEXT_PUBLIC_BACKEND_URL + "/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ type: "success", text: data.message || "สมัครสมาชิกสำเร็จ" });
      } else {
        setMessage({ type: "error", text: data.error || "สมัครสมาชิกไม่สำเร็จ" });
      }
    } catch {
      setMessage({ type: "error", text: "ไม่สามารถเชื่อมต่อกับ Server ได้" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>สมัครสมาชิก</h1>
          <p className={styles.subtitle}>สร้างบัญชีเพื่อเริ่มเล่น</p>
        </div>

        <form onSubmit={handleRegister} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="name" className={styles.label}>ชื่อผู้ใช้</label>
            <input
              id="name"
              className={styles.input}
              placeholder="ชื่อที่ใช้แสดงในเกม"
              autoComplete="username"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="email" className={styles.label}>อีเมล</label>
            <input
              id="email"
              className={styles.input}
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="password" className={styles.label}>รหัสผ่าน</label>
            <div className={styles.passwordWrapper}>
              <input
                id="password"
                className={`${styles.input} ${styles.inputPassword}`}
                type={showPassword ? "text" : "password"}
                placeholder="อย่างน้อย 8 ตัวอักษร"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className={styles.toggleBtn}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
              >
                {showPassword ? "ซ่อน" : "แสดง"}
              </button>
            </div>
          </div>

          {message && (
            <div
              role={message.type === "error" ? "alert" : "status"}
              className={`${styles.message} ${
                message.type === "success" ? styles.messageSuccess : styles.messageError
              }`}
            >
              {message.text}
            </div>
          )}

          <button className={styles.btnPrimary} type="submit" disabled={loading}>
            {loading ? "กำลังสมัคร..." : "สมัครสมาชิก"}
          </button>
        </form>

        <p className={styles.footer}>
          มีบัญชีอยู่แล้ว?{" "}
          <a href="/login" className={styles.loginLink}>เข้าสู่ระบบ</a>
        </p>
      </div>
    </div>
  );
}