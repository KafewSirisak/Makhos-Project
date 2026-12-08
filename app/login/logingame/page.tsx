<<<<<<< HEAD
"use client";

import { FC, useState, ChangeEvent, FormEvent } from "react";
import styles from "./page.module.css";

const LoginPage: FC = () => {
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  const handleNormalLogin = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    try {
      const res = await fetch( process.env.NEXT_PUBLIC_BACKEND_URL + "/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem("token", data.token);
        window.location.href = "/lobby";  // ← login สำเร็จไป lobby
      } else {
        alert(data.error || "Login Failed");
      }
    } catch {
      alert("ไม่สามารถติดต่อ Server ได้");
    }
  };

  const loginWithProvider = (connection: string): void => {
    window.location.href = `/auth/login?connection=${connection}&returnTo=/lobby`;
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h2 className={styles.title}>เข้าสู่ระบบ</h2>
        <form onSubmit={handleNormalLogin} className={styles.form}>
          <input
            className={styles.input}
            type="email"
            placeholder="บัญชีผู้ใช้"
            value={email}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
            required
          />
          <input
            className={styles.input}
            type="password"
            placeholder="รหัสผ่าน"
            value={password}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
            required
          />
          <div className={styles.forgotWrapper}>
            <a href="/forgot-password" className={styles.forgotLink}>ลืมรหัสผ่าน?</a>
          </div>
          <button className={styles.btnPrimary} type="submit">
            เข้าสู่ระบบ
          </button>
        </form>

         <div className={styles.registerWrapper}>
          <a href="/register" className={styles.registerLink}>สมัครสมาชิก</a>
        </div>

        <div className={styles.divider}>หรือเข้าสู่ระบบด้วย</div>

        <div className={styles.socialButtons}>
          <button className={styles.btnGoogle} onClick={() => loginWithProvider("google-oauth2")}>
            <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" width={20} height={20} />
            Google
          </button>
          <button className={styles.btnFacebook} onClick={() => loginWithProvider("facebook")}>
            <img src="https://www.svgrepo.com/show/452197/facebook.svg" alt="Facebook" width={20} height={20} />
            Facebook
          </button>
          <button className={styles.btnLine} onClick={() => loginWithProvider("line")}>
            Line
          </button>
          <button className={styles.btnOutlook} onClick={() => loginWithProvider("windowslive")}>
            Outlook
          </button>
        </div>

        <a href="/login" className={styles.backLink}>← ย้อนกลับ</a>
      </div>
    </div>
  );
};

=======
"use client";

import { FC, useState, ChangeEvent, FormEvent } from "react";
import styles from "./page.module.css";

const LoginPage: FC = () => {
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");

  const handleNormalLogin = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    try {
      const res = await fetch( process.env.NEXT_PUBLIC_BACKEND_URL + "/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem("token", data.token);
        window.location.href = "/lobby";  // ← login สำเร็จไป lobby
      } else {
        alert(data.error || "Login Failed");
      }
    } catch {
      alert("ไม่สามารถติดต่อ Server ได้");
    }
  };

  const loginWithProvider = (connection: string): void => {
    window.location.href = `/auth/login?connection=${connection}&returnTo=/lobby`;
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h2 className={styles.title}>เข้าสู่ระบบ</h2>
        <form onSubmit={handleNormalLogin} className={styles.form}>
          <input
            className={styles.input}
            type="email"
            placeholder="บัญชีผู้ใช้"
            value={email}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
            required
          />
          <input
            className={styles.input}
            type="password"
            placeholder="รหัสผ่าน"
            value={password}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
            required
          />
          <div className={styles.forgotWrapper}>
            <a href="/forgot-password" className={styles.forgotLink}>ลืมรหัสผ่าน?</a>
          </div>
          <button className={styles.btnPrimary} type="submit">
            เข้าสู่ระบบ
          </button>
        </form>

        <div className={styles.divider}>หรือเข้าสู่ระบบด้วย</div>

        <div className={styles.socialButtons}>
          <button className={styles.btnGoogle} onClick={() => loginWithProvider("google-oauth2")}>
            <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" width={20} height={20} />
            Google
          </button>
          <button className={styles.btnFacebook} onClick={() => loginWithProvider("facebook")}>
            <img src="https://www.svgrepo.com/show/452197/facebook.svg" alt="Facebook" width={20} height={20} />
            Facebook
          </button>
          <button className={styles.btnLine} onClick={() => loginWithProvider("line")}>
            Line
          </button>
          <button className={styles.btnOutlook} onClick={() => loginWithProvider("windowslive")}>
            Outlook
          </button>
        </div>

        <a href="/login" className={styles.backLink}>← ย้อนกลับ</a>
      </div>
    </div>
  );
};

>>>>>>> 04a7bfe0e2cace35f5a0a8d21540551c42633661
export default LoginPage;