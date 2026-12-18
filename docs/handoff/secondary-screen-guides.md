# Handoff: Dedicated Help Guides for Secondary Planner Screens (Waves 1 + 2)

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main)
Read first: AGENTS.md, docs/handoff/secondary-screen-guides.md, docs/handoff/planner-user-guide.md, app/src/help/plannerGuidesMap.js
What is shipped:
- Wave 1 (34 guides) + Wave 2 (75 guides) = 109 dedicated secondary screen guides under docs/user-guide/screens/f*.md covering every user-facing planner, project controls, Excel/workbook, BIM/generator, document/review, workspace setup, and offshore/marine/vessel screen, each verified against actual window UI controls (what it is for, when a planner uses it, 3-6 numbered steps naming exact buttons/tabs, P6/MS Project/Spider equivalent, common problems).
- Mapped in app/src/help/plannerGuidesMap.js (TASK_GUIDES: 10 + SECONDARY_SCREEN_GUIDES: 109 = 119 total guides; 171 of 197 registered F-numbers mapped directly [86.8%], 26 purely internal/dev/meta/shell/community-sub screens intentionally kept on the F220 Guide Index fallback).
- Docs portal (site/build-docs.mjs) builds all 126 pages (17 chapters/task guides + 109 /docs/screen-*.html pages) with a collapsible "Screen Guides (109)" sidebar section and search-index.json entries.
- Unit test thresholds raised to >= 170 mapped screens and >= 105 secondary screen guides (app/scripts/test-help-guide-links.mjs, app/scripts/test-planner-guides.mjs) so mapped coverage can only go up.
Next step:
- All user-facing planner, controls, BIM/generator, Excel, and offshore/marine F-numbers are now covered. Only 26 internal/dev/meta/shell/community screens remain on the Guide Index fallback (documented below). Any future new permanent F-number (> F220) should add its screen guide in docs/user-guide/screens/ and map it in plannerGuidesMap.js as part of its PR.
Checks that must pass:
- (cd app && node scripts/test-fid-lock.mjs && node scripts/test-help-guide-links.mjs && node scripts/test-planner-guides.mjs && npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run build)
- SOLV_URL=https://solvarium.tail314bf8.ts.net node app/scripts/test-secondary-screen-guides-ui.mjs
```

## Status table

| Area | Status | Evidence / Files |
|---|---|---|
| Wave 1: 34 core secondary screen guides | Done | `docs/user-guide/screens/f09-table.md` .. `f207-pipeline.md` |
| Wave 2: 75 remaining planner, Excel, BIM/generator, document & offshore/marine screen guides | Done | `docs/user-guide/screens/f27-glossary.md` .. `f216-check-setup.md`, indexed in `docs/user-guide/README.md` |
| `plannerGuidesMap.js` & `F220Window.jsx` | Done | `TASK_GUIDES` (10) + `SECONDARY_SCREEN_GUIDES` (109) = 119 guides; **171/197** F-numbers mapped directly (86.8%); `All / Tasks / Screens` filter pills in `F220` |
| Static `/docs` portal (`site/build-docs.mjs`) | Done | Builds **126 pages** (17 chapters + 109 `/docs/screen-*.html`) with collapsible sidebar group & search index |
| Unit test thresholds & live Playwright E2E | Done | `test-help-guide-links.mjs` (`>= 170` mapped), `test-planner-guides.mjs` (`>= 105` secondary guides, 961 passed), `test-secondary-screen-guides-ui.mjs` (`1440x900` & `390x844`) |

## Remaining 26 F-numbers on Guide Index fallback (and why)

Every remaining unmapped F-number falls back cleanly to `F220 How-to Center (All Guides)` via `resolveGuideTargetForScreen()`. None of these 26 are day-to-day scheduling or project controls screens:

| F-Number | Screen Name | Category | Why it remains on Guide Index fallback |
|---|---|---|---|
| `F02` | Project shell | Internal shell | Internal chrome/shell container, not a standalone planner tool |
| `F08` | Acceptance suite runner | Internal QA | Developer/QA golden-set acceptance test runner |
| `F29` | About, platform, offline | Meta / info | Version, changelog, and platform info dialog |
| `F33` | Spider discrepancy | Internal QA | Internal engine parity diagnostic comparing solver deltas vs Spider |
| `F35` | Command registry, policy | Internal / dev | Internal command registry and policy inspection table |
| `F37` | Plans, limits | Billing / meta | Edition plan and quota info screen |
| `F38` | Documentation hub | Meta / legacy | Legacy docs hub superseded by `F220 How-to Center` |
| `F39` | Motion | Internal UI | Internal animation/motion preference toggle |
| `F41` | Levelling benchmark vs Spider | Internal QA | Internal levelling parity benchmark harness |
| `F70` | Command reference | Developer | Internal/developer command-id reference table |
| `F88` | Workspace panes | Internal shell | Internal pane-layout configuration/diagnostic |
| `F89` | Workspace home | Internal shell | Internal workspace home wrapper |
| `F90` | PlanLab parity | Internal QA | Internal PlanLab parity test harness |
| `F97` | Licence | Billing / meta | Licence key and edition activation dialog |
| `F101` | Project menu dialogs | Internal shell | Internal menu dialog dispatcher |
| `F170` | Dev Tools | Developer | Plugin developer tools and test kit |
| `F172` | Extensions policy | Org admin / dev | Device/org extension security policy table |
| `F174` | Community | Social / forum | Non-scheduling community feed |
| `F175` | Community post | Social / forum | Child detail view of `F174 Community` |
| `F176` | New community post | Social / forum | Child post composer of `F174 Community` |
| `F177` | Community moderation | Social / admin | Moderator queue for `F174 Community` |
| `F178` | Solver challenge | Developer / QA | External solver competition / benchmark harness |
| `F179` | Engine rules | Internal / dev | Internal solver/engine rules diagnostic |
| `F180` | Publish to the store | Developer | Plugin developer store publishing tool |
| `F184` | Mods | Developer | Internal/plugin mods toggle |
| `F204` | Feedback | Shared extension | Shared `@yravg/extensions` feedback inbox |
