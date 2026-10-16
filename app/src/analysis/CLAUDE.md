# src/analysis — CPM views, parity, risk, reports (area rules)

Purpose: everything computed from a project that is not the placement engine: Gantt layers, DCMA-style quality, risk (Monte Carlo), time-cost, progress, forensics, reports, and `parity/` (P6 and Spider reproductions). Overview: docs/architecture/architecture.md and docs/architecture/spider-engine.md.

Invariants
- `engine/engine.js` and the Spider engine (`parity/spider*.js`, `timeCpm.js`) are trusted math: change only with a failing test.
- Total float / critical flag are WORKING days of the activity's own calendar (P6 / Spider maths); byte-identical on continuous calendars (`test:cpm-float-calendars`).
- Spider profile: total / finish float use the EFFECTIVE calendar (activity AND resources); free / flex / super use the activity's own. Project / WBS duration = union of working time.
- Monte Carlo: `risk/cpmKernel.js` equals `solveCPM` (falls back for LOE, ALAP, fractional durations, levelled runs); `mcPool.js` result is independent of worker count (250-iteration seeded blocks).
- Gantt settings: one key of `st.gantt`, defined and clamped in `gantt/settings.js`; layers read the one CPM the Validation tab scores, never a second calculation.
- ASSUMED rules are stated in file headers and docs/handoff sections; do not turn an assumption into a silent default.

Tests to run (from app/): `test:cpm-float-calendars`, `test:spider-minute-cpm`, `test:spider-golden`, `test:spider-floats`, `test:spider-rsc`, `test:spider-app`, `test:gantt-parity`, `test:gantt-layers`, plus the Spider parity run suites in docs/architecture/suites.md. Gate: `npm test`.

Gotchas
- Real-export gates need `AIRL_SPIDER_DIR` + `app/scripts/fixtures.local.json` and SKIP without them; a green skip is not proof.
- `test:spider-app` can crash with 0xC0000005 on Node 24 / Windows under parallel load; re-run alone.
- Wall-clock gates (`test:nfr-gates`) are load-sensitive and CI only.
- A load that varies over time (`Variable = Yes`) is NOT modelled; it is counted and warned.
