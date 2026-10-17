# Spider parity status (PRD sections 3, 4, 6, 9, 17, 20)

> **Superseded for help coverage (2026-10-17):** this table is derived from the PRD, not from the real Spider help. Its "missing 0" is wrong. The current reference is `docs/parity/spider-help/help-topic-audit-2026-10-15.md` (from sp_eng.chm; brief in `docs/parity/spider-help/NEXT.md`). Keep this file for PRD row IDs only.

Status of every item of `PRD_Spider_Engine_Parity.md` sections 3, 4, 6, 9, 17 and 20, as of the merge of waves 1-3 plus the round 2 fixes (13 Oct 2026, branch `parity/final2` = parity/final + the eight round 2 fix branches). The PRD is an untracked file in the main tree (`E:\devSchedule\SchedMate_AIRLSchedulingEngine\PRD_Spider_Engine_Parity.md`) and was written before the waves, so its own status columns are stale. This file does not copy it. Row-level detail is in `docs/prds/spider-project-gap-audit.md` (the source of the IDs below) and the wave notes in `HANDOFF.md`.

Status words:

- **closed**: built and tested. Where the test needs a real Spider export, the synthetic or probe-based check passes and the real-export gate skips without fixtures.
- **assumed**: built and tested against hand calculations, but the arithmetic or rule is not published by Spider and no export proves it. The code marks it `ASSUMED`.
- **partial**: some of the requirement is built; the audit row names what is open.
- **open**: not built.

Tally of the audit table behind this file: 216 rows, done 120, partial 94, missing 2 (WEB-002, NFR-014; SCH-014 moved to partial by parity/w4-incr). The PRD's own section 20 count (111 / 94 / 8 of 213) is out of date. Of its 8 missing items, 0 are still open, 4 are assumed (RCS-009, RCS-012, RCS-013, RCS-015) and 4 are partial (RCS-004, RCS-014, ACT-005, SCH-014).

## 3. CPM engine

| Item | ID | Status | Evidence |
|---|---|---|---|
| Forward pass, minute calendars | SCH-001 | closed | `analysis/parity/timeCpm.js`; `test:spider-minute-cpm`, `test:spider-golden`, `test:cpm-minutes` |
| Backward pass, direction from a target finish, ASAP / ALAP, scope, restore broken dependencies | SCH-002 | partial | fed from F19 on the Spider profile (`test:sch002`, probes MODE02_cpm_bwd, CPM24_target); scope "all" behaves as "same"; the day-grid solver places backward from a target finish and ALAP globally (opt-in `res.placed`; backward + alap = alap and target = end of the chosen day are ASSUMED) and the app now calls it (parity/w4-dgrid, `test:dgrid`, `test:dgrid-ui`): F19 direction / target / ASAP-ALAP radios, Gantt bars and dates at the placed dates, F53 reason column "ALAP; N days" (probe CPM21_ALAP), F19 placed-dates table with a 00Fin row (text ASSUMED). restoreBroken: F18 / F19 show all four PRD modes, mapped all to inProgress and exceptInProgress to none on Spider (ASSUMED); the day grid always keeps retained logic, so the modes change nothing there (stated in the dialog) |
| NET active, NLT soft, negative float vs NLT | SCH-003 | partial | `test:sch003` (probes CPM20_FNL, CPM48_FNL_pred_chain). Float of exactly 0 under a binding NLT is pinned as critical type P (ASSUMED, no probe or document; `test:sch003`). Open: the leveller with a missed NLT, the day grid |
| Abort and warning rules, report click-through | SCH-007 | partial | `test:sch005-013-007` (productivity-skill abort, material / cost overrun). Not every 6.1 rule; click-through not checked in a browser |
| Productivity-type durations | SCH-008 | partial | F04 back-calculation existed; the day grid now warns `workloadOver` for a Duration activity above 100 % workload (`test:fix-cpm`); Spider arithmetic for the rest only partly evidenced |
| DRAG with a calendar, "without calculating floats" | SCH-005 | partial | option reaches the Spider minute CPM (probe MODE09_cpm_withoutfloat, `test:sch005-013-007`, `test:spider-floats`); day grid ignores it |
| Interruptible activities | SCH-011 | partial | Spider leveller splits around shortages (`test:spider-interrupt`). Open: skill-pool activities, funding / material shortage interruptions, no real export with an interruption |
| Reason for delay per activity | SCH-013 | partial | Spider text from the link that holds the start (F19 `fillDelay`, probes CPM01-CPM44, `test:sch005-013-007`); resource and constraint reasons only in the Why trace |
| Incremental recalculation, 50 ms for 5,000 activities | SCH-014 | partial | dirty-set recalculation built (parity/w4-incr): day grid `solveCPMFrom` (engine.js) reached through `commitEdit` and `wsCommit`, 5,000 activities: commitEdit median about 20-28 ms (was 81), solve alone about 13 ms; Spider profile `solveTimeCpmFrom` (timeCpm.js) with an incremental float set (spiderFloats.js), 5,000 activities: about 11-18 ms (full re-solve 66-104 ms). Results are byte-identical to the full solve (`test:cpm-incr-prop`, random chained edits on j301_1, j12051_2, synthetic 5k and the spider-client-* exports when the env is set); gated at the PRD 50 ms in `test:nfr-gates` and `test:cpm-incremental`. Not reached at app level for the Spider echo: `networkFromSpider` costs about 64 ms at 5,000 activities, `syncSpiderSource` 39-65 ms at 1-2k, `spiderSummary` is still a full recompute (about 7 ms), and the app drops the Spider source above about 1.2M characters, so the screen path keeps the full re-solve. Before: Spider float set 2x faster (fix-cpm), 10k full 564 -> 187 ms |
| Adjustable durations, Cancel adjustment | SCH-012 | partial | Spider minute CPM, plus the day grid by choice (F19 `adjustEngine`, board L-04, ASSUMED rule: stretch between the start and finish bound, floor = stored duration); levelling ignores it; Cancel adjustment is ASSUMED |
| Float set, criticality threshold, hammocks, branches | SCH-004, SCH-006, SCH-009, SCH-010 | closed | `test:spider-floats`, `test:ws-c02` |

Section 3 "Gaps to close", by priority: P0 backward scheduling (SCH-002) partial, P0 NLT and negative float (SCH-003) partial, P1 without-floats DRAG (SCH-005) partial, P1 report click-through (SCH-007) partial, P1 delay reason (SCH-013) partial, P2 incremental recalculation (SCH-014) open, P2 adjustable durations (SCH-012) partial.

## 4. Resource-constrained scheduling

| Item | ID | Status | Evidence |
|---|---|---|---|
| Methods Standard, Advanced, Optimization, Optimization Plus, Previous version | RCS-001 | partial | `test:prev-version`; Advanced on the day grid runs the AIRL pass (Spider's operator is unpublished); Optimization(+) are our own variants (the harness runs the 17 OPTIM / OPTIMPLUS rows through the engine's `optimise` variant: 15 exact, ASSUMED coincidence) |
| Priority model: effective, phase, relative priority | RCS-002 | assumed | `test-ws-c04`, `test-rcs-relprio`; relative priority sign and order ASSUMED (no export carries a value). Project priority in portfolios open |
| Renewable resources, skills, crews, teams, variable workload, minimize parallel | RCS-003 | partial | `RCS_SUPPORT.variableLoad = partial`; skill fixing by WBS not evidenced |
| Materials, material sets, cost components, funding inside the leveller | RCS-004 | partial | F18 Level materials / Level funding, `test:spider-matfund`, `test:funding-cashflow`. Cost-centre budget limit built (L-08, ASSUMED cap definition). Open: portfolio expenses |
| Funding limits inside the leveller | RCS-015 | assumed | F18 "Funding and material limits"; expense arithmetic ASSUMED |
| Cost-constrained and material-constrained scheduling | FIN-002, MAT-003 | assumed | `test:spider-matfund`, F18; arithmetic ASSUMED |
| Previous version support | RCS-009 | assumed | order recomputed from the chosen version (ASSUMED); MODE07 real-export check pending |
| Time budget per optimisation, progress, Cancel keeps best | RCS-011 | partial | fixed evaluation count on the Spider path; budget and cancel only on the AIRL path |
| Hammock minimum quantity / workload | RCS-012 | assumed | `test:hammock-min` (33 checks), `test-ws-c04`; booking arithmetic ASSUMED, House A cost rows not reproduced |
| Minimize parallel activities | RCS-013 | assumed | `test-spider-rsc` 6e; rule ASSUMED, identical result on the 91 RSC / MODE probes with the option on or off |
| Variable workload NumberMin, LoadMin | RCS-014 | partial | `test-spider-varload` (probes RSC09, RSC23). Open: crew row, skill pool, split, productivity activity; "lower load, longer duration" |
| Teams in levelling | ASG-003 | partial | `test-teams-level`, `test-ws-c04`. Open: no real-export proof, optimise and verify ignore teams |
| Interruptions in levelling | SCH-011 | partial | see section 3 |
| Reference rows: resource dependencies, RC float, determinism, unlimited resources | RCS-005, RCS-006, RCS-007, RCS-010 | closed | `test:spider-rsc`, `test:pl2-optim`, `test:ws-c04` |
| Satellite / aggregated activities | ACT-005 | partial | satellite hammocks (`test-satellite`); aggregated activities not modelled |

## 6. Import and export parity

| Item | ID | Status | Evidence |
|---|---|---|---|
| Spider JSON, .sprj, Primavera XER and XML, Excel, FinMat | IMP-003, IMP-004, IMP-005 | closed | `test:spider`, `test:sprj`, `test:xer`, `test:xml`, `test-spider-finmat`, `test-spider-p6-import` |
| Spider TSV import and export | IMP-001, EXP-001 | partial | `test:spider-tsv-export` (byte-for-byte round trip of a read set), `test:spider-tsv-model` (cost, oper_cost, assign_cost, res_cost, mat*, OBS / RBS / MBS written from the models; input columns equal Spider's export on every v26 probe); no export of ours checked by Spider itself, gate skips without fixtures |
| Parked Spider tables reach the window models (costs, cost centres, materials, user fields, teams, trends, risk) | W-31, W-32 | closed for the listed tables | `test-spider-import-tables` (JSON and .sprj, the .sprj gate skips without the probe pack); other parked tables stay carried raw |
| MS Project XML: ExtendedAttribute and OutlineCode import, MSP export entry | IMP-002, W-34, W-35 | partial | `test-msp-fields` (user fields and outline codes written; slot FieldIDs ASSUMED, outline value = ValueID); field-name mapping ASSUMED; links, resources and assignments of MSP XML still unconfirmed |
| Export: XER, P6 XML, MSP XML, Excel, iCalendar, HTML, PDF, self-contained HTML | EXP-002 to EXP-005 | closed | `test:xer`, `test:xml`, `test:ws-c07`, `test-xer-fidelity`, `test-xer-tz` |
| FTP and SFTP upload | - | closed | `server/transport.mjs` (WEB-001, the HTTP API, is partial in the audit) |
| FTP / SFTP / cloud targets (F67 Targets tab) | W-38 | partial | `test:storage-targets` (server, fake FTP / SSH / HTTP, no secret in any answer), `test-imex-ui` I-05; SFTP login, host key check and sending a form are open |
| XER field parity table in the export dialog (F12) | - | partial | `xerParity` measures 19 fields by writing a test project and reading it back (14 written, 1 approximated, 4 dropped); `test:imex` Part I-09, `test-imex-ui` I-09. A comparison with a real P6 export is still open |
| IFC 4D binding (F12 tab) | W-65 | partial | `ifcBind.js` reads an IFC STEP text file (element classes, groups), binds groups to activities by hand or by name, 4D date colours groups by schedule dates; no 3D view, no IFCZIP / ifcXML, geometry not read |
| Embedded web viewer with login | WEB-002 | partial | `app/webviewer.mjs` hosts /view/<slug> (sign-in, own activities only, draft / submit, read-only Gantt), F67 Web tab publishes and takes returns; `test:web-viewer`, `test-imex-ui` I-06. Mounted in `deploy/serve.mjs` (`/api/web-viewer`, `/view/`) as well as the dev / preview server; remaining duration not collected |

## 9. Resources, crews, skills, teams

| Item | ID | Status | Evidence |
|---|---|---|---|
| Renewable resources, calendars, groups, centres | RES-001 to RES-004 | closed | F17, `test:ws-c05` |
| Availability periods enforced by the leveller (W-04) | RES-005 | closed for availability | `test-spider-avail` |
| Productivity periods (general recurring) | RES-005 | partial | month % and dated only (W-07) |
| Cost periods, overtime, production events | RES-006, RES-007 | closed | `periods.js`, `overtime.js`, F57, `test:ws-c05` |
| Skills with priority order | RCS-003 | partial | skill fixing by WBS not evidenced; `SM_FIXSKILLS` only reports |
| Crews | RES-003 | closed | F51, `test:ws-c05` |
| Teams | ASG-003 | partial | see section 4 |
| Variable workload | RCS-014 | partial | see section 4 |
| Peaks and overload views | RES-008 | closed | F14, F10 |
| NumPlan, NumFact, WorkLoadAvailability, NumberDeficit as columns | - | open | deficit only in `loading.js` |

## 17. Scripting

The PRD list of unsupported commands was checked against `cmdRegistry.js` (`statusCounts()` is 107 implemented, 3 stub, 262 unsupported of 372 entries including the extensions). The F70 console list (`cmdRef.js`) now agrees for the phase and portfolio commands; the two lists answer different questions (F70 names the screen, the registry says whether a script runs it).

| Command | PRD status | Status now | Evidence |
|---|---|---|---|
| PROJCALCPROB, PROJCALCPROBMC | unsupported | closed | `cmdRegistry.js` BOUND, risk suites |
| PROJCALCIRR, PROJCALCMIRR, PROJCALCPAYBACK | unsupported | assumed | `test:npv-irr`; textbook formulas, no Spider number to compare |
| PROJPORTFOLIODISTRIBUTECURR, PROJPORTFOLIODISTRIBUTENEW | unsupported | closed | registry, `test:script-cmds` |
| PROJTRUNCATE | unsupported | assumed | registry; the copy name `<code>_TRUNC` is ASSUMED |
| PROJCONSOLIDATEPHASE, PROJDISTRIBUTEPHASE, PROJCREATEPAYMENTPHASE, SETDISTRPROJ, SETPROJMERGEOPTIONS | unsupported | assumed | registry; file name and merge rule ASSUMED |
| PROJCALCEVA, PROJRECREATETRENDVAR | stub | closed | registry |
| PROJSETCOST, PROJSETSCHEDCOST, PROJSETSCHEDMAT, PROJSETSCHEDMATCENT, PROJSETSCHED | stubs | closed | registry; PROJSETSCHED handles all five methods |
| PROJSETNPV, PROJSETPAYBACK | not listed | partial | stubs: keep options, report what is not applied |
| PROJSAVEWITHOUTCOSTS | stub | closed | registry |
| The other 262 unsupported entries | - | open | most are table, filter, comparison, structure-edit and print commands (`statusCounts()`) |

## 20. Gap summary and priorities

Missing items named by the PRD, and the recommended build order, with today's state.

| PRD item | Status | Note |
|---|---|---|
| RCS-004 materials, cost components inside the leveller | partial | cost-centre budget limit built (ASSUMED cap), portfolio expenses open |
| SCH-014 incremental recalculation | partial | engine paths 11-28 ms at 5,000 (target 50 ms met); the Spider screen echo still pays the net rebuild and source sync |
| ACT-005 aggregated / satellite | partial | satellite only |
| RCS-009 previous version | assumed | |
| RCS-012 hammock minimum | assumed | |
| RCS-013 minimize parallel | assumed | |
| RCS-014 variable workload | partial | |
| RCS-015 funding limits in the leveller | assumed | |
| Phase 1: W-31/W-32 import, W-04 availability, RCS-014 | closed, closed, partial | |
| Phase 2: RCS-004 / RCS-015 / FIN-002 / MAT-003, W-20 backward scheduling, RCS-013, W-29/W-30 teams and interruptions | partial, partial, assumed, partial | |
| Phase 3: RCS-009, RCS-012, SCH-014, ACT-005 | assumed, assumed, partial, partial | |
| Phase 4: W-52 generic table, W-42 comparison, W-37 performance input, script stubs, reports | partial | `TBL-001`, `RPT-001`, `RPT-002` remain partial in the audit |

Rows still `missing` in the audit: none (WEB-002 and NFR-014 are partial since parity/w4-audit1).

## Non-functional gates

The PRD section 19 gates run in `test:nfr-gates` (golden hashes, TZ and locale, budgets, the 5,000-activity Spider echo) and `test:nfr-capacity` (100,000 activities, 10,000 resources, 1,000 user fields, 100 structures). `.github/workflows/test.yml` runs both in the `nfr-speed` job (ubuntu, Node 22, `NFR_SLACK=3`) and the 6-cell determinism matrix (3 OS x 2 Node) in the `determinism` job. They have not been run on GitHub Actions from this machine; only the local runs are confirmed. The 5,000-activity echo does not meet the PRD's 50 ms (see SCH-014).

## Wave 4 audit (first half)

Wave 4 audit1 (parity/w4-audit1, 13 Oct 2026): the partial and missing rows of the first half of `spider-project-gap-audit.md` (R1 to APP-003, plus WEB-002 and NFR-014), each checked against the code and the tests. Delta to the tally in section 1 (not edited there, the second-half audit adds its own): done +9, partial -7, missing -2. After this audit alone: 216 rows, done 129, partial 86, missing 1 (SCH-014). Skipped because another Wave 4 owner has them: SCH-014, SCR-003, CMP-004 (cmdRegistry), SCH-002, LNK-005, SCH-005 (F19 day-grid wiring), REF-005 and the editions rows. RSK-002, RSK-005 and RSK-007 are `built` already and FIN-002, MAT-003, RCS-015 `done`: unchanged.

Built in this pass, each with a failing test first in `test:audit1-gaps` (48 checks): the ACWP line of the Gantt EVA pane, the `spiderOptimize` `shouldStop` hook, and `licenceKey.js`. No Spider rule was invented: the licence token format, the `shouldStop` hook and the ACWP default colour are ours and not from Spider, and the audit rows say so.

| Row | Before | After | Verified or done | Blocker |
|---|---|---|---|---|
| RPT-002 | partial | done | Aggregate and availability reports exist (`reportStats.js`, F47 tabs, Reports menu); `test:rpt-parity` |  |
| PRG-001 | partial | done | assignment, material and team rows of F34; `test:perf-subrows` |  |
| RPT-001 | partial | done | custom period grid, SP-trend, variance and EVA templates and the Run tab; stale F47 header fixed; `test:rpt-parity` | Monte Carlo command family in print is not built (no row asks for it) |
| EVA-002 | partial | done | built: ACWP line in the Gantt EVA pane (`actualCostSeries`, F34 archive); `test:audit1-gaps` | default BCWP / BCWS colours differ from the PRD (editable in F40) |
| NFR-001 | partial | done | budgets gated in `test:nfr-gates` (10k 1 s, 100k 10 s); measured 132 ms and 1.6 s | reference laptop not available, CI budget is the gate |
| NFR-004 | partial | done | `test:determinism-x` runs on 3 OS x 2 Node in CI; Windows run green here | Linux and macOS jobs not run in this session |
| NFR-007 | partial | done | `test:nfr-capacity` (100k activities, 10k resources, 1,000 fields, 100 structures) and `test:nfr-journal` (500 projects) |  |
| RES-005 | partial | done | recurring productivity periods, `test:res-periods` | recurrence units ASSUMED |
| SCH-008 | partial | done | `activityTypes.productivityDuration` / `workloadOf`, workloadOver warning; `test:fix-cpm` |  |
| NFR-014 | missing | partial | built: `licenceKey.js`, offline Ed25519 licence tokens (edition, expiry, machine); `test:audit1-gaps` | owner decision (vendor key pair, issuing tool); applying a token to `editions.js` is the editions owner's |
| WEB-002 | missing | partial | the F65 viewer page, offline ZIP and HTTP target exist; the first text ignored them | owner decision (hosting generated HTML on the app origin) and WEB-001 (no input write endpoint) |
| RCS-011 | partial | partial | built: `spiderOptimize` `shouldStop` hook, best-so-far with `stopped: true`; the variants search already had budget and Cancel | owner decision: a clock budget for Optimization Plus is machine-dependent (NFR-004); worker must carry it as data |
| NFR-002 | partial | partial | 5k x 100 gated; budget and Cancel exist for the variants search | same as RCS-011 |
| FLD-002 | partial | partial | types, rollup, change values, formulas, risk, comparison verified | needs Spider evidence: user fields in Monte Carlo |
| FRM-001 | partial | partial | function tables, DurSum second argument, dependency order and cycles verified | needs Spider evidence: the real function list (PRD 12.2 gives none) |
| RCS-003 | partial | partial | skill order and skill fixing by WBS verified (`test:res-skills`, `test:res-periods`) | variable workload and minimize parallel: see RCS-013 / RCS-014 |
| SCH-007 | partial | partial | all PRD 6.1 abort and warning rules listed in `calcReport.js`; click-to-select wired in F10 | click-through not exercised in a browser |
| CMP-003 | partial | partial | variance trends and templates exist | PROJRECREATETRENDVAR stub is in `cmdRegistry.js` (other owner) |
| PRG-003 | partial | partial | remaining duration from volume hand-tested (`test:perf-subrows`) | needs Spider evidence for the documented deviation |
| ACT-001 | partial | partial | day-grid Productivity back-calculation verified | needs Spider evidence: finish-milestone typing |
| ACT-002 | partial | partial | unchanged | day-grid ASAP / ALAP is F19 day-grid wiring (other owner) |
| ASG-003 | partial | partial | verifier checks team shares (`test:res-skills` part 3) | needs Spider evidence: no export with a team |
| MC-002 | partial | partial | unchanged | needs Spider evidence (probability threshold) |
| NFR-006 | partial | partial | unchanged | out of scope web (Backup folder, atomic file write) |
| NFR-010 | partial | partial | roles are also enforced in logic (`access.js`) | out of scope web (localhost token server); owner decision (file encryption) |
| GRP-001 | partial | partial | none / read / write enforced in logic | owner decision (login gate, role mapping); needs Spider evidence (`accessRightsCont`) |
| GRP-002 | partial | partial | unchanged | out of scope web / owner decision (transport) |
| PRT-001 | partial | partial | unchanged | owner decision (in-leveller portfolio RCS); needs Spider evidence (pbs) |
| RCS-001 | partial | partial | unchanged | needs Spider evidence (Advanced operator); owner decision (Optimization variants) |
| RCS-002 | partial | partial | unchanged | needs Spider evidence: project priority in portfolios |
| RCS-004 | partial | partial | unchanged | owner decision (cost-centre cap), W-69 |
| SCH-003 | partial | partial | unchanged | needs Spider evidence: probe for float 0 under NLT and RSC with a missed NLT |
| SCH-011 | partial | partial | unchanged | needs Spider evidence: an export with an interruption |
| SCH-013 | partial | partial | unchanged | needs Spider evidence: resource and constraint reason texts |
| SCH-012 | partial | partial | unchanged | needs Spider evidence: levelled stretch rule |
| ACT-005 | partial | partial | unchanged | needs Spider evidence: satellite main field, aggregate phase |
| RCS-009 | partial | partial | unchanged | needs Spider evidence: MODE07 export |
| RCS-012 | partial | partial | unchanged | needs Spider evidence: the arithmetic |
| RCS-013 | partial | partial | unchanged | needs Spider evidence: the rule |
| RCS-014 | partial | partial | unchanged | needs Spider evidence: a longer duration at lower load would contradict probes RSC09 / RSC23 |
| APP-001 | partial | partial | unchanged | owner decision (web shell versus Spider tree) |
| APP-002 | partial | partial | unchanged | owner decision (ribbon versus 11 menus) |
| APP-003 | partial | partial | single shared project store | no browser sync test: Playwright Chromium is not installed on this machine |

## Wave 4 audit (second half)

Agent parity-w4-audit2, 13 Oct 2026, rows APP-005 to GRP-004 of `spider-project-gap-audit.md` (the first half is the sibling's section). Each row was checked against code and tests; 16 rows move partial to done, one is partly built, the rest get an exact blocker. Totals after this pass: done 136, partial 77, missing 3 (the sibling's moves are counted on merge).

### Moved to done, stale or built here

| Row | Result | Evidence |
|---|---|---|
| ACT-003 | stale, done | `checkCode` in `logic/activityProps.js`; dotted codes allowed |
| ACT-004 | stale, done | `defaultNewActivity`, `project.defaultDur`; `test:ws-c01` |
| UI-004 | stale, done | `RAIL_MAX` = 16; `test:ws-w2` |
| WBS-005 | stale, done | `rollup` key-volume rule and resource-hours; `test:ws-c02` |
| PRG-007 | stale, done | `volMode` cum field and the "only in Performance Input" filter |
| RCS-008 | stale, done | F44 post-run report |
| TBL-001 | stale, done | Fill down, multi-sort, F09 row window; `test:ws-c03`, `test:ws-c03-ui` |
| UI-005, WBS-004, GNT-003, CST-004, APP-009 | stale, done | `test:gantt-lowerpanes`, `test:ws-w3`, `test:cost-tables` |
| LOB-003 | stale, done | F72 2D zones section of `test:ws-c03-ui` |
| IMP-002 | stale, done | `test:audit2-rows` (link lags, resources, assignments, baseline, outline WBS, MSP UID in `F16.uids`); parity/ui-I I-04 (2026-10-13): re-import dialog in the F16 MSP step, match key Activity ID / MSP UID / Name + WBS, UID stored in the user field MSP_UID, WBS path to an activity code set, absent activities kept and flagged (`mspMatch.js`, `test:imex`); the layout is ASSUMED (Spider F12 undocumented) |
| LOB-002 | built | play, pause and "time per second" rate on the 2D tab of F72 (the chart tab had them); `test:ws-c03-ui` |
| REF-001 | built | script, filter, formula, report books as typed text tables (`TEXT_KINDS`); `test:audit2-rows`, `test:ws-c12` |

### Partly built or evidence added

| Row | State |
|---|---|
| GRP-004 | partial: phase scope built (`phase:<WBS code>` on the server, phase select in F74 Team; `test:audit2-rows`, `test:pl3-collab`). No live push chat. |
| EXP-001 | partial: `test:spider-tsv-export` writes 227 real probe sets back byte for byte. No CREATEPROJFILE load run. |

### Still open, with the blocker

| Row | Blocker |
|---|---|
| WEB-001 | owner decision: the public API writes nothing by design (`server/publicApi.mjs`) |
| APP-005 | owner decision |
| UI-002 | owner decision |
| GNT-002 | needs Spider evidence |
| FIN-006 | needs Spider evidence: CostCur is not documented |
| PRG-005, PRG-006 | needs Spider evidence |
| APP-012 | needs vendor data |
| KEY-001, PRJ-004 | out of scope for the web build |
| NFR-003 | needs the reference hardware |
| NFR-009 | needs an ARM64 CI runner |
| NFR-016 | needs an external run |
| UI-001 | not built: column virtualisation |

### ASSUMED rules

- REF-001: a text book is stored, exported to JSON and XLSX and validated (every row has a name and text); it is never applied to a schedule. The PRD names the book types and says nothing about applying them.
- GRP-004: the phase chat is keyed by the WBS code of the phase.
