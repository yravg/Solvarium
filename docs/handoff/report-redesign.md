# Generated schedule and risk reports

> Continue in the Solvarium `sole` worktree on `yravg/redesign-solvarium-reports`, draft PR #311. Read this file and the `edcc70924` reconciliation under the private evidence directory. Repair the remaining failed suites and run the complete gate on the resulting candidate. Use Node 24, the pinned Rust/WASM, CadCraft and GridCraft artifacts, and isolated Aside profiles. Run the single-file size suite against the dedicated single-file build. Keep the draft under review until the required gates pass. The coordinator handles merge and deployment.

| Area | Status | Where to look |
| --- | --- | --- |
| Report Pack inventory | 13 existing reports retained and styled. Four additional reports use the same catalogue and export paths. | `app/src/analysis/reports/pack.ts`, `coreReportPack.ts`, `planningReports.ts`, `publication.ts` |
| Planning analysis | Update and float movement, logic exceptions by WBS and period, and resource capacity. Update matching and timestamp conversion use project and revision data. Rust returns paired finish and float deltas. | `planningReports.ts`, `engine-rs/crates/solvarium-analysis/src/report_movement.rs` |
| Risk analysis | Tracked finish confidence, distributions and sensitivity, with comparable pre/post samples and cost when captured. | `pack.ts`, `planningReports.ts`, `app/src/views/analysis/risk/common.tsx` |
| Shared print | F47 and Print Studio keep their separate routes and report types. The F47 P6 starters use recorded baselines, cutoff and assignment calendar hours where applicable. The workbook keeps its sheet structure. | `app/src/analysis/reports/p6StarterReports.ts`, `app/src/workspace/logic/reportFormats.ts`, `printModel.ts`, `app/src/analysis/printLab/studio.ts` |
| Notes and previews | Authored notes are saved locally per project, revision and template. Calculation inputs enter separately. Preview and download use the same inputs. | `app/src/views/analysis/reports/Reports.tsx`, `useReport.ts` |
| Report Studio | The Reports Workspace has searchable template groups, composition presets, section and chart ordering, and desktop/narrow preview. Local drafts are scoped by account, project, revision and report. The existing cover-template records still support project and recipient branding. | `app/src/views/analysis/reports/ReportComposition.tsx`, `app/src/analysis/reports/studio.ts`, `LiveReportPreview.tsx` |

## Entry points and scope

Reports & Print → Reports Workspace routes to the Report Pack. Menus → Reports → General → Report templates opens F47. Select one report for preview or generation, or tick reports to generate a ZIP with its manifest. Print to PDF remains available through preview. The signed-in PDF path uses the existing server service. PR #310 removed the legacy workflow stage row and kept Reports access in the approved shell.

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

The complete `edcc70924` sweep passed **1,114 of 1,188** suites. It retained all 1,185 original suites and passed the three added shell suites. Of the original 280 failures, **208 passed and 72 failed**. Of the 82 cases without a prior exact receipt, 31 passed and 51 failed. The 74 current failures comprise 72 browser suites, the browser Surface crawl and the single-file size suite. GridCraft UI and single-file size were the two failures from the original passing group. Read `qa/final-gates/edcc70924/reconciliation.tsv` for every suite, log and checked revision. The sweep used the product assets built at `9479703ae`. Only test files changed between that build and the sweep.

Fast passed 852 of 853 suites on `edcc70924`. The Simple schedule theme predecessor check read the previous rendered value in that run. The same suite passed in the complete sweep. Monte Carlo passed both gates at its existing memory limit. The dedicated offline HTML build and offline Reports suite passed. The single-file size suite in the complete sweep received the regular web dist instead of the dedicated single-file dist that CI supplies, so its packager exited before byte validation. The next replay needs the same standalone build input as CI.

The latest dynamic Surface run reached 14,126 controls and missed 444 of 8,175 mapped controls. The dynamic reachability gate remains open. The exact Gantt performance audit also missed its existing 25 ms frame-time limit and reported keyboard and contrast findings. The accessibility audit hit its 900-second limit after recording visible failures. Keep these limits and the keyboard and geometry coverage in subsequent replays. Proposed follow-up changes and the exact failure logs are recorded in `qa/final-gates/edcc70924/prepared-replays.md` and `full-suite.log`.

On the matching product build `9479703ae`, design tokens, rules, typecheck, engine, CPM properties, web build, offline build and release Clippy passed. Release Rust tests recorded 841 passes and two ignored. Aside verified the 1,440 × 900 and 390 × 844 Reports Studio workflow, including the narrow Activity Trace bounds after export. The local authenticated Rust service produced three Riverside and two FPSO A4 pages. Both native Aside downloads exactly matched the service bytes. Separate signed-in profiles confirmed the browser-local draft boundary. The native OS print dialog and a physical second device remain unverified. See `qa/final-gates/9479703ae/studio-layout.log`, `native-pdf-verification.txt` and `qa/final-gates/a4814d12e/ui-props.log`.

The branch started from `c6352b705`. The 905/1,185 result predates final Studio. Baseline replay reproduced the old Welcome overlay intercept, the worker defaults mismatch, the agent scan mismatch and the existing bundle-budget failure. The complete `3b10b3eda` diagnostic passed 974 and failed 211. It recovered 78 of the historical 280 failures and still reported 202 from that group. Nine tests that previously passed need separate follow-up. See `qa/final-gates/3b10b3eda/reconciliation.tsv` for a row for each of the 1,185 suites.

`5699d3de7` stopped after 29 suites to reserve a full run for the integrated repairs. See `full-suite.interrupted.txt` beside its logs. The later build retained a 291 KB entry against the existing 1,347 KB limit. Exact Rust/WASM bytes are included in the approximately 18.5 MB single-file HTML so offline Studio charts render. Rust IO preloads before opening a scenario pack, and ZIP replay works from a cold load.

The complete integrated sweep at `7471083a0` passed 1,070 of 1,185 suites and failed 115. It recovered 172 of the original 280 failures and reproduced 108. Seven cases from the original passing group failed. All 82 cases without prior exact receipts ran, with 13 passing and 69 failing. The integrated result includes all six scoped repairs for Developer Tools, Dock CFA, Home Pane, Phone Shell, Edition Gating and P6BP. Several isolated passes still failed in the combined environment. See `qa/final-gates/7471083a0/reconciliation.tsv` for all three runs and `qa/final-gates/integration/commits.tsv` for the incoming and local SHAs.

The earlier fast run finished with 847 of 852 suites passing. Its landing, bundled font, product-name and Rust IO parity failures passed after scoped corrections. The `7471083a0` sweep reported Surface and Monte Carlo memory failures plus 113 browser suite failures. Analysis reached the new report flows and exposed an empty-histogram crash and a missing benchmark score. The authorized draft stays under review until the outstanding failures are resolved.

After that sweep, the three browser tracks reconciled all 113 failures. Isolated Aside replays passed 35, reproduced 41, covered part of 3 and stopped before completion on 3 during the desk load hold. The remaining 31 have only the integrated failure receipt. C12 passed 193 assertions, including Portuguese on a cold launch and the exact F56 contrast values. The per-suite evidence and the incoming-to-local commit mapping are in `qa/final-gates/integration/post-full-browser-reconciliation.tsv`. These replays leave the full-suite totals at 1,070 passing and 115 failing until the matched integrated run completes. Concurrent Monte Carlo now limits out-of-order batches while preserving their ordered results. Its focused replay recorded a peak of 1,036,864 KiB against the unchanged 1,500,000 KiB gate in `qa/final-gates/integration/mc-bounded-skew.log`.

The full surface crawl on the integrated UI reached the window registry but missed 651 of 8,170 mapped controls on its first run. On exact base `c6352b705` the same driver stopped at the File page overlay. A comparison replay applied just the one-line File layer correction from `89af5532e` to main's disposable copy. It found 621 misses on normalized main and 627 on the candidate, with 614 in common. The thirteen candidate-only controls were grouped under Inspector U04 and a transient F177 toast. The raw maps and `surface-reachability-comparison.tsv` distinguish these misses from the passing static registry gate. Browser reachability remains a release blocker until the original assertions pass.

| Verification | Result | Evidence under `qa/final-gates/` |
| --- | --- | --- |
| Release Rust | Clippy passed with warnings denied after rebuilding the IFC-adjusted WASM. Release tests recorded 841 passed, 0 failed and 2 ignored. | `303830969/build-engine-wasm.log`, `303830969/cargo-release-*.log` |
| Frontend gates | Design tokens, rules, typecheck, CPM properties, engine, web build, single-file build and all 11 focused report cases passed on the scoped replays. The seven previously failing non-browser, budget and workspace replays passed. PL5 passed its 62 worker and typed boundary checks. | `985ebd574/`, `9008bc96e/focused-report-redesign.log`, `9008bc96e/nonbrowser-residuals.log` |
| Aside desktop and narrow | Verified the 1,440 × 900 and 390 × 844 Studio workflow, revision and project isolation, report composition and exact export payloads. Both viewports recorded zero panel overlap, overflow and browser errors. | `9008bc96e/studio-layout.log`, `9008bc96e/ui/report-studio/` |
| Rust PDF and native file save | The authenticated local Rust service rendered the Studio document. Anonymous export returned 401. Aside saved bytes identical to the service response for both Riverside and FPSO. PDFKit checked three Riverside A4 pages and two FPSO A4 pages. The latest FPSO probe uses the open project's switcher and the rendered source cell for project identity because the document title displays the report name. | `29bb37cf1/auth-save-ready/`, `29bb37cf1/auth-fpso-recheck/`, `29bb37cf1/native-pdf-contact-sheet.png` |
| Persistence | Separate profiles signed in independently to the same disposable account. Project branding followed the saved revision. Draft notes remained browser-local and survived reload in the source profile. A separate physical device and the OS print dialog were outside this exercise. | `3b10b3eda/template-sync.log` |
| UI properties | Aside signed-out entry, the scripted Undo check and the 45-second randomized run passed with the isolated property fixture from the Spider handoff. Plain Vite through instrumentation reproduced the WebSocket error. | `985ebd574/ui-props.log`, `985ebd574/property-traces/` |

Run browser suites against separate loopback origins for offline and authenticated cases. Set `UI_URL` and `SOLVARIUM_AUTH_UI_URL` respectively. The full runner accepts `node scripts/run-tests.mjs --all --json`. Preserve every listed suite. For tests that inspect downloads, Aside needs a fresh per-context directory with native downloads enabled through CDP. Record the completed native file and verify its bytes. Follow the property setup in `docs/handoff/spider-saved-views.md` and preserve failed traces before a replay. Keep evidence and disposable databases outside git.

Use the dedicated Vite development origin for the signed-out property-entry case and the database-backed preview for Agent Hub. The latest handoff evidence records the exact loopback origins. Pass `UI_URL`, `APP_URL` and `SOLV_URL` for the regular browser suites, and `SINGLE_DIST`, `SINGLE_HTML` and `SINGLE_FILE` for the built offline checks. Leave `BASE_URL` unset so the landing, planner-guide, real-work and unified-scenario tests start the backend or standalone build each expects. Explicitly pin the local PDF renderer and Playwright launcher to the installed Aside binary. The TS test preload runs only in the main Node thread so the worker tests measure their real worker behavior.

Use `--fixture-env FILE` for suite-specific loopback origins. The JSON object maps test names to environment objects. A string sets a variable and `null` unsets it for that test. Give `secondary-screen-guides-ui` a `SOLV_URL` that serves generated documentation before the application fallback. Unset `UI_URL` for `parity-help-tours-learn-ui` so it starts its own help and account endpoints. Point `review-links-ui` at its isolated review fixture and run `shared-access-ui` with a disposable Rust accounts database. Use the Vite development origin for tests that import source modules or open `ws-harness.html`. The worker recipes and logs are in `qa/clownfish-r-z/ORIGINS.md` and `qa/final-gates/integration/runner-fixtures/`.

The Home OD P4/P5 replay uses a separate loopback Vite middleware, isolated folder grants, and the repository's Rust PTY with the fake `/bin/cat` CLI. It verifies the real folder and Work Area actions without touching the user's account or folders. See the private QA record `kelpie-followup.v1GfxP/HOME-OD-LOOPBACK.md` for the portable command and `qa/final-gates/29bb37cf1/home-od-loopback/` for the integrated result.

The authorized fixture map located all four exact private inputs. The isolated Aside replay ran 60 checks with zero failures, including revision round-trip, each requested native download and both files of the SPT export. The private paths live in `qa/final-gates/integration/io-fixture-paths.local.txt`. Use the gitignored fixture map only for authorized replay and keep screenshots and raw logs outside git. See `qa/final-gates/integration/private-io-integrated.log`.
