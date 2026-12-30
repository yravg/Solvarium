# Parity Swarm #30: Rust `solvarium-p6-cpm`, `solvarium-server` & `solvarium-mcp` Scale, Concurrency & Fault-Tolerance QA Report

- **Date:** 2026-12-29
- **Branch:** `yravg/parity-rust-scale-concurrency`
- **Harness:** `node app/scripts/test-parity-scale-concurrency.mjs` (isolated temp dirs, ephemeral port, zero npm dependencies)

---

## 1. Root-Cause Fixes Applied

### `solvarium-p6-cpm`
1. **Eliminated $O(N \cdot E)$ quadratic blowup in Free Float computation (`src/cpm.rs`):**
   - Previously, the activity Free Float loop scanned all `links` for every activity `i` (`25,000 × 41,399 = 1.03B` iterations).
   - Replaced with a single $O(E)$ pre-pass (`min_link_ff[l.from]`) and $O(1)$ per-activity lookup.
2. **Eliminated $O(K_{\text{LOE}} \cdot E)$ quadratic blowup in LOE/WBS date passes (`src/cpm.rs`):**
   - Pre-indexed incident links for LOE tasks (`loe_in`, `loe_out_links`, `loe_adj`) and skipped the pass completely when no LOE/WBS tasks exist.
3. **Hardened `i64::MIN` and extreme-date arithmetic (`src/cpm.rs`, `src/calendar.rs`):**
   - Guarded completed tasks whose predecessors are all skipped so `cur_es == i64::MIN` falls back to `act_start.unwrap_or(dd)` before calendar snapping.
   - Switched `PatternCal` day/unit math and `WorkCalendar::add` to saturating arithmetic to eliminate integer overflow panics on extreme timestamps or lags.
4. **Added 10k & 25k integration stress suite (`tests/scale_stress.rs`):**
   - Covers multi-calendar (5d/8h with holiday exceptions, 6d/10h, 7d overnight shift, 24h), FS/SS/FF/SF + positive/negative lags, hard/soft constraints (`StartOnOrAfter`, `FinishOnOrBefore`, `MandatoryStart`, `MandatoryFinish`, `AsLateAsPossible`), Retained Logic vs Progress Override OOS, LOE/WBS summaries, 10k deep chain (0 stack overflows), 10k embedded cycle detection, and deterministic output checks.

### `solvarium-server`
1. **Clean `SIGTERM` / `SIGINT` graceful shutdown (`Cargo.toml`, `src/main.rs`, `src/collab.rs`):**
   - Enabled `tokio`'s `signal` feature, added `collab::close_all_streams()` to drop open SSE senders immediately on shutdown, and wired `.with_graceful_shutdown(shutdown_signal())` into both `serve_api` and `serve_static_mode`.
   - Verified `SIGTERM` with 3 open SSE streams exits cleanly with code `0` in `~10 ms` and `0` orphan processes.
2. **SQLite concurrency pragma ordering (`src/db.rs`):**
   - Moved `PRAGMA busy_timeout = 15000;` ahead of `PRAGMA journal_mode = WAL;` and added `PRAGMA synchronous = NORMAL;` to prevent `SQLITE_BUSY` on concurrent opens and heavy parallel write bursts.
3. **Fixed broken TS-migrated import in `POST /api/orgs/:org/engine/run` (`src/routes/engine.rs`):**
   - Updated `app/src/projects/store.js` → `app/src/projects/store.ts` to match `server/engine.mjs` after Phase 34 TypeScript migration.

### `solvarium-mcp`
1. **Bounded framing & OOM prevention (`src/protocol.rs`, `src/lib.rs`):**
   - Enforced `MAX_MESSAGE_BYTES = 8 MiB` on both line-delimited and `Content-Length` frames (`read_message_checked` + `ReadOutcome::{Message, Oversized, InvalidUtf8}`).
   - Oversized `Content-Length` headers (e.g., `Content-Length: 999999999`) are rejected immediately with JSON-RPC `-32600` (`ERR_INVALID_REQUEST`) without allocating memory.
   - Oversized line-delimited frames (`> 8 MiB`) are drained safely to `\n` and answered with `-32600` while keeping the stdio server alive for subsequent requests.
   - Invalid UTF-8 frames return `-32700` (`ERR_PARSE`) without terminating the server; valid JSON non-objects (`[]`, primitives, missing fields) return `-32600` (`ERR_INVALID_REQUEST`).

---

## 2. Measured Scale, Concurrency & Fault-Tolerance Results

### Part 1: `solvarium-p6-cpm` (Release Mode)
| Benchmark | Activities | Links | Measured Time | Checks |
| --- | ---: | ---: | ---: | --- |
| Full minute-level `solve_p6_cpm` (Retained Logic) | 10,000 | 16,528 | **12.88 ms** | 0 panics, deterministic |
| Full minute-level `solve_p6_cpm` (Progress Override) | 10,000 | 16,528 | **10.78 ms** | 0 panics, deterministic |
| Full minute-level `solve_p6_cpm` (Retained Logic) | 25,000 | 41,399 | **26.74 ms** | 0 panics, deterministic |
| Full minute-level `solve_p6_cpm` (Progress Override) | 25,000 | 41,399 | **26.56 ms** | 0 panics, deterministic |
| Deep sequential chain (FS) | 10,000 | 9,999 | **9.58 ms** | 0 stack overflows, 100% critical |
| Embedded 6-node cycle in 10k graph | 10,000 | 10,000 | `< 5 ms` | `ok=false`, exact 6 loop members |
| `ScaleArena` fast CSR CPM | 10,000 | 16,397 | **1.89 ms** | deterministic FNV-1a checksum |
| `ScaleArena` fast CSR CPM | 25,000 | 41,059 | **6.34 ms** | deterministic FNV-1a checksum |

### Part 2: Compiled `solvarium-server` Concurrency & Persistence
| Check | Result |
| --- | --- |
| Total concurrent HTTP requests | **143** |
| Unexpected HTTP `500` responses | **0** |
| `SQLITE_BUSY` / lock contention errors | **0** |
| Auth / RBAC leaks (Viewer writes, cross-org Stranger reads/SSE/export) | **0** |
| Multi-user parallel Project CRUD (20 create/read/RBAC + 10 delete) | **16.6 ms** |
| Live SSE collab streams (3 concurrent streams, 12 parallel comments) | **260.7 ms** (`[12, 12, 12]` live events delivered) |
| Guest review links (8 concurrent create + guest reads + viewer 403 + revoke 404) | **28.2 ms** |
| 5,000-activity `.slv` & `.xer` persist + 6 parallel reads + 4 parallel ZIP exports | **251.1 ms** (valid `PK` ZIPs, exact 5,000 activities) |
| `SIGTERM` shutdown with 3 open SSE streams | **10.2 ms**, exit code **0**, **0** orphan processes |

### Part 3: Compiled `solvarium-mcp` Stress & Fault-Tolerance
| Check | Result |
| --- | --- |
| Schedule size | **1,000 activities** |
| Pipelined JSON-RPC calls (60 rapid calls: `initialize`, `tools/list`, `resources/read`, `get_critical_path`, `get_schedule_health`, `run_f9_schedule`, `get_activity`, `list_activities`, `ping`) | **32.5 ms** (`~0.54 ms/call`) |
| Read-only safety switch enforcement (`propose_schedule_edit`, `apply_schedule_edit`) | **2/2 blocked** (`-32001`), schedule file unmodified |
| Resilience checks (invalid JSON, non-object JSON, unknown method, unknown tool, `>8 MiB` line, `Content-Length: 999999999`, post-fault `ping`) | **7/7 passed**, **0** crashes/panics, clean exit code **0** |

---

## 3. Verification Gates

- `cd engine-rs && cargo test --release` — **PASS** (full workspace)
- `cd engine-rs && cargo clippy --release --all-targets -- -D warnings` — **PASS**
- `node app/scripts/test-parity-scale-concurrency.mjs` — **PASS** (`0.99s`)
- `git diff --name-only origin/main...HEAD` — **0** frozen/sibling files touched, **0** edits to `app/src/*`.
