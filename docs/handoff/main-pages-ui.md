# Main pages UI (handoff)

Roadmap: `docs/roadmap/main-pages-ui.md`. Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k, page "Main pages".

Updated: 2026-11-01.

| Step | State | Evidence |
|---|---|---|
| 1 Triage | done | table below |
| 2 Mockups | done | 19 artboards on the canvas, owner review open |
| 3 Shared pieces | open | waits for owner approval |
| 4 Pages | open | |
| 5 Release | open | |

Triage, priority order. Rubric by the mockup sessions; Jev reads their evidence as text, not the pictures. Score = need + value - half the rebuild risk, a first guess.

| # | Page | Verdict | Need | Value | Risk | Score |
|---|---|---|---|---|---|---|
| 1 | F2 Project Window | redesign | 0.98 | 0.90 | 0.49 | 1.63 |
| 2 | Forensics | light pass; Compare and EoT register redesign | 0.96 | 0.83 | 0.52 | 1.53 |
| 3 | Dashboard | redesign | 0.94 | 0.87 | 0.60 | 1.51 |
| 4 | Data | redesign | 0.98 | 0.90 | 0.77 | 1.49 |
| 5 | Risk | redesign | 0.97 | 0.85 | 0.72 | 1.46 |
| 6 | Agent | redesign | 0.98 | 0.81 | 0.73 | 1.43 |
| 7 | SolvaDrag | redesign | 0.95 | 0.90 | 0.87 | 1.42 |
| 8 | Time and cost | redesign | 0.96 | 0.88 | 0.84 | 1.42 |
| 9 | Projects home | redesign | 0.92 | 0.81 | 0.67 | 1.40 |
| 10 | PlanLab | light pass | 0.90 | 0.71 | 0.45 | 1.38 |
| 11 | Simulate | light pass | 0.85 | 0.75 | 0.47 | 1.37 |
| 12 | Assurance | redesign; Fuse stays | 0.93 | 0.79 | 0.72 | 1.36 |
| 13 | Validation | redesign | 0.88 | 0.81 | 0.70 | 1.34 |
| 14 | Reports | redesign | 0.95 | 0.79 | 0.82 | 1.33 |
| 15 | Models | redesign | 0.95 | 0.70 | 0.63 | 1.33 |
| 16 | How it works | light pass | 0.88 | 0.73 | 0.81 | 1.20 |
| 17 | Gantt bars and tabs | light pass | 0.68 | 0.70 | 0.43 | 1.16 |
| 18 | Team | light pass | 0.30 | 0.47 | 0.45 | 0.55 |
| 19 | Mobile | leave, no mockup | 0.08 | 0.34 | 0.46 | 0.19 |

Jev agrees least with the level of work on Simulate (0.54) and Forensics (0.58): both may need more than a light pass.

Bugs found on the way, not fixed: the Agent composer is 978 px wide in a 405 px box, so Send is clipped; on Compare the change-type list overflows onto Milestone history; Validation says 90 where Quality says 78.0 on the same project; a what-if new duration shows 106 wd against 93 wd.

Owner choices from the mockups: SolvaDrag loses its `drag-left` rail (`test:surface` reports it); the Dashboard still scrolls at 1600 x 900 unless the bottom pane folds.

Specs per page: `docs/handoff/main-pages/` (scores with evidence, source files, library pieces, test ids that must stay).

Next step: owner comments on the canvas and approves pages; then step 3.
