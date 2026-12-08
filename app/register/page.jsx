<<<<<<< HEAD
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
=======
"use client";
import { useState } from "react";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleRegister(e) {
    e.preventDefault();

    try {
      const res = await fetch(process.env.NEXT_PUBLIC_BACKEND_URL + "/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const data = await res.json();

      if (res.ok) {
        alert("Register Complete: " + data.message);
      } else {
        alert("Error: " + (data.error || "สมัครสมาชิกไม่สำเร็จ"));
      }
    } catch (err) {
      alert("ไม่สามารถเชื่อมต่อกับ Server ได้");
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[url('/pglobby.jpg')] bg-cover bg-center">
      
      {/* Card */}
      <div className="bg-[#2b1a10]/90 backdrop-blur-md p-10 rounded-2xl shadow-2xl w-[350px] text-center border border-[#5a3b1f]">
        
        {/* Title */}
        <h1 className="text-3xl font-bold text-orange-400 mb-6 drop-shadow">
          สมัครสมาชิก
        </h1>

        {/* Form */}
        <form onSubmit={handleRegister} className="flex flex-col gap-4">
          
          <input
            className="p-3 rounded-lg bg-[#3b2415] text-white placeholder-gray-300 outline-none focus:ring-2 focus:ring-orange-400"
            placeholder="Username"
            onChange={(e) => setName(e.target.value)}
          />

          <input
            className="p-3 rounded-lg bg-[#3b2415] text-white placeholder-gray-300 outline-none focus:ring-2 focus:ring-orange-400"
            placeholder="Email"
            type="email"
            onChange={(e) => setEmail(e.target.value)}
          />

          <input
            className="p-3 rounded-lg bg-[#3b2415] text-white placeholder-gray-300 outline-none focus:ring-2 focus:ring-orange-400"
            type="password"
            placeholder="Password"
            onChange={(e) => setPassword(e.target.value)}
          />

          {/* Button */}
          <button
            type="submit"
            className="mt-4 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-black font-bold text-lg shadow-lg transition-all active:scale-95"
          >
            สมัครสมาชิก
          </button>
        </form>

        {/* Footer */}
        <p className="text-gray-300 text-sm mt-6">
          มีบัญชีอยู่แล้ว?{" "}
          <span className="text-orange-400 cursor-pointer hover:underline">
            เข้าสู่ระบบ
          </span>
        </p>
      </div>
    </div>
  );
>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
}