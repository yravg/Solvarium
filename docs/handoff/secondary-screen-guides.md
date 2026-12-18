# Handoff: Dedicated Help Guides for Secondary Planner Screens

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main)
Read first: AGENTS.md, docs/handoff/secondary-screen-guides.md, docs/handoff/planner-user-guide.md, app/src/help/plannerGuidesMap.js
What is shipped:
- 34 dedicated secondary screen guides under docs/user-guide/screens/f*.md (F09, F15, F19, F25, F26, F31, F32, F43, F46, F48, F49, F51, F52, F57, F58, F59, F60, F61, F62, F63, F64, F65, F67, F69, F71, F72, F76, F77, F78, F84, F190, F191, F192, F207), each verified against live app controls (what it is for, when a planner uses it, 3-6 numbered steps with exact buttons/tabs, P6/MS Project/Spider equivalent, common problems).
- Mapped in app/src/help/plannerGuidesMap.js (TASK_GUIDES: 10 + SECONDARY_SCREEN_GUIDES: 34 = 44 total guides; 96 of 197 registered F-numbers mapped directly, 101 explicit Guide Index fallback).
- F220 How-to Center updated to load screens/f*.md, omit empty figure blocks when no screenshot is set, and provide All / Tasks / Screens filter pills.
- Docs portal (site/build-docs.mjs) builds all 51 pages (17 chapters/task guides + 34 /docs/screen-*.html pages) with a collapsible "Screen Guides (34)" sidebar section and search-index.json entries.
- Unit test thresholds raised to >= 95 mapped screens (app/scripts/test-help-guide-links.mjs, app/scripts/test-planner-guides.mjs) so mapped coverage can only go up.
Next step:
- Continue expanding dedicated screen guides for the next tier of secondary F-numbers (101 currently fall back cleanly to the F220 Guide Index), e.g., offshore/vessel/marine planning screens (F117..F158) and remaining analysis/admin screens.
Checks that must pass:
- (cd app && node scripts/test-fid-lock.mjs && node scripts/test-help-guide-links.mjs && node scripts/test-planner-guides.mjs && npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run build)
- SOLV_URL=https://solvarium.tail314bf8.ts.net node app/scripts/test-secondary-screen-guides-ui.mjs
```

## Status table

| Area | Status | Evidence / Files |
|---|---|---|
| Live probe of candidate secondary screens | Done | Verified live titles, tabs, headings, and exact buttons on `https://solvarium.tail314bf8.ts.net/demo` for 34 active planner screens |
| 34 dedicated secondary screen guides | Done | `docs/user-guide/screens/f09-table.md` .. `f207-pipeline.md`, indexed in `docs/user-guide/README.md` |
| `plannerGuidesMap.js` & `F220Window.jsx` | Done | `TASK_GUIDES` (10) + `SECONDARY_SCREEN_GUIDES` (34) = 44 guides; 96/197 F-numbers mapped; `All / Tasks / Screens` filter pills in `F220` |
| Static `/docs` portal (`site/build-docs.mjs`) | Done | Builds 51 pages (17 chapters + 34 `/docs/screen-*.html`) with collapsible sidebar group & search index |
| Unit test thresholds & E2E proof | Done | `test-help-guide-links.mjs` (`>= 95` mapped), `test-planner-guides.mjs` (356 passed), `test-secondary-screen-guides-ui.mjs` (`1440x900` & `390x844`) |

## Open items

- 101 remaining registered F-numbers still fall back cleanly to the `F220` Guide Index (mostly specialized offshore/marine screens `F117`–`F158`, community/extensions, and internal/dev screens).
