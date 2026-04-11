import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtDecode } from "jwt-decode";
import { COOKIE_NAME, getAuthTokenFromRequest } from "./app/api/shared/utils";

// Set a session token if not set.
// This is not to identify the user, but to identify the session.

const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Use NEXT_PUBLIC_APP_URL if set (useful behind reverse proxies/CDNs where
  // request.nextUrl.origin may reflect the internal host, not the public URL).
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;

  // Ensure session cookie exists for anonymous sessions
  const sessionCookie = request.cookies.get(COOKIE_NAME);
  if (!sessionCookie) {
    const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const token = Array.from(
      { length: 64 },
      () => c[Math.floor(Math.random() * c.length)]
    ).join("");

    const response = NextResponse.next();
    response.cookies.set(COOKIE_NAME, token, { maxAge: MAX_AGE });
    return response;
  }

  // Skip guards for API routes, static assets, callback, and onboarding
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/static") ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/auth/callback") ||
    pathname === "/"
  ) {
    return NextResponse.next();
  }

  // General guard for /app, /onboarding, and /dashboard
  const isOnboarding = pathname.startsWith("/onboarding");
  const isApp = pathname.startsWith("/app");
  const isDashboard = pathname.startsWith("/dashboard");

  if (isOnboarding || isApp || isDashboard) {
    const authCookie = getAuthTokenFromRequest(request);

    // If not authenticated, redirect to WRI login
    if (!authCookie) {
      const redirectUrl = `${origin}${pathname}${request.nextUrl.search}`;
      const callbackUrl = `${origin}/auth/callback?redirect=${encodeURIComponent(
        redirectUrl
      )}`;
      const loginUrl = new URL("https://api.resourcewatch.org/auth/login");
      loginUrl.searchParams.set("origin", "gnw");
      loginUrl.searchParams.set("callbackUrl", callbackUrl);
      loginUrl.searchParams.set("token", "true");
      return NextResponse.redirect(loginUrl);
    }

    // Local JWT expiry check — replaces the upstream network call to /api/auth/me.
    //
    // The upstream implementation fetches /api/auth/me on every page navigation to
    // check auth status and the hasProfile flag (for onboarding redirect). That
    // fetch resolves through the public origin, which adds a network round-trip on
    // every navigation (~12-15ms on localhost, much more behind a CDN or proxy).
    //
    // This implementation validates the JWT locally (decode + expiry check) and
    // delegates profile/onboarding checks to the client-side AuthBootstrapper,
    // which runs once after hydration. The tradeoff: the middleware no longer
    // redirects unenrolled users server-side on /app; AuthBootstrapper handles it.
    //
    // If the onboarding redirect must remain server-side, an alternative is to
    // fetch /api/auth/me using INTERNAL_APP_URL (http://localhost:3000) to avoid
    // the external round-trip, combined with the server-side cache in that route.
    try {
      const decoded = jwtDecode(authCookie) as Record<string, unknown>;
      const exp = typeof decoded.exp === "number" ? decoded.exp : null;
      if (exp && exp * 1000 < Date.now()) {
        // Token expired — redirect to login
        const redirectUrl = `${origin}${pathname}${request.nextUrl.search}`;
        const callbackUrl = `${origin}/auth/callback?redirect=${encodeURIComponent(redirectUrl)}`;
        const loginUrl = new URL("https://api.resourcewatch.org/auth/login");
        loginUrl.searchParams.set("origin", "gnw");
        loginUrl.searchParams.set("callbackUrl", callbackUrl);
        loginUrl.searchParams.set("token", "true");
        return NextResponse.redirect(loginUrl);
      }
    } catch {
      // Malformed token — redirect to login
      const redirectUrl = `${origin}${pathname}${request.nextUrl.search}`;
      const callbackUrl = `${origin}/auth/callback?redirect=${encodeURIComponent(redirectUrl)}`;
      const loginUrl = new URL("https://api.resourcewatch.org/auth/login");
      loginUrl.searchParams.set("origin", "gnw");
      loginUrl.searchParams.set("callbackUrl", callbackUrl);
      loginUrl.searchParams.set("token", "true");
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}
