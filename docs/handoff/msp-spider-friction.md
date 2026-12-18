# Handoff: MS Project, Spider Project & Simple Mode Walkthrough Friction Fixes (2026-12-18)

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: AGENTS.md, docs/ux/planner-e2e-friction-msp-spider-2026-12-18.md, docs/handoff/msp-spider-friction.md
State: Executed live Playwright walkthroughs across 3 personas (MS Project user, Spider Project user, Beginner in Simple mode) at 1440x900 and 390x844, logging 13 friction items (MSF-01..04, SPF-01..04, SMF-01..05). Fixed 12/13 items across PRs #135 (56102d991), #137 (11b642dbe), #139 (e7daa9133), and PR 4 (SMF-03, SMF-05, SPF-02, SPF-04). Only MSF-04 (dedicated MS Project workspace mode) remains skipped awaiting owner design decision because it changes workspace navigation.
Next step: Await owner design decision on MSF-04 (dedicated MS Project mode); keep test-msp-spider-friction.mjs and test-msp-spider-friction-ui.mjs green.
Checks that must pass (from app/ on Node 24):
  node scripts/test-msp-spider-friction.mjs
  node scripts/test-planner-e2e-friction.mjs
  npm run test:design-tokens
  npm run test:rules
  npm run typecheck
  npm run build
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-msp-spider-friction-ui.mjs
```

## Status

| Item | Status | Evidence |
|---|---|---|
| Live MS Project, Spider & Simple mode walkthrough (`docs/ux/planner-e2e-friction-msp-spider-2026-12-18.md`) | Done | 13 items (`MSF-01`..`04`, `SPF-01`..`04`, `SMF-01`..`05`) logged with severity and `file:line` |
| `MSF-01` + `SPF-03`: `Ctrl+K` palette aliases for MS Project (`Task Usage`, `Tracking Gantt`, `Resource Sheet`, `Slack`, `Status Date`, `Export XML`) & Spider (`sprj`, `multi-resource`, `spider rsc`, `resource critical path`, `operations`) | Done | `app/src/workspace/logic/paletteAliases.js`; verified in `test-msp-spider-friction.mjs` + live Playwright |
| `MSF-02`: `#tab=data` defaults to Progress columns for MS Project onboarding role | Done | `app/src/views/DataTab.jsx:78`; verified in unit + live Playwright |
| `MSF-03`: `F16` Step 3 `Open in Gantt` button (`f16-open-gantt`) after import | Done | `app/src/workspace/windows/F16Window.jsx:360`; verified in unit + live Playwright |
| `SPF-01`: `F44` Spider RSC header duration & delta use working hours (`cpm.h` / `finish.h`) instead of unlevelled `durPlanD` | Done | `app/src/workspace/windows/F44Window.jsx:110-124`; verified on MeuPredio (`+15 wd`, matching `LevellingSummaryCard`) |
| `SMF-01`: Simple mode mobile `390x844` layout (Skedy collapsed by default on `<768px`, responsive stacked Gantt split, `min-width: 0`) | Done | `app/src/views/simple/SimpleWorkbench.jsx:93-95`, `app/src/views/simple/simple-workbench.css:144-151`; verified `>=340px` main width & `0` overflow at `390x844` |
| `SMF-02`: Simple Gantt `Overloads (0)` matches KPI strip (removed `>=50%` false-positive heuristic) | Done | `app/src/views/simple/SimpleGanttTab.jsx:31-37`; verified in unit + live Playwright |
| `SMF-04`: Beginners in Simple mode land on Simple Home (6 workflows + 4 blueprints) on blank 3-activity stub | Done | `app/src/views/simple/SimpleWorkbench.jsx:104-105`; verified in unit + live Playwright |
| `SMF-03`: Simple `? Help` popover closes on `Escape` and outside click / tab switch | Done | `app/src/views/simple/SimpleTopBar.jsx:24-31`; verified in unit + live Playwright |
| `SMF-05`: Simple mode status bar hides full-mode technical jargon & right-edge clip (`data-simple="1"`) | Done | `app/src/workspace/ShellChrome.jsx:351-394`; verified in unit + live Playwright |
| `SPF-02`: Gantt Diagrams menu `Hide empty trend panes` toggle (`gantt-diagrams-hide-empty`) | Done | `app/src/views/GanttDiagrams.jsx`; preserves `SPIDER_SET` parity while hiding empty `trendscen`/`trendmc` panes |
| `SPF-04`: Spider ribbon 1440px overflow scroll chevron (`rb-scroll-right`) re-syncs on `hdrP.mode` with crisp token border | Done | `app/src/workspace/shell/Ribbon.jsx:543-554`, `app/src/design/b1.css:108-112`; verified at `1440x900` |
| `MSF-04`: Dedicated MS Project workspace mode | Skipped | Changes navigation; waits for owner design decision |
