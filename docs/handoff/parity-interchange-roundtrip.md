# Track 3: Real-World File Interchange & Lossless Round-Trip

## Continue prompt

> Repo `yravg/Solvarium`, branch `yravg/parity-interchange-roundtrip` (PR vs `main`). Read `docs/handoff/parity-interchange-roundtrip.md` and `docs/qa/parity-interchange-roundtrip-matrix.md` first. Track 3 interchange round-trip is implemented in Rust `engine-rs/` plus TypeScript `app/src/io/`. Frozen: do not edit `AGENTS.md` or `app/package.json` (run interchange tests with `node scripts/test-parity-interchange*.mjs`). Do not touch Gantt Spider files (`app/src/views/GanttTab*`, `app/src/views/gantt/*`, `app/src/views/simple/SimpleGanttTab*`). Checks: `cd engine-rs && cargo clippy --release --all-targets -- -D warnings && cargo test --release`, `cd app && nvm use && npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run test:g:io && node scripts/test-parity-interchange.mjs && npm run build && node scripts/test-parity-interchange-ui.mjs`.

## Status

| Item | State | Evidence |
|---|---|---|
| Rich multi-WBS fixture (4 link types, ±lags, 8 constraints, milestones, splits, calendars/holidays, resources/costs, baselines, actuals, codes, notes, UTF-8) | done | `app/src/io/parityInterchangeAudit.ts`; Node audit 17/17 |
| Lossless `.slv` + max-fidelity `.xer` / P6 XML / MSPDI / IFC 4.3 / Excel / CSV / `.sprj` envelope | done | `docs/qa/parity-interchange-roundtrip-matrix.md`; Rust `slv_bridge` 5/5 + IFC/MSP 4/4 |
| Import Summary / F12 Export limitation reporting (no silent drops; malformed files get error cards) | done | `importSummary.ts`, `F12Window.jsx`, `ifc43Adapter.ts`; E2E empty `.xer` / corrupt `.ifc` / corrupt `.slv` |
| Universal `.xlsx` no longer sheet-picks away from 6-sheet layout | done | `app/src/state/io.js` skips picker when `isUniversalXlsxWorkbook` |
| Recorded-date `Invalid time value` after re-import + F9 | done | `app/src/views/calcProfileTypes.ts` `msToIso` / `attachRecordedDates` |
| Node interchange audit | done | `node scripts/test-parity-interchange.mjs` **17/17** |
| IO group | done | `npm run test:g:io` **48/48** |
| Playwright E2E (vite preview, Playwright Chromium; Aside hung on CDP) | done | `node scripts/test-parity-interchange-ui.mjs` **42/42**, 0 pageerror, 0 console error, 0 overflow desktop 1440×900 and mobile 390×844 |
| Typecheck / ts-ratchet / design-tokens / rules | done | 0 tsc errors; JS/JSX ceiling 1360; 0 `@ts-ignore`; tokens pass; commentLines 23909 ≤ 26091 |
| Rust fmt / clippy -D warnings / filtered release tests | done | clippy clean; lossless SLV + XER/P6/MSP/XLSX/IFC tests ok |
| `npm run build` | done | vite ~44s, wasm ~10.2 MB, 128 docs pages |

## Next step

Review and merge the PR. Release `coord.mjs` claim `track3-interchange` after the PR is opened. Do not edit Spider Gantt files.

## Open decisions

- Live owner QA in Aside.app was not used for the automated gate (Aside CDP hung after `import-open-gantt`). E2E uses bundled Playwright Chromium unless `SOLV_ASIDE=1` or `CHROME` is set.
- CSV F9 makespan is **31d** vs fixture **42d** because constraints/calendars/holidays are out of scope for flat CSV; reported in the matrix, not a silent drop.
- P6 XML does not carry `PROJCOST` expenses (XER-only); IFC 4.3 does not carry resources/expenses (F12 Lost list).

## Known failures

None on the Track 3 gates listed above. Full `cargo test --release` workspace (all crates, unfiltered) was not re-run in the last session; interchange crates were.

## What was not checked

- Aside.app headed live click-through (task: Aside only for live browser; E2E used Playwright Chromium after Aside hang).
- Native MS Project `.mpp` binary (MSPDI XML is covered).
- Sibling Track 1/2/4 UI (Resources, Baselines/EVM, WBS layouts).
