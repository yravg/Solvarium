# Solver Plugins & Python Benchmarks (`solvarium.solver.v1`)

Solvarium lets you plug in your own scheduling solvers or optimization models — written in **Python** (stdlib, OR-Tools, SciPy, PuLP, PyTorch), **R**, **Julia**, **MATLAB**, **C++**, **Go**, **Rust**, or **in-browser JavaScript/WASM** — and benchmark them head-to-head against Solvarium's Rust baseline in **F212 (Engine Benchmark)**.

Every external schedule is automatically checked by **Solvarium's deterministic Rust verifier** for precedence feasibility, activity duration consistency, and renewable resource capacity limits.

## 1. Try the Built-in Reference Plugins

Three clean-room reference plugins ship in `plugins/solver-sdk/examples/` with zero extra dependencies:

1. **Browser JS (`browser-js-ssgs`)** — `plugins/solver-sdk/examples/browser-js/priority-rule-plugin.mjs`
   Runs zero-install directly inside the browser `/demo` or workspace.
2. **Python 3 `stdio` (`python-ssgs`)** — `plugins/solver-sdk/examples/python-ssgs/solver.py`
   Pure Python 3 stdlib Serial Schedule Generation Scheme (SSGS) with deterministic seeded tie-breaking and optional extension hooks for OR-Tools, SciPy, PuLP, and PyTorch.
3. **Python 3 `http` (`python-http`)** — `plugins/solver-sdk/examples/python-http/server.py`
   Lightweight persistent loopback HTTP microservice (`127.0.0.1:8765`) for warm solvers and ML policies.

### Quick Local Test (Python `stdio`)

```bash
python3 plugins/solver-sdk/examples/python-ssgs/solver.py << 'EOF'
{
  "protocol": "solvarium.solver.v1",
  "requestId": "demo-1",
  "seed": 42,
  "objective": "makespan",
  "project": {
    "id": "riverside-mini",
    "name": "Riverside Depot Mini",
    "unit": "days",
    "resources": [{ "id": "R1", "name": "Crew", "capacity": 4 }],
    "activities": [
      { "id": "A1", "duration": 3, "resources": [{ "id": "R1", "units": 2 }] },
      { "id": "A2", "duration": 4, "predecessors": [{ "id": "A1", "type": "FS", "lag": 0 }], "resources": [{ "id": "R1", "units": 3 }] }
    ]
  }
}
EOF
```

### Quick Local Test (Python `http`)

```bash
python3 plugins/solver-sdk/examples/python-http/server.py --port 8765
```

## 2. Benchmark Head-to-Head in F212

1. Start Solvarium locally (or enable `SOLVARIUM_ALLOW_SOLVER_PLUGINS=1` on a private server).
2. Open **F212 (Engine Benchmark)** and scroll to **External Solver Plugins (Python / HTTP / Browser)**.
3. Pick a clean-room benchmark schedule (e.g., *Riverside Depot* or *Multi-Industry 40-Activity RCPSP*) and select a registered plugin (`Browser JS`, `Python SSGS (stdio)`, or `Python HTTP`).
4. Click **Run Head-to-Head** to compare:
   - **Feasibility** (`Feasible` vs `Infeasible + N violations` from Solvarium's verifier)
   - **Makespan** (Plugin vs Solvarium Rust Baseline + delta)
   - **Runtime** (`solverDurationMs` and total round-trip `ms`)

## 3. Drop In Your Own Python / R / Julia / C++ Solver

1. Create a folder under your trusted plugin directory (or point `SOLVARIUM_SOLVER_PLUGIN_DIR=/path/to/my-plugins`).
2. Add a `manifest.json` matching `plugins/solver-sdk/schema/plugin-manifest.v1.schema.json`:

```json
{
  "protocol": "solvarium.solver.v1",
  "id": "my-ortools-cpsat",
  "name": "My OR-Tools CP-SAT Solver",
  "version": "1.0.0",
  "language": "python",
  "industries": ["construction", "manufacturing", "logistics"],
  "transport": "stdio",
  "entrypoint": {
    "command": "python3",
    "args": ["solve_cpsat.py"]
  }
}
```

3. Read one `solvarium.solver.v1` JSON object from `stdin`, solve the schedule for any domain (construction, manufacturing, software/IT releases, clinical/field service, or logistics), and write one `solvarium.solver.v1` JSON response to `stdout`.

## 4. Security Boundaries

- On hosted `AUTH_MODE=accounts` deployments, unauthenticated requests to `/api/plugins/solver/*` receive **HTTP 401**, and server-side plugin execution stays disabled (**HTTP 403**) unless `SOLVARIUM_ALLOW_SOLVER_PLUGINS=1` is explicitly enabled by the operator.
- Commands, scripts, and URLs are loaded **only** from trusted disk manifests — never from HTTP request bodies.
- HTTP plugin endpoints are restricted to loopback (`127.0.0.1` / `::1` / `localhost`) by default to prevent SSRF.
- See `docs/plugins/SOLVER-PLUGIN-SPEC.md` for the full protocol specification.
