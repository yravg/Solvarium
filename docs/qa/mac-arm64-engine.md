# macOS arm64 engine verification (extensions and community wave)

Independent second-OS proof for `docs/plans/extensions-community.prd.md` (cards PLG-nnn, COM-nnn).
Branch `verify/mac-arm64`, worktree `~/wt-mac-verify`. This file is rewritten after every verification round.

## Environment

| Item | Value |
|---|---|
| Date | 2026-10-24 |
| origin/main SHA | `60093aa8c9a67fe8a3f074e89b8650702d74f1c9` (baseline round: `6d26018d43c18cb2861e77a0141d058b8403d57f`) |
| OS / CPU | macOS 27.0 (build 26A428), arm64 |
| Node | v24.20.0 |
| Install | `npm ci` in `app/` (install scripts of esbuild, fsevents, tesseract.js not approved, not needed by these suites) |
| Round | 4 (adds PLG-030, PLG-031, PLG-033 on main; baseline round 1 unchanged) |

All suites run from `app/` with `NFR_BUDGETS=off` set in the environment (the instruction named it for `test:nfr-gates`; it was applied to every suite of the run).

## Suite results (round 1 baseline, rounds 2 to 4 equal)

| Suite | Result line (round 1) | Exit | Rounds 2 to 4 |
|---|---|---|---|
| test:engine | All checks passed (j30 memetic optimum 43 = proven optimum; j12051_2 stored order replays at 227 d, audit clean) | 0 | pass, same |
| test:cpm-float-calendars | 41 passed, 0 failed | 0 | pass, same |
| test:spider-minute-cpm | spider-minute-cpm suite passed (208 checks) | 0 | pass, same |
| test:spider-golden | spider-golden suite passed (59 checks). The external-export gate was SKIPPED: no AIRL_SPIDER_DIR on this machine | 0 | pass, same (gate still skipped) |
| test:spider-floats | spider-floats suite passed (189 checks) | 0 | pass, same |
| test:spider-rsc | spider-rsc suite passed (168 checks) | 0 | pass, same |
| test:arcl | All checks passed | 0 | pass, same |
| test:determinism-x | node v24.20.0 darwin-arm64: same hashes as the golden file | 0 | pass, same |
| test:nfr-gates | all passed | 0 | pass, same |

## Hash table (baseline vs now)

Hashes from `test:determinism-x`, compared with `app/determinism.golden.json`. "Now" is round 4 (rebased on PLG-001..003, PLG-030/031/033 and COM-001/003/005/007); a diff against `.checkpoints/baseline-hashes.txt` is empty, so every engine hash is unchanged with no extension installed.

| Hash | Baseline (round 1) | Now | Changed |
|---|---|---|---|
| cpm | 8c47ca64 | 8c47ca64 | no |
| airl | 2f898c5b | 2f898c5b | no |
| search | 54b3f79d/110 | 54b3f79d/110 | no |
| spider | 74872b93 | 74872b93 | no |
| spiderCpm | 4ac62844a72f910808fd8a48 | 4ac62844a72f910808fd8a48 | no |
| spiderRsc | aab2dcbb | aab2dcbb | no |
| spiderOpt | 6a74e6c2/172800/210 | 6a74e6c2/172800/210 | no |
| spiderSynth | b20c23b7 | b20c23b7 | no |

The same hashes held under the TZ and LANG variants the suite checks (Pacific/Auckland de_DE, America/Los_Angeles tr_TR, Asia/Kolkata C).

## Hand computation

`app/scripts/test-mac-handcalc.mjs` (36 checks, all passed). Network 1 (COM-003 sandbox CPM): one network of 7 activities: FS+2, SS+1 and FF+1 links, FS+1 into a merge, two calendars (W Mon-Fri, S 7 days; lags count working days of the predecessor's calendar), one resource R of capacity 1 demanded by B and D. The numbers below were worked out on paper from the engine's documented rules before the script was first run. Day 0 is a Monday, F / LF are exclusive end days, TF is in working days of the activity's own calendar.

| Activity | Calendar | Dur | Links | Hand ES / EF / LS / LF / TF | Engine | Match |
|---|---|---|---|---|---|---|
| A | W | 4 | | 0 / 4 / 0 / 4 / 0 | same | yes |
| B | S | 3 | A FS+2 | 8 / 11 / 8 / 11 / 0 | same | yes |
| C | W | 5 | A SS+1 | 1 / 8 / 4 / 11 / 3 | same | yes |
| D | S | 4 | B FF+1 | 8 / 12 / 15 / 19 / 7 | same | yes |
| E | W | 2 | C FS, B FS | 11 / 15 / 11 / 15 / 0 | same | yes |
| F | W | 3 | D FF, E FS+1 | 16 / 19 / 16 / 19 / 0 | same | yes |
| G | S | 2 | F FS | 19 / 21 / 19 / 21 / 0 | same | yes |

- Finish 21 and critical path A, B, E, F, G: hand and engine agree.
- Resource R (capacity 1): on the early dates B and D overlap on days 8, 9, 10; the load computed from the engine dates gives the same three days. Only the unlevelled load is hand-checked; a resource-levelled plan is not (it depends on the priority rule).
- COM-003 sandbox (repro pack, anonymised): whole-project pack gives the same result hash and the hand ES / EF / LS / LF / TF on all 7 activities; the driving-scope pack to G keeps 5 activities (A, B, E, F, G) and cuts 2 links (from C and D), and finishes on day 21 with the hand ES / EF.
- Not yet covered by a hand network: PLG-032 (no card commit seen yet), PLG-062 (not on main), COM-010 (not on main).

### Network 2 (PLG-030..033): a priority rule decides a levelled plan

Five activities, two calendars (W Mon-Fri, S 7 days), one resource R of capacity 1 demanded by X and Y: P (W, 2); X (W, 3, R1, P FS+1); Y (S, 6, R1, P FS+1); Z (W, 2, X FF+1, Y FS); T (S, 2, Z SS+1). Two rules run in the real worker host (deterministic shim, scan, output check): "x first" (keys) and "y first" (order). The levelled plan (serial placement: first listed activity whose predecessors are placed, pushed to the first start with the resource free on all its working days) was worked out on paper first.

| Rule | Activity | Hand start-finish | Engine | Match |
|---|---|---|---|---|
| x first | P, X, Y, Z, T | 0-2, 3-8, 8-14, 14-16, 15-17 (finish 17) | same | yes |
| y first | P, Y, X, Z, T | 0-2, 3-9, 9-12, 11-15, 12-14 (finish 15) | same | yes |

Both plans have no resource overload; the same rule and seed give the same output twice. Rule code hashes (`ruleHash`, FNV text hash) on macOS arm64 / node v24.20.0 for the cross-OS comparison: x `b527df87`, y `3d1c3aa6`.

## New PLG/COM suites

| Suite | Result line | Card | Exit |
|---|---|---|---|
| test:plg-manifest | 86 passed, 0 failed | PLG-001 | 0 |
| test:plg-runtime | 43 passed, 0 failed | PLG-002/003 | 0 |
| test:plg-schema | 487 passed, 0 failed | PLG-002/003 | 0 |
| test:server-community | all 162 passed | COM-001, COM-007 | 0 |
| test:community-repro | all 41 passed | COM-003 | 0 |
| test:community-status | all 17 passed | COM-005 | 0 |
| test:plg-engine | OK: 73 pass, 0 fail | PLG-030..033 | 0 |
| test:plg-engine-app | OK: 64 pass, 0 fail | PLG-031/033 | 0 |
| test:plg-engine-ui | NOT RUN: Playwright cannot launch here (the chromium headless shell build 1243 is not installed on this Mac: `npx playwright install` needed; nothing downloaded without approval) | PLG-031/033 | n/a |

Not yet on main: test:server-ext, test:mcp. `test:server-pg` changed on main (COM-001) and was not in the requested list, so it was not run.

## Blockers

None for the engine: no hash changed and every hand computation matches. One verification gap, not a product defect: `test:plg-engine-ui` needs a Playwright browser that is not installed on this Mac. It is waiting for approval to run `npx playwright install` (a download into `~/Library/Caches/ms-playwright`).
