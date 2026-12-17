# Solvarium Solver Plugin Protocol (`solvarium.solver.v1`)

Solvarium supports a versioned, language-agnostic **Solver/Model Plugin Protocol** (`solvarium.solver.v1`) so scheduling researchers and planners can plug in external solvers written in **Python** (stdlib, OR-Tools, SciPy, PuLP, PyTorch), **R**, **Julia**, **MATLAB**, **C++**, **Go**, **Rust**, or **in-browser JavaScript/WASM**, have every candidate schedule checked by **Solvarium's deterministic Rust verifier**, and benchmark them head-to-head against Solvarium's Rust baseline in **F212 (Engine Benchmark)**.

## 1. JSON Schemas

All protocol payloads are formally specified under `plugins/solver-sdk/schema/`:

- `plugin-manifest.v1.schema.json` — Trusted disk manifest describing a plugin's ID, metadata, transport, entrypoint, capabilities, and resource limits.
- `solver-request.v1.schema.json` — Input schedule problem (activities, durations, `FS`/`SS`/`FF`/`SF` precedence relations with lags, renewable resource capacities, `seed`, `objective`, `timeLimitMs`, `options`).
- `solver-response.v1.schema.json` — Candidate schedule (`[{ id, start, finish }]`), `status`, `solverDurationMs`, `metrics`, and optional `warnings`/`error`.

## 2. Three Transports

| Transport | Execution Location | Best For | Latency Profile |
| :--- | :--- | :--- | :--- |
| **`stdio`** | Server spawns manifest-registered executable/interpreter (`python3 solver.py`), writes request JSON to `stdin`, reads response JSON from `stdout`. | One-shot Python, R, Julia, C++, Go, Rust CLI solvers. | Process startup + solve time. |
| **`http`** | Server sends `POST` with request JSON to a manifest-registered loopback HTTP endpoint (`http://127.0.0.1:<port>/solve`). | Persistent Python/PyTorch/OR-Tools services with warm models. | Sub-millisecond loopback IPC + solve time. |
| **`browser`** | Runs directly inside the browser workspace (`solverPluginClient.js`) as ESM JavaScript or WebAssembly. | Zero-install `/demo` plugins, custom priority rules, WASM solvers. | Zero network round-trip. |

## 3. Server API Endpoints

Implemented identically in Rust (`solvarium-server`) and Node (`deploy/serve.mjs`):

- `GET /api/plugins/solver/list`
  Returns `{ protocol: "solvarium.solver.v1", serverPluginsEnabled: boolean, plugins: [...] }` listing safe public metadata for every manifest loaded from trusted disk directories.
- `POST /api/plugins/solver/run`
  Accepts `{ pluginId, request?, project?, seed?, objective?, options?, timeLimitMs?, compareBaseline?, verifyOnlySchedule? }`.
  Executes the registered plugin (or verifies `verifyOnlySchedule` directly), runs **Solvarium's deterministic Rust verifier**, optionally runs Solvarium's built-in Rust SSGS baseline for head-to-head comparison, and returns:
  - `protocol`: `"solvarium.solver.v1"`
  - `plugin`: `{ id, name, version, language, transport }`
  - `status`: `"ok" | "infeasible" | "timeout" | "error"`
  - `feasible`: `boolean` (authoritative Rust verifier result)
  - `violations`: structured array of `{ kind, activityId?, predecessorId?, resourceId?, time?, message }`
  - `kpis`: `{ makespan, activityCount, criticalCount, peakUtilizationPct, avgUtilizationPct }`
  - `solverDurationMs`: solver-reported compute time
  - `totalRoundTripMs`: end-to-end host measurement
  - `schedule`: `[{ id, start, finish }]`
  - `baseline`: optional Rust baseline `{ solverId, feasible, makespan, durationMs, kpis }`

## 4. Deterministic Rust Verifier Rules

Every candidate schedule returned by an external plugin is checked independently by Solvarium's Rust verifier:

1. **Completeness**: Every activity in `project.activities` must appear exactly once (no missing, duplicate, or unknown activity IDs).
2. **Valid Dates & Durations**: `start` and `finish` must be finite, `start >= 0`, `finish >= start`, and `|finish - start - duration| <= 1e-6`.
3. **Precedence Feasibility**: All `FS`, `SS`, `FF`, and `SF` links with lags must hold within `1e-6`:
   - `FS`: `succ.start >= pred.finish + lag`
   - `SS`: `succ.start >= pred.start + lag`
   - `FF`: `succ.finish >= pred.finish + lag`
   - `SF`: `succ.finish >= pred.start + lag`
4. **Renewable Resource Capacity Bounds**: Using an exact event-point sweep over all `[start, finish)` intervals, total demand for each resource `r` at every event time must satisfy `demand(r, t) <= capacity(r) + 1e-6`.

A schedule is marked `feasible: true` **only** when `violations.length === 0`.

## 5. Determinism & Seed Rules

- Requests include an integer `seed` (default `42`).
- Deterministic plugins MUST produce identical schedules for identical `(project, seed, objective, options)` inputs.
- Priority-rule tie-breaking should use a deterministic PRNG seeded from `request.seed` followed by lexical `activity.id` ordering.

## 6. Security Model (Mandatory Invariants)

1. **Authentication Gate**: Under `AUTH_MODE=accounts` (or `SCHEDMATE_FRONT_AUTH=accounts`), unauthenticated `GET`/`POST` requests to `/api/plugins/solver/*` return **HTTP `401`**.
2. **Explicit Opt-In Boundary**: Server-side external plugin execution (`stdio` / `http`) is disabled by default on hosted/multi-tenant deployments (`AUTH_MODE=accounts` or `NODE_ENV=production`) and returns **HTTP `403`** unless `SOLVARIUM_ALLOW_SOLVER_PLUGINS=1` is explicitly set. Setting `SOLVARIUM_ALLOW_SOLVER_PLUGINS=0` disables execution everywhere. Local desktop loopback mode enables registered local plugins unless explicitly disabled.
3. **Manifest-Only Allowlist (No Command Injection)**: The server ONLY executes plugins discovered from trusted disk directories (`plugins/solver-sdk/examples/` and optional `SOLVARIUM_SOLVER_PLUGIN_DIR`). Request bodies containing inline execution overrides (`command`, `args`, `executable`, `script`, `scriptPath`, `url`, `endpoint`, `entrypoint`, `cwd`, `shell`) are unconditionally rejected with **HTTP `400`**.
4. **SSRF Guard**: `http` transport URLs must use `http`/`https` and point to loopback (`127.0.0.1`, `::1`, `localhost`) whose resolved IP addresses are all loopback. Private network, cloud metadata (`169.254.169.254`), and remote hosts are rejected with **HTTP `403`** unless `SOLVARIUM_SOLVER_ALLOW_REMOTE_HTTP=1` is explicitly configured.
5. **Resource Limits**: Every run enforces a strict timeout (`SOLVARIUM_SOLVER_TIMEOUT_MS`, default `15000` ms, with clean process termination and **HTTP `504`** on expiry) and an output size cap (`SOLVARIUM_SOLVER_MAX_BYTES`, default `16 MB`).
