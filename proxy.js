import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";

export async function proxy(request) {
  const auth0 = new Auth0Client({
    domain: "dev-drbvywqhmcnhudsp.us.auth0.com",
    clientId: "jdwpgXTT0Q5gdKy9opRkr3NH6ENKsB08",
    clientSecret: "r2dsCmtEsnSXa8f7KGgAtX0F7AwnF0OEPfRccRDS5Y4OH6FDUBYhZwk7mA-ydOAI",
    secret: "f8a5911b53015925b889c7a596342cff6b4c0e770b07424a99e2692e7fa3e688",
    appBaseUrl: "http://localhost:3000",

    async onCallback(error, context, session) {
      const baseUrl = "http://localhost:3000"

      if (error) {
        return NextResponse.redirect(new URL("/login?error=auth_failed", baseUrl))
      }

      if (session?.user) {
        try {
          const backUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
          const res = await fetch(backUrl+"/auth/social-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: session.user.email,
              name: session.user.name,
              sub: session.user.sub,
            }),
          })
          const data = await res.json()

          if (data.token) {
            return NextResponse.redirect(
              new URL(`/lobby?token=${data.token}`, baseUrl)
            )
          }
        } catch {
          console.warn("Go sync failed")
        }
      }

      return NextResponse.redirect(new URL("/lobby", baseUrl))
    },
  })

  const { pathname, search } = request.nextUrl

  if (pathname.startsWith("/auth")) {
    return await auth0.middleware(request)
  }

  if (pathname === "/lobby" && search.includes("token=")) {
    return NextResponse.next()
  }

  const protectedPaths = ["/lobby", "/online", "/gameai"]
  const isProtected = protectedPaths.some((p) => pathname.startsWith(p))

 if (isProtected) {
    const session = await auth0.getSession(request)
    if (!session) {
      if (pathname.startsWith("/online")) {
        return NextResponse.redirect(new URL("/login", request.url))
      }
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/auth/(.*)", "/lobby(.*)", "/online(.*)", "/gameai(.*)"],
}
