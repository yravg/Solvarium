# Sub-screens and feature windows, Jev scores

Lead: 206 screens scored: 36 sub-screens and 170 entries of the Project Window list. 32 redesign, 56 light pass, 118 leave. Without the screens a mockup already covers: 8 redesign, 51 light pass, 112 leave.

Top 20 overall: Trace 1.45, Compare 1.40, Inputs 1.39, Trend 1.39, Exposure 1.38, Paths 1.38, Plan & limits 1.36, Scenarios 1.36, Benchmark 1.35, Results 1.35, TIA 1.34, Crash 1.34, Monthly 1.33, Reports 1.33, Windows 1.32, Cost risk 1.32, Setup 1.30, Half-step 1.30, Portfolio 1.28, Parity 1.27.

Top 10 with no mockup yet, the real new work: Plan & limits 1.36, Setup 1.30, Portfolio 1.28, Admin · Plans 1.27, U11 Activity centre 1.20, F108 Formulas 1.20, U02 Windows and layouts 1.19, F05 Storage, Save as and versions 1.15, F89 Workspace home 1.13, F101 Project menu dialogs 1.11.

Admin · Plans blanked the whole app on open. Fixed on 2026-11-01, and a crash in one screen now stays inside that screen.

Also seen: with an activity selected, the floating selection bar sits on top of open windows (F03 at 1024). Not fixed here.

Shared problem: at 1024 with an activity selected and the default side panels, the analysis content area is 445 px, and 24 of 35 sub-screens pushed items past the edge. Fixed in the shell on 2026-11-01: a first run below 1280 px starts with the navigator and inspector closed (973 px), a stored layout wins. Still past the edge at 973 px, per page: Risk Paths (+260 px), Results (+112), Cost risk (+131), Scenarios (+101), Inputs (+78); Reports Monthly (+257). Items clipped with no page scroll: Parity, Compare, Trend. Anyone with panels open at 1024 still gets 445 px.

Nothing is so rare that it should stop work: `wait` is at most 0.51, and only F29 About, platform, offline & privacy settings reaches 0.5. This is Jev's guess; no usage data exists.

## How it was done

- Clean head of main on the demo project (30 activities), one activity selected, Vite only, no server. Windows that need the server show their signed-out state. Default panels at 1600 x 900 and 1024 x 768.
- Score = need + value - half the risk, the same formula as `main-pages-ui.md`. The questions were asked differently, so these numbers do not compare with the 19 main page scores. Jev reads measurements and visible text, not pictures.
- Need, value, risk and wait were asked without a draft verdict. With one, a flipped verdict moved a score by up to 0.56 on a 13-screen sample, so it was left out. The draft came from five fact checks; `agree` is the only answer that saw it, and it is not in the table. Its weakest: Admin · Plans 0.09, Weather windows 0.30, F45 Interchange fidelity 0.31, F177 Community moderation 0.35.
- Verdict rule: redesign when need >= 0.70 and value >= 0.65; light pass when need >= 0.45, or 3 or more native selects, or clipped containers at 1024; otherwise leave. Sub-screens may score above windows because of the narrow 1024 area, so compare within each group.
- Facts: font sizes, native selects (sel), deepest nested boxes (depth), buttons, tables at 1600; content width, items past the right edge and clipped containers at 1024 where the width shrinks. "in mock" means a spec in `docs/handoff/main-pages/` covers it; "spec" is that spec's verdict where it differs from this rule. The owner rule on Risk Results and Time and cost charts still holds.
- Not read: dialogs and states behind a click, nested views inside Fuse and Acumen, dark theme, keyboard, large projects. `F177` needs the admin role. Some U entries describe behaviour (U07 Drag and drop), so what was measured is their own page, not the behaviour.

## Table

| # | Screen | Parent | Facts | Need | Value | Risk | Wait | Score | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Trace | Reports | 6 sizes, 0 sel, depth 2, 5 btn, 0 tbl; 1024: 445 px, 9 past, 0 clip | 0.90 | 0.78 | 0.47 | 0.12 | 1.45 | redesign (in mock) |
| 2 | Compare | Forensics | 9 sizes, 2 sel, depth 2, 38 btn, 0 tbl; 1024: 445 px, 64 past, 3 clip; empty text | 0.91 | 0.82 | 0.67 | 0.16 | 1.40 | redesign (in mock) |
| 3 | Inputs | Risk | 4 sizes, 29 sel, depth 1, 42 btn, 0 tbl; 1024: 445 px, 91 past, 0 clip | 0.92 | 0.82 | 0.70 | 0.08 | 1.39 | redesign (in mock) |
| 4 | Trend | Forensics | 6 sizes, 0 sel, depth 2, 6 btn, 0 tbl; 1024: 445 px, 7 past, 1 clip; empty text | 0.89 | 0.80 | 0.61 | 0.15 | 1.39 | redesign (in mock; spec: light pass) |
| 5 | Exposure | Risk | 7 sizes, 0 sel, depth 2, 35 btn, 0 tbl; 1024: 445 px, 46 past, 1 clip | 0.93 | 0.81 | 0.72 | 0.14 | 1.38 | redesign (in mock) |
| 6 | Paths | Risk | 4 sizes, 0 sel, depth 2, 5 btn, 0 tbl; 1024: 445 px, 10 past, 0 clip | 0.87 | 0.79 | 0.57 | 0.13 | 1.38 | redesign (in mock; spec: light pass) |
| 7 | Plan & limits | Projects | 7 sizes, 1 sel, depth 2, 12 btn, 0 tbl; 1024: 445 px, 5 past, 0 clip; empty text | 0.90 | 0.80 | 0.69 | 0.12 | 1.36 | redesign |
| 8 | Scenarios | Risk | 2 sizes, 0 sel, depth 1, 5 btn, 0 tbl; 1024: 445 px, 8 past, 0 clip | 0.87 | 0.70 | 0.42 | 0.21 | 1.36 | redesign (in mock; spec: leave) |
| 9 | Benchmark | Assurance | 11 sizes, 0 sel, depth 2, 21 btn, 0 tbl; 1024: 445 px, 34 past, 0 clip; empty text | 0.88 | 0.77 | 0.59 | 0.12 | 1.35 | redesign (in mock; spec: light pass) |
| 10 | Results | Risk | 4 sizes, 2 sel, depth 2, 15 btn, 0 tbl; 1024: 445 px, 12 past, 1 clip | 0.88 | 0.79 | 0.64 | 0.12 | 1.35 | redesign (in mock) |
| 11 | TIA | Forensics | 8 sizes, 0 sel, depth 2, 16 btn, 0 tbl; 1024: 445 px, 11 past, 0 clip | 0.89 | 0.75 | 0.60 | 0.13 | 1.34 | redesign (in mock; spec: light pass) |
| 12 | Crash | Time and cost | 8 sizes, 0 sel, depth 1, 36 btn, 0 tbl; 1024: 445 px, 83 past, 0 clip | 0.87 | 0.74 | 0.54 | 0.15 | 1.34 | redesign (in mock) |
| 13 | Monthly | Reports | 8 sizes, 0 sel, depth 2, 31 btn, 0 tbl; 1024: 445 px, 45 past, 1 clip | 0.91 | 0.80 | 0.75 | 0.13 | 1.33 | redesign (in mock) |
| 14 | Reports | Reports | 10 sizes, 2 sel, depth 2, 20 btn, 0 tbl; 1024: 445 px, 76 past, 0 clip; empty text | 0.88 | 0.80 | 0.70 | 0.14 | 1.33 | redesign (in mock) |
| 15 | Windows | Forensics | 7 sizes, 0 sel, depth 2, 9 btn, 0 tbl; 1024: 445 px, 11 past, 0 clip; empty text | 0.87 | 0.77 | 0.64 | 0.15 | 1.32 | redesign (in mock; spec: light pass) |
| 16 | Cost risk | Risk | 8 sizes, 0 sel, depth 2, 5 btn, 0 tbl; 1024: 445 px, 52 past, 0 clip | 0.87 | 0.77 | 0.65 | 0.13 | 1.32 | redesign (in mock; spec: light pass) |
| 17 | Setup | Projects | 5 sizes, 2 sel, depth 2, 15 btn, 0 tbl; 1024: 445 px, 122 past, 0 clip | 0.86 | 0.80 | 0.72 | 0.13 | 1.30 | redesign |
| 18 | Half-step | Forensics | 6 sizes, 0 sel, depth 2, 2 btn, 0 tbl; 1024: 445 px, 1 past, 1 clip; empty text | 0.85 | 0.74 | 0.57 | 0.17 | 1.30 | redesign (in mock; spec: light pass) |
| 19 | Portfolio | Projects | 7 sizes, 0 sel, depth 1, 9 btn, 0 tbl; 1024: 445 px, 0 past, 1 clip | 0.79 | 0.78 | 0.59 | 0.12 | 1.28 | redesign |
| 20 | Parity | Assurance | 5 sizes, 1 sel, depth 2, 11 btn, 0 tbl; 1024: 445 px, 117 past, 0 clip | 0.86 | 0.71 | 0.59 | 0.16 | 1.27 | redesign (in mock) |
| 21 | Cleanse | Assurance | 9 sizes, 0 sel, depth 2, 22 btn, 0 tbl; 1024: 445 px, 28 past, 0 clip | 0.82 | 0.74 | 0.58 | 0.14 | 1.27 | redesign (in mock) |
| 22 | Admin · Plans | Projects | crash | 0.80 | 0.86 | 0.79 | 0.18 | 1.27 | light pass (blanks the app, fix first) |
| 23 | Scorecard | Assurance | 11 sizes, 0 sel, depth 1, 7 btn, 0 tbl; 1024: 445 px, 3 past, 0 clip | 0.82 | 0.73 | 0.57 | 0.16 | 1.26 | redesign (in mock) |
| 24 | EoT register | Forensics | 8 sizes, 11 sel, depth 2, 4 btn, 0 tbl; 1024: 445 px, 51 past, 0 clip | 0.81 | 0.76 | 0.72 | 0.14 | 1.21 | redesign (in mock) |
| 25 | Weather windows | Risk | 4 sizes, 0 sel, depth 1, 2 btn, 0 tbl; 1024: 445 px, 0 past, 1 clip | 0.79 | 0.72 | 0.61 | 0.21 | 1.21 | redesign (in mock; spec: light pass) |
| 26 | U11 Activity centre | workspace | 6 sizes, 0 sel, depth 0, 6 btn, 0 tbl; empty text | 0.75 | 0.76 | 0.62 | 0.12 | 1.20 | redesign |
| 27 | F108 Formulas | plan | 6 sizes, 0 sel, depth 1, 14 btn, 1 tbl; empty text | 0.73 | 0.71 | 0.48 | 0.20 | 1.20 | redesign |
| 28 | Register | Risk | 7 sizes, 0 sel, depth 2, 23 btn, 0 tbl; 1024: 445 px, 0 past, 2 clip | 0.73 | 0.74 | 0.57 | 0.13 | 1.19 | redesign (in mock; spec: light pass) |
| 29 | U02 Windows and layouts | workspace | 4 sizes, 0 sel, depth 1, 9 btn, 1 tbl | 0.71 | 0.72 | 0.49 | 0.19 | 1.19 | redesign |
| 30 | Metrics | Assurance | 10 sizes, 3 sel, depth 3, 54 btn, 0 tbl; 1024: 445 px; empty text | 0.78 | 0.71 | 0.68 | 0.15 | 1.15 | redesign (in mock) |
| 31 | F05 Storage, Save as and versions | control | 7 sizes, 1 sel, depth 1, 13 btn, 1 tbl | 0.72 | 0.74 | 0.63 | 0.11 | 1.15 | redesign |
| 32 | F89 Workspace home | workspace | 6 sizes, 0 sel, depth 2, 18 btn, 0 tbl | 0.68 | 0.76 | 0.63 | 0.05 | 1.13 | light pass |
| 33 | F101 Project menu dialogs | plan | 5 sizes, 0 sel, depth 1, 8 btn, 0 tbl | 0.65 | 0.69 | 0.46 | 0.21 | 1.11 | light pass |
| 34 | Ribbon | Assurance | 7 sizes, 0 sel, depth 1, 12 btn, 0 tbl; 1024: 445 px, 1 past, 0 clip | 0.68 | 0.69 | 0.57 | 0.15 | 1.09 | light pass (in mock) |
| 35 | F26 Bulk editing | plan | 8 sizes, 1 sel, depth 0, 17 btn, 1 tbl | 0.63 | 0.73 | 0.56 | 0.20 | 1.08 | light pass |
| 36 | F31 Undo list and logbook | control | 7 sizes, 0 sel, depth 1, 15 btn, 1 tbl; empty text | 0.62 | 0.65 | 0.42 | 0.27 | 1.06 | light pass |
| 37 | U12 Discoverability | workspace | 6 sizes, 0 sel, depth 1, 12 btn, 0 tbl | 0.72 | 0.61 | 0.57 | 0.21 | 1.05 | light pass |
| 38 | F45 Interchange fidelity | exchange | 6 sizes, 0 sel, depth 2, 9 btn, 1 tbl; empty text | 0.70 | 0.70 | 0.70 | 0.19 | 1.05 | redesign |
| 39 | Quality | Assurance | 6 sizes, 1 sel, depth 2, 17 btn, 0 tbl; 1024: 445 px, 0 past, 2 clip | 0.73 | 0.65 | 0.67 | 0.16 | 1.04 | redesign (in mock) |
| 40 | F69 Interruptions | plan | 7 sizes, 2 sel, depth 1, 13 btn, 0 tbl; 1024: 1024 px | 0.59 | 0.66 | 0.46 | 0.20 | 1.02 | light pass |
| 41 | F71 Script editor, library & recorder | automation | 6 sizes, 0 sel, depth 1, 21 btn, 1 tbl | 0.61 | 0.63 | 0.46 | 0.17 | 1.01 | light pass |
| 42 | F178 Solver challenge | help | 6 sizes, 1 sel, depth 1, 6 btn, 0 tbl | 0.53 | 0.63 | 0.33 | 0.21 | 1.00 | light pass |
| 43 | F14 Resource loading | resources | 9 sizes, 0 sel, depth 1, 37 btn, 0 tbl; 1024: 1024 px | 0.54 | 0.69 | 0.48 | 0.11 | 0.99 | light pass |
| 44 | U06 Quick access | workspace | 6 sizes, 0 sel, depth 1, 21 btn, 2 tbl | 0.61 | 0.60 | 0.48 | 0.19 | 0.97 | light pass |
| 45 | F10 Calculation report | plan | 7 sizes, 0 sel, depth 2, 21 btn, 2 tbl; 1024: 429 px; empty text | 0.59 | 0.65 | 0.58 | 0.14 | 0.95 | light pass |
| 46 | Network | Time and cost | 3 sizes, 1 sel, depth 1, 21 btn, 0 tbl; 1024: 445 px | 0.58 | 0.62 | 0.51 | 0.13 | 0.94 | light pass (in mock) |
| 47 | F12 Export | exchange | 7 sizes, 3 sel, depth 2, 22 btn, 1 tbl | 0.58 | 0.64 | 0.57 | 0.18 | 0.94 | light pass |
| 48 | F24 Filters and sort | compare | 9 sizes, 3 sel, depth 0, 23 btn, 0 tbl; 1024: 1024 px | 0.48 | 0.66 | 0.45 | 0.12 | 0.92 | light pass |
| 49 | F85 SolvaHealth · Health checks (DCMA 14) | control | 6 sizes, 0 sel, depth 0, 32 btn, 4 tbl | 0.63 | 0.59 | 0.63 | 0.16 | 0.91 | light pass |
| 50 | F56 Themes, accessibility and contrast | workspace | 7 sizes, 0 sel, depth 2, 27 btn, 4 tbl | 0.55 | 0.62 | 0.51 | 0.24 | 0.91 | light pass |
| 51 | F15 Links | plan | 8 sizes, 3 sel, depth 2, 23 btn, 0 tbl; 1024: 1024 px | 0.49 | 0.70 | 0.55 | 0.09 | 0.91 | light pass |
| 52 | F159 Export center: every writer of the add-in, its last run and the recent files | exchange | 3 sizes, 1 sel, depth 1, 31 btn, 0 tbl | 0.51 | 0.59 | 0.40 | 0.39 | 0.90 | light pass |
| 53 | F48 Fragnets & reference books | plan | 6 sizes, 1 sel, depth 1, 12 btn, 0 tbl; 1024: 1024 px; empty text | 0.47 | 0.59 | 0.32 | 0.20 | 0.90 | light pass |
| 54 | U05 Bottom panel | workspace | 7 sizes, 0 sel, depth 1, 28 btn, 1 tbl | 0.53 | 0.61 | 0.50 | 0.12 | 0.89 | light pass |
| 55 | F46 Earned value | control | 7 sizes, 0 sel, depth 1, 11 btn, 1 tbl; 1024: 1024 px | 0.50 | 0.67 | 0.55 | 0.14 | 0.89 | light pass |
| 56 | F153 Scenario compare | compare | 7 sizes, 0 sel, depth 1, 7 btn, 1 tbl; empty text | 0.44 | 0.65 | 0.41 | 0.19 | 0.89 | leave |
| 57 | F128 DPR to schedule and downtime | control | 3 sizes, 0 sel, depth 0, 9 btn, 0 tbl | 0.35 | 0.68 | 0.29 | 0.15 | 0.89 | leave |
| 58 | F42 Guided tutorials, workflow gallery & persona entry points | help | 7 sizes, 0 sel, depth 1, 23 btn, 0 tbl; 1024: 1024 px | 0.55 | 0.55 | 0.46 | 0.20 | 0.87 | light pass |
| 59 | Candidates | Time and cost | 7 sizes, 8 sel, depth 1, 15 btn, 0 tbl; 1024: 445 px | 0.50 | 0.63 | 0.51 | 0.14 | 0.87 | light pass (in mock) |
| 60 | F23 Project properties | plan | 7 sizes, 1 sel, depth 1, 14 btn, 0 tbl | 0.49 | 0.65 | 0.54 | 0.10 | 0.87 | light pass |
| 61 | F03 Calendars | plan | 10 sizes, 2 sel, depth 2, 27 btn, 0 tbl; 1024: 1024 px | 0.48 | 0.63 | 0.48 | 0.11 | 0.87 | light pass |
| 62 | F52 Signals & indicators | compare | 6 sizes, 4 sel, depth 0, 30 btn, 1 tbl; 1024: 1024 px | 0.48 | 0.59 | 0.41 | 0.17 | 0.86 | light pass |
| 63 | F60 Three scenarios | risk | 7 sizes, 11 sel, depth 1, 16 btn, 3 tbl; 1024: 1024 px | 0.47 | 0.67 | 0.56 | 0.13 | 0.86 | light pass |
| 64 | F157 SIMOPS board | resources | 8 sizes, 0 sel, depth 1, 16 btn, 2 tbl; empty text | 0.41 | 0.65 | 0.42 | 0.14 | 0.85 | leave |
| 65 | Acumen Risk | Risk | 3 sizes, 3 sel, depth 1, 9 btn, 0 tbl; 1024: 445 px; empty text | 0.49 | 0.63 | 0.57 | 0.19 | 0.84 | light pass (in mock; spec: leave) |
| 66 | U07 Drag and drop | workspace | 5 sizes, 0 sel, depth 2, 11 btn, 0 tbl | 0.47 | 0.64 | 0.54 | 0.15 | 0.84 | light pass |
| 67 | F87 Knowledge base: wiki pages, cited facts, conflicts, errata and specification links | automation | 6 sizes, 1 sel, depth 1, 14 btn, 0 tbl | 0.50 | 0.51 | 0.36 | 0.23 | 0.83 | light pass |
| 68 | F55 Diagrams | compare | 6 sizes, 0 sel, depth 1, 29 btn, 0 tbl; 1024: 1024 px; empty text | 0.47 | 0.58 | 0.44 | 0.10 | 0.83 | light pass |
| 69 | F54 Control cycle and change control | control | 7 sizes, 0 sel, depth 2, 11 btn, 2 tbl; 1024: 1024 px; empty text | 0.45 | 0.64 | 0.52 | 0.14 | 0.83 | light pass |
| 70 | F59 Materials, sets and consumption / supply entries | cost | 6 sizes, 0 sel, depth 1, 19 btn, 1 tbl; 1024: 1024 px; empty text | 0.46 | 0.58 | 0.44 | 0.17 | 0.82 | light pass |
| 71 | F76 Alerts and recommendations | risk | 6 sizes, 0 sel, depth 1, 9 btn, 0 tbl | 0.43 | 0.59 | 0.39 | 0.17 | 0.82 | leave |
| 72 | F116 Reports: Word, PDF and PowerPoint | compare | 3 sizes, 0 sel, depth 1, 15 btn, 0 tbl | 0.41 | 0.59 | 0.36 | 0.17 | 0.82 | leave |
| 73 | F74 Users, access rights, notifications & chat | automation | 5 sizes, 1 sel, depth 1, 8 btn, 0 tbl; empty text | 0.50 | 0.51 | 0.43 | 0.15 | 0.80 | light pass |
| 74 | Benchmark | Risk | 3 sizes, 0 sel, depth 1, 5 btn, 0 tbl; 1024: 445 px | 0.51 | 0.52 | 0.48 | 0.28 | 0.79 | light pass (in mock) |
| 75 | F39 Motion & feedback | compare | 6 sizes, 0 sel, depth 0, 28 btn, 1 tbl; empty text | 0.47 | 0.52 | 0.41 | 0.21 | 0.79 | light pass |
| 76 | F43 SolvaRisk · Analyze risks | risk | 7 sizes, 2 sel, depth 1, 17 btn, 1 tbl | 0.46 | 0.63 | 0.60 | 0.10 | 0.79 | light pass |
| 77 | F66 SolvaRisk · Risk analysis (Monte Carlo) | risk | 7 sizes, 4 sel, depth 1, 20 btn, 2 tbl; 1024: 1024 px; empty text | 0.44 | 0.62 | 0.55 | 0.18 | 0.79 | light pass |
| 78 | F21 Structures | plan | 7 sizes, 2 sel, depth 1, 17 btn, 0 tbl; 1024: 1024 px | 0.43 | 0.58 | 0.45 | 0.12 | 0.79 | leave |
| 79 | F171 Store: Solvarium catalogue, company store and installed extensions, permissions before install | workspace | 5 sizes, 2 sel, depth 1, 29 btn, 0 tbl; empty text | 0.48 | 0.52 | 0.44 | 0.30 | 0.78 | light pass |
| 80 | F137 Standards library | control | 7 sizes, 1 sel, depth 1, 13 btn, 5 tbl; 1024: 1024 px | 0.40 | 0.62 | 0.48 | 0.14 | 0.78 | leave |
| 81 | F63 Targets, buffers and trends | risk | 7 sizes, 0 sel, depth 1, 13 btn, 1 tbl | 0.41 | 0.58 | 0.45 | 0.13 | 0.77 | leave |
| 82 | U04 Context inspector | workspace | 6 sizes, 3 sel, depth 0, 28 btn, 0 tbl | 0.40 | 0.63 | 0.52 | 0.16 | 0.77 | light pass |
| 83 | F143 Rate forecast and benchmark | control | 6 sizes, 0 sel, depth 1, 8 btn, 3 tbl | 0.32 | 0.72 | 0.55 | 0.10 | 0.77 | leave |
| 84 | F156 Vessel utilisation | resources | 8 sizes, 1 sel, depth 1, 5 btn, 2 tbl | 0.38 | 0.58 | 0.39 | 0.18 | 0.76 | leave |
| 85 | F36 Comparison | compare | 7 sizes, 0 sel, depth 1, 13 btn, 1 tbl; empty text | 0.40 | 0.56 | 0.44 | 0.23 | 0.74 | leave |
| 86 | F11 Assignments grid | resources | 8 sizes, 2 sel, depth 1, 66 btn, 0 tbl; 1024: 1024 px; empty text | 0.39 | 0.64 | 0.59 | 0.12 | 0.74 | leave |
| 87 | F180 Publish to the store | automation | 4 sizes, 0 sel, depth 1, 5 btn, 0 tbl | 0.36 | 0.53 | 0.29 | 0.31 | 0.74 | leave (needs the server) |
| 88 | F47 SolvaReport · Report templates, period grids, print preview & page setup | compare | 7 sizes, 8 sel, depth 2, 23 btn, 1 tbl; 1024: 1024 px | 0.45 | 0.55 | 0.54 | 0.17 | 0.73 | light pass |
| 89 | F134 Report standards | control | 3 sizes, 1 sel, depth 0, 12 btn, 4 tbl; 1024: 1024 px; empty text | 0.39 | 0.55 | 0.43 | 0.12 | 0.73 | leave |
| 90 | F25 Performance, capacity and determinism | help | 8 sizes, 0 sel, depth 1, 20 btn, 2 tbl; 1024: 1024 px | 0.36 | 0.54 | 0.35 | 0.22 | 0.73 | leave |
| 91 | F32 Cost components, entries and calculation | cost | 6 sizes, 8 sel, depth 1, 21 btn, 1 tbl; 1024: 1024 px | 0.38 | 0.62 | 0.57 | 0.11 | 0.72 | light pass |
| 92 | F22 Gantt interactions | compare | 6 sizes, 0 sel, depth 1, 21 btn, 1 tbl; empty text | 0.39 | 0.57 | 0.49 | 0.10 | 0.71 | leave |
| 93 | F77 Cost and material periods | cost | 6 sizes, 0 sel, depth 0, 15 btn, 1 tbl | 0.37 | 0.56 | 0.44 | 0.15 | 0.71 | leave |
| 94 | F70 Command reference | automation | 7 sizes, 1 sel, depth 1, 29 btn, 1 tbl; empty text | 0.50 | 0.47 | 0.54 | 0.20 | 0.70 | light pass |
| 95 | U09 Workspace presets and focus mode | workspace | 7 sizes, 0 sel, depth 2, 30 btn, 1 tbl | 0.41 | 0.57 | 0.57 | 0.18 | 0.70 | leave |
| 96 | F04 Activity types | plan | 8 sizes, 0 sel, depth 1, 17 btn, 0 tbl; 1024: 1024 px | 0.36 | 0.50 | 0.36 | 0.14 | 0.68 | leave |
| 97 | F100 Execute script | automation | 5 sizes, 0 sel, depth 0, 9 btn, 0 tbl | 0.35 | 0.49 | 0.31 | 0.23 | 0.68 | leave |
| 98 | F19 Scheduling options | plan | 9 sizes, 2 sel, depth 2, 19 btn, 0 tbl; empty text | 0.43 | 0.56 | 0.64 | 0.12 | 0.67 | leave |
| 99 | F50 Language, locale and date order | workspace | 6 sizes, 0 sel, depth 1, 23 btn, 1 tbl | 0.39 | 0.54 | 0.53 | 0.28 | 0.67 | leave |
| 100 | F102 What's new tour | help | 5 sizes, 0 sel, depth 1, 351 btn, 0 tbl; empty text | 0.37 | 0.55 | 0.51 | 0.22 | 0.67 | leave |
| 101 | F37 Plans, limits & editions | workspace | 9 sizes, 0 sel, depth 2, 11 btn, 1 tbl; 1024: 1024 px; empty text | 0.36 | 0.56 | 0.50 | 0.26 | 0.67 | leave |
| 102 | F68 Material balance, Material Gantt and constrained scheduling | cost | 6 sizes, 2 sel, depth 1, 17 btn, 1 tbl; 1024: 1024 px | 0.29 | 0.58 | 0.39 | 0.15 | 0.67 | leave |
| 103 | F97 Licence and activation | workspace | 6 sizes, 1 sel, depth 1, 13 btn, 0 tbl | 0.37 | 0.50 | 0.43 | 0.27 | 0.66 | leave |
| 104 | F84 Schedule changes | compare | 7 sizes, 1 sel, depth 0, 8 btn, 0 tbl; empty text | 0.31 | 0.54 | 0.39 | 0.14 | 0.66 | leave |
| 105 | F145 Sequence: standard sequence rules and resolving a break | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.23 | 0.61 | 0.36 | 0.19 | 0.66 | leave |
| 106 | F90 PlanLab parity | workspace | 7 sizes, 0 sel, depth 1, 343 btn, 1 tbl; empty text | 0.37 | 0.66 | 0.76 | 0.17 | 0.65 | leave (main page: PlanLab) |
| 107 | F49 User fields and formulas | plan | 7 sizes, 0 sel, depth 1, 20 btn, 1 tbl; 1024: 1024 px | 0.32 | 0.58 | 0.50 | 0.20 | 0.65 | leave |
| 108 | F173 Agents and MCP | automation | 4 sizes, 0 sel, depth 1, 6 btn, 0 tbl; empty text | 0.30 | 0.48 | 0.26 | 0.35 | 0.65 | leave |
| 109 | F09 Table | compare | 8 sizes, 3 sel, depth 0, 29 btn, 1 tbl; 1024: 1024 px, 0 past, 2 clip; empty text | 0.40 | 0.51 | 0.54 | 0.16 | 0.64 | light pass |
| 110 | U10 Header layout | workspace | 6 sizes, 0 sel, depth 0, 29 btn, 1 tbl | 0.38 | 0.56 | 0.61 | 0.11 | 0.64 | leave |
| 111 | F158 Transit calculator | resources | 7 sizes, 3 sel, depth 1, 20 btn, 2 tbl | 0.31 | 0.59 | 0.52 | 0.16 | 0.64 | light pass |
| 112 | F98 Risk results | risk | 4 sizes, 0 sel, depth 1, 7 btn, 0 tbl | 0.31 | 0.49 | 0.32 | 0.19 | 0.64 | leave |
| 113 | F141 Production-rate dashboard | control | 6 sizes, 0 sel, depth 1, 7 btn, 2 tbl; 1024: 1024 px | 0.30 | 0.57 | 0.45 | 0.14 | 0.64 | leave |
| 114 | F44 Levelling results | resources | 6 sizes, 0 sel, depth 1, 6 btn, 0 tbl | 0.29 | 0.50 | 0.31 | 0.24 | 0.64 | leave |
| 115 | F112 As-planned vs as-built | compare | 5 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.24 | 0.56 | 0.33 | 0.15 | 0.64 | leave |
| 116 | F140 Vessel profiles | exchange | 6 sizes, 0 sel, depth 1, 36 btn, 3 tbl | 0.32 | 0.54 | 0.46 | 0.13 | 0.63 | leave |
| 117 | F75 Portfolio: Projects Gantt, hierarchy & dashboard | compare | 5 sizes, 0 sel, depth 1, 7 btn, 0 tbl; empty text | 0.31 | 0.51 | 0.38 | 0.17 | 0.63 | leave |
| 118 | F72 SolvaTL · Time-location chart | compare | 5 sizes, 6 sel, depth 0, 22 btn, 1 tbl; 1024: 1024 px | 0.23 | 0.59 | 0.39 | 0.17 | 0.63 | light pass |
| 119 | F149 NTP milestones: the milestone sheet computed, cell by cell | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.20 | 0.58 | 0.31 | 0.22 | 0.63 | leave |
| 120 | F17 Resource master table | resources | 8 sizes, 1 sel, depth 1, 24 btn, 0 tbl; 1024: 1024 px; empty text | 0.38 | 0.47 | 0.46 | 0.12 | 0.62 | leave |
| 121 | F18 Resource-constrained scheduling options | resources | 7 sizes, 0 sel, depth 1, 16 btn, 1 tbl | 0.32 | 0.52 | 0.45 | 0.17 | 0.62 | leave |
| 122 | F34 Performance Input | control | 7 sizes, 2 sel, depth 1, 10 btn, 1 tbl; 1024: 1024 px | 0.32 | 0.53 | 0.47 | 0.12 | 0.62 | leave |
| 123 | F61 Switch & Trigger | plan | 8 sizes, 1 sel, depth 1, 11 btn, 0 tbl; 1024: 1024 px; empty text | 0.26 | 0.53 | 0.34 | 0.13 | 0.62 | leave |
| 124 | F41 Levelling benchmark vs Spider | help | 7 sizes, 3 sel, depth 1, 11 btn, 1 tbl; 1024: 1024 px | 0.32 | 0.46 | 0.33 | 0.22 | 0.61 | light pass |
| 125 | F129 POB, actions and gates | control | 3 sizes, 0 sel, depth 0, 10 btn, 0 tbl | 0.29 | 0.50 | 0.35 | 0.19 | 0.61 | leave |
| 126 | F62 Trend and variance tables | control | 5 sizes, 0 sel, depth 1, 13 btn, 0 tbl | 0.29 | 0.50 | 0.35 | 0.25 | 0.61 | leave |
| 127 | F151 Revisions: compare two workbook revisions | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.19 | 0.54 | 0.23 | 0.31 | 0.61 | leave |
| 128 | F176 New community post | help | 8 sizes, 1 sel, depth 1, 17 btn, 0 tbl | 0.34 | 0.53 | 0.55 | 0.18 | 0.60 | leave (needs the server) |
| 129 | F117 Vessel movement | resources | 3 sizes, 0 sel, depth 0, 5 btn, 0 tbl; 1024: 1024 px | 0.18 | 0.57 | 0.30 | 0.19 | 0.60 | leave |
| 130 | F13 Spider tables (TSV) | exchange | 5 sizes, 0 sel, depth 1, 11 btn, 0 tbl | 0.35 | 0.40 | 0.32 | 0.24 | 0.59 | leave |
| 131 | F65 Publish | exchange | 5 sizes, 3 sel, depth 1, 13 btn, 0 tbl | 0.29 | 0.51 | 0.42 | 0.14 | 0.59 | light pass |
| 132 | F27 Glossary & Spider / P6 / MSP term mapping | help | 8 sizes, 0 sel, depth 1, 15 btn, 3 tbl; 1024: 1024 px; empty text | 0.29 | 0.54 | 0.51 | 0.27 | 0.58 | leave |
| 133 | F160 Activity log: every edit, push, export and scenario of this schedule, filter, Undo to here, CSV | control | 3 sizes, 2 sel, depth 1, 6 btn, 0 tbl | 0.25 | 0.45 | 0.24 | 0.26 | 0.58 | leave |
| 134 | F58 Cost centres and derived centres | cost | 7 sizes, 0 sel, depth 1, 13 btn, 1 tbl; 1024: 1024 px | 0.28 | 0.46 | 0.34 | 0.22 | 0.57 | leave |
| 135 | F06 Float, drag & criticality | compare | 5 sizes, 0 sel, depth 0, 19 btn, 1 tbl; 1024: 1024 px | 0.25 | 0.57 | 0.50 | 0.13 | 0.57 | leave |
| 136 | F104 Properties | resources | 2 sizes, 0 sel, depth 1, 5 btn, 0 tbl; empty text | 0.19 | 0.54 | 0.31 | 0.10 | 0.57 | leave (needs an object) |
| 137 | F146 Write back: preview the cells Solvarium writes, save the workbook | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.20 | 0.52 | 0.31 | 0.24 | 0.56 | leave |
| 138 | F150 Trace: precedents and dependents of a milestone formula | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.19 | 0.52 | 0.29 | 0.26 | 0.56 | leave |
| 139 | F175 Community post | help | 3 sizes, 0 sel, depth 0, 5 btn, 0 tbl; 1024: 1024 px | 0.07 | 0.62 | 0.26 | 0.18 | 0.56 | leave (needs the server) |
| 140 | F01 Activity properties | plan | 9 sizes, 4 sel, depth 1, 38 btn, 0 tbl | 0.32 | 0.55 | 0.64 | 0.10 | 0.55 | light pass |
| 141 | F88 Workspace panes | workspace | 3 sizes, 0 sel, depth 0, 11 btn, 0 tbl | 0.25 | 0.49 | 0.38 | 0.14 | 0.55 | leave |
| 142 | Projects home | Projects | 7 sizes, 2 sel, depth 1, 137 btn, 1 tbl; 1024: 685 px | 0.38 | 0.44 | 0.56 | 0.08 | 0.54 | leave (in mock) |
| 143 | F20 Selector bar and layouts | compare | 8 sizes, 3 sel, depth 1, 12 btn, 1 tbl; 1024: 1024 px | 0.27 | 0.46 | 0.38 | 0.13 | 0.54 | light pass |
| 144 | F92 Help pages: hotkeys, API description, what's new, support | help | 7 sizes, 0 sel, depth 0, 10 btn, 1 tbl | 0.26 | 0.42 | 0.27 | 0.33 | 0.54 | leave |
| 145 | F51 Crews, skills and teams | resources | 8 sizes, 0 sel, depth 1, 10 btn, 0 tbl; 1024: 1024 px; empty text | 0.22 | 0.50 | 0.36 | 0.17 | 0.54 | leave |
| 146 | F132 CD risk | risk | 8 sizes, 0 sel, depth 1, 5 btn, 4 tbl; 1024: 1024 px | 0.16 | 0.54 | 0.34 | 0.12 | 0.53 | leave |
| 147 | F110 Calculation options | plan | 6 sizes, 2 sel, depth 1, 6 btn, 1 tbl | 0.12 | 0.60 | 0.37 | 0.12 | 0.53 | leave |
| 148 | F40 Workplace settings and colours | workspace | 7 sizes, 3 sel, depth 1, 24 btn, 3 tbl; empty text | 0.29 | 0.47 | 0.49 | 0.22 | 0.52 | light pass |
| 149 | Agent | Reports | 8 sizes, 0 sel, depth 2, 5 btn, 0 tbl; 1024: 445 px | 0.21 | 0.49 | 0.36 | 0.13 | 0.52 | leave (in mock) |
| 150 | F57 Resource periods | resources | 6 sizes, 0 sel, depth 1, 18 btn, 1 tbl; 1024: 1024 px | 0.19 | 0.52 | 0.38 | 0.14 | 0.52 | leave |
| 151 | F123 HLV registers | resources | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.12 | 0.55 | 0.30 | 0.18 | 0.52 | leave |
| 152 | F144 Solvarium for Excel: the add-in ribbon over the linked workbook, every command in a task pane, dialog or sheet | compare | 9 sizes, 0 sel, depth 0, 50 btn, 1 tbl; 1024: 1024 px | 0.27 | 0.49 | 0.50 | 0.11 | 0.51 | leave |
| 153 | F38 Documentation hub: sources, schema, requirements & scope map | help | 8 sizes, 0 sel, depth 1, 14 btn, 2 tbl; 1024: 1024 px | 0.23 | 0.47 | 0.37 | 0.25 | 0.51 | leave |
| 154 | F78 Expenses by cost centre (programme) | cost | 4 sizes, 0 sel, depth 0, 7 btn, 0 tbl; 1024: 1024 px; empty text | 0.18 | 0.47 | 0.27 | 0.20 | 0.51 | leave |
| 155 | U01 Project Window | workspace | 8 sizes, 0 sel, depth 1, 362 btn, 0 tbl; 1024: 1024 px | 0.36 | 0.46 | 0.65 | 0.10 | 0.50 | leave (main page: F2 Project Window) |
| 156 | F152 Scenarios from chat | compare | 6 sizes, 0 sel, depth 1, 9 btn, 0 tbl; empty text | 0.19 | 0.43 | 0.24 | 0.25 | 0.50 | leave |
| 157 | F07 SolvaGantt · Gantt view | compare | 7 sizes, 0 sel, depth 1, 27 btn, 1 tbl | 0.23 | 0.52 | 0.52 | 0.08 | 0.49 | leave (main page: Gantt) |
| 158 | U08 Side-by-side versions | workspace | 3 sizes, 2 sel, depth 1, 6 btn, 0 tbl; 1024: 417 px | 0.16 | 0.47 | 0.27 | 0.21 | 0.49 | leave |
| 159 | F147 Link a workbook: pick the vessel Gantt, check the layout, link | compare | 3 sizes, 0 sel, depth 0, 8 btn, 0 tbl | 0.13 | 0.50 | 0.27 | 0.18 | 0.49 | leave |
| 160 | F118 DSV schedule | control | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.12 | 0.56 | 0.38 | 0.17 | 0.49 | leave |
| 161 | F80 SolvaScenario · Scenarios, derived schedules and bookmarks | risk | 6 sizes, 1 sel, depth 1, 13 btn, 0 tbl; empty text | 0.22 | 0.45 | 0.38 | 0.17 | 0.48 | leave |
| 162 | F179 Engine rules: compare priority rules, run extension checks, fields, calendars, durations, risk, cost, objectives and file formats | automation | 4 sizes, 0 sel, depth 0, 5 btn, 0 tbl | 0.15 | 0.48 | 0.29 | 0.29 | 0.48 | leave |
| 163 | F53 Why? trace | compare | 8 sizes, 1 sel, depth 0, 21 btn, 0 tbl; 1024: 1024 px | 0.15 | 0.55 | 0.44 | 0.16 | 0.48 | leave |
| 164 | F29 About, platform, offline & privacy settings | workspace | 8 sizes, 0 sel, depth 2, 11 btn, 0 tbl | 0.34 | 0.35 | 0.43 | 0.51 | 0.47 | leave (can wait) |
| 165 | F16 SolvaImport · Import wizard | exchange | 4 sizes, 0 sel, depth 1, 11 btn, 0 tbl | 0.22 | 0.40 | 0.30 | 0.15 | 0.47 | leave |
| 166 | F125 PLV registers | resources | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.14 | 0.50 | 0.34 | 0.19 | 0.47 | leave |
| 167 | F33 Spider discrepancy & gap register | help | 7 sizes, 25 sel, depth 1, 12 btn, 3 tbl; 1024: 1024 px; empty text | 0.25 | 0.52 | 0.62 | 0.17 | 0.46 | light pass |
| 168 | F126 Field reports: inbox and review | exchange | 3 sizes, 0 sel, depth 0, 8 btn, 0 tbl | 0.17 | 0.44 | 0.30 | 0.20 | 0.46 | leave |
| 169 | F08 Acceptance suite runner & golden datasets (Test & compare) | help | 8 sizes, 0 sel, depth 1, 30 btn, 1 tbl; 1024: 1024 px | 0.31 | 0.43 | 0.58 | 0.20 | 0.45 | leave |
| 170 | F28 Command palette and hotkeys | workspace | 7 sizes, 1 sel, depth 1, 16 btn, 1 tbl; empty text | 0.24 | 0.45 | 0.48 | 0.29 | 0.45 | leave |
| 171 | F174 Community | help | 9 sizes, 0 sel, depth 0, 49 btn, 0 tbl; 1024: 1024 px | 0.21 | 0.49 | 0.49 | 0.12 | 0.45 | leave |
| 172 | F73 Investment analysis and payment schedule generator | cost | 6 sizes, 2 sel, depth 2, 30 btn, 4 tbl; 1024: 1024 px | 0.19 | 0.50 | 0.47 | 0.17 | 0.45 | leave |
| 173 | U03 Left rail and navigator | workspace | 4 sizes, 1 sel, depth 0, 18 btn, 0 tbl | 0.21 | 0.45 | 0.44 | 0.06 | 0.44 | leave |
| 174 | F67 Measurement round | control | 5 sizes, 1 sel, depth 1, 11 btn, 0 tbl; 1024: 1024 px; empty text | 0.19 | 0.40 | 0.30 | 0.16 | 0.44 | leave |
| 175 | F148 Names: which bar each Name Manager entry follows | compare | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.14 | 0.43 | 0.26 | 0.31 | 0.44 | leave |
| 176 | F114 Excel sync: push bars, keep the workbook in step | compare | 2 sizes, 0 sel, depth 0, 5 btn, 0 tbl; 1024: 1024 px | 0.12 | 0.47 | 0.31 | 0.18 | 0.43 | leave |
| 177 | F30 Headless CLI, automation API & run console | automation | 5 sizes, 1 sel, depth 1, 14 btn, 0 tbl; empty text | 0.26 | 0.35 | 0.38 | 0.18 | 0.42 | leave |
| 178 | F138 Rules and bindings | control | 8 sizes, 2 sel, depth 1, 8 btn, 8 tbl; 1024: 1024 px | 0.20 | 0.48 | 0.51 | 0.18 | 0.42 | leave |
| 179 | F139 Apply a standard | control | 4 sizes, 2 sel, depth 1, 7 btn, 0 tbl; 1024: 1024 px | 0.19 | 0.43 | 0.40 | 0.19 | 0.42 | leave |
| 180 | F142 Rates to the schedule | plan | 6 sizes, 0 sel, depth 1, 6 btn, 3 tbl | 0.17 | 0.45 | 0.39 | 0.12 | 0.42 | leave |
| 181 | F99 General Report | compare | 5 sizes, 3 sel, depth 2, 7 btn, 0 tbl; 1024: 1024 px | 0.17 | 0.43 | 0.35 | 0.18 | 0.42 | light pass |
| 182 | F124 PLV book | control | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.09 | 0.47 | 0.27 | 0.19 | 0.42 | leave |
| 183 | F155 Weather windows | resources | 8 sizes, 0 sel, depth 1, 8 btn, 1 tbl | 0.14 | 0.42 | 0.31 | 0.18 | 0.41 | leave |
| 184 | F115 Workbook viewer: the vessel workbook as Solvarium writes it | compare | 2 sizes, 0 sel, depth 0, 5 btn, 0 tbl; 1024: 1024 px | 0.11 | 0.44 | 0.29 | 0.21 | 0.41 | leave |
| 185 | F120 DSV dashboard and S-curve | control | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.08 | 0.44 | 0.23 | 0.16 | 0.41 | leave |
| 186 | Fuse | Assurance | 2 sizes, 0 sel, depth 1, 0 btn, 0 tbl; 1024: 445 px | 0.10 | 0.40 | 0.20 | 0.32 | 0.40 | leave (in mock) |
| 187 | F35 Command registry, policy & agent/audit bridge | automation | 7 sizes, 3 sel, depth 2, 22 btn, 3 tbl | 0.19 | 0.47 | 0.54 | 0.21 | 0.39 | light pass |
| 188 | F64 Funding, financing, cost of money and currencies | cost | 6 sizes, 0 sel, depth 1, 17 btn, 2 tbl; 1024: 1024 px | 0.18 | 0.44 | 0.46 | 0.15 | 0.39 | leave |
| 189 | F154 Scenario book | compare | 5 sizes, 0 sel, depth 0, 7 btn, 0 tbl | 0.10 | 0.40 | 0.23 | 0.26 | 0.39 | leave |
| 190 | F122 HLV book | control | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.08 | 0.44 | 0.27 | 0.19 | 0.39 | leave |
| 191 | F119 DSV logbook and charter | control | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.07 | 0.42 | 0.21 | 0.21 | 0.39 | leave |
| 192 | F172 Extensions policy | automation | 6 sizes, 0 sel, depth 1, 10 btn, 0 tbl | 0.24 | 0.32 | 0.37 | 0.31 | 0.38 | leave (server part not seen) |
| 193 | F133 Exhibit C | control | 8 sizes, 0 sel, depth 1, 15 btn, 2 tbl; 1024: 1024 px | 0.12 | 0.53 | 0.55 | 0.11 | 0.38 | leave |
| 194 | F127 Field report extract: PDF, Excel and Word | exchange | 3 sizes, 0 sel, depth 0, 6 btn, 0 tbl | 0.10 | 0.40 | 0.24 | 0.27 | 0.38 | leave |
| 195 | F135 New book | control | 3 sizes, 0 sel, depth 0, 10 btn, 0 tbl | 0.12 | 0.42 | 0.35 | 0.19 | 0.37 | leave |
| 196 | F121 DSV registers and book health | resources | 4 sizes, 0 sel, depth 0, 6 btn, 0 tbl; 1024: 1024 px | 0.09 | 0.39 | 0.22 | 0.24 | 0.37 | leave |
| 197 | F131 Time to CD | control | 10 sizes, 0 sel, depth 2, 5 btn, 4 tbl; 1024: 1024 px | 0.12 | 0.47 | 0.45 | 0.13 | 0.36 | leave |
| 198 | F86 Skills: wiki-page skills in a sandbox, routines and overnight research | automation | 5 sizes, 0 sel, depth 1, 11 btn, 0 tbl; empty text | 0.11 | 0.36 | 0.23 | 0.33 | 0.35 | leave |
| 199 | F113 TIA wizard | compare | 6 sizes, 0 sel, depth 1, 7 btn, 0 tbl; 1024: 1024 px | 0.10 | 0.40 | 0.30 | 0.15 | 0.35 | leave |
| 200 | F177 Community moderation | help | not measured | 0.35 | 0.27 | 0.59 | 0.38 | 0.33 | leave (admin only, not opened) |
| 201 | U13 Project tree | workspace | 6 sizes, 0 sel, depth 0, 91 btn, 0 tbl; 1024: 1024 px; empty text | 0.22 | 0.37 | 0.52 | 0.11 | 0.33 | leave |
| 202 | F111 Out-of-sequence progress | control | 7 sizes, 0 sel, depth 1, 6 btn, 0 tbl | 0.09 | 0.34 | 0.22 | 0.21 | 0.32 | leave |
| 203 | F130 Contract dates | control | 8 sizes, 0 sel, depth 1, 11 btn, 2 tbl; 1024: 1024 px | 0.11 | 0.47 | 0.54 | 0.13 | 0.31 | leave |
| 204 | F103 Data transfer | plan | 4 sizes, 0 sel, depth 1, 5 btn, 0 tbl | 0.09 | 0.31 | 0.18 | 0.18 | 0.31 | leave |
| 205 | F02 Project shell | workspace | 5 sizes, 0 sel, depth 1, 118 btn, 1 tbl | 0.11 | 0.33 | 0.37 | 0.06 | 0.26 | leave |
| 206 | F170 Dev Tools | automation | 5 sizes, 2 sel, depth 1, 20 btn, 0 tbl; 1024: 1024 px | 0.11 | 0.28 | 0.30 | 0.26 | 0.24 | leave |
