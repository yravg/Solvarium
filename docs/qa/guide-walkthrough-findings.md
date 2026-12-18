# Planner User Guide — Live Walkthrough QA Findings

Date: 2026-12-18  
Tested against: Local Vite build (`http://127.0.0.1:4189/demo`) + Tailscale desk (`https://solvarium.tail314bf8.ts.net`) at `1440x900` using clean-room demo data (`DEMO-RIV` Riverside Depot — new build).

Per task boundaries, UI/infrastructure defects discovered while walking through the 10 planner workflows are logged here for the bugfix worker rather than patched in this PR.

## Findings

| ID | Severity | Area | Observation | Steps to reproduce |
|---|---|---|---|---|
| **GWF-01** | Medium | Command Palette (`Ctrl+K`) | Searching an exact two-digit F-number (`F17`) ranks a prefix-matching three-digit screen (`F174 Community`) above the exact match (`F17 Resource master table`), so pressing `Enter` opens `F174` instead of `F17`. | 1. Open `/demo` in Full/Modern mode. 2. Press `Ctrl+K`, type `F17`, press `Enter`. 3. Observe `F174 Community` opens instead of `F17 Resource master table`. |
| **GWF-02** | Low | Deep-link URL (`?r=<n>`) | Unpadded single-digit `?r=3` (and `?r=7`) does not open `F03` (Calendars) or `F07` (Gantt), because catalog IDs for single digits are zero-padded (`F03`, `F07`). | 1. Navigate to `/demo?r=3`. 2. Observe no floating `F03 Calendars` window opens (whereas `?r=16` opens `F16` and `?r=209` opens `F209`). |
| **GWF-03** | Medium | Tailscale desk `/docs/` static mount | `GET https://solvarium.tail314bf8.ts.net/docs/` returns `404 {"error":"docs directory not found"}` because `desk-update.sh` runs `vite build` for `app/` but does not run `node site/build-docs.mjs` to populate `site/docs-dist/` that `solvarium-server` serves at `/docs/*`. | 1. `curl -i https://solvarium.tail314bf8.ts.net/docs/`. 2. Observe HTTP 404. (Running `node site/build-docs.mjs` in the desk checkout builds `site/docs-dist/`.) |

## Clean checks during walkthrough

- **0 `pageerror`** and **0 console errors** across all 10 workflows (`F11`, `F16`, `F21`, `F03`, `F07` + `F9`, `F10`, `F209`, `F36`, `F218`, `F219`, `F113`, `F12`, `F47`, `F159`, `F92`) and Simple Mode.
- **0 horizontal overflow** (`scrollWidth <= innerWidth + 2`) on all tested windows at `1440x900`.
- All 10 task workflows completed cleanly on `DEMO-RIV` (Riverside Depot — new build, 30 activities, 6 crews).
