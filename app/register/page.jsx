"use client";
import { useState } from "react";

export default function Register() {
  // 1. สร้าง State เพื่อเก็บค่าจาก Input
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleRegister(e) {
    e.preventDefault();

    try {
      // 2. ส่งข้อมูลไปที่ Backend Port 8000
      const res = await fetch("http://localhost:8000/register", {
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
    <div className="checker-bg">
      <div className="login-card">
        <h2>Create Account</h2>
        <form onSubmit={handleRegister}>
          <input
            className="input"
            placeholder="Username"
            onChange={(e) => setName(e.target.value)} // เก็บค่า Name
          />
          <input
            className="input"
            placeholder="Email"
            type="email"
            onChange={(e) => setEmail(e.target.value)} // เก็บค่า Email
          />
          <input
            className="input"
            type="password"
            placeholder="Password"
            onChange={(e) => setPassword(e.target.value)} // เก็บค่า Password
          />
          <button className="button" type="submit">Register</button>
        </form>
      </div>
    </div>
  );
}