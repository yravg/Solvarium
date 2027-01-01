# Toolbar, menubar, context menu and floating-window layering (31 Dec 2026)

Owner design feedback on the served desk (DEMO-RIV · Update 1, 1764×1000): "the toolbar and menu bar sometimes on top of any right click or floating window". Evidence marked `div.export-menu.rb-tb-pop.rb-tb-ctx` (z-index 80) over the ribbon.

## Cause

- `.gtop` was a stacking context at z-index 95 (`app/src/styles.css`), raised above `.ws-layer` (80) by PEF-02 (PR #123). Every floating window in the top 170 px was painted under the title row, menubar and ribbon.
- The ribbon right-click palette (`ToolbarsPop`, `.rb-tb-ctx`) and the toolbar buttons popover (`rb-tb-pop`) portals sat at 80, under `.gtop` (95), so their first rows ("Style / Ribbon / All toolbars") were clipped by the ribbon.
- P6 menubar dropdowns (`ContextMenu` → `.wq-cm`, 310) were rendered inside `.p6bar` (z 9) inside `.gtop`, so lowering the band alone would have dropped them under floating windows (PEF-02 again).
- Inline header/toolbar popovers sat at z-index 50 (`.export-menu`, `.pop`) inside the band; the status-bar and rail export menus sat at 80.

## Fix

- `.gtop` is no longer a stacking context (`z-index: auto`). `.ws-layer` (80) now paints floating windows over the title row, menubar and ribbon, as its comment in `ws.css` always described.
- The band's dropdowns keep PEF-02's intent (clickable over floating windows) by their own z-index above the window layer: `.export-menu` and `.pop` 50 → 95, `.toast` 80 → 95, `.menu-backdrop` 40 → 90, ribbon pops `rb-ctx-pop` / `rb-tb-pop` / `rb-tb-ctx` 80 → 95, `hdr-layouts-menu` non-compact 80 → 95, rail `.ws-rail-acts .export-menu` 80 → 95; the inspector panes menu drops its inline 80 and takes `.ws-ctx` (97).
- The shared `ContextMenu` (`app/src/workspace/quick/ContextMenu.jsx`) portals to `document.body`, so a menu opened inside any band stacking context (P6 bar `.p6bar` z 9) still stacks at 310 over windows.
- `test-planner-e2e-friction.mjs` PEF-02 now asserts the new contract instead of `.gtop > .ws-layer`.

## Evidence

- Local Vite dev servers, isolated Playwright contexts, New UI: floating F09 dragged to top 44 — title bar hit-test returns `.ws-title` inside `.ws-win` (baseline: `hdr-right-extras`, floating window covered). `oe-drop` (z 140), header settings menu (z 95) and ribbon right-click `rb-tb-ctx` (z 95) each hit-test inside the popup over the band/float (baseline popover hit = `rb-sp`, ribbon).
- `test-planner-e2e-friction-ui.mjs` PASS (desktop PEF-01..PEF-11 incl. P6 Tools menu over floating F209, beginner, mobile 390×844).
- `test-nav-option-e-ui.mjs` PASS 1440×900; `test-compact-workspace-deck-ui.mjs` PASS; `test-header-project-actions-ui.mjs` PASS.
- `test-planner-e2e-friction.mjs` 10/10, `test-ribbon-menus.mjs` PASS, `test:workspace` 21490 checks, `test:shell`, `test:rules`, `test:design-tokens`, `test:css-raw-ratchet`, `test:fid-lock`, `test:jsx-literals`, `check-dead`, `typecheck`, `npm run build` all PASS.
