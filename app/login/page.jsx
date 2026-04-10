"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const router = useRouter();

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      // ส่งข้อมูลไปยัง API Login ที่ Port 8000
      const res = await fetch("http://localhost:8000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (res.ok) {
        // เมื่อ Login สำเร็จ เก็บ Token ลง LocalStorage
        localStorage.setItem("token", data.token); 
        alert("เข้าสู่ระบบสำเร็จ!");
        router.push("/lobby"); // ไปหน้าห้องพักรอเล่นเกม
      } else {
        // แจ้งเตือนข้อผิดพลาดจาก Backend เช่น "User not found"
        alert("ข้อผิดพลาด: " + (data.error || "Login failed"));
      }
    } catch (err) {
      alert("ไม่สามารถติดต่อ Server ได้ (ตรวจสอบว่ารัน Go อยู่หรือไม่)");
    }
  };

  return (
    <div className="checker-bg">
      <div className="login-card">
        <h2>Login</h2>
        <form onSubmit={handleLogin}>
          <input
            className="input"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button className="button" type="submit">Login</button>
        </form>
      </div>
    </div>
  );
}