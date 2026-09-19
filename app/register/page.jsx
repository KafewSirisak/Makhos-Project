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
}