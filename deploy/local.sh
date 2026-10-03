#!/usr/bin/env bash
# Run SchedMate on this machine with one command (Linux, macOS, Windows Git Bash / WSL):
#
#   deploy/local.sh            build and run, then open http://localhost:33033
#   deploy/local.sh stop       stop the Docker copy
#   deploy/local.sh --no-docker   force the Node route (npm ci, build, vite preview)
#   PORT=34000 deploy/local.sh    another port
#
# With Docker it is the same image and the same compose file the VPS uses, bound to 127.0.0.1 with no password
# (it is your own machine). Without Docker it builds the app and serves it with `vite preview`. Either way the
# footer shows the commit you are looking at. For development with hot reload use `cd app && npm run dev` (also
# port 33033). Provider keys live in the docker volume schedmate-local_data (Docker) or app/model-setup.local.json
# (Node route); neither is ever committed.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PORT=${PORT:-33033}
mode=auto
case "${1:-}" in
  stop) mode=stop ;;
  --no-docker) mode=node ;;
  "") ;;
  *) echo "usage: $0 [stop|--no-docker]" >&2; exit 2 ;;
esac

have_docker() { command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; }

compose_local() {
  export HTTP_PORT="$PORT"
  COMMIT=$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo dev)
  export COMMIT BUILD_DATE; BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  # local.env (not a stray deploy/.env from a VPS) holds the settings: 127.0.0.1, no password
  docker compose --env-file "$ROOT/deploy/local.env" -f "$ROOT/deploy/docker-compose.yml" "$@"
}

if [ "$mode" = stop ]; then
  have_docker || { echo "docker is not running; nothing to stop (for the Node route press Ctrl+C in its window)"; exit 0; }
  compose_local down
  exit 0
fi

if [ "$mode" = auto ]; then have_docker && mode=docker || mode=node; fi

if [ "$mode" = docker ]; then
  echo "SchedMate with Docker on http://localhost:$PORT  (Ctrl+C stops it; deploy/local.sh stop removes the containers)"
  compose_local up --build
else
  command -v node >/dev/null 2>&1 || { echo "Neither Docker nor Node.js is available. Install Node.js 22 or newer (https://nodejs.org), or open airl-engine-singlefile.html." >&2; exit 1; }
  cd "$ROOT/app"
  [ -d node_modules ] || npm ci
  npm run build
  echo "SchedMate without Docker on http://localhost:$PORT  (Ctrl+C stops it)"
  exec npm run preview -- --port "$PORT" --strictPort
fi
