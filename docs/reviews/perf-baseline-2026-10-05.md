# Performance baseline and after — 2026-10-05 (Hub T-08-11)

Review findings QA-13, QA-14, QA-15, FEAT-27, UX-02, UX-25 (coverage). Branch `wt/rv-perf`, base origin/main `1154cf45`.

How it was measured
- `app/autoresearch-perf/journey.mjs`: Playwright + Chromium; web-vitals style PerformanceObservers (paint, LCP, longtask,
  event timing with `interactionId`) installed before the app, CDP `Performance.getMetrics` (heap, script time) and
  `Network.loadingFinished` (JS bytes on the wire). Production preview (`vite preview` of `vite build`), no CPU throttling,
  Windows laptop with other workers running, so single numbers carry about ±20 % noise.
- Cold = fresh browser context; warm = reload of the same context (HTTP cache filled).
- Synthetic 2,000-activity XER: `node autoresearch-perf/gen-xer.mjs out.xer 2000` (seeded, `scripts/synth-fixtures.mjs`).
- "Long task" = PerformanceObserver longtask (> 50 ms). TBT = sum of (duration − 50 ms). INP = longest event-timing
  duration with an interactionId during the step (0 = the step was driven from script, no user event).
- The fixed load metric of the loop (`prepare.mjs`) is separate: 3 cold loads at 1440×900 with CPU throttled 4x.

## 1. Load (journey, no throttling)

| width / kind | TTFB ms | FCP ms | LCP ms | TBT ms | longest task ms | JS over the wire KB | heap MB | app ready ms |
|---|---|---|---|---|---|---|---|---|
| 1440 cold | 8 → 25 | 872 → n/a | 872 → n/a | 63 → 362 | 266 → 301 | 1500 → 928 | 14.5 → 14.1 | 1061 → 762 |
| 1440 warm | 73 → 1070 | 428 → 1232 | 428 → 1232 | 12 → 0 | 159 → 0 | 2 → 10 | 16.9 → 18.6 | 506 → 1289 |
| 1280 cold | 5 → 5 | 1004 → 484 | 1004 → 484 | 72 → 52 | 282 → 233 | 1507 → 937 | 14.7 → 14.1 | 1104 → 608 |
| 1280 warm | 5 → 6 | 488 → 160 | 488 → 160 | 27 → 0 | 212 → 0 | 2 → 2 | 17.7 → 20 | 637 → 234 |
| 1024 cold | 4 → 603 | 952 → 1092 | 952 → 1092 | 80 → 50 | 282 → 227 | 1507 → 937 | 14.1 → 14.1 | 1034 → 1200 |
| 1024 warm | 3 → 103 | 424 → 284 | 424 → 284 | 30 → 0 | 188 → 0 | 2 → 2 | 22.6 → 20 | 538 → 355 |

Before → after. "n/a": the first cold load of the after run reported no paint entry (observer race on the very first navigation of
the browser); its app-ready time (762 ms vs 1,061) is the usable number there. The 1440 warm after-row had a 1,070 ms TTFB from the
preview server (disk), not from the app. These single unthrottled loads are noisy (the 1024 cold TTFB of 603 ms is the server too);
the JS bytes column is the stable signal (1,500 → 928 KB). Use section 2, medians at 4x CPU, for the before / after comparison.

## 2. The fixed load metric (loop, 3 runs, 1440×900, CPU 4x, median)

| | initial JS gzip KB | raw KB | LCP ms | TBT ms | app ready ms | score |
|---|---|---|---|---|---|---|
| origin/main 1154cf45 | 1448 | 4,198 | 4416 | 1230 | 5962 | 2012.6 |
| wt/rv-perf c9189f02 | 886 | 2,668 | 2820 | 896 | 4550 | 1257.6 |

Every experiment, kept or not, is in `app/autoresearch-perf/results.tsv`.

## 3. Interactions (journey at 1440, warm page)

| step | wall ms | longest task ms | TBT ms | INP ms | > 50 ms long task | > 200 ms INP |
|---|---|---|---|---|---|---|
| open demo (Riverside) | 445 → 591 | 80 → 85 | 30 → 54 | 96 → 72 | yes | no |
| Gantt (demo) | 293 → 322 | 113 → 112 | 63 → 62 | 136 → 144 | yes | no |
| Level now header (demo) | 2065 → 117 | 0 → 0 | 0 → 0 | 48 → 56 | no | no |
| Dashboard (demo) | 112 → 193 | 0 → 0 | 0 → 0 | 32 → 48 | no | no |
| import XER 2,000 (to panel) | 531 → 661 | 186 → 241 | 265 → 373 | 200 → 256 | yes | yes |
| time-to-interactive Gantt (2,000) | 529 → 527 | 359 → 360 | 309 → 310 | 392 → 392 | yes | yes |
| Gantt scroll (2,000) | 1005 → 1030 | 0 → 0 | 0 → 0 | 0 → 0 | no | no |
| Level ribbon (2,000) | 243 → 277 | 78 → 94 | 28 → 44 | 0 → 0 | yes | no |
| Level now header (2,000) | 168 → 165 | 61 → 65 | 11 → 15 | 56 → 64 | yes | no |
| agent what-if (2,000) | 1584 → 1603 | 853 → 1195 | 963 → 1320 | 0 → 0 | yes | no |
| Models tab | 55 → 114 | 0 → 0 | 0 → 0 | 0 → 0 | no | no |
| Dashboard | 151 → 119 | 0 → 0 | 0 → 0 | 32 → 32 | no | no |
| Monte Carlo (Risk, run) | 31880 → 31756 | 1394 → 894 | 1446 → 1305 | 1448 → 184 | yes | no |

Notes
- Level now (demo) 2,065 → 117 ms is UX-02: the header no longer plays the 2 s placement replay (90 s+ in the review on a larger
  plan) and the KPI strip shows the final plan at once. Level now on 2,000 activities was already off the page (`levelAsync`).
- Monte Carlo: the journey's click on the Results sub-tab Run timed out in both runs after the Risk tab opened (the button was
  disabled on the imported schedule: no parity / no ranges set). The 1,394 ms → 894 ms long task is opening the Risk screen;
  the INP 1,448 → 184 ms is that click. The simulation itself already runs in `mcPool` workers. Open item for the next run:
  set ranges first.
- Time-to-interactive Gantt at 2,000 activities: one 360 ms long task (first render of the virtualised table), unchanged.
- Agent what-if on 2,000 activities: 0.9-1.2 s long task on the page (generative apply + CPM), not addressed here.

## 4. Workspace windows (F01-F87, U01-U12) at 2,000 activities

94 windows opened one after another with the imported 2,000-activity schedule. Before: 88 ok, 5 timeouts (> 20 s), 1 failed.
After: 90 ok, 4 timeouts, 0 failed. Rows with a wall time over 300 ms or a long task over 200 ms:

| window | before: state / wall ms / longest task ms | after |
|---|---|---|
| F04 | timeout / 20252 / 497 | timeout / 20373 / 518 |
| F06 | ok / 1259 / 131653 | ok / 884 / 419 |
| F11 | timeout / 20019 / 271 | timeout / 20026 / 76 |
| F12 | ok / 931 / 588 | ok / 716 / 429 |
| F15 | timeout / 20285 / 686 | timeout / 20239 / 556 |
| F34 | ok / 353 / 165 | ok / 154 / 51 |
| F43 | timeout / 20024 / 485 | ok / 5026 / 465 |
| F44 | ok / 1119 / 644 | ok / 755 / 326 |
| F51 | ok / 15303 / 8190 | ok / 14125 / 7162 |
| F53 | ok / 1507 / 1234 | ok / 1190 / 945 |
| F55 | ok / 687 / 393 | ok / 651 / 204 |
| F60 | timeout / 20810 / 2435 | timeout / 21227 / 1902 |
| F62 | ok / 1065 / 0 | ok / 112 / 0 |
| F63 | ok / 554 / 318 | ok / 394 / 185 |
| F64 | ok / 380 / 0 | ok / 136 / 53 |
| F65 | ok / 262 / 199 | ok / 311 / 237 |
| F66 | ok / 1036 / 102 | ok / 162 / 90 |
| F68 | ok / 893 / 0 | ok / 89 / 0 |
| U05 | failed / 80 / 0 | ok / 70 / 0 |

- F06 Float, drag & criticality: one 131,653 ms long task (Spider drag, one minute-CPM per activity, on the UI thread) → 419 ms;
  the drag now runs in the offPage worker (FEAT-27).
- Still slow at 2,000 activities, not fixed in this branch (next candidates for offPage jobs): F04 Activity types, F15 Links,
  F60 Three scenarios, F11 Assignments grid (do not finish rendering in 20 s), F51 Crews, skills and teams (7-8 s long task),
  F53 Why? trace (~1 s), F43 Analyze risks (5 s). U05 "failed" before was a load race that did not repeat.
- Every other window opens in under 300 ms with no long task over 200 ms.

## 5. What changed (commits on wt/rv-perf)
- QA-15: Latin UI fonts self-hosted (`public/fonts`, 140 KB woff2, inline @font-face, swap); no Google Fonts request.
- QA-13: entry chunk 4,198 KB → 2,668 KB raw (1,448 → 886 KB gzip): Noto script fonts on demand, analysis screens per area,
  8 main tabs lazy, three import edges cut (GanttCrit, agent Scorecard/pack, argDigest). `npm run build:single` keeps the
  one-chunk single-file edition; `test:perf-budget` (950 KB gzip) in CI.
- UX-02: header Level now = ribbon fast path, replay opt-in from the toast, KPIs final during a replay, Skip in the header.
- FEAT-27: F06 drag off the page (pl6-worker +3 checks). QA-14's Drag Lab table had already landed on main (a7f0bef4).

Raw data: `after-preview.json` / `baseline-preview.json` (not committed; regenerate with journey.mjs).
