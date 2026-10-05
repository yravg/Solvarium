# OPT-020 benchmarks, 2026-10-05 (Track 1)

Naming (Solvarium brand sheet): the AIRL engine is SolvaLevel (resource levelling), the optimiser is SolvaOpt, this harness is SolvaBench (solver benchmarks). The technical name AIRL stays in the tables.

Run: `npm run test:bench-psplib` (one-shot), `npm run test:bench-psplib-search` (seeded search, 1500 evaluations, seed 12), `npm run test:bench-spider`, `npm run test:airl-clash`.
Data: `AIRL_PSPLIB_DIR` (default the owner's `planlabai_dataset`, read only, not committed). Best-known makespans: PSPLIB site (`docs/references/psplib-bounds.json`; j30 all proven optimal, j60 / j120 upper bounds). Raw per-set results: `bench-oneshot-results.json`, `bench-search-results.json`.
Gap % = (AIRL - best known) / best known; positive = AIRL longer.

## Headline j12051_2 (the PlanLab blog instance)
| | makespan (days) |
|---|---|
| CPM (no resource limit) | 92 |
| PSPLIB best known (E. Goncharov 2020; no proven lower bound published) | 220 |
| AIRL one-shot, rules LST / LFT / SLK / ES / MTS | 267 / 269 / 300 / 284 / 270 |
| AIRL seeded search (what Optimize runs) | 239 (+8.6 % over best known) |
| P6, from the .sm.xer | 92: the XER stores the resource-free CPM dates, not a levelled plan |

## Whole sets (AIRL search, 1500 evaluations)
| set | n | avg AIRL | avg CPM | AIRL vs best known | at best known | AIRL below best known |
|---|---|---|---|---|---|---|
| j30 | 480 | 59.2 | 52.3 | +0.24 % (optimum) | 437 | 0 |
| j60 | 478 | 80.5 | 72.6 | +0.60 % | 372 | 0 |
| j120 | 598 | 126.1 | 95.0 | +2.65 % | 229 | 0 |

One-shot (best of 5 rules, no search): j30 +3.20 %, j60 +4.29 %, j120 +10.98 %. Single rules vs best known: LST 5.4 / 8.7 / 10.9 %, ES 13.8 / 15.4 / 23.1 % (j30 / j60 / j120).
(The one-shot j120 average over the best-known table includes j12051_2 and 597 others; 2 j120 and 2 j60 instances have no .sm in the folder.)

## Versus P6, honestly
- Every one of the 1,556 .sm.xer files stores early dates equal to the resource-free CPM (P6 = CPM on 1,556 of 1,556). The files were exported before resource levelling, so **no P6 levelled makespan exists in this data**. "P6 vs AIRL" in the script is therefore AIRL's levelling cost (-9 / -7 / -19 %), not a P6 result. We cannot reproduce the blog's P6 +21 % from these files. A real comparison needs P6 to be run with Level Resources on each instance (manual in P6, owner's hands).
- Nearest proxy we do have: a plain early-start serial priority list (rule ES) is +13.8 / 15.4 / 23.1 % over best known, the same region as the blog's P6 figure, but that is our ES rule, not P6.

## Versus Spider (`npm run test:bench-spider`, 14 levelled files, 17 to 99 activities)
AIRL vs Spider's stored RSC finish: average -13.0 % (10 shorter, 1 equal, 3 longer). AIRL loses on Project_1_easy RSC (+12.5 %), Thesis_BRIDGE RSC_advance_withCPD (+3.6 %) and Thesis_BRIDGE_RSC_advance-6 (+0.4 %). Caveat: day-grid import drops Spider's minute / shift calendars and variable loads, several files are in-progress snapshots, and 1km_road_2..5 differ in what Spider was asked to do. Indicative only; no PSPLIB instance has a Spider result stored.
PlanLab's own claims for reference: P6 +21 %, MSP +26 %, Spider +9 % longer than PlanLab. AIRL's search is +2.65 % over best known on j120, but PlanLab's absolute numbers are not published, so no AIRL-vs-PlanLab claim is made.

## Where AIRL loses
- j120: 229 / 598 at the best known, none better; 8.6 % over on the headline instance (239 vs 220).
- One-shot AIRL is 11 % over on j120; the gain is from the search, which costs time.
- Small Spider projects as above.

## ENG-013 (36 in-progress mismatches): P6 rule not found
All 36 are LF / TF pairs of 18 started activities in fixtures 16 and 20, every one with an SS successor and nothing else (one has 4 FF-type others). Our LF is 5 to 134 days earlier than P6's. The SS-lag partial run (lagOut), actual-start handling and retained logic are already modelled; the P6 LF is later than SS-bound by amounts that match neither the successor's late start nor remaining duration (e.g. SJFE1100: ours 07-May, P6 29-May, +22 d; JCK11090 remaining 0 days, +134 d). Evidence: sample table in this note; no single rule over the 18 rows explains the deltas, so none was coded (a guess would only trade mismatches). The 165 further mismatches in fixtures 17-19 (P6 float 0 on chains) likewise unexplained. Needs P6 Open-Critical / "Calculate float based on finish date of each open end" experiments by the owner.
