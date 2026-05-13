import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";

const auth0 = new Auth0Client({
  domain: process.env.AUTH0_DOMAIN,
  clientId: process.env.AUTH0_CLIENT_ID,
  clientSecret: process.env.AUTH0_CLIENT_SECRET,
  secret: process.env.AUTH0_SECRET,
  appBaseUrl: process.env.APP_BASE_URL,
});

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/auth")){
    return await auth0.middleware(request);
  }

  const protectedPaths = ["/lobby", "/online", "./gameai"]
  const isProtected = protectedPaths.some((p) => pathname.startsWith(p))

  if (isProtected) {
    const session = await auth0.getSession(request);
    if (!session) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/auth/(.*)", "/lobby(.*)", "/online(.*)", "/gameai(.*)"],
};