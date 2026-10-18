# PRD — Audit v2: trust, navigation, DCMA 14, XER, forensic depth

Source: the owner's consolidated audit brief v2 (2026-10-18, kept outside the repo).
Demo projects named below (Riverside Depot, 1km road #5 / SP-ROAD-5) are the built-in demos.
Card codes: `AUD2-<finding id>` (for example `PRD: AUD2-A1`). Scope: P0 to P3, all of it.

## Decisions (brief section 4, resolved 2026-10-18)

| # | Question | Decision |
|---|---|---|
| 1 | Day-1 user | P6 planner first, Spider second, claims third. |
| 2 | Must match P6 exactly | Finish date, total float, critical path, data date. |
| 3 | Units, dates, currency | Per-project setting; one formatter renders them identically in header, grid, rollups, Dashboard, exports. |
| 4 | Header COST | Total budget (BAC), labelled, with a tooltip; remaining cost and BCWS live in the EV panel. Header and grid totals reconcile. |
| 5 | Data date | The file's status date. If missing or earlier than the latest actual, warn and offer the latest actual. |
| 6 | Completed activities | TF / FF hidden (blank, not 0); original and actual duration kept; excluded from health checks. |
| 7 | Health groups | Strict DCMA 14 profile plus a separate "Solvarium extras" group; the score method is labelled. |
| 8 | Metric sets | Read-only DCMA 14 and GAO sets plus editable named custom sets (per user). |
| 9 | Spider / RCS profile | On automatically when the calculation profile is Spider: volume SS/FF lags informational, resource-critical CP test. |
| 10 | Unknown route | One 404 screen listing the screens; never a stack of banners. |
| 11 | Tabs and the active project | No tab, route or cold start ever switches an open project or engine. With no project open, a screen shows an empty state with an explicit Open demo button (reverses the wave 8 auto-open). |
| 12 | Hash names | Renamed to match the tab labels; old names stay as aliases. |
| 13 | Portfolio | Routed if a working screen exists, else hidden from every menu until it does. |
| 14 | XER content | Progress, levelled dates and cost are all written (P0). |
| 15 | Baseline in XER | Target dates on TASK first; a second PROJECT row via `sum_base_proj_id` is a later step. |
| 16 | Round-trip tolerance | Dates ±1 min, float ±0.01 h, cost ±0.01. Compared against the app's computed values, not the writer's own output. |
| 17 | Empty state | Import XER / Open demo / Blank project. |
| 18 | Toolbar | One contextual row, the rest under More (inside the grouped ribbon, decision D11 stays). |
| 19 | TIA wizard | In this run (owner widened scope to P3): baseline + update + fragnet, completion delta, method named AACE 29R-03 MIP 3.6/3.7. |
| 20 | Benchmark button | Per-activity parity table: stored (Spider / P6) vs app start, finish, TF, cost, difference, pass/fail at the tolerance of #16. |
| 21 | Marketing figures | Only figures a test reproduces, each with its source; the rest removed. |

Rust: every engine-side change lands in JS and `engine-rs/` with golden equality kept; the Rust CLI is also used as an independent check of the demo numbers.

## Work packages (one agent each, own worktree and branch)

| WP | Findings | Owner area |
|---|---|---|
| W1 nav | A1–A6, D5, D6 | router / hash, tab registry, Risk panels, command palette |
| W2 progress | B1, B2, B3, D1 engine options | Spider + XER progress import, data date, progress-aware CPM (retained logic / progress override / actual dates), one computed result for Dashboard / header / Gantt |
| W3 format | B4–B9, F4, F8 | one per-project formatter, header COST, OVERLOAD / day grid / drag / Level / Optimize tooltips, marketing figures |
| W4 dcma | C1–C10, pre-export check | strict DCMA 14 (n / N (%), incomplete denominator, N/A reasons, CP test in one unit), Spider/RCS profile, metric sets, extras group |
| W5 xer | E1–E10, export dialog | XER writer, round trip against computed values, honest dialog |
| W6 forensic | D1 panel, D2, D3, D4 | calculation options panel, out-of-sequence, as-planned vs as-built, TIA wizard |
| W7 ui | F1–F3, F5–F7 | contextual toolbar, empty-state wizard, Unsaved banner, Benchmark parity table, Agent textarea, Notes hint |
| W8 rust | Rust check | independent CPM check of the demos, port of W2 engine changes to `engine-rs/` |

## Acceptance tests (each written failing first)

T-A1 Riverside → Risk → Gantt keeps Riverside, its finish and cost. T-A2 reload `#p=SP-ROAD-5&v=Update+1&tab=gantt` keeps that version.
T-A3 `#tab=portfolio`, `#tab=xyz`: real screen or 404, one banner. T-B1 SP-ROAD-5 data date ≥ 25-Jan-20 or a warning; status line at that date.
T-B2 Dashboard FINISH = header FINISH = Gantt project-row finish. T-B3 completed activities: no TF/FF, not in the zero-duration check.
T-B4 one date format, one currency, one duration unit per project across header, grid, rollups.
T-C Riverside DCMA: 3/30 lags FAIL; 14 checks; #11/#13/#14 N/A "no baseline"; every check `n/N (%)`.
T-E1 six completed SP-ROAD-5 activities export `TK_Complete` with actual dates, not milestones. T-E2 a 32.79 h duration survives (±0.01 h).
T-E3 `scd_end_date` = app finish = latest early finish; no milestone on a non-work day. T-E4 `proj_short_name` = project code.
T-E5 round trip reports differences on a corrupted file (mutation test). T-E6 the 32 links keep types and lags.

## Status
All eight work packages merged to main on 2026-10-18 (detail: docs/handoff/2026-10-w3.md, "2026-10-18, audit v2").

| WP | State | Main commits | Left open |
|---|---|---|---|
| W1 nav | done | 10c34780, 55401928 | 2 test-projects-ui portfolio checks fail (as on the base) |
| W2 progress | done | 71758a3d, 5cd5f1d8, 2e92de51, 0ab85c89 | agent scheduleApi and ~100 analysis side solves ignore the D1 options |
| W3 format | done | 5cd5f1d8, 35772f00, 078d8a6c | none |
| W4 dcma | done | 99fd842e, c067bb49, 883a2320, d2ca177f, f4398abb, 133fa624 | Assurance thresholds read-only = owner decision (ready on aud2/dcma 5a297e53, not merged) |
| W5 xer | done | 8465ccfe | E7 Spider activity costs, E8 second PROJECT row, RSC export on the UI thread, link lag-calendar option |
| W6 forensic | done | 10c34780, 7ea1c352 | integrity.js findOutOfSequence not unified with oos.js |
| W7 ui | done | daebcf7d, d9c54068, 0ff600c0 | none |
| W8 rust | done | daa8dc44, 6ed4fe8c, 44b76474 | makeOrder LST and the best-order replay ignore the D1 options; Rust has no solver options (JS fallback) |

Every acceptance test above is a suite on main (test:aud2-nav, test:aud2-progress, test:proj-format, test:dcma-strict, test:xer-export, test:aud2-forensic, test:benchmark-table, test:rust-check, plus the browser checks test-aud2-nav-ui, test-first-run-ui, test-demo-ui).
