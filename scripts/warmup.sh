#!/usr/bin/env bash
# warmup.sh — pre-compiles Next.js route handlers by firing dummy requests.
#
# In next dev, every route is compiled on first request (JIT). This script hits
# all API routes at startup so the 6-7s compilation cost is paid once, before
# any real user request. Safe to run in the background after `next dev` starts.
#
# Usage: ./scripts/warmup.sh [--port 3000] [--wait 15]

PORT="${PORT:-3000}"
WAIT_SECS="${WAIT_SECS:-15}"   # seconds to wait for server to be ready
BASE="http://localhost:${PORT}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; BASE="http://localhost:${PORT}"; shift 2 ;;
    --wait) WAIT_SECS="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

log() { echo "$(date '+%H:%M:%S') [warmup] $*"; }

# Wait for the dev server to be ready
log "Waiting up to ${WAIT_SECS}s for Next.js on ${BASE}..."
for i in $(seq 1 "${WAIT_SECS}"); do
  if curl -s -o /dev/null --max-time 2 "${BASE}/api/proxy/metadata" 2>/dev/null; then
    break
  fi
  sleep 1
done

log "Warming up route handlers (this takes ~7s per route in dev mode)..."
T0=$(date +%s%3N)

# Fire all routes concurrently; errors/401s are expected and fine — we just
# need the compilation to happen.
curl -s -o /dev/null "${BASE}/api/proxy/metadata" &
curl -s -o /dev/null "${BASE}/api/auth/me" &
curl -s -o /dev/null "${BASE}/api/threads" &
curl -s -o /dev/null "${BASE}/favicon.ico" &

wait  # wait for all background curls

T1=$(date +%s%3N)
log "Warmup complete in $(( T1 - T0 ))ms — routes are now compiled and fast."
