import { Auth0Client } from "@auth0/nextjs-auth0/server";

export const auth0 = new Auth0Client({
  domain: process.env.AUTH0_DOMAIN,
  clientId: process.env.AUTH0_CLIENT_ID,
  clientSecret: process.env.AUTH0_CLIENT_SECRET,
  secret: process.env.AUTH0_SECRET,
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:3000",

  async onCallback(error, context, session) {
  console.log("onCallback fired", { error: !!error, user: session?.user?.email });
  const baseUrl = process.env.APP_BASE_URL || "http://localhost:3000";

    if (error) {
      return Response.redirect(`${baseUrl}/login?error=auth_failed`);
    }

    if (session?.user) {
      try {
        await fetch(process.env.NEXT_PUBLIC_BACKEND_URL +"/auth/social-sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: session.user.email,
            name: session.user.name,
            sub: session.user.sub,
          }),
        });
      } catch {
        console.warn("Go sync failed");
      }
    }

    return Response.redirect(`${baseUrl}/lobby`);
  },
});
