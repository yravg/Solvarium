# Continue prompt

Paste this into any agent to resume:

```
Repo: Solvarium. Branch: yravg/parity-optimization-benchmark. Worktree: parity-optimization-benchmark.
Read docs/handoff/parity-opt-bench.md first.
Track 14 owns F19 (RCS options), F192 (Optimize / Pareto / apply-undo), F212 (Engine Benchmark / solver plugin contract).
Do not touch AGENTS.md, app/package.json, docs/qa/cpm-correctness-matrix-2026-12-29.md, or Gantt Spider views (GanttTab*, gantt/*, SimpleGanttTab*).
Do not touch Track 3 mspxml / solvarium-io interchange, Track 12 solvarium-server / F23 / F74 / App.jsx, Track 13 mpp*, or WindowHost.jsx (lady214).
Claim was track14-opt-bench; release after the PR is open: node tools/coord.mjs release --as track14-opt-bench
Gates: cd app && node scripts/test-parity-opt-bench.mjs && npm run typecheck && node scripts/test-parity-opt-bench-ui.mjs
(Aside.app; vite preview 33214; 1440×900 and 390×844). F212 E2E needs src/engine/wasm/pkg (node scripts/build-engine-wasm.mjs; gitignored) then a production vite build so import.meta.glob ships WASM.
```

## Status

| Item | State | Evidence |
|---|---|---|
| F19 RCS apply on demo | done | Aside E2E `f19` / `tab-rcs` / `f19-apply` |
| F192 Pareto scatter + table, no NaN | done | `F192Chart.tsx` money() `—`; E2E scatter ≥2 dots, table ≥2 rows |
| F192 inspect / apply / undo | done | `data-testid="f192-makespan"` chip; undo restores CPM makespan |
| F212 17/17 + WASM vs JS parity | done | KPI waits for `PASS`; scale 1k/10k/35k wasm ms > 0, badge PASS |
| F212 copy MD / export JSON | done | `bench-copy-md` banner; export JSON has `"report"` / cases |
| Solver plugin contract UI | done | `solverPluginContract.ts` + `SolverPluginPanel.tsx`; no-external banner, JSON preview, validation |
| KPI Ready vs WASM skip | done | `formatParityKpi` / `formatCaseParityStatus` in `engineBench.ts`; SKIP when `wasmUnavailable` |
| Unit test | done | `node app/scripts/test-parity-opt-bench.mjs` — 23 checks |
| Aside E2E | done | `test-parity-opt-bench-ui: PASS (1440×900 & 390×844, 0 page/console errors, 0 overflow, 0 overlap)` |
| Cargo | n/a | no engine-rs source edits (local wasm pkg build only) |
| npm gates | done | typecheck 0, ts-ratchet 1359 JS ≤ 1360, design-tokens, rules, dead, `npm run build` |
| PR | part open | push branch and `gh pr create` vs `main` |

## Next step

Land CI on the PR. Release `track14-opt-bench` after the PR URL exists.

## Open decisions

None. Production E2E must not use `window.__wsApp` (stripped from dist). Live makespan is the F192 chip.

## Known failures

None on this track. Preview without `src/engine/wasm/pkg` still runs 17 JS/skipped cases; KPI now shows `SKIP (WASM unavailable)` instead of idle `Ready`.

## Not checked

- `cargo fmt` / `clippy` / `cargo test` (Rust sources unchanged)
- Track 3/12/13 surfaces
- Gantt Spider views
