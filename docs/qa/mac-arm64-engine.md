# macOS arm64 engine verification (extensions and community wave)

Independent second-OS proof for `docs/plans/extensions-community.prd.md` (cards PLG-nnn, COM-nnn).
Branch `verify/mac-arm64`, worktree `~/wt-mac-verify`. This file is rewritten after every verification round.

## Environment

| Item | Value |
|---|---|
| Date | 2026-10-25 |
| origin/main SHA | `8e5c704a8f4168500c1a3a8caa69355e99577c39` (baseline round: `6d26018d43c18cb2861e77a0141d058b8403d57f`) |
| OS / CPU | macOS 27.0 (build 26A428), arm64 |
| Node | v24.20.0 |
| Install | `npm ci` in `app/` (install scripts of esbuild, fsevents, tesseract.js not approved, not needed by these suites) |
| Round | 10 (2 commits on top of round 9: the Windows-side hand-computed assurance suite `test:plg-handcalc` for PLG-031..033 and COM-010, and the CI job for the six extension UI suites; no engine code change; still no commit says "extensions wave QA"; baseline round 1 unchanged) |

All suites run from `app/` with `NFR_BUDGETS=off` set in the environment (the instruction named it for `test:nfr-gates`; it was applied to every suite of the run).

## Suite results (round 1 baseline, rounds 2 to 10 equal)

| Suite | Result line (round 1) | Exit | Rounds 2 to 10 |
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

Hashes from `test:determinism-x`, compared with `app/determinism.golden.json`. "Now" is round 10 (2 more commits, test and CI files only); a diff against `.checkpoints/baseline-hashes.txt` is empty, so every engine hash is unchanged with no extension installed.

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

`app/scripts/test-mac-handcalc.mjs` (49 checks, all passed in rounds 7 to 10; `src/community/repro.js` and the engine-rule host files changed in round 9 and networks 1 to 3 still match, so no new network: 17 for network 1, 19 for network 2, 13 for network 3). Network 1 (COM-003 sandbox CPM): one network of 7 activities: FS+2, SS+1 and FF+1 links, FS+1 into a merge, two calendars (W Mon-Fri, S 7 days; lags count working days of the predecessor's calendar), one resource R of capacity 1 demanded by B and D. The numbers below were worked out on paper from the engine's documented rules before the script was first run. Day 0 is a Monday, F / LF are exclusive end days, TF is in working days of the activity's own calendar.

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
- Not yet covered by a hand network: PLG-032 (no card commit seen yet).

### Network 2 (PLG-030..033): a priority rule decides a levelled plan

Five activities, two calendars (W Mon-Fri, S 7 days), one resource R of capacity 1 demanded by X and Y: P (W, 2); X (W, 3, R1, P FS+1); Y (S, 6, R1, P FS+1); Z (W, 2, X FF+1, Y FS); T (S, 2, Z SS+1). Two rules run in the real worker host (deterministic shim, scan, output check): "x first" (keys) and "y first" (order). The levelled plan (serial placement: first listed activity whose predecessors are placed, pushed to the first start with the resource free on all its working days) was worked out on paper first.

| Rule | Activity | Hand start-finish | Engine | Match |
|---|---|---|---|---|
| x first | P, X, Y, Z, T | 0-2, 3-8, 8-14, 14-16, 15-17 (finish 17) | same | yes |
| y first | P, Y, X, Z, T | 0-2, 3-9, 9-12, 11-15, 12-14 (finish 15) | same | yes |

Both plans have no resource overload; the same rule and seed give the same output twice. Rule code hashes (`ruleHash`, FNV text hash) on macOS arm64 / node v24.20.0 for the cross-OS comparison: x `b527df87`, y `3d1c3aa6`.

### Network 3 (PLG-062, COM-010): the Rust .wasm priority rule and the challenge board

Network 2 again (5 activities, calendars W and S, one resource R of capacity 1). The shipped rule `rule-priority.wasm` gives the key `-(dur * units)`, low first, ties by latest start: P 0, X -3, Y -6, Z 0, T 0. Unlevelled CPM on paper: P 0-2, X 3-8, Y 3-9, Z 9-11, T 10-12 (finish 12), LS of P / Z / T = 0 / 9 / 10. Order Y, X, P, Z, T; airl on it is the "y first" plan of network 2.

| Item | Hand | Engine | Match |
|---|---|---|---|
| wasm keys P, X, Y, Z, T | 0, -3, -6, 0, 0 | same | yes |
| order from the keys | Y, X, P, Z, T | same | yes |
| plan P, Y, X, Z, T (start-finish) | 0-2, 3-9, 9-12, 11-15, 12-14 (finish 15) | same | yes |
| board with x-first (17), y-first (15), wasm (15), a short order | wasm and y-first rank 1 (earlier time first), x-first rank 3, short order refused | same | yes |
| j30 board data | 32 activities, CPM 38, optimum 43 (PSPLIB j301_1) | same | yes |

Module hash `wasmHash(rule-priority.wasm)` for the cross-OS table: `e9d49796` (macOS arm64, node v24.20.0). The wasm module and the fuel metering run identically on V8 here; the Windows side builds the same bytes, so the hash is a byte hash and expected equal there.

## New PLG/COM suites

| Suite | Result line | Card | Exit |
|---|---|---|---|
| test:plg-manifest | 86 passed, 0 failed | PLG-001 | 0 |
| test:plg-runtime | 45 passed, 0 failed (43 in rounds 2 to 4, two checks added by a later card) | PLG-002/003 | 0 |
| test:plg-schema | 487 passed, 0 failed | PLG-002/003 | 0 |
| test:server-community | all 171 passed (162 up to round 5; checks added by COM-002/004/006) | COM-001, COM-002, COM-004, COM-006, COM-007 | 0 |
| test:community-repro | all 41 passed | COM-003 | 0 |
| test:community-status | all 17 passed | COM-005 | 0 |
| test:community-model | 174 passed, 0 failed (new in round 6) | COM-002, COM-004, COM-006 | 0 |
| test:uia | 386 passed, 0 failed (changed test file on main, rerun in round 6) | COM-002/004/006 | 0 |
| test:community-ui | NOT RUN: `import { chromium } from 'playwright'` and `chromium.launch()` with no PW_EXE option; same missing browser as the other UI suites | COM-002/004/006 | n/a |
| test:plg-engine | OK: 73 pass, 0 fail | PLG-030..033 | 0 |
| test:plg-engine-app | OK: 64 pass, 0 fail | PLG-031/033 | 0 |
| test:plg-engine-ui | NOT RUN: Playwright cannot launch here (the chromium headless shell build 1243 is not installed on this Mac: `npx playwright install` needed; nothing downloaded without approval) | PLG-031/033 | n/a |
| test:plg-bridge | plg-bridge: 45 pass, 0 fail | PLG-020 | 0 |
| test:plg-guard | plg-guard: 59 pass, 0 fail | PLG-020 | 0 |
| test:plg-jscmd | plg-jscmd: 30 pass, 0 fail | PLG-021 | 0 |
| test:plg-testkit | plg-testkit: 19 pass, 0 fail | PLG-024 | 0 |
| test:server-ext | test:server-ext passed: 93 checks | PLG-040 | 0 |
| test:plg-policy | test:plg-policy passed: 54 checks | PLG-041 | 0 |
| test:plg-hooks | test:plg-hooks passed: 33 checks | PLG-042 | 0 |
| test:plg-assets | ok 65 pass, 0 fail | PLG-010 | 0 |
| test:plg-commands | ok 45 pass, 0 fail | PLG-011 | 0 |
| test:plg-packs | ok 28 pass, 0 fail | PLG-012 | 0 |
| test:plg-install | ok 34 pass, 0 fail (31 up to round 8; checks added by the wave fixes) | PLG-013 | 0 |
| test:plg-public-store | 54 passed, 0 failed (new in round 7) | PLG-060 | 0 |
| test:plg-connectors | 48 passed, 0 failed (new in round 7) | PLG-063 | 0 |
| test:com-challenge | 35 passed, 0 failed (new in round 7) | COM-010 | 0 |
| test:plg-wasm-rule | 27 passed, 0 failed (new in round 7) | PLG-062 | 0 |
| test:plg-shared-runtime | 18 passed, 0 failed (new in round 7) | PLG-061 | 0 |
| test:plg-devtools | 56 pass, 0 fail (new in round 8) | PLG-050 | 0 |
| test:plg-buildai | 23 pass, 0 fail; the live-provider part SKIPPED ("no connected typesafe provider"; no key on this Mac) (new in round 8) | PLG-050 | 0 |
| test:plg-store | 53 pass, 0 fail (new in round 8) | PLG-051 | 0 |
| test:mcp | headless (server/mcp.mjs) 80 pass, 0 fail; sections extension agent tools, community search, relay (new in round 8) | PLG-052 | 0 |
| test:plg-devtools-ui, test:mcp-ui | NOT RUN: same missing Playwright browser, no PW_EXE option (new in round 8) | PLG-050, PLG-052 | n/a |
| test:plg-handcalc | OK: 49 pass, 0 fail. The Windows side's own hand-computed network (4 activities, Mon-Fri calendar, one resource of capacity 2: rule order, Compare, duration / risk / cost / objective / export / import points, calc stamp, hand challenge board) now also passes on macOS arm64; independent of `test-mac-handcalc.mjs` (new in round 10) | PLG-031..033, COM-010 | 0 |
| test:safe | all passed (`.catch(() => {})` count 24, max 24) (round 9, from the catch-routing fix) | PLG-001..003 and others | 0 |
| test:extensions-ui | NOT RUN: `chromium.launch()` with no PW_EXE option, same missing Playwright browser (new in round 9) | QA walk | n/a |
| test:plg-sandbox | (rounds 6 to 9 reruns: unchanged; not rerun in round 10, no file it covers changed) as shipped: 14 pass, 1 FAIL ("the server saw no request from the frame: /favicon.ico"). Run with system Google Chrome 155.0.8059.85 through the suite's own PW_EXE option. With only `/favicon.ico` ignored (a scratchpad copy, repo untouched): 15 pass, 0 fail; the server saw exactly `/favicon.ico` and `/self-nav` (the self-navigation the suite expects). See Findings. | PLG-020 | 1 as shipped |
| test:plg-install-ui | NOT RUN: needs Playwright's browser (same gap as test:plg-engine-ui) and has no PW_EXE option | PLG-013 | n/a |

 `test:server-pg` changed on main (COM-001) and was not in the requested list, so it was not run.

## Findings

1. **test:plg-sandbox fails on this Mac as shipped, for a harness reason, not a sandbox leak.** The suite asserts that the local server receives no request except `/self-nav`. On Chrome stable the browser also asks for `/favicon.ico` of the top-level host page (the extension frame is a sub-frame, which gets no favicon request, and the host page has no icon link). Playwright's headless shell does not do this, so the suite passes there. Every escape check (top navigation, fetch, XHR, WebSocket, image beacon, cookies and storage, window.open, WebRTC, postMessage spoofing) passed, and with the favicon ignored the full suite is 15 of 15. Suggested fix on the Windows side (not made here, other code is not edited): `hits.filter(u => u !== '/self-nav' && u !== '/favicon.ico')` at `app/scripts/test-plg-sandbox.mjs:110`. This only shows up on a machine that runs the suite with a headed Chrome, for instance a developer who sets PW_EXE.
2. **Six UI suites could not run:** `test:plg-engine-ui`, `test:plg-install-ui`, `test:community-ui` and (round 8) `test:plg-devtools-ui`, `test:mcp-ui` and (round 9) `test:extensions-ui` need Playwright's chromium headless shell, which is not installed on this Mac (`npx playwright install` would download it; not done without approval). Neither takes PW_EXE.

## Blockers

None for the engine: no hash changed and every hand computation matches. Findings 1 and 2 are verification gaps on this machine, not product defects.
