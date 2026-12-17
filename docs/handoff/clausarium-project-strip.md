# Handoff: Clausarium-Style 1-Project Multi-Tab Strip, Browser-Tab Isolation & Top-Left Real/Demo Project Switcher (Item 149)

## Continue Prompt (Paste into Any Agent to Resume Stage 2)

```text
Repo: yravg/Solvarium
Branch: yravg/clausarium-project-strip-stage1 (Stage 1 committed; branch Stage 2 from here or merge Stage 1 first)
Read first:
  1. docs/specs/clausarium-project-strip.md (full architecture spec, CPS01..CPS24 coverage matrix, Clausarium read-only audit, sessionStorage isolation contract, migration plan)
  2. docs/design/clausarium-project-strip-canvas/canvas-states.json (11 buildable states across S01..S03)
  3. docs/handoff/clausarium-project-strip.md (this file)

Next step (Stage 2 Build):
  Execute Waves 1 -> 4 in docs/specs/clausarium-project-strip.md §7:
  - Wave 1: Pure cores app/src/workspace/logic/{projectSwitcher,viewTabs,tabIsolation,compareVersion}.js + boot/URL isolation in App.jsx, state/viewUrl.js, state/projects.js + unit tests (test-clausarium-strip.mjs).
  - Wave 2: Top-left Real/Demo Project Switcher + Version dropdown + right-click context menu in Header.jsx & p6mode/Bar.jsx + Open in new browser tab in ProjectsTab.jsx.
  - Wave 3: 1-project ViewTabs.jsx in .wq-toprow (replacing cross-project DocTabs & removing wq-bc-project from QuickStrip.jsx) + overflow + right-click menu + searchable + picker.
  - Wave 4: Migrate u08.mjs, test-ws-w3.mjs, test-back-ui.mjs, test-first-run-ui.mjs; verify Modern + Classic/P6 + F215..F217 + Simple untouched; run 2-tab Playwright isolation proof.

Checks that must pass:
  - npm run test:rules, npm run typecheck, npm run test:design-tokens, npm run build (0 warnings)
  - node app/scripts/test-clausarium-strip.mjs (pure unit tests with memStorage)
  - 2-page Playwright E2E in same BrowserContext proving Tab 2 opening Project B or Version 2 never clobbers Tab 1 on reload (0 page errors, 0 horizontal overflow).
```

---

## Status Table

| Stage / Deliverable | Status | Evidence / Path |
|---|---|---|
| Clausarium read-only audit | `done` | `app/src/core/{projects-demo,top-tabs,home-work-tabs}.js`, `app/src/canvas/{CanvasApp,CanvasTopTabs,canvas-app.css}`, `app/src/canvas/screens/S07.jsx`, `app/scripts/test-top-tabs.mjs` |
| Solvarium current-state audit | `done` | `app/src/workspace/quick/{DocTabs,QuickStrip,QuickCore}.jsx`, `app/src/workspace/logic/{docTabs,viewState}.js`, `app/src/views/Header.jsx`, `app/src/projects/store.js`, `app/src/state/{projects,viewUrl}.js`, `app/src/App.jsx` |
| Architecture Spec & Coverage Matrix (`CPS01`..`CPS24`) | `done` | `docs/specs/clausarium-project-strip.md` (24 requirements, 100% mapped across `S01`..`S03`) |
| Live Before Captures (`1600x900`) | `done` | `docs/design/clausarium-project-strip-canvas/project/img/{before-switcher,before-strip,before-projects}.png` from `http://127.0.0.1:33035/app` (`ce4d25cad`) |
| `/spec-to-canvas` Design Boards & Manifest | `done` | `docs/design/clausarium-project-strip-canvas/project/{Main,Index,CPS-01-switcher-version,CPS-02-view-tab-strip,CPS-03-tab-isolation-projects}.dc.html` + `canvas-states.json` (3 boards, 11 states) |
| Stage 1 Verification Gates | `done` | `lint_boards.mjs`: 3/3 pass; `tastemaker slop-scan.mjs`: `score 99 (A) · 0 errors · 0 warnings · 3 info`; `contrast.mjs`: 8/8 pairs AA/AAA (`5.59:1`..`17.93:1`); `render_boards.mjs`: 5/5 ok (`0` overflow, `0` broken images, `0` console errors) |
| Stage 2 App Implementation (Waves 1–4) | `open` | Queued for Stage 2 (not started in Stage 1 per scope) |

---

## Canvas Artifacts

- **Generator (single source of truth):** `docs/design/clausarium-project-strip-canvas/build.mjs`, `boards.mjs`, `kit.mjs`, `sample-cps.js`, `heights.json`
- **Boards (`project/`):**
  - `Main.dc.html` (Cover & Status Board)
  - `Index.dc.html` (`CPS01`..`CPS24` Feature Index)
  - `CPS-01-switcher-version.dc.html` (`S01`: Top-Left Real/Demo Switcher & Version Dropdown / Right-Click, 4 states)
  - `CPS-02-view-tab-strip.dc.html` (`S02`: 1-Project Multi-Tab View Strip Under Menubar, 4 states)
  - `CPS-03-tab-isolation-projects.dc.html` (`S03`: Multi-Browser-Tab Isolation & Projects Window Integration, 3 states)
- **Manifest:** `docs/design/clausarium-project-strip-canvas/canvas-states.json` (3 boards, 11 states)
- **Note on Claude Design publishing:** No Claude Design artifact MCP tool is present in this worker environment; all `.dc.html` files and `canvas.json` are generated in standard Claude Design v3 format under `docs/design/clausarium-project-strip-canvas/project/` ready for upload or local preview.

---

## Verification Output (Exact)

1. **`lint_boards.mjs`:** `ok CPS-01-switcher-version.dc.html`, `ok CPS-02-view-tab-strip.dc.html`, `ok CPS-03-tab-isolation-projects.dc.html` → `3/3 boards pass`, `manifest: 3 boards, 11 states -> docs/design/clausarium-project-strip-canvas/canvas-states.json`.
2. **`tastemaker slop-scan.mjs`:** `tastemaker scan · 5 files · score 99 (A) · 0 errors · 0 warnings · 3 info`.
3. **`tastemaker contrast.mjs`:** `#F8FAFC/#162238 15.21:1 AAA`, `#075E5D/#E6F4F3 6.72:1 AA`, `#7A4900/#FDF6E3 7.00:1 AAA`, `#FFFFFF/#0A7473 5.59:1 AA`, `#171717/#FFFFFF 17.93:1 AAA`, `#475569/#FFFFFF 7.58:1 AAA`, `#171717/#FFC91B 11.63:1 AAA`, `#FFFFFF/#1B2A4A 14.22:1 AAA`.
4. **`render_boards.mjs`:** `CPS-01-switcher-version.dc.html 3036 ok`, `CPS-02-view-tab-strip.dc.html 2799 ok`, `CPS-03-tab-isolation-projects.dc.html 3000 ok`, `Index.dc.html 1000 ok`, `Main.dc.html 1000 ok` (`0` overflow, `0` broken images, `0` console/page errors).

---

## What Was Not Done / Open Notes

- **App code:** Intentionally untouched in Stage 1 (spec & design boards only).
- **Simple mode:** Out of scope (tracked separately in Item 148).
- **Clausarium repo:** Strictly read-only; zero files modified in `/Users/ricodmarlon/Developer/github/yravg/Clausarium`.
- **Unchecked:** Live interactive Stage 2 E2E harness (runs in Stage 2 after app code lands).
