# First-Time Planner UX Audit

Date: 2026-12-18  
Target: Live Solvarium workspace (`https://solvarium.tail314bf8.ts.net/demo`) audited at desktop (`1440x900`) and mobile (`390x844`) with a fresh browser profile (empty `localStorage`).

## Executive Summary

A planner opening Solvarium for the first time via **Try in Browser** lands on `/demo#tab=home` with **152 visible buttons** (74 icon-only) across a multi-row header, ribbon, quick bar, left favourites rail, side menu, and right analysis rail — and **no first-run welcome, no role selector, and no scheduling "Start here" checklist**. Within 2 minutes, a Primavera P6, MS Project, or Spider Project planner hits five clear friction points:

1. **No first-run orientation or role mapping**: The workspace opens straight to a 3-activity blank `New project · PRJ · Unsaved` with a chat prompt ("Good afternoon — Ask about the schedule...") rather than asking the planner's background (New to scheduling / P6 / MS Project / Spider) and offering a concrete "Start here" checklist.
2. **Spider-centric jargon without P6 / MS Project equivalents**: Labels like `PRJ`, `Multi-resources (crews)`, `Performance input`, `Performance archive`, `Mode: Solvarium | Simple | Full`, `• Rules`, `Skedy`, `Fuse metrics`, and `Crash to least cost` appear with no inline translation to standard planner terms (`Activity`, `WBS`, `Relationship`, `Float`, `Baseline`, `Data Date`, `Critical Path`).
3. **Unlabeled / tooltip-less icon-only toolbar buttons**:
   - **20 icon-only buttons** in the left favourites rail (`app/src/workspace/shell/Favs.jsx`, `ws-fav-*`) lack a native `title` attribute (and show no P6-equivalent name).
   - `wq-save` (`app/src/workspace/quick/SaveBar.jsx`) has a `title` but no `aria-label`.
   - Gantt toolbar (`fs-s-open`) lacks a `title`; Data toolbar (`f20-level-1`) lacks an `aria-label`.
4. **No per-window `?` contextual help in window title bars**: `WindowHost.jsx` renders Favourite (`★`), Dock, Float, Minimise, Maximise, and Close buttons in every window title bar (`.ws-title`), but has no `?` button explaining what the screen does, its 3 main actions, or a direct link to its guide.
5. **Disconnected / hidden tours and empty states**:
   - Existing `TourLaunch.jsx` is tucked inside the `Views` dropdown rather than prominently reachable from the `Help` menu, and there are no step-spotlight guided tours for the 4–5 core planner screens (Home, Activity Gantt, Activities & WBS, Baselines, Progress & Reports).
   - Simple mode shows an AI-configuration box ("Finish setting up 0 of 5: Connect a model, Set your default model, Invite your team") instead of a planner workflow checklist (Open demo project, Import XER/MPP/XML, View Gantt & critical path, Set baseline, Update progress, Run report).
   - Empty states (`EmptyState.jsx`) only define 3 kinds (`resources`, `baseline`, `risks`); other empty screens (activities, progress/tracking, reports, relationships, WBS) either show blank tables or passive text without a clear "what this is" explanation and primary next-action button.

## Detailed Findings by Area

| # | Area / Screen | Observed Issue (Live Crawl) | Impact on First-Time Planner | Remediation |
|---|---|---|---|---|
| 1 | First Load (`/demo#tab=home`) | 152 visible buttons; lands on 3-activity blank `New project` + AI chat composer; no welcome dialog or role picker | Planner does not know where to start or how Solvarium maps to P6 / MSP / Spider | Add first-run **Welcome & Role Selector** (`New to scheduling`, `Primavera P6 user`, `MS Project user`, `Spider Project user`) with tailored terminology hints |
| 2 | Onboarding Checklist (Home & Simple Mode) | Sidebar shows AI setup (`Connect a model`, `Invite your team`), not scheduling workflow steps | Planner cannot track basic schedule milestones | Add persistent **"Start here" Checklist** (6 steps: Open demo project, Import XER/MPP/XML, View Gantt & critical path, Set baseline, Update progress, Run report) with one-click launchers and persisted ticks |
| 3 | Guided Tours (`Help` menu) | No interactive spotlight tours for core screens; `TourLaunch` is hidden inside `Views` menu | Key controls (F9 Schedule, Critical Path, Baselines, Data Date) remain undiscovered | Build 5 short **Step-Spotlight Guided Tours** (Home & Projects, Activity Gantt & Critical Path, Activities & Relationships, Baselines & Variance, Progress & Reports), re-openable from Help menu & Simple Top Bar |
| 4 | Window Title Bars (`WindowHost.jsx`) | `.ws-title` has Star, Dock, Float, Min, Max, Close — no `?` Help button | When a planner opens a floating/docked window (e.g. `F209`, `F218`, `F03`), they have to guess what it does | Add a **`?` Help button** in every window title bar opening a compact popover with: plain-English description, **3 main actions**, P6/MSP/Spider equivalent, and a link to its guide |
| 5 | Left Favourites Rail (`Favs.jsx`) | 20 icon-only buttons (`ws-fav-*`) have `aria-label` but no `title` and no P6 equivalent | Hovering yields no native tooltip; icons like `$`, `%`, `crews`, `pinput` are cryptic | Add `title` + `aria-label` with P6-equivalent names (e.g. `Activity Gantt (P6: Activities + Gantt Chart)`, `Performance input (P6: Update Progress / Status)`) |
| 6 | Quick Save & Toolbar Icons (`SaveBar.jsx`, `GanttTab.jsx`, `DataTab.jsx`) | `wq-save` missing `aria-label`; `fs-s-open` missing `title`; `f20-level-1` missing `aria-label` | Screen readers and tooltip-reliant planners miss button purpose | Ensure every icon-only toolbar button has both `title` and `aria-label` including P6-equivalent name where applicable |
| 7 | Empty States (`EmptyState.jsx` + schedule screens) | Only `resources`, `baseline`, `risks` defined; other empty views lack explanation + CTA | Planner sees blank screen with no next step | Expand `EmptyState.jsx` with `activities`, `progress`, `reports`, `relationships`, `wbs`, `gantt`, each stating what the screen is and offering a primary next-action button |

## Measurements from Live Crawl (Before)

- **Home (`/demo#tab=home`)**: 152 visible buttons, 74 icon-only, **20 missing `title`**, **1 missing `aria-label`**, 0 page errors.
- **Activity Gantt (`/demo#tab=gantt`)**: 205 visible buttons, 102 icon-only, **21 missing `title`**, **1 missing `aria-label`**, 0 page errors.
- **Activities / Data (`/demo#tab=data`)**: 177 visible buttons, 90 icon-only, **20 missing `title`**, **2 missing `aria-label`**, 0 page errors.
- **Baselines (`F209`) & Weekly Progress (`F218`)**: 178 / 173 visible buttons, **20 missing `title`**, **1 missing `aria-label`**, 0 window title-bar `?` help buttons.
