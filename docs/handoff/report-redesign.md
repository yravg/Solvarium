# Generated schedule and risk reports

> Continue in the Solvarium `sole` worktree on `yravg/redesign-solvarium-reports`. Read this file, then the SHA-specific results under the private evidence directory. Reconcile the 1,185-suite inventory, repair remaining failures, and rerun the full suite and required gates on the final candidate. Use Node 24, the pinned Rust/WASM, CadCraft and GridCraft artifacts, and isolated Aside profiles. Open the PR only after verification is green. The coordinator handles integration and deployment.

| Area | Status | Where to look |
| --- | --- | --- |
| Report Pack inventory | 13 existing reports retained and styled. Four additional reports use the same catalogue and export paths. | `app/src/analysis/reports/pack.ts`, `coreReportPack.ts`, `planningReports.ts`, `publication.ts` |
| Planning analysis | Update and float movement, logic exceptions by WBS and period, and resource capacity. Update matching and timestamp conversion use project and revision data. Rust returns paired finish and float deltas. | `planningReports.ts`, `engine-rs/crates/solvarium-analysis/src/report_movement.rs` |
| Risk analysis | Tracked finish confidence, distributions and sensitivity, with comparable pre/post samples and cost when captured. | `pack.ts`, `planningReports.ts`, `app/src/views/analysis/risk/common.tsx` |
| Shared print | F47 and Print Studio keep their separate routes and report types. The F47 P6 starters use recorded baselines, cutoff and assignment calendar hours where applicable. The workbook keeps its sheet structure. | `app/src/analysis/reports/p6StarterReports.ts`, `app/src/workspace/logic/reportFormats.ts`, `printModel.ts`, `app/src/analysis/printLab/studio.ts` |
| Notes and previews | Authored notes are saved locally per project, revision and template. Calculation inputs enter separately. Preview and download use the same inputs. | `app/src/views/analysis/reports/Reports.tsx`, `useReport.ts` |
| Report Studio | The Reports Workspace has searchable template groups, composition presets, section and chart ordering, and desktop/narrow preview. Local drafts are scoped by account, project, revision and report. The existing cover-template records still support project and recipient branding. | `app/src/views/analysis/reports/ReportComposition.tsx`, `app/src/analysis/reports/studio.ts`, `LiveReportPreview.tsx` |

## Entry points and scope

Reports & Print → Reports Workspace routes to the Report Pack. Planner workflow step 07 reaches the same screen. Menus → Reports → General → Report templates opens F47. Select one report for preview or generation, or tick reports to generate a ZIP with its manifest. Print to PDF remains available through preview. The signed-in PDF path still depends on the existing server service.

The Studio prepares a single HTML document for live preview, individual HTML download, ZIP, and signed-out PDF fallback. Compose Report offers Executive, Analytical and Full layouts. Use the arrows and checkboxes for the selected report’s actual sections and charts. Export XLSX opens the existing workbook path. The schedule has activity and date filters, loaded baseline columns, and layout grouping. Look-ahead supports 2, 3 and 6 weeks. The scope controls filter or recalculate the relevant report over existing inputs and do not write to the schedule. Paper, recipient, notes, abstract and display metadata are kept in the browser's local draft.

Update Movement compares the current saved revision with its preceding update and uses calendar finish dates. It reports total float in working days for comparable day-grid or P6 minute outputs. It treats added or removed IDs separately and makes no claim of forensic cause. Logic coverage uses unique eligible activities by WBS and forecast finish period, with rule-level exception details. Resource capacity compares schedule demand with nominal capacity for the first 21 calendar days after cutoff. Recorded capacity, active resource calendars and a levelled plan are distinct inputs. The pre/post report requires current runs with identical modelling basis, tracked finish, seed and iterations. Cost percentiles require cost draws. Confidence under a budget ceiling is one-sided.

## Repeat verification

Use Node 24 and the repo Wasm toolchain.

```sh
cd app
npm ci
node scripts/build-engine-wasm.mjs
npm run test:rules
npm run typecheck
npm run test:cpm-props
npm run test:engine
node --test scripts/test-report-redesign.ts
node scripts/test-analysis-reports.mjs
node scripts/test-analysis-reportpack.mjs
npm run test:reports
npm run test:reports-menu
npm run test:report-health
npm run build
```

The focused test verifies Wasm deltas, empty windows, absent baselines, comparison guards, note isolation, numeric refresh, linked milestone confidence, draft scope and composed ZIP output. Private implementation evidence is at `~/.local/share/solvarium/report-redesign-implementation/`. The template inventory, coverage matrix, PDFs and screenshots are there. Aside exercises used Riverside, PSPLIB J30, PSPLIB J120 and the FPSO demo for Print Studio. `pane-comparison/` holds deployed and native reference captures. `studio-before-after.png` and `ui/report-studio/` hold the approved Studio screenshots and generated samples. The separate private research library is at `~/.local/share/solvarium/report-research-library/`. Read its `START-HERE.md` for the archive and restore verification.

## Integration decision

The branch started from `c6352b705`. The 905/1,185 result predates final Studio. Baseline replay reproduced the old Welcome overlay intercept, the worker defaults mismatch, the agent scan mismatch and the existing bundle-budget failure. The complete `3b10b3eda` diagnostic passed 974 and failed 211. It recovered 78 of the historical 280 failures and still reported 202 from that group. Nine tests that previously passed need separate follow-up. See `qa/final-gates/3b10b3eda/reconciliation.tsv` for a row for each of the 1,185 suites.

`5699d3de7` is the next integrated diagnostic. Its intermediate full run used matching web and single-file builds and the Aside adapter. It stopped after 29 suites to reserve a single full run for the integrated repairs. See `full-suite.interrupted.txt` beside its logs. This revision restores the 291 KB entry budget against the existing 1,347 KB limit. It includes exact Rust/WASM bytes in the single-file HTML so offline Studio charts render. This increases the single file to about 18.5 MB. It also preloads Rust IO before opening a scenario pack, so ZIP replay works from a cold load. Scoped browser repairs are integrated through `825e12066`. The private integration ledger records the incoming and local SHA for each. The suite inventory still matches all 1,185 historical names. Retain the exact test assertions and separate narrow replay evidence from full-suite status.

| Verification | Result | Evidence under `qa/final-gates/` |
| --- | --- | --- |
| Release Rust | Clippy passed with warnings denied. Release tests recorded 841 passed, 0 failed and 2 ignored. | `a76b7eff3/cargo-release-*.log` |
| Frontend gates | Design tokens, rules, typecheck, CPM properties, engine, build and all 11 focused report cases passed. The offline report, size, scenario replay and payload budget gates also passed. | `5699d3de7/test-*.log`, `focused-report-redesign.log`, `targeted.log` |
| Aside desktop and narrow | Verified the 1,440 × 900 and 390 × 844 Studio workflow, revision and project isolation, report composition and exact export payloads. The latest workflow also checked the three main panels for overlap, document width, and console and page errors. | `integration/studio-layout.log`, `integration/ui/report-studio/` |
| Rust PDF and native file save | The authenticated local Rust service rendered the Studio document. Anonymous export returned 401. After the report source loaded, Aside saved PDF bytes identical to the response. PDFKit checked three Riverside A4 pages and two FPSO A4 pages. | `5699d3de7/auth-save-ready.log`, `native-saved-riverside.pdf`, `fpso/auth-fpsoprobe.log`, `fpso/pdf-inspection-title.log` |
| Persistence | Separate profiles signed in independently to the same disposable account. Project branding followed the saved revision. Draft notes remained browser-local and survived reload in the source profile. A separate physical device and the OS print dialog were outside this exercise. | `3b10b3eda/template-sync.log` |
| UI properties | Aside signed-out entry, stored trace replay, scripted checks and the randomized run passed with the isolated property fixture from the Spider handoff. Plain Vite through instrumentation reproduced the WebSocket error. | `3b10b3eda/ui-props-fixture.log`, `ui-props-accounts.log` |

Run browser suites against separate loopback origins for offline and authenticated cases. Set `UI_URL` and `SOLVARIUM_AUTH_UI_URL` respectively. The full runner accepts `node scripts/run-tests.mjs --all --json`. Preserve every listed suite. For tests that inspect downloads, Aside needs a fresh per-context directory with native downloads enabled through CDP. Record the completed native file and verify its bytes. Follow the property setup in `docs/handoff/spider-saved-views.md` and preserve failed traces before a replay. Keep evidence and disposable databases outside git.

Use the dedicated Vite development origin for the signed-out property-entry case and the database-backed preview for Agent Hub. The latest handoff evidence records the exact loopback origins. Pass `UI_URL`, `APP_URL`, `BASE_URL` and `SOLV_URL` for the regular browser suites, and `SINGLE_DIST`, `SINGLE_HTML` and `SINGLE_FILE` for the built offline checks. Explicitly pin the local PDF renderer and Playwright launcher to the installed Aside binary. The TS test preload runs only in the main Node thread so the worker tests measure their real worker behavior.

Four separate private import cases use the authorized fixture map. The map and current local corpus route are recorded under `qa/final-gates/integration/io-fixture-paths.local.txt`. Use the gitignored fixture map only for the authorized replay and keep the screenshots and raw logs in the private QA folder. Browser steps verify native download files, including every requested format and both files of the SPT export.
