"use client";
import { useState } from "react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleNormalLogin = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch("http://localhost:8000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (res.ok) {
        localStorage.setItem("token", data.token);
        window.location.href = "/lobby";
      } else {
        alert(data.error || "Login Failed");
      }
    } catch (err) {
      alert("ไม่สามารถติดต่อ Server (Go) ได้");
    }
  };

  const loginWithProvider = (provider) => {
  window.location.href = `/auth/login?connection=${provider}`;
};

  return (
    <div className="checker-bg">
      <div className="login-card">
        <h2>Login</h2>

        {/* --- Login ปกติ --- */}
        <form onSubmit={handleNormalLogin}>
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
          <button className="button" type="submit">
            Login
          </button>
        </form>

        <div style={{ margin: "20px 0", textAlign: "center", color: "#666" }}>
          หรือ
        </div>

        {/* --- Social Login --- */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            className="button"
            onClick={() => loginWithProvider("google-oauth2")}
          >
            Login with Google
          </button>

          <button
            className="button"
            onClick={() => loginWithProvider("facebook")}
          >
            Login with Facebook
          </button>

          <button
            className="button"
            onClick={() => loginWithProvider("github")}
          >
            Login with GitHub
          </button>

          <button
            className="button"
            onClick={() => loginWithProvider("windowslive")}
          >
            Login with Outlook
          </button>
        </div>
      </div>
    </div>
  );
}