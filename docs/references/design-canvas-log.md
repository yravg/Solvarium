# Design canvas log

Canvases and their keys: [design-canvases.md](design-canvases.md). Lines without a key are canvas OLD (https://claude.ai/artifact/Ku8VUASLmMe3DRtHibJXLD). One line per publish: date, key, version id, boards, reason.

- 2026-09-30 · 1790739682-684e · added RiskBenchmark, LdRates, AccelCandidates, AuditRetention, DcmaStandards, ReportDwts, GanttScenarioOverlay · owner-feature and gap cards (risk benchmark, LD rates, acceleration candidates, audit retention, DCMA standards, DWTS report layout, crash overlay)
- 2026-09-30 · 1790739762-83f9 · updated GanttScenarioOverlay · A1250 Start On stays locked, finish shift stops at the lock (-1 wd), softened what-if chip off by default
- 2026-09-30 · 1790739831-bbdc · updated AccelCandidates · sequence stops at the A1250 lock and target 05/12 (38 wd), matches GanttScenarioOverlay
- 2026-09-30 · 1790739864-203b · updated GanttScenarioOverlay · wording aligned with AccelCandidates: run stops because target 05/12 is met, lock named only on rows it limits
- 2026-09-30 · 1790748283-2fda · updated AccelCandidates, TimeCost, Benchmark, Monthly, Main, Setup, LdRates, GanttScenarioOverlay, ReportDwts; added ExportP6 · boards follow the app (Candidates step selector and sequence panels, TimeCost on Riverside demo numbers, Benchmark library, Monthly rolling 4 periods, header Help and language pill, P6 XML export, demo LD rates with Exhibit C sample, overlay on demo IDs)
- 2026-09-30 · 1790748683-aab9 · updated AccelCandidates, GanttScenarioOverlay, TimeCost, LdRates, ExportP6, Benchmark, ReportDwts · both crash boards show the demo's real step 1 (A1220, -1 wd, +1.6k, 38 wd, 05/12, total 545.3k; Riverside has no constraints, A1250 a normal candidate); Benchmark and AccelCandidates heights fit their content
- 2026-10-04 · FS · 1791086252-61a7 · F01-F75, U01-U12 (87 boards) · old top panel replaced by the static Option A ribbon (U13), board height +25
- 2026-10-19 · FS · 1792383983-0ce3 · added Status-Summary, Status-UX, Status-T1, Status-T2, Status-T3 · build status of all 88 screens at d53940b3 (49 built, 39 partial, 0 missing) with what remains and whether each works on Spider / P6 XER / Excel imports; data in feature-screen-status-2026-10-19.json
- 2026-10-20 · XLG · 1792429652-dcc6 · all 25 boards redrawn (Main to ActivityLog) · left icon rail replaced by the spreadsheet shell (title bar, QAT, ribbon File to Automate) with Solvarium as an ADD-IN ribbon tab (Sync, Workbook, Scenarios, Vessels, Reports), task panes on the right, dialogs over the sheet; FS board format and tokens; boards are static now
