import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";

export async function proxy(request) {
  const baseUrl = process.env.APP_BASE_URL || "http://localhost:3000";
  const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

  const auth0 = new Auth0Client({
    domain: process.env.AUTH0_DOMAIN,
    clientId: process.env.AUTH0_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET,
    secret: process.env.AUTH0_SECRET,
    appBaseUrl: baseUrl,

    async onCallback(error, context, session) {
      if (error) {
        return NextResponse.redirect(new URL("/login?error=auth_failed", baseUrl));
      }

      if (session?.user) {
        try {
          const res = await fetch(`${backendUrl}/auth/social-sync`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: session.user.email,
              name: session.user.name,
              sub: session.user.sub,
            }),
          });
          const data = await res.json();

          if (data.token) {
            return NextResponse.redirect(
              new URL(`/lobby?token=${data.token}`, baseUrl)
            );
          }
        } catch {
          console.warn("Go sync failed");
        }
      }
      return NextResponse.redirect(new URL("/lobby", baseUrl));
    },
  });

  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/auth")) {
    return await auth0.middleware(request);
  }

  // /lobby?token=xxx ให้ผ่านได้เสมอ — lobby จะเก็บ token เอง
  if (pathname === "/lobby" && search.includes("token=")) {
    return NextResponse.next();
  }

  // หน้าที่ต้อง login เท่านั้น — ไม่รวม /lobby (guest เข้าได้)
  //
  // ⚠️ หมายเหตุ: ตัด /online, /gameai, /profile, /ranking ออกจากการเช็คตรงนี้แล้ว
  // เพราะ middleware นี้เช็คได้แค่ "Auth0 session" (cookie ฝั่ง server) เท่านั้น
  // แต่คนที่ login ด้วย email/password ธรรมดา (ผ่าน /login ของ Go backend) จะได้ JWT
  // เก็บไว้ใน localStorage แทน ซึ่ง middleware ที่รันฝั่ง server อ่านไม่ได้เลย
  // ผลคือคน login แบบ email/password จะโดนเด้งกลับ /login ทุกครั้งที่เข้าหน้าพวกนี้
  // ทั้งที่ login สำเร็จแล้วจริงๆ (ใช้ /me, /user/stats ฯลฯ ได้ปกติ)
  //
  // หน้าพวกนี้เช็ค token จาก localStorage เองอยู่แล้วฝั่ง client (ดูใน page.tsx ของแต่ละหน้า)
  // จึงปล่อยให้แต่ละหน้าจัดการ redirect เองแทน ไม่ต้องเช็คซ้ำที่ middleware
  const protectedPaths = [];
  const isProtected = protectedPaths.some((p) => pathname.startsWith(p));

  if (isProtected) {
    const session = await auth0.getSession(request);
    if (!session) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/auth/(.*)", "/lobby(.*)", "/online(.*)", "/gameai(.*)", "/profile(.*)", "/ranking(.*)"],
};