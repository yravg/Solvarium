# Handoff: MS Project, Spider Project & Simple Mode Walkthrough Friction Fixes (2026-12-18)

## Continue prompt

```text
Repo: yravg/Solvarium (branch main)
Read first: AGENTS.md, docs/ux/planner-e2e-friction-msp-spider-2026-12-18.md, docs/handoff/msp-spider-friction.md
State: Executed live Playwright walkthroughs across 3 personas (MS Project user, Spider Project user, Beginner in Simple mode) at 1440x900 and 390x844, logging 13 friction items (MSF-01..04, SPF-01..04, SMF-01..05). Fixed the top 8 items (MSF-01..03, SPF-01, SPF-03, SMF-01..02, SMF-04) in PR 1 without touching files claimed by parallel workers (help-i18n, screen-guides-wave2).
Next step: Once help-i18n releases SimpleTopBar.jsx and ShellChrome.jsx, fix SMF-03 (Simple ? Help popover Escape/tab-switch dismissal) and SMF-05 (Simple mode status bar jargon cleanup), plus SPF-02 (optional "Hide empty trend panes" toggle in Diagrams menu) and SPF-04 (Spider ribbon horizontal overflow at 1440px).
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
| `SMF-03` (`SimpleTopBar.jsx`), `SMF-05` (`ShellChrome.jsx`) | Open | Deferred to avoid conflict with active `help-i18n` worker claim |
| `SPF-02` (hide empty Spider trend panes toggle), `SPF-04` (Spider ribbon 1440px clip), `MSF-04` (dedicated MSP workspace mode) | Open | Follow-up PR / roadmap |
