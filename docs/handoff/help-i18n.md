# Planner Help & Onboarding i18n (All 12 Locales)

## Continue prompt

```
Repo: yravg/Solvarium, branch: main
Read first: docs/handoff/help-i18n.md, app/src/i18n/ws/plannerHelp.json, app/scripts/test-help-i18n.mjs, app/scripts/test-help-i18n-ui.mjs
Next step: All 349 planner help / onboarding / tours / window ? help / F220 / glossary / explain / friction UI strings are localized across all 12 shipped locales (en, id, zh-CN, ja, hi, es, ar, fr, bn, pt, ru, ur) with P6/CPM glossary lock enforced. If new planner help UI strings are added in the future, add them to app/src/i18n/ws/plannerHelp.json and all 10 other locale JSONs, then run:
  cd app && node scripts/test-help-i18n.mjs && node scripts/test-analysis-i18n.mjs && node scripts/test-i18n-parity-rows.mjs
  SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-help-i18n-ui.mjs
```

## Status

| Item | Status | Evidence |
| --- | --- | --- |
| Extract planner help, onboarding, tours, `?` popovers, F220, glossary, explain, friction, and EmptyState UI strings into `app/src/i18n/ws/plannerHelp.json` + all 10 other locale JSONs | done (PR `#130` / `b26f357b4`) | 349 keys × 12 locales (`en`, `id`, `zh-CN`, `ja`, `hi`, `es`, `ar`, `fr`, `bn`, `pt`, `ru`, `ur`), registered in `app/src/i18n/ws/first.js` |
| Translate all 117 `learn.*` keys (`F221` Practice Lessons / Learn Mode) across all 12 locales + `useLocale()` in `F221Window.jsx` / `LearnLessonHost.jsx` + `menuBar.js` | done | 117 `learn.*` keys in `app/src/i18n/ws/learn.json` (wired in `ws/first.js`) and all 10 other locale JSONs (466 total planner help + learn keys × 12 locales) |
| Wire `tr()` + `useLocale()` across all PR #114–#125 UI surfaces + fix `Reports.jsx:536` hard-coded `Close` attribute | done | `PlannerOnboardingHost.jsx`, `plannerOnboarding.js`, `guidedTours.js`, `TourLaunch.jsx`, `WindowHelpPopover.jsx`, `screenHelp.js`, `GlossaryDrawer.jsx`, `GlossaryHint.jsx`, `F220Window.jsx`, `LevellingSummaryCard.jsx`, `levellingExplain.js`, `scheduleExplain.js`, `F10Window.jsx`, `F209Window.jsx`, `InspectorDock.jsx`, `SimpleSwitch.jsx`, `ShellChrome.jsx`, `menuBar.js`, `SimpleTopBar.jsx`, `Reports.jsx` |
| Localize `DataTab.jsx` P6 Progress / PERT & Crash preset labels & column headers across all 12 locales + fix missing `id` keys (`a11y.json`, `c04sb.json`, `undosave.json`) + wire `test:analysis-i18n` and `test:help-i18n` into `FAST` & CI | done | 11 `ws.ph.data.*` keys × 12 locales; `npm run test:analysis-i18n` all passed; `npm run test:help-i18n` 85/85; `npm run test:ci-suites` all passed |
| 12-locale desktop (`1440×900`) + RTL + mobile (`390×844`) Playwright proof (`app/scripts/test-help-i18n-ui.mjs`) | done | All 12 desktop locales (`en`, `id`, `zh-CN`, `ja`, `hi`, `es`, `ar` RTL, `fr`, `bn`, `pt`, `ru`, `ur` RTL) + 2 mobile locales (`id`, `ar`): Welcome, Checklist, Guided Tour, F220, `?` Popover, Glossary Drawer, F221 Practice Lessons — 0 raw keys, 0 unfilled slots, 0 page/console errors, 0 horizontal overflow |

## What was not changed (by design)

- Markdown body content under `docs/user-guide/*.md` and `docs/user-guide/screens/*.md` stays English for now (only UI chrome and interactive help/explain strings were localized).
- Locked P6/CPM terms in `app/src/i18n/glossary.js` (`Data Date`, `Total Float`, `Critical Path`, `Baseline`, `WBS`, `P6`, `CPM`, `XER`, `XML`, `XLSX`, `DCMA`, `TIA`, `EoT`, `FS`, `SS`, `FF`, `SF`, `Solvarium`) remain recognizable across all 12 locales.
