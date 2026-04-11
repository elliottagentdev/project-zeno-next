// INTERNAL_API_URL allows server-side route handlers to reach the Python backend
// via a direct internal address rather than the public-facing API host. This
// avoids an unnecessary round-trip through the CDN/proxy on server renders.
//
// Resolution order (server-side only):
//   1. INTERNAL_API_URL — set explicitly for direct backend access (e.g. http://localhost:8000)
//   2. NEXT_PUBLIC_API_HOST — the public-facing backend host
//   3. staging fallback
//
// Client-side code always uses NEXT_PUBLIC_API_HOST (INTERNAL_API_URL is never
// exposed to the browser).
const API_HOST =
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_HOST ||
  "https://api.staging.globalnaturewatch.org";

export const API_CONFIG = {
  API_HOST,
  API_BASE_URL: `${API_HOST}/api`,
  ENDPOINTS: {
    CHAT: `${API_HOST}/api/chat`,
    METADATA: `${API_HOST}/api/metadata`,
    THREADS: `${API_HOST}/api/threads`,
  },
} as const;
