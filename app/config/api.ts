// INTERNAL_API_URL is injected via next.config.ts env so it's guaranteed
// at build time. Falls back to NEXT_PUBLIC_API_HOST, then staging.
const API_HOST =
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_HOST ||
  "https://api.staging.globalnaturewatch.org";

// Diagnostic: log which backend all routes will target (enable with NEXT_PUBLIC_DEBUG_TIMING=true)
if (typeof window === "undefined" && process.env.NEXT_PUBLIC_DEBUG_TIMING) {
  console.log(`[CONFIG] API_HOST resolved to: ${API_HOST} (INTERNAL_API_URL=${process.env.INTERNAL_API_URL ?? "unset"}, NEXT_PUBLIC_API_HOST=${process.env.NEXT_PUBLIC_API_HOST ?? "unset"})`);
}

export const API_CONFIG = {
  API_HOST,
  API_BASE_URL: `${API_HOST}/api`,
  ENDPOINTS: {
    CHAT: `${API_HOST}/api/chat`,
    METADATA: `${API_HOST}/api/metadata`,
    THREADS: `${API_HOST}/api/threads`,
  },
} as const;
