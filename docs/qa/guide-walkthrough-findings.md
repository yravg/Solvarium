# Planner User Guide — Live Walkthrough QA Findings

Date: 2026-12-18  
Tested against: Local Vite build (`http://127.0.0.1:4189/demo`) + Tailscale desk (`https://solvarium.tail314bf8.ts.net`) at `1440x900` using clean-room demo data (`DEMO-RIV` Riverside Depot — new build).

Per task boundaries, UI/infrastructure defects discovered while walking through the 10 planner workflows are logged here for the bugfix worker rather than patched in this PR.

## Findings

| ID | Severity | Area | Status | Observation | Resolution |
|---|---|---|---|---|---|
| **GWF-01** | Medium | Command Palette (`Ctrl+K`) | **Resolved** | Searching an exact two-digit F-number (`F17`) ranked a prefix-matching three-digit screen (`F174 Community`) above the exact match (`F17 Resource master table`). | Boosted exact `featureId` matches (including unpadded single-digit `F3` → `F03`) in `app/src/workspace/logic/commands.js` `searchCommands` (`+110` score). Covered in `app/scripts/test-help-guide-links.mjs` & live Playwright E2E. |
| **GWF-02** | Low | Deep-link URL (`?r=<n>`) | **Resolved** | Unpadded single-digit `?r=3` (and `?r=7`) did not open `F03` (Calendars) or `F07` (Gantt) because catalog IDs for single digits are zero-padded (`F03`, `F07`). | Updated `normRight` in `app/src/workspace/logic/viewState.js` to accept 1–3 digits and zero-pad single digits (`?r=3` → `F03`, `?r=7` → `F07`). Covered in `app/scripts/test-help-guide-links.mjs` & live Playwright E2E. |
| **GWF-03** | Medium | Tailscale desk `/docs/` static mount | **Resolved** | `GET https://solvarium.tail314bf8.ts.net/docs/` returned `404 {"error":"docs directory not found"}` because `desk-update.sh` ran `vite build` without running `node site/build-docs.mjs` to populate `site/docs-dist/`. | Added `build:docs` and `postbuild` in `app/package.json` so every `npm run build` populates `site/docs-dist/`, and updated `desk-update.sh` to build docs and restart `.app`. Verified HTTP 200 on `/docs/` and `/docs/15-baselines-and-compare.html`. |

## Clean checks during walkthrough

- **0 `pageerror`** and **0 console errors** across all 10 workflows (`F11`, `F16`, `F21`, `F03`, `F07` + `F9`, `F10`, `F209`, `F36`, `F218`, `F219`, `F113`, `F12`, `F47`, `F159`, `F92`) and Simple Mode.
- **0 horizontal overflow** (`scrollWidth <= innerWidth + 2`) on all tested windows at `1440x900`.
- All 10 task workflows completed cleanly on `DEMO-RIV` (Riverside Depot — new build, 30 activities, 6 crews).
