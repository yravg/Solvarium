# Handoff: Task-Based Planner User Guide & In-App How-to Center (F220)

## Continue prompt

```text
Repo: yravg/Solvarium (branch: main)
Read first: AGENTS.md, docs/handoff/planner-user-guide.md, docs/qa/guide-walkthrough-findings.md
What is shipped:
- 10 task-based planner guides under docs/user-guide/10-*.md..19-*.md with live clean-room WebP screenshots (docs/user-guide/images/guide-01..10.webp) wired into /docs (site/build-docs.mjs).
- Permanent screen F220 (How-to Center) in Help menu, Command Palette (Ctrl+K), and ?r=220 deep-link, backed by app/src/help/plannerGuidesMap.js (exports getGuideForScreen(fNumber) and openGuideForScreen(app, fNumber) for onboarding "?" buttons).
Next step:
- Onboarding worker can import getGuideForScreen / openGuideForScreen from app/src/help/plannerGuidesMap.js to link "?" buttons on any F<n> screen directly into F220.
- Bugfix worker should address GWF-01..GWF-03 in docs/qa/guide-walkthrough-findings.md.
Checks that must pass:
- (cd app && node scripts/test-fid-lock.mjs && node scripts/test-planner-guides.mjs && npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run build)
- node site/build-docs.mjs
```

## Status table

| Area | Status | Evidence / Files |
|---|---|---|
| 10 task-based planner guides under `/docs` | Done | `docs/user-guide/10-getting-started.md` .. `19-planner-glossary.md`, `docs/user-guide/README.md`, `site/build-docs.mjs` (17 pages, 15 images built) |
| Live clean-room screenshots (`DEMO-RIV` Riverside Depot) | Done | `docs/user-guide/images/guide-01-getting-started.webp` .. `guide-10-planner-glossary.webp` |
| `getGuideForScreen(fNumber)` standalone module | Done | `app/src/help/plannerGuidesMap.js` (59 screens mapped, 78/78 unit tests pass in `app/scripts/test-planner-guides.mjs`) |
| Permanent screen `F220` How-to Center | Done | `app/src/workspace/features/F220.js`, `app/src/workspace/windows/F220Window.jsx`, `app/src/workspace/windows/f220.css`, `app/src/workspace/catalog.js`, `app/scripts/fid-lock.json`, `app/src/workspace/logic/{menuBar,commands,projectWindow,whatsNew}.js` |
| Live Playwright walkthrough & QA findings | Done | `docs/qa/guide-walkthrough-findings.md` (logged GWF-01..GWF-03; 0 fixes made to unrelated UI per task boundary) |
| Playwright E2E at `1440x900` & `390x844` | Done | `app/scripts/test-planner-guides-e2e.mjs` (19/19 pass, 0 pageerror, 0 console errors, 0 horizontal overflow) |

## Open items (owned by sibling workers)

- **Onboarding worker:** Wire `?` buttons on workspace screens to `openGuideForScreen(app, fNumber)` / `getGuideForScreen(fNumber)` from `app/src/help/plannerGuidesMap.js`.
- **Bugfix worker:** Resolve `GWF-01` (`Ctrl+K` prefix match ranking `F174` above `F17`), `GWF-02` (unpadded `?r=3` deep-link for single-digit `F03`), and `GWF-03` (`desk-update.sh` building `site/docs-dist/` for `/docs/`).
