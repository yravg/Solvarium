# Generated schedule and risk reports

> Continue in the Solvarium worktree on branch `yravg/redesign-solvarium-reports`. Read this file, then `app/src/analysis/reports/planningReports.ts`, `pack.ts` and `app/src/views/analysis/reports/useReport.ts`. Build the Rust/WASM package, run the focused report gates below, and review the private before/after pack and coverage matrix before making an integration decision. This is a local review branch.

| Area | Status | Where to look |
| --- | --- | --- |
| Report Pack inventory | 13 existing reports retained and styled. Four additional reports use the same catalogue and export paths. | `app/src/analysis/reports/pack.ts`, `coreReportPack.ts`, `planningReports.ts`, `publication.ts` |
| Planning analysis | Update and float movement, logic exceptions by WBS and period, and resource capacity. Update matching and timestamp conversion use project and revision data. Rust returns paired finish and float deltas. | `planningReports.ts`, `engine-rs/crates/solvarium-analysis/src/report_movement.rs` |
| Risk analysis | Tracked finish confidence, distributions and sensitivity, with comparable pre/post samples and cost when captured. | `pack.ts`, `planningReports.ts`, `app/src/views/analysis/risk/common.tsx` |
| Shared print | F47 and Print Studio keep their separate routes and report types. The F47 P6 starters use recorded baselines, cutoff and assignment calendar hours where applicable. The workbook keeps its sheet structure. | `app/src/analysis/reports/p6StarterReports.ts`, `app/src/workspace/logic/reportFormats.ts`, `printModel.ts`, `app/src/analysis/printLab/studio.ts` |
| Notes and previews | Authored notes are session-scoped per revision and template. Calculation inputs enter separately. Preview and download use the same inputs. | `app/src/views/analysis/reports/Reports.tsx`, `useReport.ts` |

## Entry points and scope

Reports & Print → Reports Workspace routes to the Report Pack. Planner workflow step 07 reaches the same screen. Menus → Reports → General → Report templates opens F47. Select one report for preview or generation, or tick reports to generate a ZIP with its manifest. Print to PDF remains available through preview. The signed-in PDF path still depends on the existing server service.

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
npm run test:reports
npm run test:reports-menu
npm run test:report-health
npm run build
```

The focused test verifies Wasm deltas, empty windows, absent baselines, comparison guards, note isolation, numeric refresh and linked milestone confidence. Private evidence root is `~/.local/share/solvarium/report-redesign-implementation`. It holds the template inventory, coverage matrix, before/after PDF pack, capture logs and reference audit. The matched PDFs use two built-in schedules and labelled QA risk settings. Aside exercises used Riverside, PSPLIB J30, PSPLIB J120 and the FPSO demo for Print Studio. The private `pane-comparison/` folder also holds deployed and unpublished UI captures and native reference panes. Refer to `qa/verification.md` for results and limits.

## Integration decision

The branch started from `c6352b705`. Keep it local until the owner reviews the layouts and evidence. Consider any remaining integration gates recorded in the verification log before preparing a release. Private data and research extracts stay in the archive.
