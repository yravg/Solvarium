# Planner workflow repairs and audit • 30 December 2026

> Continue yravg/Solvarium on codex/planner-audit77. Read this file and AGENTS.md first. Check desk health and the WASM digest with test-planner-desk78-ui.mjs in Aside. Compare the current main and this branch, checking store.ts against the private desk patch in a disposable copy. Repeat the gates below before integration. After authorized deployment repeat the BL-00 checks on a disposable account. Do not edit owner projects or push main.

## Reference and scope

Branch only. The desk switched from 61b679839 to 5f4dcbecb during verification. Merge d5df16135 includes that UI. The live demo blocked non-GET/HEAD requests. Test script 2bd32a5cc checked the rendered A2 row, edited duration, inspected the bar and undid the edit. The loaded WASM digest matched the test package at both revisions (SHA-256 3e628bb90f69648e65c8d49a4dc4bd353d10c408e8a44b0f9ff1775b421b67b8). The original local binary differed.

| Area | Status | Evidence |
|---|---|---|
| Project | Done locally 21f4e2a64 | Index write precedes cleanup. Injected local quota refusal, reloaded in Aside and recovered index, payload, records and shared edits. F23 created and reloaded both local and signed-in projects on desktop and phone. Distributed transaction failure and orphan cleanup after a successful write remain untested. |
| Gantt | Done locally 1037cb881, b1cfa2843 | F12/F65 use the printed finish convention. Routes meet actual drawn edges. On 26 Jan 2026 + 5 wd both cells for the closing milestone show 30 Jan. SVG endpoint within 0.1 px of the diamond centre at four widths. F65 explicit zero showed 15 July 2024. Main Gantt F01 edit 5 to 8 wd changed the bar 35 to 70 px and milestone 19 to 24 July. Ctrl+Z restored both. |
| Scheduling | Done for tested paths | F9 critical count and snapshot reload, XER import, weekly date advance, out-of-sequence alert, retained finish 5 Dec vs override 2 Dec 2024, Undo/Redo. F65 offline HTML and ZIP, note and progress return moved A3 start from day 5 to 10, Undo restored plan. |
| Resources | Done for tested paths | Calendar holiday shifted finish 6 to 13 Dec 2022. Equipment CRN1 at 150/hour added 64 h and 9,600. Histogram selected 25 drivers. Levelling cleared overloads, Undo/Redo passed. |
| Cost | Done for tested paths 1037cb881, ed606b2db | F46 without a designated baseline reflected F57 cost-time overtime, 400 to 440 for A and 560 to 616 total. A separate 560 baseline stayed fixed. Cost ledger totals increased by 260 planned, 30 actual and 230 remaining. CSV and XLSX checked. |

## Reconciliation

On BL-00 at 12 Aug 2024, A2 and A7 had 50% progress. Whole remaining days implied 40% and 44.44%. F209 had used that approximation and elapsed calendar days. F46 skipped A1's 4,000 actual on a zero budget. F209 hardcoded dollars. The fixes use the project currency, preserve the stored budget and dates, calculate planned share in working days and include zero-budget spend. New snapshots respect assignment overtime and leave unpriced work at zero. A synthetic 616 budget previously froze at 1,060. Existing snapshots remain unchanged.

| Metric | F46 before | F209 before | Reconciled |
|---|---:|---:|---:|
| Budget | £222,870 | $222,870 | £222,870 |
| Planned | £51,840 | $55,048 | £51,840 |
| Earned | £25,110 | $23,859 | £25,110 |
| Actual | £32,500 | $36,500 | £36,500 |

The estimate at completion is £323,964.76. F68 materials contribute to project actuals only because these records have no WBS allocation. Compare like-for-like with the same baseline, date, cost basis, whole scope and default performance factor. A manual override in F46 can change the forecast.

## Reproduction

Use Node 24 in app with installed dependencies. For private parity use a disposable archive and apply the local patch described in docs/handoff/pr308-private-desk.md outside git. Copy the matching generated WASM package from ~/.local/share/solvarium/desk/app/src/engine/wasm/pkg and use ~/.local/share/solvarium/bin/solvarium-server at engine-rs/target/release/solvarium-server with disposable databases only. Never commit these files. Run in app with CHROME and ASIDE_EXECUTABLE both pointing to ~/Applications/Aside.app/Contents/MacOS/Aside. Set SHOT_DIR to an existing private output folder.

- Run node scripts/test-planner-desk78-ui.mjs to check the served demo. Run node scripts/test-planner-journeys-e2e-ui.mjs to rebuild the isolated app and exercise preview and temporary API sessions.
- Run node scripts/test-parity-baselines-evm-ui.mjs, node scripts/test-parity-cost-cashflow-ui.mjs and node scripts/test-planner77-ui.mjs. Set SOLV_URL to an isolated Vite preview for node scripts/test-parity-resources-calendars-ui.mjs.
- Point UI_URL at a dedicated offline Vite server started with --config bombadil/property-vite.config.mjs. Use node --import ./scripts/lib/aside-test-runtime.ts with scripts/test-gantt-assign-ui.mjs, scripts/test-ws-c07-ui.mjs and scripts/test-projects-ui.mjs --projects-only. Run npm run test:ui-props separately.
- Run npm run test:rules, npm run typecheck, npm run test:cpm-props and npm run test:engine. Run the Node scripts test-planner77, test-baselines, test-parity-baselines-evm, test-projects, test-gantt-layers, test-ws-c08 and test-spider-eva-bcws in scripts with .mjs extensions.

## Verification and limits

Private logs and screenshots are in `/Users/ricodmarlon/.codex/visualizations/2026/12/30/01a2c76f-5d07-7293-bfe9-80fe273328eb/planner-audit/desk-5f4dcbe`. Earlier deletion, overtime and publication probes are in its parent folder. The owner approved the isolated deletion fix. The private overlay stayed outside git.

| Gate | Result |
|---|---|
| Current desk overlay | Done on isolated 5f4dcbecb with the matching engine and private patch. Use node scripts/test-planner-journeys-e2e-ui.mjs --native-gantt (f0f9a5461). Six checks at 1440×900 and 390×844. Open Project tools then New, lock the baseline, edit A1010 from 5 to 8 working days, Undo, F9. Finish 19 Jun → 24 Jun → 19 Jun 2026. F23 local and temporary signed-in persistence passed. |
| Standard branch | Done. The 17-check journey ran before adding the opt-in native path. The default script expects the standalone Simple grid. The private layout embeds the full Gantt, so use the native path there. |
| EVM | Done ed606b2db and f48105167. F46 and F209 Compare agree for BAC, PV, EV, AC and EAC. F209 Maintain agrees for PV, EV and AC. F218 update, out-of-sequence handling, Undo/Redo, save and reload passed. Unit coverage includes units vs stale physical progress and cleared EVM slots. |
| Other workflows | Done 2bd32a5cc. 46 project assertions, 38 Gantt assignment assertions, 156 C07 assertions. Import as a new project with sync off. F16 proposed and added two links (40 → 42), then Undo. Calendar, resource, histogram, levelling, cost and cash-flow CSV/XLSX suites passed. |
| Gates | Rules, typecheck, CPM properties, engine, 10 focused cases, 67 WASM baseline/EVM, 23 baseline and 299 C08 checks passed. The UI property run hit a 40-second navigation deadline under load. The rerun passed navigation and Undo with strict replay and the random run. This used the dedicated dev harness during integration. The final desk UI was checked separately in Aside. |

Open limits. Vite reports mixed-import and bundle-size warnings. The unrelated legacy Agent drawer section of test-projects-ui.mjs still expects agent-input. The project-only run excludes the Agent and analysis sections and filters expected offline 502 probes for auth and AI only. Private account data, production writes and the optional external Spider corpus were not tested. No merge to main or deployment. Keep the current desk untouched until integration is authorized.
