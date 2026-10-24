# macOS arm64 engine verification (extensions and community wave)

Independent second-OS proof for `docs/plans/extensions-community.prd.md` (cards PLG-nnn, COM-nnn).
Branch `verify/mac-arm64`, worktree `~/wt-mac-verify`. This file is rewritten after every verification round.

## Environment

| Item | Value |
|---|---|
| Date | 2026-10-24 |
| origin/main SHA | `6d26018d43c18cb2861e77a0141d058b8403d57f` |
| OS / CPU | macOS 27.0 (build 26A428), arm64 |
| Node | v24.20.0 |
| Install | `npm ci` in `app/` (install scripts of esbuild, fsevents, tesseract.js not approved, not needed by these suites) |
| Round | 1 (baseline, no PLG/COM commits on main yet) |

All suites run from `app/` with `NFR_BUDGETS=off` set in the environment (the instruction named it for `test:nfr-gates`; it was applied to every suite of the run).

## Suite results (baseline)

| Suite | Result line | Exit |
|---|---|---|
| test:engine | All checks passed (j30 memetic optimum 43 = proven optimum; j12051_2 stored order replays at 227 d, audit clean) | 0 |
| test:cpm-float-calendars | 41 passed, 0 failed | 0 |
| test:spider-minute-cpm | spider-minute-cpm suite passed (208 checks) | 0 |
| test:spider-golden | spider-golden suite passed (59 checks). The external-export gate was SKIPPED: no AIRL_SPIDER_DIR on this machine | 0 |
| test:spider-floats | spider-floats suite passed (189 checks) | 0 |
| test:spider-rsc | spider-rsc suite passed (168 checks) | 0 |
| test:arcl | All checks passed | 0 |
| test:determinism-x | node v24.20.0 darwin-arm64: same hashes as the golden file | 0 |
| test:nfr-gates | all passed | 0 |

## Hash table (baseline vs now)

Hashes from `test:determinism-x`, compared with `app/determinism.golden.json`. "Now" is the latest round; round 1 is the baseline, so both columns are equal.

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

None yet. `app/scripts/test-mac-handcalc.mjs` is written when an engine rule card (PLG-030..033, PLG-062, COM-003, COM-010) lands on main.

| Activity | Hand value | Engine value | Match |
|---|---|---|---|
| (pending) | | | |

## New PLG/COM suites

None on main at this SHA.

## Blockers

None.
