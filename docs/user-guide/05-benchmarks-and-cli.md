# 5. Benchmarks, CLI & Automation

## Live Engine Benchmarks (`F212`)

Open **Benchmark (`?r=F212`)** inside Solvarium to run reproducible Rust + WebAssembly engine benchmarks directly on your own machine:

- **ScaleArena:** `1k`, `10k`, and `35k` activity schedules timed live in your browser (CPM forward/backward pass, float, and leveling).
- **6-Format Interchange Benchmarks:** Parse and round-trip speed across `.slv`, `.xer`, P6 XML, `.sprj`, MS Project XML, and `.xlsx`.
- Every benchmark uses clean-room synthetic generators so results are reproducible anywhere.

<p align="center"><img src="../brand/readme/benchmark-f212.webp" width="880" alt="Solvarium F212 Benchmark tab showing Rust WASM timings"></p>

You can also run engine verification suites from a source checkout:

```bash
cd app
npm run test:engine          # CPM, AIRL, and RCPSP verification
npm run test:industry-demos  # 8 synthetic multi-period industry suites (160 schedules)
```

---

## `solv` CLI & MCP Automation Bridge (`F173`)

Solvarium exposes **156 `solv.*` tools** across 18 scheduling domains and 14 built-in playbooks so engineers and AI assistants can inspect, validate, update, and export schedules deterministically.

### Using the Local Launcher CLI

When installed via `Solvarium-Setup.exe`, `install.ps1`, or `install.sh`, the `solvarium` command controls your local server:

```sh
solvarium start      # Start local server on 127.0.0.1:33033 (or next free port) and open browser
solvarium status     # Check whether the local server is running and print its URL
solvarium open       # Open a new browser tab to the running instance
solvarium stop       # Stop the local server cleanly
solvarium update     # Update to the latest GitHub Release
solvarium uninstall  # Remove Solvarium (keeps your local project data unless --purge)
```

### Using `solv` from a Source Checkout

```bash
cd app
npm run solv -- --help
```

Open **CLI / MCP Bridge (`?r=F173`)** inside the app to browse available `solv.*` tools, inspect schemas, or connect an MCP client.
