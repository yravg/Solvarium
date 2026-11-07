# Handoff: "Mode" tab and ribbon revamp (kickoff, not started)

Status: brainstorming not started. Written 2026-11-07 by the P6 session (solvarium-manager) so a new, dedicated session can pick this up. That session writes the roadmap `docs/roadmap/mode-tab.md` first, then rewrites this file.

## Owner words (Enrico, 2026-11-07)

> Later, I want to revamp the File tab because it seems like no use. And also move [the PlanLab tab] somewhere inside other tab that is more relevant to it. It's a waste to have PlanLab if that only have 1 window only (PlanLab parity).
> Basically, I want to have new tab called "Mode" which basically we can switch on that new tab between Solvarium, Primavera P6, Spider Project, or PlanLab.
> We need new dedicated session to brainstorming and focus on that work.

Related owner decision the same day (P6 session): layouts are grouped by app of origin, "Solvarium", "Spider Project", "Primavera P6", so a user of either existing app can work as they normally would (`docs/requirements/p6-bottom-panel.prd.md` P6BP-230, P6BP-231, D10; canvas board PB22).

## Where things are today

- Ribbon tabs: `app/src/workspace/shell/Ribbon.jsx` (File tab button `rb-file` at about line 509, `FileTab`).
- Done 2026-11-07 (owner feedback): the PlanLab header tab is gone; PlanLab parity (F90) is a screen of the Analyse group (`headerNav.js` GROUPS). Question 4 below now only asks whether it also shows under the PlanLab mode.
- Scheduling engines already selectable in Scheduling options (F19): Solvarium day-grid CPM, Spider minute CPM, P6 minute CPM (needs an XER in the version). A Mode switch should reuse that choice, not add an engine.
- Layout presets and the coming Open Layout dialog: `app/src/workspace/shell/LayoutPresets.jsx`, `app/src/workspace/p6bp/layouts.js`, P6BP-230 (in progress on 2026-11-07).
- Spider parity work: `docs/architecture/spider-engine.md`, Spider help-file audits (see CLAUDE.md "Missing-feature audits").

## Questions for the brainstorm

1. What does a Mode change: ribbon tabs and their order, names (P6 / Spider captions), default layout, default scheduling engine (F19), bottom panel (Activity Details vs Bottom panel), keyboard shortcuts, help texts?
2. Per user, per project, or both (like the bottom-panel memory)?
3. Where do the File tab's useful commands go, and what replaces it (backstage like Office / P6 File menu)?
4. Where does PlanLab parity live once PlanLab is a mode (a window under Mode or under Report)?
5. Canvas first: boards for the Mode tab and each mode's ribbon before any build (canvas-to-app rule).

## Start of the new session

Read `CLAUDE.md`, `STATE.md`, this file, then run the brainstorming skill with the owner. Record decisions in a PRD under `docs/requirements/`, then the roadmap and this handoff.

## Spider Mode evidence (2026-11-07)

Owner: keep every Spider Project menu in the Mode bar so Spider users find the same menus and behaviour. The Spider Project session (E:\dev\Spider Project, /rea-mode) is producing `docs/spider-menubar/` there: menu tree per window, live states, notes, a sample `.scnf`, and `solvarium-gap.md` (same format as the P6 one). Orca task task_98f5c7b91dea. A Spider Mode PRD follows from it, like `p6-mode.prd.md`.
