import { NextResponse } from "next/server";
import { jwtDecode } from "jwt-decode";
import { cookies } from "next/headers";
import { API_CONFIG } from "@/app/config/api";
import { getAPIRequestHeaders } from "../../shared/utils";

// Force dynamic rendering - this route should never be cached
export const dynamic = "force-dynamic";

const TOKEN_NAME = "auth_token";

// Server-side in-process cache: avoids hitting the Python backend on every hard
// refresh. Keyed by raw JWT token; 120s TTL. Quota data is tolerated stale here
// because the chat endpoint returns up-to-date counts via X-Prompts-Used headers.
const AUTH_CACHE_TTL_MS = 120_000;
const _authCache = new Map<string, { data: unknown; expiresAt: number }>();

const noCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_NAME)?.value;
  let hasProfile = false;

  if (!token) {
    return NextResponse.json({ isAuthenticated: false }, { status: 401 });
  }

  try {
    const decoded: Record<string, unknown> = jwtDecode(token) as Record<
      string,
      unknown
    >;
    // Check if the token is expired (if exp present)
    const exp = typeof decoded.exp === "number" ? decoded.exp : null;
    if (exp && exp * 1000 < Date.now()) {
      _authCache.delete(token);
      return NextResponse.json({ isAuthenticated: false }, { status: 401 });
    }

    // Server-side cache hit — skip the Python round-trip entirely
    const cached = _authCache.get(token);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.data, { headers: noCacheHeaders });
    }

    // Attempt to fetch prompts usage/quota from upstream
    let promptsUsed: number | null = null;
    let promptQuota: number | null = null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      let upstream: Response;
      try {
        upstream = await fetch(`${API_CONFIG.API_BASE_URL}/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
            ...(await getAPIRequestHeaders()),
          },
          cache: "no-store",
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      // Propagate unauthorized (for guards/clients to react)
      if (upstream.status === 401 || upstream.status === 403) {
        return NextResponse.json(
          { isAuthenticated: false, error: "Unauthorized" },
          { status: 401 }
        );
      }

      // For other upstream errors, surface an error payload for toasts
      if (!upstream.ok) {
        let text = "Upstream error";
        try {
          const bodyText = await upstream.text();
          text = bodyText || text;
        } catch {
          // ignore
        }
        return NextResponse.json({ error: text }, { status: upstream.status });
      }

      // OK path
      const data = await upstream.json();
      const used = data?.promptsUsed;
      const quota = data?.promptQuota;
      promptsUsed = typeof used === "number" ? used : null;
      promptQuota = typeof quota === "number" ? quota : null;
      hasProfile = Boolean(data?.hasProfile ?? data?.user?.hasProfile);
    } catch {
      // Upstream unavailable (timeout or network error). JWT is already validated
      // above. Fall back to JWT-decoded identity so page load is not blocked in
      // degraded-upstream conditions.
      const root = decoded as Record<string, unknown>;
      const userObj =
        typeof root.user === "object" && root.user !== null
          ? (root.user as Record<string, unknown>)
          : undefined;
      const emailFallback =
        (typeof root.email === "string" ? root.email : null) ??
        (userObj && typeof userObj.email === "string" ? userObj.email : null) ??
        null;
      const idFallback =
        (typeof root.sub === "string" ? root.sub : null) ??
        (typeof root.id === "string" ? root.id : null) ??
        (typeof root.userId === "string" ? root.userId : null) ??
        (userObj && typeof userObj.id === "string" ? userObj.id : null) ??
        emailFallback;
      const fallbackPayload = {
        isAuthenticated: true,
        user: { email: emailFallback, id: idFallback },
        promptsUsed: null,
        promptQuota: null,
        hasProfile: true,
      };
      _authCache.set(token, { data: fallbackPayload, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
      return NextResponse.json(fallbackPayload, { headers: noCacheHeaders });
    }

    // fallbacks for email and id
    const root = decoded as Record<string, unknown>;
    const userObj =
      typeof root.user === "object" && root.user !== null
        ? (root.user as Record<string, unknown>)
        : undefined;

    const emailRoot =
      typeof root.email === "string" ? (root.email as string) : null;
    const emailUser =
      userObj && typeof userObj.email === "string"
        ? (userObj.email as string)
        : null;
    const email = emailRoot ?? emailUser ?? null;

    const idSub = typeof root.sub === "string" ? (root.sub as string) : null;
    const idRoot = typeof root.id === "string" ? (root.id as string) : null;
    const idUserId =
      typeof root.userId === "string" ? (root.userId as string) : null;
    const idFromUser =
      userObj && typeof userObj.id === "string" ? (userObj.id as string) : null;
    const userId = idSub ?? idRoot ?? idUserId ?? idFromUser ?? email;

    const successPayload = {
      isAuthenticated: true,
      user: { email, id: userId },
      promptsUsed,
      promptQuota,
      hasProfile,
    };
    _authCache.set(token, { data: successPayload, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
    return NextResponse.json(successPayload, { headers: noCacheHeaders });
  } catch {
    return NextResponse.json({ isAuthenticated: false }, { status: 401 });
  }
}
