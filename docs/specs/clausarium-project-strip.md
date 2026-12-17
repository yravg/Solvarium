# Clausarium-Style 1-Project Multi-Tab Strip, Browser-Tab Isolation & Top-Left Real/Demo Project Switcher

- **Item:** 149 (Stage 1 — Audit, Architecture Spec & `/spec-to-canvas` Design Boards)
- **Status:** Stage 1 Spec & Canvas Complete (implementation queued for Stage 2)
- **Branch:** `yravg/clausarium-project-strip-stage1` (branched from `origin/main` `ce4d25cad`)
- **Canvas Boards:** `docs/design/clausarium-project-strip-canvas/project/Main.dc.html` (`S01`..`S03` + `Index.dc.html`)
- **Handoff:** `docs/handoff/clausarium-project-strip.md`
- **Out of Scope:** Simple mode workflows (tracked separately in Item 148); modifying `yravg/Clausarium` (strictly read-only reference); changing permanent `F<n>` screen IDs (`fid-lock.json`).

---

## 1. Executive Summary & User Outcome

Today in Solvarium, the sub-menubar strip (`.wq-toprow`) mixes **cross-project switching** (`DocTabs.jsx` `wq-tab-<cid>` and `QuickStrip.jsx` `wq-bc-project`) with navigation, while active project state and open tabs live in global `localStorage` (`airl.projects.v1.session`, `airl.ws.U08.tabs.v1:<user>`). As a result:
1. Users can accidentally switch to a completely different project from the strip directly under the menu bar.
2. Users cannot keep multiple view/screen tabs (Gantt, WBS, Resources, Critical Path, Risk, EVM, Schedule Chat `F217`, Skills `F206`, Compare, Reports) open inside one focused project.
3. Opening a second browser tab on Project B (or Version 2 of Project A) overwrites global `localStorage`, clobbering Browser Tab 1's active project and open tabs on reload.
4. The top-left project switcher (`Header.jsx`) lacks Clausarium's clear visual separation between **Real Projects** and **Demo Projects** and lacks **"Open in new browser tab"** actions.

This specification ports Clausarium's proven 1-project workspace shell model into Solvarium (for both **Modern** and **Classic/P6** chrome):
- **1 browser tab = 1 active project** (focused context).
- **Sub-menubar strip = 1-project multi-tab view strip** (screens/views/documents inside the active project; zero cross-project switching).
- **Project switching happens ONLY** in the **top-left Real/Demo Project Switcher** or the **Projects window** (`#tab=projects`), both supporting in-tab switch and **"Open in new browser tab"** (`Cmd`/`Ctrl`-click, middle-click, or explicit button).
- **Version / cut-off switching** of the *same* active project stays 1-click accessible via a compact **Version dropdown** next to the top-left project switcher and a **right-click context menu** (`Switch version...`, `Open version in new browser tab`, `Compare with Baseline`).
- **Strict per-browser-tab isolation** via URL hash/query (`#p=&v=&tab=&r=`) + per-tab `sessionStorage` (`solv.tabState.v1`), so Tab 1 and Tab 2 never clobber each other.

---

## 2. Exact Clausarium Reference Mapping (Read-Only Audit)

Inspected in `/Users/ricodmarlon/Developer/github/yravg/Clausarium` (read-only):

| Clausarium File | Pattern / Mechanism Audited | How Solvarium Adapts It |
|---|---|---|
| `app/src/core/projects-demo.js` (`projectSwitcherGroups`, `mergeProjects`, `scopeActive`) | Pure function splitting project rows into labelled `Real projects` (`kind: 'real'`, badge `REAL`) and `Demo projects` (`kind: 'demo'`, badge `DEMO`) groups + `View all` footer; omits empty groups. | New pure module `app/src/workspace/logic/projectSwitcher.js` splitting Solvarium's `projRows` + clean-room `CATALOG` demos (including approved `DEMO-MEUPREDIO` training; zero proprietary third-party demos) into `Real Projects` and `Demo Projects`, plus per-row `"Open in new browser tab"` URL helper. |
| `app/src/canvas/CanvasApp.jsx:139-244` (`ProjectKindIcon`, `Drop`, `DropItem`) | Top-left header button `.cl-proj` opens `.cl-drop.cl-drop-projects` with `.cl-dgn-dot` (`real`/`demo`), folder vs flask SVG icons, active checkmark `.cl-di-chk`, and `.cl-proj-tag` (`REAL`/`DEMO`). | Upgrade `Header.jsx` (`switcher` in both Grouped and Flat modes) and `p6mode/Bar.jsx` (Classic/P6 chrome) to render the same Real/Demo visual hierarchy using Solvarium CSS tokens (`--accent`, `--warn`, `--panel`, `--line`). |
| `app/src/canvas/canvas-app.css:801-895` | `.cl-drop-projects` layout (`min-width: 268px`, `max-width: 360px`), `.cl-dgn-dot.real/.demo`, `.cl-proj-tag.real/.demo`, and active header pill styling `.cl-proj[data-project-kind="demo"]`. | Token-only CSS in `app/src/workspace/quick/quick.css` / `app/src/views/header-deck.css` (`0` raw hex, `0` raw `font-size: Npx` outside token files). |
| `app/src/core/top-tabs.js` (`normalizeTab`, `ensureTab`, `closeTab`, `closeOtherTabs`, `groupTopTabs`, `MAX_TOP_TABS = 14`, `tagForScreen`, `tabMetaFor`) | Immutable pure state machine for open view tabs inside 1 active project: deduplicates by tab ID, oldest-first eviction at cap 14, defensive JSON parsing, enforces `tabs.length > 1` close guard, 3-letter kind tone pills, searchable quick-open list. | New pure module `app/src/workspace/logic/viewTabs.js` scoped to the browser tab's `sessionStorage` (`solv.tabState.v1`, namespaced by project), supporting Solvarium's main views (`gantt`, `dash`, `data`, `risk`, `timecost`, `forensics`, `reports`, etc.) and permanent `F<n>` screens (`F217`, `F206`, `F173`, `F212`, `F215`, `U08`). |
| `app/src/canvas/CanvasTopTabs.jsx` + `canvas-app.css:427-720` | Multi-tab strip portalled into `.wq-toprow` (`.cv-toptabs-host`): hides redundant project crumb because header's `button.cl-proj` shows the active project; renders 3-letter kind tone badge + label + close `×`, middle-click close (`onAuxClick`), `+` searchable popover with category filter pills (`All` / `Screens` / `Documents`) and `"Close other tabs"` footer. | New component `app/src/workspace/quick/ViewTabs.jsx` replacing cross-project `DocTabs.jsx` in `.wq-toprow`, adding right-click tab menu (`Open in new browser tab`, `Float window`, `Pin ★`, `Close`, `Close others`, `Close to right`) and overflow handling. |
| `app/src/core/home-work-tabs.js` + `app/src/screens/home/HomeWorkPane.jsx` | Browser/work tab helpers and pop-out `window.open(..., '_blank', 'noopener')`. | Fire `window.open(url, '_blank', 'noopener')` **synchronously inside the click handler** (wrapped in `try/catch`) so browser popup blockers never intercept it. |
| `app/scripts/test-top-tabs.mjs` | Pure-core `node:test` test pattern with in-memory `memStorage()` covering deduplication, cap eviction, close-neighbor selection, last-tab guard, and persistence. | Mirror this exact `node:test` + `memStorage()` pattern in `app/scripts/test-clausarium-strip.mjs` for `viewTabs.js`, `projectSwitcher.js`, and `tabIsolation.js`. |
| `app/src/canvas/screens/S07.jsx` | Projects Home separating Real vs Demo project lists clearly. | Enhance `app/src/projects/ProjectsTab.jsx` so every Real and Demo project card/version row has an explicit `"Open in new browser tab"` action + `Cmd`/`Ctrl`-click / middle-click support. |

> **Vocabulary split (Clausarium & Solvarium standard):** A **Screen** is a permanent `F<n>` workspace unit (`fid-lock.json`, e.g., `F217`, `F206`, `U08`); a **tab** is the UI strip control inside `.wq-toprow` that activates or closes a view/screen inside the active project.

> **Net-new Solvarium improvement over Clausarium:** Clausarium stores open tabs in one global `localStorage` key (`cl.topTabs.v1`) shared across browser tabs and relies only on URL params for content isolation. Solvarium upgrades this to **true per-browser-tab isolation**: active project, active version, and open view tabs live in per-tab `sessionStorage` (`solv.tabState.v1`, namespaced by project) paired with URL params (`#p=<code>&v=<label>&tab=<view>&r=<F##>`), so two browser tabs on different projects or different versions of the same project never clobber each other.

---

## 3. Solvarium Current-State Audit (Files & Root Causes)

| Area | Current Solvarium File(s) | Current Behaviour / Defect |
|---|---|---|
| Sub-menubar project strip | `app/src/workspace/quick/DocTabs.jsx`, `app/src/workspace/logic/docTabs.js`, `app/src/workspace/quick/QuickCore.jsx:268-271` | `.wq-toprow` mounts `DocTabs` showing tabs for multiple **projects/versions** stored in global `localStorage` (`airl.ws.U08.tabs.v1:<user>`). Clicking a tab switches projects. |
| Breadcrumb project menu | `app/src/workspace/quick/QuickStrip.jsx:27-33, 58-59` | `wq-bc-project` opens `projectMenu` switching across `st.projRows` directly from the sub-menubar strip. |
| Top-left switcher | `app/src/views/Header.jsx:247-262, 389-412` | Flat `switch-menu` mixes datasets, projects, and import templates without Real vs Demo visual separation or `"Open in new browser tab"`. Right-click `switcher-context` has only 3 items (missing `Switch version...` and `Open version in new browser tab`). |
| Global active-project pointer | `app/src/projects/store.js:510`, `app/src/App.jsx:184-198`, `app/src/state/projects.js:65-93` | `projApi.setSession(p.id, cutoff.id)` writes global `localStorage` key `airl.projects.v1.session`. `App.jsx` runs `reopen()` before `viewUrlStart()`, so Browser Tab 2 overwrites `localStorage` and clobbers Browser Tab 1 on reload. |
| URL persistence | `app/src/state/viewUrl.js`, `app/src/workspace/logic/viewState.js` | Already encodes `#p=<code>&v=<label>&tab=<screen>&r=<F##>`, which is a strong foundation; needs per-tab `sessionStorage` pairing and `buildNewTabUrl()` helper. |
| Classic/P6 chrome | `app/src/workspace/p6mode/Bar.jsx`, `app/src/workspace/shell/HeaderNav.jsx` | Must inherit the exact same top-left Real/Demo switcher, Version dropdown, and `.wq-toprow` 1-project ViewTabs strip without breaking `F215`–`F217`, `F173`, `F206`, `F212`–`F214`, or Settings 9 pages. |

---

## 4. Numbered Requirements (`CPS01`..`CPS24`) & Coverage Matrix

| ID | Screen | Board | Status Today | Requirement |
|---|---|---|---|---|
| `CPS01` | `S01` | `CPS-01` | Partial | Top-left Project Switcher button displays active project code/name + `REAL`/`DEMO` visual kind styling (`data-project-kind="real\|demo"`, amber demo pill treatment). |
| `CPS02` | `S01` | `CPS-01` | Partial | Switcher dropdown cleanly separates **Real Projects** (accent dot, folder icon, `REAL` badge) and **Demo Projects** (amber dot, flask icon, `DEMO` badge; clean-room Solvarium demos + MeuPredio training only; zero proprietary third-party demos) + `View all projects` footer. |
| `CPS03` | `S01` | `CPS-01` | New | Every project row in the top-left switcher supports click-to-switch in the current tab, plus an explicit **"Open in new browser tab"** button and `Cmd`/`Ctrl`-click / middle-click support. |
| `CPS04` | `S01` | `CPS-01` | Partial | Compact **Version dropdown** sits beside the top-left active project switcher, listing ONLY versions/cut-offs of the **same active project** (e.g., `Baseline`, `Update 1`, `Update 2`), never other projects. |
| `CPS05` | `S01` | `CPS-01` | Partial | Right-click context menu on the active project badge or version pill offers **Switch version...**, **Open version in new browser tab**, **Save new version**, **Compare with Baseline (U08)**, and **Project properties**. |
| `CPS06` | `S01` | `CPS-01` | Built | Unsaved-changes guard (`Save version` / `Discard` / `Cancel`) protects in-tab project and version switches while allowing non-destructive `"Open in new browser tab"` without prompting. |
| `CPS07` | `S01` | `CPS-01` | Partial | Top-left switcher + Version dropdown work identically in **Modern (Grouped/Flat)** and **Classic/P6** chrome; `F215`–`F217`, `F173`, `F206`, `F212`–`F214`, Settings 9 pages, and Simple mode remain untouched. |
| `CPS08` | `S01` | `CPS-01` | New | Keyboard & WCAG AA/AAA compliance: `ArrowUp`/`ArrowDown`, `Enter`, `Escape` focus return, `aria-haspopup`, `aria-expanded`, `>= 4.5:1` contrast, CSS tokens only (`0` raw hex / `0` raw `font-size: Npx`). |
| `CPS09` | `S02` | `CPS-02` | New | Replace cross-project `DocTabs` in `.wq-toprow` under the menu bar with `ViewTabs` — a 1-project multi-tab strip for open screens/views/windows inside the active project. |
| `CPS10` | `S02` | `CPS-02` | Partial | **Remove project switching from the sub-menubar strip:** remove `wq-bc-project` project-switcher dropdown and cross-project tab switching from `.wq-toprow`; retain read-only WBS/Activity context & selection sum chip. |
| `CPS11` | `S02` | `CPS-02` | New | Each view tab renders a kind badge or permanent `F<n>` code (`GNT`, `WBS`, `RES`, `CPM`, `RSK`, `EVM`, `F217`, `F206`), concise label, active top accent bar, dirty dot (when applicable), and close `×` (at least 1 tab always stays open). |
| `CPS12` | `S02` | `CPS-02` | New | Tab interactions: click activates tab (updates `#tab=` / `r=F<n>`), middle-click (`auxclick` button 1) closes tab, `Cmd`/`Ctrl`-click opens that screen in a new browser tab pinned to the same project + version. |
| `CPS13` | `S02` | `CPS-02` | New | Right-click context menu on any view tab provides: **Open in new browser tab**, **Float window**, **Pin to favourites ★**, **Close**, **Close others**, and **Close tabs to right**. |
| `CPS14` | `S02` | `CPS-02` | New | `+` Add View Tab button opens a searchable picker popover (`All \| Views \| Tools & AI`) listing screens/windows inside the active project with `Open` badges and a `"Close other tabs"` footer. |
| `CPS15` | `S02` | `CPS-02` | New | Horizontal overflow handling (`overflow-x: auto`, scroll chevrons / overflow count when exceeding viewport width, `MAX_VIEW_TABS = 14`), `0` page horizontal overflow (`scrollWidth <= innerWidth + 2`) in Modern and Classic/P6 chrome. |
| `CPS16` | `S02` | `CPS-02` | Built | Solvarium Workspace Screen Law (18-Nov-2026) preserved 100%: permanent `F<n>` codes (`fid-lock.json`), floating windows (drag/resize/min/max/dock), favourite ★ stars, and `r=<n>` URL persistence. |
| `CPS17` | `S03` | `CPS-03` | New | Per-browser-tab state store in `sessionStorage` (`solv.tabState.v1`) stores `{ tabId, projectId, projectCode, cutoffId, versionLabel, activeViewId, openViewTabs[], activeRightWin }` independently per browser tab. |
| `CPS18` | `S03` | `CPS-03` | Partial | Deterministic boot precedence per browser tab: **1. Explicit URL (`#p=&v=&tab=&r=`) → 2. Tab `sessionStorage` (`solv.tabState.v1`) → 3. Global `localStorage` MRU fallback (fresh blank tab only)**, eliminating `reopen()` vs `viewUrlStart()` races. |
| `CPS19` | `S03` | `CPS-03` | New | Switching project or version in Browser Tab 2 mutates ONLY Tab 2's URL + `sessionStorage` (plus MRU hint for brand-new tabs), never clobbering Browser Tab 1's active project, version, or open view tabs. |
| `CPS20` | `S03` | `CPS-03` | Partial | Reloading any browser tab (`F5` / `Cmd+R`) restores that exact tab's project, version, active screen (`#tab=` + `r=F<n>`), and full `openViewTabs[]` strip. |
| `CPS21` | `S03` | `CPS-03` | New | Same-project multi-version isolation: Tab 1 on `PRJ-01 · Baseline` and Tab 2 on `PRJ-01 · Update 2` run simultaneously in separate browser tabs with independent version pills, view tabs, and URLs. |
| `CPS22` | `S03` | `CPS-03` | Partial | Projects Window (`#tab=projects`) displays separated **Real Projects** and **Demo Projects** shelves and adds an explicit **"Open in new browser tab"** button + `Cmd`/`Ctrl`-click / middle-click on every project card and version row. |
| `CPS23` | `S03` | `CPS-03` | Built | Side-by-side comparison (`U08` `openBeside` / `compareTarget`) remains fully functional via Version dropdown / right-click `"Compare with Baseline (U08)"` and the `Compare` view tab without needing cross-project `DocTabs`. |
| `CPS24` | `S03` | `CPS-03` | Partial | Clean migration & backward compatibility: legacy `#p=&v=&tab=&r=` deep links remain 100% valid; `u08.mjs`, `test-ws-w3.mjs`, `test-back-ui.mjs`, `test-first-run-ui.mjs` updated cleanly for `ViewTabs` + `tabIsolation` + `U08`. |

---

## 5. Multi-Browser-Tab State & URL Isolation Architecture

### 5.1 Storage Ownership Contract

| State | Storage Scope | Key | Shared Across Browser Tabs? |
|---|---|---|---|
| Saved projects library & version payloads | `localStorage` / Remote API | `airl.projects.v1`, `airl.projects.v1.p.<cid>` | Yes (shared project repository) |
| Last-opened MRU hint (for brand-new blank tabs ONLY) | `localStorage` | `airl.projects.v1.session` | Hint only (never overrides an active tab's `sessionStorage` or URL) |
| **Active project & version of THIS browser tab** | **`sessionStorage` + URL hash** | **`solv.tabState.v1`** + `#p=<code>&v=<label>` | **NO — strictly isolated per browser tab** |
| **Open view tabs inside THIS project** | **`sessionStorage`** | **`solv.tabState.v1`** (`openViewTabs[]`) | **NO — strictly isolated per browser tab** |
| **Active screen & front workspace window** | **`sessionStorage` + URL hash** | **`solv.tabState.v1`** + `#tab=<screen>&r=<F##>` | **NO — strictly isolated per browser tab** |

### 5.2 Deterministic Boot Precedence (`app/src/workspace/logic/tabIsolation.js`)

On `App` mount:
1. **Parse URL (`decodeView(location.hash, location.search)`):** If `view.project` is present, lock this browser tab's initial target to `{ projectCode: view.project, versionLabel: view.version || null, tab: view.tab, right: view.right }` and write it into `sessionStorage['solv.tabState.v1']`. **Skip** global `localStorage` `reopen()` so it can never race with or overwrite the URL target.
2. **Else read `sessionStorage['solv.tabState.v1']`:** If this tab already has a `tabState` (e.g., user pressed Reload `F5`/`Cmd+R` even if hash was stripped or partial), restore `tabState.projectId`, `tabState.cutoffId`, `tabState.openViewTabs`, `tabState.activeViewId`, and `tabState.activeRightWin`.
3. **Else (brand-new tab with no `#p=` and empty `sessionStorage`):** Fall back to existing `resumeChoice(projApi.session(), rows, now)` / blank start schedule, then stamp the resulting project/version into this tab's `sessionStorage['solv.tabState.v1']`.

### 5.3 Cross-Tab Non-Clobbering Invariants
- `window.addEventListener('storage', ...)` may refresh `projRows` (so newly saved versions appear in both tabs' Version dropdowns), **NEVER** switch `this._custom.proj` or `openViewTabs` in Tab 1 when Tab 2 calls `projOpen()`.
- Opening a project or version in a new browser tab uses a pure URL builder:
  ```js
  buildNewTabUrl(location.href, { project: row.code, version: cutoff.label, tab: targetTab || 'gantt', right: targetRight || null })
  // -> e.g. https://solvarium.tail314bf8.ts.net/app#p=PRJ-HV&v=Update+2&tab=gantt
  ```
  and opens via `window.open(url, '_blank', 'noopener')`.
- Switching projects *within* the same browser tab resets `openViewTabs` to `[defaultViewForProject]` (or restores that project's last view tabs cached in `tabState.perProjectTabs[projectId]`) so tabs from Project A never leak into Project B.

---

## 6. Removal & Migration Plan for Old Sub-Menubar Project Strip

1. **`app/src/workspace/quick/DocTabs.jsx`:** Replace mounting in `QuickCore.jsx:269` with `<ViewTabs app={app} />`. Keep `docTabs.js` pure helpers (`compareTarget`, `openBeside`) extracted into `app/src/workspace/logic/compareVersion.js` so `U08Window.jsx` and `commands.js` (`split-compare`) keep working with zero regressions.
2. **`app/src/workspace/quick/QuickStrip.jsx`:**
   - Remove `projectMenu` and the `wq-bc-project` project-switcher dropdown from `.wq-strip` (no accidental cross-project switching under the menu bar!).
   - Remove duplicate `wq-bc-version` from `.wq-strip` once the top-left Version dropdown next to `switcher` is live (or keep a read-only WBS › Activity › Σ Selection trail in `.wq-strip` when on Gantt/Data).
3. **Test Suite Migration (Zero Broken Tests):**
   - `app/scripts/ws-w3-ui/u08.mjs`: Update to open `U08` side-by-side compare via the Version dropdown / right-click menu (`Compare with Baseline (U08)`) and verify `ViewTabs` (`wq-viewtabs`, `wq-vtab-*`) for 1-project multi-tab switching.
   - `app/scripts/test-ws-w3.mjs`: Keep `compareTarget` / `openBeside` unit tests; add pure unit tests for `viewTabs.js`, `projectSwitcher.js`, and `tabIsolation.js`.
   - `app/scripts/test-back-ui.mjs`, `app/scripts/test-first-run-ui.mjs`, `app/scripts/test-gantt-lens-ui.mjs`, `app/scripts/test-ui-wave-ui.mjs`: Update selectors that waited on `wq-bc-project` to check `[data-testid="switcher-name"]` / `[data-testid="version-picker"]`.

---

## 7. Phase 2 Build Wave Plan (For Stage 2 Execution)

| Wave | Scope | Files | Verification Gate |
|---|---|---|---|
| **Wave 1: Pure Core & Isolation** | `projectSwitcher.js` (Real/Demo grouping + `buildNewTabUrl`), `viewTabs.js` (1-project multi-tab state machine), `tabIsolation.js` (`sessionStorage` boot precedence + non-clobbering), `compareVersion.js` | `app/src/workspace/logic/{projectSwitcher,viewTabs,tabIsolation,compareVersion}.js`, `app/src/state/{projects,viewUrl}.js`, `app/src/App.jsx` | Unit tests (`npm run test:rules`, `npm run typecheck`, new `test-clausarium-strip.mjs`) |
| **Wave 2: Top-Left Switcher & Version UX** | Clausarium-style Real/Demo `ProjectSwitcher` + `VersionPicker` + right-click context menu in Modern (`Header.jsx`) and Classic/P6 (`p6mode/Bar.jsx`); `"Open in new browser tab"` in `ProjectsTab.jsx` | `app/src/views/Header.jsx`, `app/src/workspace/p6mode/Bar.jsx`, `app/src/projects/ProjectsTab.jsx`, `app/src/views/header-deck.css` | `npm run test:design-tokens`, Playwright check of Real/Demo groups, Version dropdown, right-click menu, `0` page errors |
| **Wave 3: 1-Project Multi-Tab View Strip** | `ViewTabs.jsx` in `.wq-toprow` (tabs, `F<n>`/kind badges, dirty dot, `×`, middle-click, right-click menu, `+` searchable picker, overflow), remove cross-project switching from `QuickStrip.jsx` & `QuickCore.jsx` | `app/src/workspace/quick/{ViewTabs.jsx,QuickCore.jsx,QuickStrip.jsx,quick.css}`, `app/src/workspace/windows/U08Window.jsx` | Playwright E2E multi-tab + multi-browser-tab isolation test (`2` Playwright pages in same context proving zero clobbering on reload), `npm run build`, `test:design-tokens` |
| **Wave 4: Migration, Regression & Dual Review** | Migrate `u08.mjs` / `test-ws-w3.mjs` / `test-first-run-ui.mjs`, verify Modern + Classic/P6 + `F215`–`F217` + Simple untouched, Spekin spec + standards dual review | `app/scripts/ws-w3-ui/u08.mjs`, `app/scripts/test-ws-w3.mjs`, `docs/handoff/clausarium-project-strip.md` | Full fast gate + live Playwright proof + dual review |
