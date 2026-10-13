# ASSUMED rule audit (eng-C, 2026-10-13)

Scope: every `ASSUMED` marker in `app/src` (236 lines in 66 files, branch `parity/engC` cut from `parity/final4` fa030fdb).

Method. For each marker I read the comment and the code around it, took the evidence it cites (probe id, real export, doc statement), and checked that the cited evidence is exercised by a gate that is green on this branch:

- real-export gates with `AIRL_SPIDER_DIR` + `AIRL_SPIDER_MAP`: `test:spider-minute-cpm` 359, `test:spider-golden` 145, `test:spider-floats` 400, `test:spider-rsc` 245, `test:spider-app` 402, `test:sprj` all pass, no SKIP;
- probe harness `scripts/probe-parity.mjs`: 239 of 323 exact, 3 mismatches (COMBO optplus x2, CPMV2 alapstart) owned by eng-A.

I did not re-derive every rule from the Spider binary or re-probe it. A verdict says what evidence stands behind the rule today, not that I proved Spider does the same.

Verdict codes:

- **V** verified: a probe or a real export fixes the rule and a green gate would fail if it were wrong.
- **P** partial: evidence is one sample or fits several readings; kept, cheap to flip.
- **U** unproven: no Spider source says it. Behaviour is a best reading, kept and visible.
- **O** own: a Solvarium extension or UI/IO choice with no Spider rule to match. Cannot differ from Spider because Spider has no such thing.

## Decisions closed in this pass

| Decision | Change | Evidence |
|---|---|---|
| RCS-011 wall clock vs determinism | `budgetMs` default 10000 -> 0. 0 = no time cut: the search runs all variants and the result depends on seed only. A positive budget stays an explicit, labelled Solvarium extension (`calcOptions.js`, `levelRun.js`, `rscSearch.js`, F18 input, `c04.js` text). | Spider has no time budget in the probes or the docs. `test-ws-c04` checks the same result on any clock. |
| minimizeParallel from script | `PROJSETSCHED MINPARALL` no longer sets `spec.minimizeParallel` (`cmdSched.js`). Probes RSC09 (Y) and RSC23 (N): the plain leveller equals both. The flag stays an explicit F18 extension. | RSC09, RSC23. `test-script-cmds` updated. |
| COST / MAT default Y | Kept. Every probe run spells COST/MAT explicitly and no export stores them, so the default is not observable. | probe pack runs, exports |
| `SM_FIXSKILLSBYWBS` | Name is ours: Spider has a GUI option but no script switch. Registry text says so (`cmdRegistry.js`). | PRD text |
| ByFormula / RespStruct | `RespStruct` verified on 13 exports (main structure flag, one per type). Structure `ByFormula` unproven: it occurs only on cost components and user fields in real exports. Comment in `structures.js`. | 13 real exports |
| backward ES/EF reading | Unchanged. Backward exports blank `f_ReservNeg*` unless negative (`timeCpm.js`, 2 probes). Forward exports carry both. Level P; see row `timeCpm.js:491`. | 2 probes |

## Table

Lines are the marker lines at the audit commit. Rules that share a file and a cause are grouped.

### Engine and analysis (affects numbers)

| Rule | File:line | Evidence | Verdict |
|---|---|---|---|
| Load below 100 and several resources outside any pool | `analysis/parity/network.js:269` | CPM10, CPM34, RSC14, RSC20 fit; no probe has partial Load or non-pool multi-resource | P |
| Pool duration = slowest member (one of four readings) | `network.js:282` | CPM export ex1 Prod 27, 4000/27 h; trn, pnd on ex1; 1km_road.002 rsc_stored | P |
| Cause (d): two rows of one export | `network.js:305` | one export, two rows | P |
| FF/SF lag sign mirror of FS/SS; second lag calendar = link calendar | `network.js:377` | no export has an FF/SF second lag | U |
| Hammock satellite main = the one non-hammock activity that supplies every link | `network.js:387` | export names no main field | U |
| Delay report: last link of the table on a tie; hammock reports finish driver | `spiderDelay.js:9` | CPM25, CPM22 H, RSC05 | P |
| Unstarted activity at the data date names first started-predecessor link | `spiderDelay.js:60` | 1km road in-progress export CPM_5 | P |
| ALAP slide delay in calendar days, no rounding | `spiderDelay.js:63` | CPM21 B, one sample | P |
| Without workload an activity never goes below its stored duration | `spiderDrag.js:21,60` | Duration Adjustment export | P |
| Backward drag: reading of removal drag + slack | `spiderDrag.js:84` | exports 64/64 h, 56/48/56 h; both readings give the same numbers | P |
| Backward drag with target before the data date shows no negative | `spiderDrag.js:102` | no probe | U |
| Float room beyond a driving link | `spiderFloats.js:136` | CPM10, CPM34 (room 0, super and flex 0) | P |
| Hammock critical flag v26 opt-in | `spiderFloats.js:220` | one v26 hammock probe; opt-in | P |
| Float exactly 0 under a binding NLT stays P | `spiderFloats.js:222` | CPM20_FNL, CPM48 are below 0; pinned in `test-sch003-nlt` | U |
| Levelled EarlyStart/EarlyFin use the slowest pool member's CPM dates | `spiderLevel.js:134`, `spiderRsc.js:340` | 1km_road.002 rsc_stored (drc), rsc_adv_alapstart (trn before snb) | V |
| Material lead 2 s, supplier floors to minute | `spiderLimits.js:7`, `spiderRsc.js:420,754` | MAT02, COMBO02 resmatcost | V |
| Pool pick: no-Prior ranks last, cheaper = sum of hourly rates | `spiderPools.js:4` | pack shows Prior cases only | P |
| Effective Prior (max over successors) breaks ties for Bridge tail | `spiderRsc.js:34,35,329` | Bridge probes (v26, PRIOROPER Y); JSON export has no PRIOROPER | P |
| Load 0 books nothing | `spiderRsc.js:104` | RSC09 B, RSC40 B/C, RSC41 X | V |
| Partial Load of whole units = one person per unit | `spiderRsc.js:104,251` | RSC42 export | P |
| Productivity 1 when none; lag-to-finish team takes no volume | `spiderRsc.js:150,162` | F51 no-prod report | U |
| RCS-015 limits inside the leveller | `spiderRsc.js:294` | test-spider-rsc 6i | P |
| COMBO02 rescost ordering by resource-feasible late start | `spiderRsc.js:355` | COMBO02, Spider observed | V (eng-A has 2 open COMBO mismatches) |
| Consumption with no supply is not a limit | `spiderRsc.js:441` | no probe | U |
| Material 0-day reason absent under an active cost limit | `spiderRsc.js:444` | COMBO02 resmatcost / resmatcostcomp A | V |
| Strict cumulative limit whose last period is violated is flagged `short` | `spiderRsc.js:459` | Spider silent; chosen to avoid silent unconstrained start | U |
| Tie between logic links shows the last in the table | `spiderRsc.js:476` | RSC05; cannot be told from highest predecessor code | P |
| `parallel`: earliest-startable ready activity goes first | `spiderRsc.js:497` | 1km_road.002 rsc_adv_alapstart | P |
| Consumer of a stock after its producer | `spiderRsc.js:526` | no probe with a constrained supplier | U |
| minimizeParallel placement rule (sequence) | `spiderRsc.js:539` | Spider gives the name, not the rule; only used when the F18 flag is set | O |
| Variable workload: `!minimizeParallel` is the switch | `spiderRsc.js:545,643` | RSC23 (MINPARALL N) shows the range; PRD wording points the other way; option stored in no file. Equal on RSC09 Y and RSC23 N | P |
| No work during a lag in interruption stages | `spiderRsc.js:550` | F69 table | U |
| Cost limit binds the supply under the draw START; material binds every overlapped supply | `spiderRsc.js:610` | COMBO02 vs MAT04 | V |
| Funding limit that binds last names the delay | `spiderRsc.js:633` | COMBO02 C | V |
| Satellite pauses where its main pauses | `spiderRsc.js:676` | ACT-005 | U |
| Resource-feasible late dates | `spiderRsc.js:701,705,734,747` | 1km_road.002 rsc_alapstart, rsc_stored ct2 LF = LF(srf) - FF lag | V |
| Float 0 on a resource-feasible late start | `spiderRsc.js:786` | RSC33 Reserv blank, all critical (one probe) | P |
| RC float diff reading | `spiderRsc.js:788` | one probe, 4 days | P |
| Backward ReservNeg blank unless negative | `timeCpm.js:491` | two probes | P |
| Monte Carlo curve shapes; lognormal median = ML, P90 = P | `analysis/risk/sample.js:5,80` | PRD G-05, curves unpublished | O |
| Min chunk = larger of activity and project values | `engine/engine.js:230` | Spider text silent | U |
| backward + alap = alap | `engine.js:419` | PRD gives flags not rule | U |
| Milestone with no predecessor is a start milestone | `engine.js:1731` | one Milestone type | U |
| Restore broken links modes (LNK-005) | `analysis/parity/api.js:104`, `calcOptions.js:33` | MODE11 has no progress | U |
| Scope afterDate; Cancel adjustment = stored durations | `api.js:101,110` | export keeps no original | U |
| Advanced operator = Standard order on day grid | `calcOptions.js:104` | Q11; RSC04, RSC25 | P |
| Day-grid target finish = end of the chosen day; 00Fin | `dayGridCalc.js:8,52` | no export has 00Fin | U |
| Productivity/unit-cost book matching by id | `normBooks.js:160` | undocumented | U |
| Skill with no productivity cannot derive duration | `calcReport.js:68` | PRD 6.1 | P |
| Same resource reused within a phase and skill | `crews.js:271` | doc wording | P |
| Overtime window counts as overtime hours | `overtime.js:93` | docs silent | U |
| Productivity period recurrence like resource periods | `periods.js:331` | docs give resource only | U |
| Resource deficit window day 0 to finish | `resMaster.js:21` | no formula | U |

### Import / export / model readers

| Rule | File:line | Evidence | Verdict |
|---|---|---|---|
| Object included twice: first parent stays | `io/spider.js:244`, `spiderModel.js:205` | Spider message text "included more than once" | P |
| Floor of NumberMin x LoadMin; blank NumberMin; 0 = no range | `io/spider.js:330-332` | docs give two limits, exports never separate the product | U |
| Absent LagUnit2 equals LagUnit | `io/sprj.js:250` | CPM27 export | V |
| Link flag bits (one sample file) | `io/sprj.js:245` | Bridge_link.001 only | P |
| Discount = cost component discount rate | `io/spiderModel.js:86` | PRD wording | P |
| Colour whole number = BGR integer | `spiderModel.js:168` | excepts Color column | V |
| Control chars or >200 chars = decoder noise | `spiderModel.js:172` | one native .sprj | P |
| Change log newest first | `spiderModel.js:244` | .sprj | P |
| Material resource counts in neither (xer) | `io/xer.js:882` | no sample assigns one; `test-xer-task-fields` | U |
| MS Project UDF field IDs, value short code | `io/mspxml.js:59,72,179` | no real file with custom fields | U |
| Table set written as 23.08 (cp1252, tab, CRLF, M-D-Y) | `spiderTsv.js:263` | 23.08 files | P |
| Material price = mat_cost row; zero-duration assignment listed | `spiderTsvModel.js:27,51` | no probe has one | U |
| Column order irrelevant on import | `spiderColumns.js:3` | header codes read | P |
| Satellite follows main incl. interruptions | `activityTypes.js:67` | f_IsSatellite | U |
| Diff compares every stored field; empty OT rule = no rule | `forensics/diffTables.js:7,8` | docs say "pages per object table" | U |

### Cost, finance, reports (Spider rule unpublished)

| Rule | File:line | Evidence | Verdict |
|---|---|---|---|
| Complex = (1+r)^-t, simple = 1/(1+r t); period 0 undiscounted; start-of-period t = i-1; annual -> period conversion; MIRR rates; payback elapsed periods; first flow >0 payback 0 | `npvIrr.js:6-14,32`, `finance.js:30` | no source prints the formulas; textbook | U (documented in file header) |
| Unit cost +-1 is the sign | `finance.js:148` | G-17 | U |
| Payback `moment` and code/type families | `financeCommands.js:11,14,17,31,193` | PRD lists only COMMON | U |
| Activity draws its whole cost at its start | `fundingSchedule.js:39` | COST02 successor starts on the funding date | V |
| Supply credited at finish; negative cost on funding = inflow | `limitUse.js:93,101` | spiderRsc.js | P |
| Cost-pane spreading, tranche not counted twice | `ganttPanes.js:219,236` | user-field diagram rule not in docs | U |
| Spend report: fields, periods, layouts, group volume empty | `spendReport.js:6-85`, `cmdRegB.js:18-99`, `cmdRegBStatus.js:5-49` | MAT01 cell by cell for the WBS report; PRD lists cut off | V (WBS report), U (other layouts, value lists) |
| Resource report / risk parameters / risk versions scaling and rounding | `riskParams.js:74,83`, `riskVersions.js:56-142`, `riskCurves.js:5` | PRD G-05; no probe | O/U |
| Table columns: SwitchCondition, ProbTerm P80, admin-only notes, NPV/IRR via F73 | `tableEngine.js:135-337` | 1711 of 1711 rows "Yes"; ProbTerm blank in exports | U |
| Report stats, print layout refs, lobBalance | `reportStats.js:73`, `printView.js:8,9`, `lobBalance.js:12` | docs silent; printpat has no layout field | O |
| Perf input roll-up, productivity rate kept | `perfInput.js:100,175` | help shows rows only | U |
| Portfolio shared levelling | `portfolioShared.js:5` | PORTFOLIO greyed in probes | U |
| Previous-version levelling recomputed | `prevVersion.js:8` | `test-prev-version` | U |

### Script commands (PRD list cut off; names and layouts are ours)

`cmdRegB*.js`, `cmdRef.js`, `cmdSession.js`, `cmdParity.js`, `cmdSched.js`, `cmdRegistry.js`, `cmdRegBStatus.js`, `cmdRegBStruct.js`, `docSheets.js` (about 85 markers). Common cause: the PRD gives the command name and a cut-off value list, no behaviour, and no probe runs the command. Each marker names its reading (documents live in the session; storage ignored; file names; version label; merge default MERGE; truncated project `<code>_TRUNC`; distribute phase file name; performance-archive merge; risk report of three versions; moved/excluded groups). Verdict U for all, kept visible in `cmdRegistry.js` command notes and `cmdRegBStatus.js`. Exceptions:

| Rule | File:line | Evidence | Verdict |
|---|---|---|---|
| PROJSETSCHED MINPARALL | `cmdSched.js` | RSC09 Y, RSC23 N (resolved above) | P, resolved |
| PRIOR default AlapStart | `cmdRegistry.js:64` | Spider doc | V |
| OPTIMPLUS = variants + local search; ADVANCED = STANDARD pass | `cmdSched.js:91,98` | probe harness OPTIMPLUS; eng-A COMBO mismatch open | P |
| PREVVER fallback without PROJSETPRECPROJ | `cmdSched.js:110-116` | docs silent | U |
| `SM_FIXSKILLSBYWBS` name | `cmdRegistry.js:130` | resolved above | O |

### Structures, editions, versions, UI-facing

| Rule | File:line | Evidence | Verdict |
|---|---|---|---|
| ByFormula structure | `structures.js:10,15` | ByFormula on cost components / user fields only in 13 exports | U |
| No completeness check on a main OBS | `structures.js:17,325` | real OBS lists only resources | P |
| Deleted saved filter no longer narrows | `structures.js:145` | f_UseFilter | U |
| Edition mapping, milestones count against cap, progress off by default, window gating | `editions.js:7,8,54`, `licenceKey.js:13` | F37 matrix names capabilities, not windows | O |
| Project code unique across storages | `versions.js:317` | store keyed by code | O |
| Compare matches reference rows by code | `compare.js:99` | docs silent | U |

## Findings outside the table

1. **Imported cost components with `ByFormula = Yes`** (e.g. `inc`) are not recomputed on edit. `spiderModel.js` line 88 drops the formula text; amounts come from the exported assignment costs. Not changed: a formula engine for cost components is a feature, not a fix. Numbers on an unedited import are right (cost gates green).
2. **Five of the largest unknowns drive numbers**: FF/SF second-lag sign (`network.js:377`), pool duration reading (`network.js:282`), consumer-after-producer ordering (`spiderRsc.js:526`), strict cumulative limit `short` flag (`spiderRsc.js:459`), NumberMin x LoadMin floor (`io/spider.js:330`). Each needs a probe to close; none exists in the 159-file pack.
3. **No marker was promoted to verified** by new evidence in this pass: the pack holds no further probe for them. The six open decisions were closed by rule and by code, listed at the top.
