# Handoff: Hands-on Practice Lessons / Learn Mode (F221)

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main)
Read first: AGENTS.md, docs/handoff/learn-lessons.md, app/src/learn/learnCheckers.js
What is shipped:
- Permanent screen F221 (Practice Lessons / Learn Mode) registered in catalog.js, fid-lock.json (198 F-numbers, highest F221), projectWindow.js, commands.js (Ctrl+K), menuBar.js (Help menu), plannerGuidesMap.js, and whatsNew.js (with releases.json synced).
- 8 short hands-on lessons (3 steps each = 24 steps): Add activities & durations; Link relationships (FS/SS+lag/FF); Run F9 & read critical path/float; Calendars basics; Set a baseline & compare; Enter weekly progress & data date; Make a 3-week look-ahead; Export & report.
- Throwaway clean-room sandbox copy (Riverside Mini, `_learnSandbox: true`, `_custom.proj = null`) that snapshots and restores the user's real project on exit without ever touching saved projects.
- Floating side card (`LearnLessonHost.jsx`) with spotlight highlight, pure auto-checkers (`learnCheckers.js`), "Show me" executor (`learnActions.js`), Reset lesson, Exit & restore, and persisted completion badges (`localStorage['solv.learnLessons.v1']`).
- Entry points: Welcome screen ("Learn by doing"), Start here checklist ("Practice lessons (X/8)"), F220 How-to Center ("Learn by doing (F221)"), Help menu, Ctrl+K, and ?r=221 deep-link.
- All lesson text i18n-ready under `app/src/i18n/ws/learn.json` (`learn.*` keys, en + id) via `addStrings`.
Checks that must pass (from app/ on Node 24):
- node scripts/test-learn-lessons.mjs
- node scripts/test-fid-lock.mjs
- node scripts/test-help-guide-links.mjs
- npm run test:design-tokens && npm run test:rules && npm run test:whatsnew && npm run test:server-rs-data && npm run typecheck && npm run build
- SOLV_URL=https://solvarium.tail314bf8.ts.net node scripts/test-learn-lessons-ui.mjs
```

## Status table

| Area | Status | Evidence / Files |
|---|---|---|
| 8 hands-on practice lessons & pure step checkers (24 steps) | Done | `app/src/learn/learnCheckers.js`, `app/scripts/test-learn-lessons.mjs` (11/11 unit tests) |
| Throwaway sandbox isolation & real-project restore | Done | `app/src/learn/learnSandbox.js` (`_learnSandbox: true`, `_custom.proj = null`, snapshot/restore) |
| Floating side card, spotlight, auto-check, Show me, Reset, badges | Done | `app/src/learn/LearnLessonHost.jsx`, `app/src/learn/learnActions.js`, `app/src/learn/learnStore.js`, `app/src/learn/learn-lessons.css` |
| Permanent screen `F221` (window, favourite, `?r=221`, `Ctrl+K`, Help menu) | Done | `app/src/workspace/features/F221.js`, `app/src/workspace/windows/F221Window.jsx`, `app/src/workspace/windows/f221.css`, `app/scripts/fid-lock.json`, `app/src/workspace/catalog.js` |
| Entry points (Welcome, Start here checklist, F220, Help menu) | Done | `app/src/onboarding/PlannerOnboardingHost.jsx`, `app/src/workspace/windows/F220Window.jsx`, `app/src/workspace/logic/menuBar.js`, `app/src/App.jsx` |
| i18n-ready keys (`en` + `id`) | Done | `app/src/i18n/ws/learn.json`, `app/src/learn/learnI18n.js` |
| Playwright E2E completing all 8/8 lessons (desktop `1440x900` + mobile `390x844`) | Done | `app/scripts/test-learn-lessons-ui.mjs`, screenshots in `docs/qa/screenshots/learn-lessons/` |

## Open / Next

- Wire manual UI clicks inside `F218` (3W toggle / Copy for Excel) and `F85` (Export button) to also emit `recordLearnSignal` directly so manual clicks advance lessons 7 and 8 without clicking "Show me".
- Add remaining 10 locale translations for `learn.*` keys in `app/src/i18n/*.json` when `help-i18n` lands.
