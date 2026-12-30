# Rust Bridge & Core Server Security/Parity Hardening QA Report (2026-12-29)

- **Branch:** `yravg/parity-rust-bridge-hardening` (from `origin/main` @ `1c5c824a1`, PR #246)
- **Scope:** Parity Swarm #32 — Audit `server/bridge/*` (30 JS modules) and `server/chat/*` (9 JS modules) against `engine-rs/crates/solvarium-server`, `solvarium-mcp`, and `solvarium-core`; port/harden missing or divergent bridge & server logic in Rust; verify 100% route parity, security negative checks, and clean `SIGTERM` shutdown with `0` orphans.

## 1. Audit Matrix: `server/bridge/*` (30 Modules) & `server/chat/*` (9 Modules)

### `server/bridge/*`
| Module | Role | Rust Status | Hardening / Porting Action |
|---|---|---|---|
| `oauth.mjs` | OAuth 2.1 MCP Authorization Profile (RFC 9728 / 8414 / 7591 / 7009, PKCE S256, refresh rotation + reuse revocation) | **Ported natively** (`bridge_oauth.rs`) | Previously 0% ported in Rust. Full native Rust port with constant-time hash checks, 64 KB body cap, CSP / `X-Frame-Options: DENY` / `Referrer-Policy: no-referrer`, CSRF Origin check, per-IP rate limits (20 reg/hr, 60 views/min, 10 fails/15min), single-use nonces & auth codes, refresh-token family revocation on replay. |
| `http.mjs` | Streamable HTTP MCP server (`/healthz`, `/metrics`, `/mcp`, OAuth routing, `KeyStore`, access log) | **Hardened & parity-matched** (`bridge.rs`) | Wired `OAuthServer` into `handle_http` (`ConnectInfo<SocketAddr>`, `SOLV_PUBLIC_URL`, `SOLV_TRUST_PROXY`, `SOLV_OAUTH_FILE`, `base_of`/`ip_of`), OAuth Bearer `solvat_` auth + toolset intersection + `resource_metadata` in `WWW-Authenticate`, `KeyStore::get`, `is_safe_tenant_id` path-traversal guard, full access-log parity on all non-404/authenticated responses, `.kill_on_drop(true)` on `NodeWorker`, and graceful `SIGTERM`/`SIGINT` shutdown. |
| `solv.mjs` | CLI entrypoint (`serve`, `mcp`, `key add|list|usage|revoke|plan`, tool dispatch) | **Hardened** (`bin/solvarium-bridge.rs`) | Added `key usage` alias parity matching `solv.mjs`. |
| `core.mjs` | Tool registry, `canon`, `schemaHash`, JSON Schema validator, `BRIDGE_VERSION` (`1.8.0`), workspace & audit log | **Parity verified** (`bridge.rs` + worker) | `canon`, `schema_hash`, `BRIDGE_VERSION = "1.8.0"` match byte-for-byte; tenant workspace key IDs validated by `is_safe_tenant_id`. |
| `stdio.mjs`, `mcp.mjs` | MCP JSON-RPC 2.0 protocol & stdio transport | **Parity verified** (`bridge.rs`, `solvarium-mcp`) | Native Rust stdio framing + `MAX_MESSAGE_BYTES` (8 MiB) & UTF-8 bounds in `solvarium-mcp/src/protocol.rs`. |
| `console.mjs` | Loopback-only browser console (`127.0.0.1:55191`) | Forwarded via `solvarium-bridge` CLI | Preserves loopback-only bind, Host/Origin DNS-rebinding guard, and random `x-solv-token`. |
| `index.mjs`, `tools.mjs`, `catalog.mjs`, `changesApply.mjs`, `client.mjs`, `confirm.mjs`, `connectCli.mjs`, `cpa.mjs`, `dash.mjs`, `extensions.mjs`, `goldens.mjs`, `offshore.mjs`, `p6CrudTools.mjs`, `plan.mjs`, `playbooks.mjs`, `scenarios.mjs`, `schedgen.mjs`, `shellMap.mjs`, `slvAnalysisExport.mjs`, `slvCrudDicts.mjs`, `slvCrudEntities.mjs`, `slvEnvelope.mjs`, `value.mjs` | 156+ `solv.*` tool definitions, schemas, P6/SLV CRUD, playbooks, client SDK | Executed through supervised `NodeWorker` (`bridge.rs`) | `mode: "meta"` added so Rust `OAuthServer` advertises the exact live `bridge.toolsets` list; `kill_on_drop(true)` guarantees `0` orphaned worker processes on `SIGTERM`. |

### `server/mcp.mjs` & `server/chat/*` (9 Modules)
| Module | Rust Counterpart | Finding & Action |
|---|---|---|
| `server/mcp.mjs` (`POST /api/orgs/:org/mcp`) | `routes/mcp.rs` | **Critical bug fixed:** `routes/mcp.rs` still dynamically imported `store.js`, `testKit.js`, and `mcp.js` after TS migration (causing 500 errors). Updated to `store.ts`, `testKit.ts`, `mcp.ts` matching `server/mcp.mjs`, and added `.kill_on_drop(true)` on the spawned Node helper. |
| `server/chat/attach.mjs` | `routes/attach.rs` | Audited & live-tested: lexical + `canonicalize` (realpath) symlink-escape containment inside `SOLV_ATTACH_ROOTS`, 2 MB file cap, 8 MB inflate cap, binary/NUL refusal; matches Node `400 attachment_refused` identically. |
| `server/chat/{catalogue,context,ledger,limits,routes,sandboxPay,topup,upstream}.mjs` | `routes/chat.rs`, `egress.rs`, `outbound.rs` | Audited & verified via `test-server-rs.mjs` (`1518/1518` steps) + live path traversal & SSRF tests (`400` parity). |

## 2. Security Negative Checks Verified

All checks executed on isolated temp directories and ephemeral ports (zero contact with port `33033`, `~/.local/share/solvarium/`, or `/Applications/Solvarium.app`):

| Check | Expected | Rust | Node | Result |
|---|---|---|---|---|
| `GET /no-such-route` (bridge) | `404` | `404` | `404` | PASS |
| `GET /mcp` (non-POST) | `405` + `Allow: POST` | `405` | `405` | PASS |
| `POST /mcp` disallowed `Origin: https://evil.example` | `403` | `403` | `403` | PASS |
| `GET /metrics` missing / wrong Bearer token | `401` | `401` | `401` | PASS |
| `POST /mcp` missing Bearer token | `401` + `resource_metadata=` | `401` | `401` | PASS |
| `POST /mcp` malformed JSON | `400` (`-32700`) | `400` | `400` | PASS |
| `POST /mcp` oversized body (`> SOLV_HTTP_MAX_BODY`) | `413` (`-32600`) | `413` | `413` | PASS |
| `POST /mcp` per-key rate limit exceeded | `429` + `Retry-After: 60` | `429` | — | PASS |
| `POST /register` non-HTTPS non-loopback `redirect_uri` | `400 invalid_redirect_uri` | `400` | `400` | PASS |
| `POST /register` non-public `token_endpoint_auth_method` | `400 invalid_client_metadata` | `400` | `400` | PASS |
| `GET /authorize` missing PKCE S256 | `400` + `X-Frame-Options: DENY` | `400` | `400` | PASS |
| `POST /authorize` cross-site `Origin: https://evil.example` | `403` | `403` | `403` | PASS |
| `POST /authorize` wrong/revoked `solv_` key | `401` + fresh nonce | `401` | `401` | PASS |
| `POST /token` refresh-token reuse replay (OAuth 2.1) | `400 invalid_grant` + family revoked (`401` on rotated access token) | `400` / `401` | `400` / `401` | PASS |
| `POST /api/orgs/:org/mcp` unauthenticated / wrong org | `401` / `404` | `401` / `404` | `401` / `404` | PASS |
| `POST /api/ai/shell/turn` path traversal `../secret.txt` | `400 attachment_refused` | `400` | `400` | PASS |
| `POST /api/ai/setup/test` SSRF cloud metadata `169.254.169.254` | `400` | `400` | `400` | PASS |
| Clean `SIGTERM` shutdown (`solvarium-bridge`, `solvarium-server`, `node-server`) | Exit cleanly, `0` surviving child PIDs | `0` orphans | `0` orphans | PASS |

## 3. Verification Gate Results

1. **Rust Clippy (workspace, release, all targets, `-D warnings`):**
   - `cargo clippy --release --all-targets --manifest-path engine-rs/Cargo.toml -- -D warnings` -> **PASS (0 warnings)**
2. **Rust Formatting:**
   - `cargo fmt --manifest-path engine-rs/Cargo.toml -p solvarium-server --check` -> **PASS**
3. **Rust Full Workspace Tests (release):**
   - `cargo test --release --manifest-path engine-rs/Cargo.toml` -> **PASS (0 failures across all crates, including `bridge`, `bridge_oauth`, `solvarium-mcp`, `solvarium-core`, and `shared_cases`)**
4. **Isolated Bridge & Core Security/Parity Gate:**
   - `node app/scripts/test-parity-rust-bridge.mjs` -> **PASS (68/68 checks, 0 failed)**
5. **Full Rust vs Node Core Server Parity Gate:**
   - `node app/scripts/test-server-rs.mjs` -> **PASS (`1518/1518` steps compared, `0` GAP, `0` failed, `0` of `233` routes unported — 100.0% route parity)**
