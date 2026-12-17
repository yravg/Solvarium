#!/usr/bin/env python3
"""Solvarium Solver Plugin (solvarium.solver.v1) — Persistent Loopback HTTP Microservice.

Run locally with:
    python3 plugins/solver-sdk/examples/python-http/server.py --port 8765

Binds strictly to 127.0.0.1 (loopback) and uses only the Python 3 standard library.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Reuse the clean pure-stdlib SSGS solver from the sibling example.
_SSGS_DIR = Path(__file__).resolve().parent.parent / "python-ssgs"
if str(_SSGS_DIR) not in sys.path:
    sys.path.insert(0, str(_SSGS_DIR))

from solver import solve_ssgs  # noqa: E402

MAX_BODY_BYTES = 16 * 1024 * 1024


class SolverHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A003
        # Keep stdout/stderr quiet unless SOLVARIUM_HTTP_SOLVER_LOG=1
        if os.environ.get("SOLVARIUM_HTTP_SOLVER_LOG") == "1":
            super().log_message(format, *args)

    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "protocol": "solvarium.solver.v1",
                    "solverId": "python-http",
                },
            )
            return
        self._send_json(404, {"error": "Not found."})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/solve":
            self._send_json(404, {"error": "Not found."})
            return
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0 or length > MAX_BODY_BYTES:
            self._send_json(400, {"error": "Invalid request body length."})
            return
        raw = self.rfile.read(length)
        try:
            req = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            self._send_json(400, {"error": f"Invalid JSON: {exc}"})
            return
        if req.get("protocol") != "solvarium.solver.v1":
            self._send_json(400, {"error": "Unsupported protocol version."})
            return
        try:
            result = solve_ssgs(req)
            result["solver"] = {
                "id": "python-http",
                "name": "Python HTTP Solver Microservice",
                "version": "1.0.0",
                "language": "python",
                "transport": "http",
            }
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(
                200,
                {
                    "protocol": "solvarium.solver.v1",
                    "requestId": str(req.get("requestId", "req-0")),
                    "status": "infeasible",
                    "schedule": [],
                    "error": str(exc),
                },
            )


def main() -> int:
    parser = argparse.ArgumentParser(description="Solvarium HTTP Solver Microservice")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), SolverHandler)
    actual_port = server.server_address[1]
    print(f"SOLVER_HTTP_READY http://{args.host}:{actual_port}/solve", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
