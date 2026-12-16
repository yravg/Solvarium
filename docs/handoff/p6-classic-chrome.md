# Handoff: Classic Primavera P6 / OpenXER Full Chrome in P6 Mode

```text
CONTINUE PROMPT (paste into any agent to resume Wave 1 build):
Repo: yravgSolvarium | Branch: feat/p6-classic-chrome-canvas (or new branch off main after Stage 1 PR merges)
Read first:
  1. docs/plans/p6-classic-chrome.plan.md
  2. docs/requirements/p6-classic-chrome.prd.md (P6R-01..P6R-24)
  3. docs/roadmap/p6-classic-chrome.md
  4. docs/design/p6-classic-chrome-canvas/canvas-states.json
Next step: Start Wave 1 implementation (P6R-01..P6R-07, P6R-20..P6R-24) — add --p6c-chrome-* tokens to app/src/styles.css :root (plus dark-slate overrides), add header.p6Chrome ('classic' | 'modern') to app/src/workspace/logic/panels.js sanitize() + data-p6-chrome on .ws-host in WindowHost.jsx, style compact 66px silver-slate Ribbon + 24px Menu Bar & 22px dense dropdowns, and expose independent Chrome / Ribbon Style switcher in Visual Template/Layout Switcher & Ribbon bar.
Checks that must pass (Node v24.24.0): npm run test:design-tokens, npm run test:prd-record, npm run test:rules, npm run test:p6mode, npm run test:fast, npm run build, plus Playwright verification proving Ribbon <= 68px, 0 pageerrors, 0 horizontal overflow, Item 117 panes closed by default, and 0 leakage into Standard/Spider/Simple modes.
```

---

## 1. Status Table

| Stage / Wave | Scope | Status | Evidence |
|---|---|---|---|
| **Stage 1: Plan, Roadmap, PRD & `/spec-to-canvas`** | `docs/plans/p6-classic-chrome.plan.md`, `docs/roadmap/p6-classic-chrome.md`, `docs/requirements/p6-classic-chrome.prd.md` (`P6R-01`..`P6R-24`), `prd-record.json` & `PRD-RECORD.md`, `docs/design/p6-classic-chrome-canvas/` (4 boards + Main + Index + `canvas-states.json` + 4 real `1600×900` Before screenshots) | `done` | `lint_boards`: 4/4 pass; `render_boards`: 6/6 ok (0 console errors, 0 broken images, 0 overflow); Tastemaker slop-scan: 99 (A), 0 errors, 0 warnings; WCAG AAA 7.58:1–16.27:1 light / 5.17:1–11.87:1 dark-slate; `npm run test:prd-record`, `test:rules`, `test:design-tokens`, `test:fast` all pass |
| **Wave 1: Classic Ribbon, Menu Bar & Switching** | `--p6c-chrome-*` tokens, `header.p6Chrome` + `sanitize()`, compact 66px beveled Ribbon (~32.6% height saved vs 98px Before), 24px Menu Bar & 22px dense dropdowns, Visual Switcher & Ribbon Classic/Modern control, 5-theme harmonization, strict P6 isolation | `open` | Ready to build after Stage 1 PR approval |
| **Wave 2: Classic Bottom Details (`P6BP`) & Status Bar** | Raised folder-style desktop tabs, compact beveled `Details \| Trace Logic \| Usage Profile \| Usage Sheet` switcher, dense 3–4 col form grid (`22px` inset inputs), compact spreadsheet mini-tables, classic 22px etched-cell Status Bar | `open` | Planned after Wave 1 |
| **Wave 3: Classic Left/Right Panes & P6 Modal Dialogs** | Item 117 default-closed panes respected; on-demand Left Navigator (`24px` header, boxed `-`/`+`, `22px` rows, `#1D4E89` selection) + beveled Left Rail, Right 2-column Property Grid (clean Agent tab), `28px` `#1B3B6F` title bars on `F9`/`F44`/`F24`/`F209`/`F211` | `open` | Planned after Wave 2 |

---

## 2. Canvas Assets & Local Rebuild
- Generator (single source of truth): `docs/design/p6-classic-chrome-canvas/build.mjs`
- Boards: `docs/design/p6-classic-chrome-canvas/project/{Main,Index,P6R-01-classic-ribbon-menus,P6R-02-classic-bottom-details,P6R-03-classic-panes-dialogs,P6R-04-classic-vs-modern-switch}.dc.html`
- Manifest: `docs/design/p6-classic-chrome-canvas/canvas-states.json` (4 boards, 16 buildable states)
- Before captures (`1600×900`, `origin/main` `3f2209ee1`): `docs/design/p6-classic-chrome-canvas/project/img/b-p6-{ribbon,menu-dropdown,bottom-details,panes}.png`
- Rebuild locally: `node docs/design/p6-classic-chrome-canvas/build.mjs`

---

## 3. Open Decisions & Notes
- **Scope Isolation Honored:** Zero edits to `app/src/**` or `engine-rs/**` in Stage 1 PR so it merges cleanly alongside parallel workers on Items 115 and 117.
- **Not Checked in Stage 1:** Live Claude Design cloud artifact upload (offline/repo `.dc.html` generator + `render_boards` + `lint_boards` verified locally; publish to Claude Design if owner wants cloud comments).
