# Handoff: Task-Based Planner User Guide & In-App How-to Center (F220)

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main)
Read first: AGENTS.md, docs/handoff/planner-user-guide.md, docs/qa/guide-walkthrough-findings.md
What is shipped:
- 10 task-based planner guides under docs/user-guide/10-*.md..19-*.md with live clean-room WebP screenshots (docs/user-guide/images/guide-01..10.webp) wired into /docs (site/build-docs.mjs + app/package.json postbuild + desk-update.sh).
- Permanent screen F220 (How-to Center) in Help menu, Command Palette (Ctrl+K), and ?r=220 deep-link, with Guide Index fallback (`props.index`) and `resolveGuideTargetForScreen` / `openGuideForScreen` / `openGuideById` in `app/src/help/plannerGuidesMap.js`.
- Per-window `?` help popover (`WindowHelpPopover.jsx`), Start Here checklist steps, and Guided Tours' final step all wired to open the matching guide in `F220` (with explicit Guide Index fallback for screens without a dedicated guide).
- All 3 guide walkthrough findings (`GWF-01` Ctrl+K exact F-number ranking, `GWF-02` unpadded `?r=3` deep-link normalization, `GWF-03` `/docs/` build & serve on live desk) resolved and verified.
Next step:
- Expand dedicated guide coverage for remaining secondary F-numbers as needed (96/197 mapped after 34 dedicated secondary screen guides in docs/handoff/secondary-screen-guides.md; 101 currently fall back cleanly to the F220 Guide Index).
Checks that must pass:
- (cd app && node scripts/test-fid-lock.mjs && node scripts/test-help-guide-links.mjs && node scripts/test-planner-guides.mjs && node scripts/test-planner-onboarding.mjs && npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run build)
- SOLV_URL=https://solvarium.tail314bf8.ts.net node app/scripts/test-help-guide-links-ui.mjs
```

## Status table

| Area | Status | Evidence / Files |
|---|---|---|
| 10 task-based planner guides under `/docs` | Done | `docs/user-guide/10-getting-started.md` .. `19-planner-glossary.md`, `docs/user-guide/README.md`, `site/build-docs.mjs` (17 pages, 15 images built) |
| Live clean-room screenshots (`DEMO-RIV` Riverside Depot) | Done | `docs/user-guide/images/guide-01-getting-started.webp` .. `guide-10-planner-glossary.webp` |
| `getGuideForScreen` / `resolveGuideTargetForScreen` / `openGuideForScreen` | Done | `app/src/help/plannerGuidesMap.js` (96 screens mapped — 62 via 10 task guides + 34 dedicated secondary screen guides — plus explicit Guide Index fallback for all 101 remaining registered F-numbers; 197/197 verified in `app/scripts/test-help-guide-links.mjs`) |
| Window `?` help, checklist & tour guide links | Done | `WindowHost.jsx`, `WindowHelpPopover.jsx`, `plannerOnboarding.js`, `guidedTours.js`, `PlannerOnboardingHost.jsx`, `F220Window.jsx` |
| Permanent screen `F220` How-to Center | Done | `app/src/workspace/features/F220.js`, `app/src/workspace/windows/F220Window.jsx`, `app/src/workspace/windows/f220.css`, `app/src/workspace/catalog.js`, `app/scripts/fid-lock.json`, `app/src/workspace/logic/{menuBar,commands,projectWindow,whatsNew}.js` |
| `GWF-01`..`GWF-03` fixes | Done | `app/src/workspace/logic/commands.js` (exact F-number #1 in `Ctrl+K`), `app/src/workspace/logic/viewState.js` (`?r=3` → `F03`), `app/package.json` `postbuild` + `desk-update.sh` (`/docs/` HTTP 200 live) |
| Live Playwright E2E at `1440x900` & `390x844` | Done | `app/scripts/test-planner-guides-e2e.mjs` + `app/scripts/test-help-guide-links-ui.mjs` (0 pageerror, 0 console errors, 0 horizontal overflow) |

## Open items

- None blocking. Remaining 135 registered screens fall back cleanly to the `F220` Guide Index view (`props.index`) and can be mapped to dedicated guides incrementally.
