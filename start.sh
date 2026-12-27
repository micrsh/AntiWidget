#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="prod"
FORCE_BUILD="false"

for arg in "$@"; do
  case "$arg" in
    --dev) MODE="dev" ;;
    --build) FORCE_BUILD="true" ;;
    -h|--help)
      echo "Usage: ./start.sh [--dev] [--build]"
      echo "  (default)  Build frontend if missing and run unified server on PORT"
      echo "  --build    Force rebuild frontend/dist before starting"
      echo "  --dev      Run backend and Vite dev server concurrently"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required (>= 22.5)." >&2
  exit 1
fi

NODE_VER="$(node -p 'process.versions.node')"
NODE_MAJOR="$(echo "$NODE_VER" | cut -d. -f1)"
NODE_MINOR="$(echo "$NODE_VER" | cut -d. -f2)"
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 5 ]; }; then
  echo "Error: Node.js >= 22.5 is required for built-in node:sqlite (found v$NODE_VER)." >&2
  exit 1
fi

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "[start.sh] Created .env from .env.example"
fi

if [ ! -d backend/node_modules ]; then
  echo "[start.sh] Installing backend dependencies..."
  npm --prefix backend install
fi

if [ ! -d frontend/node_modules ]; then
  echo "[start.sh] Installing frontend dependencies..."
  npm --prefix frontend install
fi

if [ "$MODE" = "prod" ] && { [ "$FORCE_BUILD" = "true" ] || [ ! -f frontend/dist/index.html ]; }; then
  echo "[start.sh] Building frontend..."
  npm --prefix frontend run build
fi

PORT_VAL="3456"
if [ -f .env ]; then
  ENV_PORT="$(grep -E '^PORT=' .env | tail -n1 | cut -d= -f2- | tr -d '[:space:]' || true)"
  if [ -n "$ENV_PORT" ]; then
    PORT_VAL="$ENV_PORT"
  fi
fi

print_urls() {
  echo ""
  echo "=========================================="
  echo "  AntiWidget Dashboard"
  echo "  Local:     http://127.0.0.1:${PORT_VAL}"
  if command -v hostname >/dev/null 2>&1; then
    for ip in $(hostname -I 2>/dev/null || true); do
      if [[ "$ip" =~ ^100\. ]]; then
        echo "  Tailscale: http://${ip}:${PORT_VAL}"
      elif [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && [[ "$ip" != 127.* ]]; then
        echo "  LAN:       http://${ip}:${PORT_VAL}"
      fi
    done
  fi
  echo "=========================================="
  echo ""
}

if [ "$MODE" = "dev" ]; then
  echo "[start.sh] Starting backend + Vite dev server..."
  echo "  API: http://127.0.0.1:${PORT_VAL}/api/usage/current"
  echo "  UI:  http://127.0.0.1:5173"
  npm --prefix backend run dev &
  BACK_PID=$!
  npm --prefix frontend run dev &
  FRONT_PID=$!
  cleanup() {
    kill "$BACK_PID" "$FRONT_PID" 2>/dev/null || true
    wait "$BACK_PID" "$FRONT_PID" 2>/dev/null || true
  }
  trap cleanup INT TERM EXIT
  wait
else
  print_urls
  exec node --no-warnings=ExperimentalWarning backend/src/index.js
fi
