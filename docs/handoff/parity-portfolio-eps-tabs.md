# Track 19: Multi-project EPS, 1-project tabs, portfolio rollup, mobile scenario empty state

## Continue prompt

```text
Repo: yravg/Solvarium
Branch: yravg/parity-portfolio-eps-tabs
Read first:
  1. docs/qa/portfolio-eps-tabs-2026-12-29.md
  2. docs/handoff/parity-portfolio-eps-tabs.md
  3. docs/handoff/clausarium-project-strip.md

PR: https://github.com/yravg/Solvarium/pull/224 (`850aaed07`). Coord claims released as `track19-eps-tabs`.

Next step: wait on GitHub CI for that PR. Re-run locally with:
  node app/scripts/test-parity-portfolio-eps-ui.mjs
Use Aside.app only. Do not edit app/package.json, AGENTS.md, docs/qa/cpm-correctness-matrix-2026-12-29.md, or Gantt Spider view files.
```

| Scope | Status | Evidence |
| --- | --- | --- |
| ViewTabs vs Projects switcher | Done for measured demo chrome | E2E asserts DocTabs/`wq-bc-project` gone; tab click does not change `switcher-name` |
| Version dropdown / `?r=` | Done for measured flows | Version menu when present; F214 survives reload on `?r=214` |
| EPS create/rename/file + rollups | Done | F214 ✓ rename, finish-range and occupancy KPIs, `eps.ts` occupancy fields |
| Mobile 0-scenario CTA | Done | Workbench + matrix 1-click `scn-save-live-btn` instead of disabled Compare |
| Aside E2E | Done | `test-parity-portfolio-eps-ui.mjs` **31 pass, 0 fail** (1440×900 & 390×844, 0 errors, 0 overflow, 0 overlap) |

Frozen: `app/package.json`, `AGENTS.md`, CPM matrix, Gantt Spider views. Track 18 owns F46/server/MCP. Phase 28/29 own remaining JS conversions.
