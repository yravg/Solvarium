#!/usr/bin/env bash
# Solvarium local browser-launcher controller for macOS and Linux.
# Zero Docker, zero Node.js, zero Rust required.
set -euo pipefail

resolve_dir() {
  local src="$1"
  while [ -L "$src" ]; do
    local dir
    dir="$(cd -P "$(dirname "$src")" && pwd)"
    src="$(readlink "$src")"
    [[ "$src" != /* ]] && src="$dir/$src"
  done
  cd -P "$(dirname "$src")" && pwd
}

SCRIPT_DIR="$(resolve_dir "${BASH_SOURCE[0]}")"

if [ -x "$SCRIPT_DIR/bin/solvarium-server" ] && [ -d "$SCRIPT_DIR/dist" ]; then
  BUNDLE_DIR="$SCRIPT_DIR"
  SERVER_BIN="$SCRIPT_DIR/bin/solvarium-server"
  DIST_DIR="$SCRIPT_DIR/dist"
elif [ -x "$SCRIPT_DIR/solvarium-server" ] && [ -d "$SCRIPT_DIR/dist" ]; then
  BUNDLE_DIR="$SCRIPT_DIR"
  SERVER_BIN="$SCRIPT_DIR/solvarium-server"
  DIST_DIR="$SCRIPT_DIR/dist"
else
  echo "solvarium: cannot locate bundled solvarium-server and dist/ next to $SCRIPT_DIR" >&2
  exit 1
fi

APP_VERSION="1.5.0"
if [ -f "$BUNDLE_DIR/VERSION" ]; then
  APP_VERSION="$(tr -d '[:space:]' < "$BUNDLE_DIR/VERSION")"
fi

if [ -n "${SOLVARIUM_HOME:-}" ]; then
  APP_DATA_ROOT="$SOLVARIUM_HOME"
elif [ "$(uname -s)" = "Darwin" ]; then
  APP_DATA_ROOT="$HOME/Library/Application Support/Solvarium"
else
  APP_DATA_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/solvarium"
fi

DATA_DIR="$APP_DATA_ROOT/data"
RUNTIME_DIR="$APP_DATA_ROOT/runtime"
PID_FILE="$RUNTIME_DIR/server.pid"
PORT_FILE="$RUNTIME_DIR/server.port"
LOG_FILE="$RUNTIME_DIR/server.log"

mkdir -p "$DATA_DIR" "$RUNTIME_DIR"

healthz_ok() {
  local port="$1"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "http://127.0.0.1:${port}/healthz" >/dev/null 2>&1
  else
    PORT="$port" "$SERVER_BIN" --healthcheck >/dev/null 2>&1
  fi
}

port_is_free() {
  local port="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 -c "import socket,sys; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(('127.0.0.1', int(sys.argv[1]))); s.close()" "$port" 2>/dev/null
    return $?
  fi
  if command -v nc >/dev/null 2>&1; then
    ! nc -z 127.0.0.1 "$port" >/dev/null 2>&1
    return $?
  fi
  ! healthz_ok "$port"
}

find_available_port() {
  if [ -n "${SOLVARIUM_PORT:-}" ]; then
    if port_is_free "$SOLVARIUM_PORT"; then
      echo "$SOLVARIUM_PORT"
      return 0
    fi
    echo "solvarium: requested SOLVARIUM_PORT=$SOLVARIUM_PORT is already in use" >&2
    return 1
  fi
  local p=33033
  while [ "$p" -lt 33133 ]; do
    if port_is_free "$p"; then
      echo "$p"
      return 0
    fi
    p=$((p + 1))
  done
  echo "solvarium: no free port in 33033..33132" >&2
  return 1
}

running_port() {
  if [ ! -f "$PID_FILE" ] || [ ! -f "$PORT_FILE" ]; then
    return 1
  fi
  local pid port
  pid="$(tr -d '[:space:]' < "$PID_FILE")"
  port="$(tr -d '[:space:]' < "$PORT_FILE")"
  if [ -z "$pid" ] || [ -z "$port" ]; then
    return 1
  fi
  if kill -0 "$pid" 2>/dev/null && healthz_ok "$port"; then
    echo "$port"
    return 0
  fi
  return 1
}

open_browser() {
  local url="http://127.0.0.1:$1/"
  if [ "${SOLVARIUM_NO_OPEN:-0}" = "1" ]; then
    return 0
  fi
  if [ "$(uname -s)" = "Darwin" ]; then
    open "$url" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    nohup xdg-open "$url" >/dev/null 2>&1 &
  fi
}

cmd="${1:-start}"
shift || true

case "$cmd" in
  start)
    if port="$(running_port)"; then
      pid="$(tr -d '[:space:]' < "$PID_FILE")"
      echo "Solvarium is already running at http://127.0.0.1:${port}/ (PID ${pid})"
      open_browser "$port"
      exit 0
    fi

    port="$(find_available_port)"
    HOST="127.0.0.1" \
    PORT="$port" \
    SCHEDMATE_DATA_DIR="$DATA_DIR" \
    SOLVARIUM_APP_VERSION="$APP_VERSION" \
    nohup "$SERVER_BIN" --dist "$DIST_DIR" >"$LOG_FILE" 2>&1 </dev/null &
    pid=$!

    printf '%s' "$pid" > "$PID_FILE"
    printf '%s' "$port" > "$PORT_FILE"

    ready=0
    i=0
    while [ "$i" -lt 80 ]; do
      if ! kill -0 "$pid" 2>/dev/null; then
        echo "solvarium: server exited early; see $LOG_FILE" >&2
        cat "$LOG_FILE" >&2 || true
        rm -f "$PID_FILE" "$PORT_FILE"
        exit 1
      fi
      if healthz_ok "$port"; then
        ready=1
        break
      fi
      sleep 0.25
      i=$((i + 1))
    done

    if [ "$ready" -ne 1 ]; then
      kill "$pid" 2>/dev/null || true
      rm -f "$PID_FILE" "$PORT_FILE"
      echo "solvarium: timed out waiting for http://127.0.0.1:${port}/healthz" >&2
      exit 1
    fi

    echo "Solvarium started at http://127.0.0.1:${port}/ (PID ${pid})"
    open_browser "$port"
    ;;

  stop)
    if [ -f "$PID_FILE" ]; then
      pid="$(tr -d '[:space:]' < "$PID_FILE")"
      if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
        kill "$pid" 2>/dev/null || true
        i=0
        while [ "$i" -lt 20 ] && kill -0 "$pid" 2>/dev/null; do
          sleep 0.1
          i=$((i + 1))
        done
        if kill -0 "$pid" 2>/dev/null; then
          kill -9 "$pid" 2>/dev/null || true
        fi
        echo "Solvarium stopped."
      else
        echo "Solvarium is not running."
      fi
      rm -f "$PID_FILE" "$PORT_FILE"
    else
      echo "Solvarium is not running."
    fi
    ;;

  status)
    if port="$(running_port)"; then
      pid="$(tr -d '[:space:]' < "$PID_FILE")"
      echo "running http://127.0.0.1:${port}/ (PID ${pid})"
      exit 0
    fi
    echo "stopped"
    exit 1
    ;;

  url)
    if port="$(running_port)"; then
      echo "http://127.0.0.1:${port}/"
      exit 0
    fi
    exit 1
    ;;

  open)
    if port="$(running_port)"; then
      open_browser "$port"
    else
      exec "$0" start
    fi
    ;;

  update)
    "$0" stop || true
    curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
    ;;

  uninstall)
    "$0" stop || true
    rm -f "$HOME/.local/bin/solvarium" "$HOME/.local/bin/solvarium-mcp"
    if [ -d "$HOME/.local/share/solvarium/app" ]; then
      rm -rf "$HOME/.local/share/solvarium/app"
    fi
    rm -rf "$RUNTIME_DIR"
    if [ "${1:-}" = "--purge" ]; then
      rm -rf "$DATA_DIR"
      echo "Solvarium uninstalled and local data removed."
    else
      echo "Solvarium uninstalled. Local project data kept in: $DATA_DIR (pass --purge to delete)."
    fi
    ;;

  *)
    echo "Usage: solvarium {start|stop|status|open|url|update|uninstall}" >&2
    exit 2
    ;;
esac
