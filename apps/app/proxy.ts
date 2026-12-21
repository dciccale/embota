import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { studioDestination } from "./auth-navigation";

export default clerkMiddleware(async (auth, req) => {
  const { pathname, searchParams } = req.nextUrl;
  // The invitation page saves the link fragment before starting Clerk sign-in.
  if (/^\/(?:app\/)?invitations\/?$/.test(pathname)) return;
  if (/^\/(?:app\/)?sign-(in|up)(?:\/|$)/.test(pathname)) {
    if (req.method === "GET" && (await auth()).userId) {
      // The marketing site forwards /app to a different internal server.
      // Use the public origin only to validate the return link.
      const host = req.headers.get("x-forwarded-host");
      const protocol = req.headers.get("x-forwarded-proto");
      const origin =
        host && protocol ? `${protocol}://${host}` : req.nextUrl.origin;
      const path = studioDestination(searchParams.get("redirect_url"), origin);
      return NextResponse.redirect(new URL(path, req.url));
    }
    return;
  }
  await auth.protect();
});

export const config = {
  matcher: [
    "/",
    "/((?!.+\\.[\\w]+$|_next/static|_next/image|favicon.ico).*)",
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
