import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtDecode } from "jwt-decode";
import { COOKIE_NAME, getAuthTokenFromRequest } from "./app/api/shared/utils";

// Set a session token if not set.
// This is not to identify the user, but to identify the session.

const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
  // Internal fetches must use localhost to avoid loopback through external tunnel
  const internalOrigin = process.env.INTERNAL_APP_URL || "http://localhost:3000";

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

    // Local JWT check — no upstream network call, saves 12-15s per navigation.
    // The client-side AuthBootstrapper handles full profile/quota validation.
    const t0 = Date.now();
    try {
      const decoded = jwtDecode(authCookie) as Record<string, unknown>;
      const exp = typeof decoded.exp === "number" ? decoded.exp : null;
      if (exp && exp * 1000 < Date.now()) {
        // Token expired — send to login
        if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] middleware | path=${pathname} | jwt-check: ${Date.now() - t0}ms expired`);
        const redirectUrl = `${origin}${pathname}${request.nextUrl.search}`;
        const callbackUrl = `${origin}/auth/callback?redirect=${encodeURIComponent(redirectUrl)}`;
        const loginUrl = new URL("https://api.resourcewatch.org/auth/login");
        loginUrl.searchParams.set("origin", "gnw");
        loginUrl.searchParams.set("callbackUrl", callbackUrl);
        loginUrl.searchParams.set("token", "true");
        return NextResponse.redirect(loginUrl);
      }
      if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] middleware | path=${pathname} | jwt-check: ${Date.now() - t0}ms ok`);
    } catch {
      // Malformed token — send to login
      if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] middleware | path=${pathname} | jwt-check: ${Date.now() - t0}ms malformed`);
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
