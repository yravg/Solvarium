# Planner End-to-End Walkthrough & Friction Log (2026-12-18)

Live Playwright walkthrough against `https://solvarium.tail314bf8.ts.net/demo` at `1440×900` and `390×844`.

## Walkthroughs Executed

1. **Persona A — Primavera P6 Site Planner Weekly Job:**
   - First-run role select (`Primavera P6`), switch app mode (`Mode: Solvarium` → `Mode: Primavera P6`)
   - Import clean-room P6 XER (`app/bench/fixtures/sample-100.xer`) and clean-room MS Project XML (`Harbor Berth Cleanroom`) via `File → Import...` (`F16`)
   - Open clean-room training/demo project, review WBS / Activities / Relationships on Gantt & Data tabs
   - Run `F9` (Schedule) and inspect critical path & status bar
   - Open `Project → Maintain Baselines...` (`F209`), create a baseline, assign it, test Restore & Delete
   - Open `F218` Weekly Progress Update & Field Look-Ahead (Data Date, Actual Start/Finish, Remaining Duration, % Complete, 3-week look-ahead)
   - Open `F219` What-If Recovery & Delay Impact (TIA)
   - Export XER and reports back out
2. **Persona B — Complete Beginner:**
   - Fresh session (`localStorage` empty), choose `New` role in welcome modal
   - Follow 6-step `Start here` checklist (`Open demo`, `Import file`, `Open Gantt`, `Set baseline`, `Update progress`, `Export`)
   - Open `F220` How-to Center and switch to `Simple` mode

---

## Friction Log (Ranked by Severity)

| ID | Sev | Area | Friction Point & Impact | Source (`file:line`) | Status |
|---|---|---|---|---|---|
| **PEF-01** | **P1** | App Mode Switcher | Clicking `Mode: Solvarium` → `Primavera P6` switches the mode and fires the Undo toast, **but leaves the Mode popover and `<div class="menu-backdrop">` stuck open**, blocking all clicks on the P6 menu bar until the user presses `Escape` or clicks away. | `app/src/workspace/shell/ModeSwitch.jsx:13-20` | **Fixed (PR 1)** |
| **PEF-02** | **P1** | P6 Top Menu Bar vs Floating Windows | `.gtop` has `z-index: 70` while `.ws-layer` (floating windows like `F209`, `F218`, `F219`, `F16`, `F220`) sits at `z-index: 80`. When any floating window is open, **every P6 menu dropdown (`File`, `Edit`, `View`, `Project`, `Tools`, `Help`), Export menu, and Mode menu renders behind the floating window**, intercepting pointer events so planners cannot click menu items. | `app/src/styles.css:139` vs `app/src/workspace/ws.css:9` | **Fixed (PR 1)** |
| **PEF-03** | **P1** | Persistent Data Date Visibility | `b1.css` hides `[data-testid="ws-sb-date"]` at `@media (max-width: 1499px)` and `b1-screens.css` hides it at `<= 1299px`, making the **Data Date invisible on every 1440×900 and 1366×768 planner laptop**. In addition, `ShellChrome.jsx` renders it as a non-interactive `<span>` showing `start <date>` when `dataDate` is unset instead of a clickable `Data date` control that opens `F218` Progress Update. | `app/src/design/b1.css:197`, `app/src/design/b1-screens.css:54`, `app/src/workspace/ShellChrome.jsx:363` | **Fixed (PR 1)** |
| **PEF-04** | **P1** | Baselines (`F209`) Destructive Actions & Default Assignment | In `F209 Baselines Manager`, clicking **Delete** immediately deletes the baseline with **no confirmation**, and clicking **Restore** immediately overwrites the live schedule with **no confirmation**. Also, clicking **+ Add Baseline** creates `BL-00` but leaves `Project Baseline` set to `(None — Current Project)`, so Gantt baseline bars and variance stay `0d` unless the planner remembers a second manual step. | `app/src/workspace/windows/F209Window.jsx:57-83` | **Fixed (PR 1)** |
| **PEF-05** | **P2** | `Simple` / `Full` Header Switch | The `Simple` and `Full` radio pill buttons (`simple-switch-simple`, `simple-switch-full`) have no `title` tooltips explaining what each mode shows or mentioning the `Ctrl+Shift+M` shortcut. | `app/src/workspace/shell/SimpleSwitch.jsx:26-27` | **Fixed (PR 1)** |
| **PEF-06** | **P2** | Onboarding Role → Mode Sync | Choosing `Primavera P6` in the first-run welcome modal sets the checklist role badge to `Primavera P6` but leaves the workspace in `Mode: Solvarium` instead of offering or switching to `Mode: Primavera P6`; choosing `New` leaves the beginner in `Full` mode (171 visible buttons) instead of `Simple` mode. | `app/src/onboarding/PlannerOnboardingHost.jsx` | **Fixed (PR 2)** |
| **PEF-07** | **P2** | Onboarding `Open demo` Copy vs Target | Step 1 of `Start here` says *"Load the clean-room MeuPredio training schedule"* but clicking `Open demo` loads `SP-ROAD-5 [Update 1] - Solvarium Bridge #5`. | `app/src/onboarding/PlannerOnboardingHost.jsx` | **Fixed (PR 2)** |
| **PEF-08** | **P2** | Data Tab Default Columns for P6 Planners | `#tab=data` displays PERT columns (`O`, `ML`, `P`, `range`) and `Crash max`/`Crash cost/d` by default, while P6 site planners expect `Orig Dur`, `Rem Dur`, `% Comp`, `Actual Start`, `Actual Finish`, and `Total Float` up front. | `app/src/views/DataTab.jsx` | **Fixed (PR 2)** |
| **PEF-09** | **P2** | `F209` / `F218` / `F219` Deep-Link Query vs Hash | Navigating to `/demo?r=209` opens Home instead of `F209`; Solvarium's router expects `#r=F209` (hash param with `F` prefix), whereas some handoff/help links use `?r=220` or unpadded numbers. | `app/src/workspace/logic/viewState.js` | **Fixed (PR #119, `help-guide-links`; verified in PR 2)** |
| **PEF-10** | **P3** | P6 `Tools → Update Progress...` Target | In P6 Classic mode, `Tools → Update Progress...` opens `F34` (Performance Input) while the newer weekly progress + 3-week look-ahead workflow lives in `F218`. Adding a direct link/shortcut between `F34` and `F218` (and showing keyboard hints in `Edit`/`Tools`) would cut clicks. | `app/src/workspace/windows/F34P6Progress.jsx`, `F34Window.jsx`, `SimpleProgressTab.jsx`, `p6mode/menuItems.js` | **Fixed (PR 2)** |
| **PEF-11** | **P3** | Desk Signed-In Console 404 Noise | On `/demo` in P6 mode, 11 `404` console errors appeared during background asset/session probes (0 `pageerror`). | `engine-rs/crates/solvarium-server/` | **Fixed (PR #121, `desk-api-noise`; verified 0 errors in PR 2)** |

---

## Summary of PR 1 Fixes (PR #123)

PR 1 resolves **PEF-01 through PEF-05** (all 4 P1 blockers/friction points plus the P2 Simple/Full switch tooltips) without touching any file claimed by parallel workers:
1. Close the Mode popover (`app.setState({ menu: null })`) when clicking a mode option in `ModeSwitch.jsx`.
2. Raise `.gtop` z-index from `70` to `95` in `styles.css` so P6 top menu dropdowns, Export menu, and Mode popover always render above floating workspace windows (`.ws-layer: 80`).
3. Keep `[data-testid="ws-sb-date"]` visible at desktop/laptop widths (`b1.css`, `b1-screens.css`) and make it an interactive `Data date` button in `ShellChrome.jsx` that opens `F218` (Weekly Progress Update & Look-Ahead).
4. Add inline two-step confirmation for **Delete** and **Restore** in `F209Window.jsx`, plus auto-assign the first created baseline to the `Project Baseline` slot when none is assigned yet.
5. Add descriptive `title` tooltips to `Simple` and `Full` buttons in `SimpleSwitch.jsx`.

## Summary of PR 2 Fixes (PEF-06..PEF-11 Closed — 11/11 Resolved)

1. **PEF-06 (`PlannerOnboardingHost.jsx`):** Picking `Primavera P6` or `Spider Project` in the first-run welcome modal immediately syncs the workspace to `p6` / `spider` mode (in Full workspace); picking `New` switches the beginner into `Simple` mode.
2. **PEF-07 (`PlannerOnboardingHost.jsx`):** Clicking `Open demo` in Step 1 of `Start here` now calls `openDemoProject(app, { key: 'demo-meupredio' })` so it loads the clean-room MeuPredio training schedule promised by the copy.
3. **PEF-08 (`DataTab.jsx`):** Added a `P6 Progress` / `PERT & Crash` column preset toggle (`data-col-preset`) in `#tab=data` that defaults to `P6 Progress` (`Orig Dur`, `Rem Dur`, `% Comp`, `Actual Start`, `Actual Finish`, `Total Float`) when in P6 mode while keeping `PERT & Crash` default in Solvarium mode.
4. **PEF-09 (`viewState.js`):** Handled by `help-guide-links` (PR #119); re-verified `/demo?r=209` opens `F209` directly in live Playwright.
5. **PEF-10 (`F34P6Progress.jsx`, `F34Window.jsx`, `SimpleProgressTab.jsx`, `p6mode/menuItems.js`):** Added two-way direct navigation between P6 `Update Progress` (`F34`) and `Weekly Progress & 3-Week Look-Ahead` (`F218`), and added keyboard shortcut `<kbd>` hints (`Ctrl+X`, `Ctrl+C`, `Ctrl+V`, `Ins`, `Del`, `Ctrl+L`, `Ctrl+Shift+L`, `Alt++`, `Alt+-`, `Ctrl+J`, `F34 / F218`) to P6 `Edit`, `View`, and `Tools` menus.
6. **PEF-11 (`solvarium-server`):** Handled by `desk-api-noise` (PR #121); re-verified `0` console errors and `0` page errors at `1440×900` and `390×844`.
