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
  const protectedPaths = ["/online", "/gameai", "/profile", "/ranking"];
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
