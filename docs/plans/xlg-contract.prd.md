# PRD: Solvarium Contract add-in (completion dates, Exhibit C) and add-in standards as Rules

Owner request 2026-10-20. Parent PRDs: `docs/plans/excel-gantt-studio.prd.md` (XLG-1..12) and `docs/plans/xlg-field.prd.md`
(XLG-20..166). Design canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo, rows 13-14, boards 61-70 (version 18,
`1792465546-70bd`). The cards below are copied from the boards one for one; a card changes on the board and here in the same
session.

All names are synthetic: Package 3 (field PFCC, Phase E NTP#1-6, Phase F NTP#1-3, platforms PC-01..PC-35), Package 4 (field
PFDD, contract CTR-PFDD-01, platforms PD-nn), Operator B (client), Contractor A (us), Contractor C (other EPCI), change orders
CO-nn, instructions INS-nn. The owner's CD book, Exhibit C files and contract notes stay in their own folders; the requirement
texts of a client Exhibit C never enter the repo (checks carry the clause number only).

## Why

The owner computes contract completion dates (CD1 / CD2 per NTP, per scope) in an Excel book: `EDATE(NTP effective, 14 / 19 /
22 months)` plus adjustment days per platform (15 d per further platform, pipeline over 7 km, reuse, WYE, riser, spool, cold cut,
testing), chained NTP to NTP, with change-order days typed into formulas as constants. Nothing ties those dates to the schedule
that forecasts them, to the risk of missing them, or to the Exhibit C rules the schedule must follow.

The owner also sells Solvarium as add-ins per client and project: each client keeps its own standard, Solvarium keeps quality and
the connection to the core. A standard must apply like a Spider Project rule set: one package, one step, bound to the engines.

## Goals

1. CD register per project, phase / NTP, platform and part, with the scope tree, NTP register, key dates and a dated history (board 61).
2. CDs computed from NTPs with the contract's month arithmetic and calendar days; adjustment catalogue as rule data; the NTP chain;
   several calculation bases side by side; stated vs computed with the term that differs; change orders and scope instructions
   as named extension lines; import and export of the book with live formulas (board 62).
3. Time to each CD: time used vs remaining vs progress, countdown bands, forecast per schedule source (P6, Spider, Excel book,
   AIRL) with float and the calculation stamp, a Driver picker per CD, the driving path with drag, interchange, storage and
   seasonal-window checks (board 63).
4. Risk to each CD (P50 / P80 / P90 and probability from Acumen Risk on the driver), LD exposure per CD code with cap, disputed
   rule readings computed both ways, EoT notice / time-bar tracker, payment milestones that move with the CDs (board 64).
5. Exhibit C compliance: automatic checks with the clause they test, manual checks with evidence, submission calendar from the
   effective date and NTPs, 60-day look-ahead in the contract's format (board 65).
6. Standards as Rules (boards 66-70): a standard is one versioned package (CD rules, adjustments, key dates, submissions, checks,
   engine options, risk and LD settings, report formats, worked examples as test vectors) at company / client / project level with
   inheritance; bound to Spider CPM / RSC, AIRL, P6 options, Fuse / DCMA metric sets and Acumen Risk; applied in one step with a
   preview diff, unapplied through the saved version, run over many projects; the shipped packs (DSV / HLV / PLV books, report
   standard v1.0, contract packs) are standards of the same kind.

## Non-goals

- No legal opinion: a disputed reading is computed both ways and marked; the add-in never decides it.
- No change to the engines' maths; a standard only sets their options and reads their results.

## Anti-goals (a failure even if it works)

- A CD that cannot show every term it is made of, or an extension that is a bare constant.
- A money figure (LD, payment) from a rule still in draft.
- One client's standard visible in another client's project.

## Reuse and gaps found in the code (2026-10-20 survey)

- Reuse: `analysis/forensics/eot.js` (contract / EoT register, `ldDate`, `contractSelector`), `analysis/timecost` (`ldRows`,
  contract rows), `reports/ldShare.js`, `analysis/risk/exposure.js` (`ldDays`, `ldSummary`), `analysis/risk/acumen.js`,
  `analysis/forensics/tia.js` / `windows.js`, `lookahead/lookahead.js` (FEAT-25), `analysis/quality/fuse.js` / `fuseLibrary.js` /
  `customChecks.js` / `schemeStore.js`, `projects/spiderCalc.js` (`calcStamp`), the report standard workbook pattern
  (`docs/references/vessel-report-standard.md`).
- Gap 1: `eot.js` extends in working days; contract CDs are calendar days with month arithmetic (EDATE, month-end clamp). Add a
  calendar-day mode.
- Gap 2: `io/xlsxNtp.js` does not evaluate `EDATE`; the CD book needs it.
- Gap 3: Spider "Rules" in the docs are its calculation rules R1-R37; no packaged rule-set feature exists yet (boards 66-70 define it).

## Cards

### 13. Contract completion dates and scope (Solvarium Contract)

**Board 61 CD register and scope tree** (`CdRegister.dc.html`). Must show:
- One register per project: phase (NTP) > platform > part > adjustment items, each CD a record with code, basis, required, stated, delta, LD rate ref and the milestone it maps to in each schedule
- Achieved CDs show the actual handover; open CDs the driver forecast and float or lateness
- The NTP register: issued, stated effective, chain-computed effective, delta, platform sequence, and the interval that breaks the continuous-campaign rule
- Key dates computed from the NTP like CDs (NTP + months), with actual or forecast, and draft where the offset has no clause
- CD history: a dated, sourced entry for every rule, NTP date, extension or instruction change

| Card | What | Done when |
|---|---|---|
| XLG-167 (built 7b6af24f, f3b2616a) | CD register: project > phase / NTP > platform > part, one record per CD code (CD1 / CD2, PFDD CD1A..CD2C) with basis, required, stated, LD rate ref, mapped milestone (F-CD-01) | PFCC lists 18 CDs, 9 NTPs, and NTP#5 CD2 shows required 31 Jul 2026, stated 03 Mar 2026, +150 |
| XLG-168 (built 7b6af24f, f3b2616a) | Scope-of-work tree with adjustment quantities per platform (km, WYE, riser, cold cut, reuse) mapped to P6 / Spider codes (F-CD-25) | removing PC-25 riser via INS-39 changes NTP#5 CD2 by −4 d and the tree shows it struck |
| XLG-169 (built 7b6af24f, f3b2616a) | NTP register (issued, stated, chain-computed effective, delta, sequence) and key dates register NTP + months (F-CD-02, 17) | E#5 shows +152 d, the 5-day E#3 to E#5 interval is flagged, and KD2 22 Sep 2026 is late against 13 Sep |
| XLG-170 (built 7b6af24f, f3b2616a) | Audit trail per CD: dated entry with source document for every change, exportable CD history (F-CD-29) | NTP#5 CD2 lists its 5 entries and a new INS adds a 6th without editing the earlier ones |

**Board 62 CD calculation from NTPs** (`CdCalc.dc.html`). Must show:
- The planner's book as it is: Option 2 table, NTP effective (D), interval (E), EDATE base (G), CD1 / CD2 computed (K / L) beside stated (M / N), adjustment columns O-X
- Every CD as a list of terms: effective date, EDATE +14 / +19 months with the month-end clamp, each adjustment with its platform, sum, stated, delta and the term that differs
- The four bases (initial, INS-12, Option 1, Option 2) side by side with day deltas; one marked contract basis
- Change orders and EoTs as named extension lines with status; scope instructions strike an adjustment and keep it visible
- Import maps columns B-X and turns every constant inside a formula into a line; export writes live EDATE + SUM formulas

| Card | What | Done when |
|---|---|---|
| XLG-171 (built 655b44a9) | CD rule engine: EDATE month arithmetic (month end clamps: 31 Jan + 1 m = 28 Feb) plus calendar-day adjustments, each term shown; adjustment catalogue O-X as standard rule data with unit and clause (F-CD-03, 04) | NTP#1 gives CD1 20 May 2025 and CD2 11 Aug 2025 from 08 Mar 2024 and the terms list sums to 83 |
| XLG-172 (built 7b6af24f, f3b2616a) | Continuous-campaign chain in sequence order (#1 > #2 > #4 > #3 > #5 > #6, then Phase F and G) and named bases side by side with one contract basis (F-CD-05, 06) | NTP#2 effective is 26 Jun 2024 (08 Mar + 110) and the four-basis table shows NTP#5 CD2 14 Jun / 22 Jun / 03 Mar / 31 Jul 2026 |
| XLG-173 (built 7b6af24f, f3b2616a) | Stated vs computed per CD with the differing term; extension lines (CO / EoT, days, CD, status) and scope instructions that strike an adjustment (F-CD-07, 08, 09) | NTP#5 shows Δ +150 from the effective date, INS-39 strikes the PC-25 riser, and EOT-11 stays out of the required date until approved |
| XLG-174 (built 603ed93e, import only; export with live formulas open) | Import / export of the CD book: tables and columns B-X mapped, constants in formulas become named lines, write-back with live formulas (F-CD-28) | the 4 constants (K26, K34, N14, N19) import as CO-02, CO-15, CO-21, CO-38, K47 is flagged, and the exported book recalculates in Excel without the add-in |

**Board 63 Time to CD per schedule** (`CdMonitor.dc.html`). Must show:
- One row per open CD: required date, forecast from P6, Spider, Excel and AIRL, float to the CD, days left, time used vs physical progress
- Countdown bands (overdue, ≤ 30 d, 31-90 d, > 90 d) on the sheet and a large countdown for the selected CD
- Each forecast with its calc stamp; the Driver picker names the source, file, data date and approval status
- The driving path to the selected CD with drag per activity
- Interfaces that move a CD: interchange RFT to the other contractor, storage free period, seasonal window

| Card | What | Done when |
|---|---|---|
| XLG-175 (built 7b6af24f, f3b2616a) | Time to CD per CD: days left, time used % against progress %, and countdown bands with overdue (F-CD-10, 11) | F#2 CD2 shows 189 d left, 68 % used against 44 % progress, and E#5 CD2 shows −45 overdue |
| XLG-176 (built 7b6af24f, f3b2616a) | Forecast per source P6 / Spider / Excel / AIRL with float to CD and calc stamp; Driver picker defaults to the latest approved DWTS (F-CD-12, 13) | F#2 CD2 reads 26 / 28 / 24 Mar / 01 Apr 2027 with float −4 / −6 / −2 / −10 and changing the driver rewrites the Float and Left columns |
| XLG-177 (built 7b6af24f, f3b2616a) | Driving path to a CD from the driver (longest path) with drag per activity (F-CD-14) | F#2 CD2 lists HUC PC-33 back to PC-32 fabrication, TF −4 on each, drag 1-4 d, and a click selects the activity in the schedule |
| XLG-178 (built 7b6af24f, f3b2616a) | Interfaces: interchange RFT, storage free period, seasonal window (F-CD-24, 26, 27) | RFT 12 May 2027 shows 6 d margin, PC-34 storage shows 70 d paid after 27 Nov 2026, and F#1 CD1 18 Feb 2027 is flagged inside the 01 Nov-28 Feb window as draft |

**Board 64 Risk, LDs and payments per CD** (`CdRisk.dc.html`). Must show:
- P50 / P80 / P90 and the probability to meet each CD, from Acumen Risk on the driver schedule
- LD per CD code: deterministic from the driver forecast and at P80, the total against the cap; rate and cap marked confirmed or draft
- A disputed term computed both ways with the CD and LD each reading gives and the amount at stake
- Every EoT event with its notice and time-bar dates, sent or overdue
- Payment milestones that hang on a CD moving with the forecast

| Card | What | Done when |
|---|---|---|
| XLG-179 (built 7b6af24f, f3b2616a) | Risk to CD: P-dates and P(meet) per CD from the driver, the standard counting P80 (F-CD-15) | F#2 CD2 shows P50 30 Mar / P80 09 Apr / P90 15 Apr 2027 and P(meet) 21 % from 1,000 iterations, seed 42 |
| XLG-180 (built 7b6af24f, f3b2616a) | LD exposure per CD code, deterministic and P80, with the cap and a draft flag (F-CD-16) | E#5 CD2 shows 53 d = USD 2.39 M deterministic and 62 d = USD 2.79 M at P80, and the cap USD 42.0 M carries draft |
| XLG-181 (built 7b6af24f, f3b2616a) | Dispute readings both ways with LD at stake (F-CD-21) | D-02 shows 14 d (CD2 31 Jul 2026) and 21 d (07 Aug 2026) and 7 d × 45,000 = USD 315 k at stake |
| XLG-182 (built 7b6af24f, f3b2616a) | EoT notice / time-bar tracker and payment milestones that move with the CDs (F-CD-22, 23) | EV-07 shows time-barred, EV-13 due 15 Sep, and PM-4 moves from 05 Jun to 13 Jun 2027 with provisional acceptance 04 Aug to 12 Aug 2027 |

**Board 65 Exhibit C compliance** (`ExcChecks.dc.html`). Must show:
- Every Exhibit C requirement as one check citing its ExC4-nn clause, automatic or manual, with its result and the value or evidence behind it
- Automatic checks computed from the schedule (levels, floats, calendar, logic, look-ahead age, key dates, settlement gap, March start, seasonal window, spread float)
- Manual checks that pass only with evidence attached, who ticked them and when
- The submission calendar: every due date from EFFECTIVE DATE or NTP with status, overdue in red
- The 60-day look-ahead in the contract format: categories a-k, required dates, status and remarks

| Card | What | Done when |
|---|---|---|
| XLG-183 (built 7b6af24f, f3b2616a) | Automatic Exhibit C check pack on the driver schedule, one check per ExC4-nn requirement (F-CD-18) | C-01..C-15 run on PFDD_DWTS_R03.xer and give 11 pass, 2 warn, 2 fail, with C-11 failing PD-03 at 22 d against 30 d |
| XLG-184 (built 7b6af24f, f3b2616a) | Manual checks with evidence and the ExC4 citation on every check (F-CD-18) | C-16..C-22 each cite their clause, C-20 holds two evidence files and stays warn with 31 of 34 items, and no manual check passes without a file |
| XLG-185 (built 7b6af24f, f3b2616a) | Submission calendar from EFFECTIVE DATE / NTP with status (F-CD-19) | E/P/S DWTS and the interface register for Phase 2 show due 09 Sep 2026 and late 5 d, and the full DWTS shows due 09 Oct 2026 in 25 d |
| XLG-186 (built 7b6af24f, f3b2616a) | 60-day look-ahead in Exhibit C format (F-CD-20) | the 14 Sep-12 Nov 2026 window lists 11 rows under categories a-k with required dates, open / overdue / completed and remarks, and exports as the A4 Excel sheet |

### 14. Add-in standards as Rules (apply in one step)

**Board 66 Standards library** (`StdLibrary.dc.html`). Must show:
- The library sheet grouped company / client / project: level, parent, version, effective date, who pins it, rights, state (confirmed, draft count, superseded)
- Inheritance chain Contractor A Engineering 3.1 → Operator B Client 2.0 → PFCC Contract 1.2: 64 rules = 41 inherited + 15 overridden + 8 own, overrides named with the value they replace
- Pins per project version (PFCC Phase E Update 14 and Phase F Update 9 on 1.2.0) and the upgrade dialog to 1.3.0: 3 rules changed, NTP#3 CD2 and NTP#4 CD1 +1 d, CHK-01 newly failing
- One sharing file .solstd (JSON + read-only workbook with Rules, Bindings, Tests) with export and import
- Per-organisation storage (other tenants hidden, imports are copies) and editor vs viewer rights

| Card | What | Done when |
|---|---|---|
| XLG-187 (built 83881ed7, 244141e4, 16567749) | Standard package in the library: id, name, owner level company / client / project, version, effective from, sources (exhibit, clause, book), section counts | PFCC Contract 1.2.0 lists its owner, effective date 10 Sep 2026, 3 sources and 8 sections with their rule counts (F-STD-01) |
| XLG-188 (built 83881ed7, 244141e4, 16567749) | Inheritance with marked overrides: company > client > project, the project always wins, each override shows the value it replaces | PFCC Contract shows 64 rules = 41 + 15 + 8 and changing a company rule changes only the 41 inherited ones (F-STD-08) |
| XLG-189 (built 83881ed7, 244141e4, 16567749) | Version pinning and upgrade diff: semantic version per standard, each project version pins one, a newer version shows rules changed, CDs that would move and checks newly failing before upgrade | 1.3.0 shows 3 rules, 2 CDs +1 d and CHK-01 failing on Phase E, and Phase E stays on 1.2.0 until Upgrade (F-STD-06) |
| XLG-190 (built 83881ed7, 244141e4, 16567749) | Sharing and storage: export / import one .solstd file (JSON + read-only workbook), storage per organisation, viewer vs editor rights | an exported file re-imports with identical rules and test results, a viewer cannot edit a rule, and no other tenant's standard is listed (F-STD-10) |

**Board 67 Rule editor** (`StdRuleEditor.dc.html`). Must show:
- The Rules sheet in 7 sections: CD rules, adjustments, key dates, submissions, checks, risk and LD, report formats (engine options on Bindings)
- Every rule with ID, value, unit, range, clause or source and state confirmed / draft
- CD rules: 14 m Phase E, 19 m Phase F, EDATE with month-end clamp, calendar days, 15 d per further platform, continuous-campaign chain, Option 2 as contract basis
- ADJ-03 total reuse with two readings (Operator B 14 d default, Contractor A 21 d) and their letter refs
- Validation: 53 confirmed, 10 draft (the LD-02 cap is left out of USD results), 1 out of range (SUB-02 600 d) that blocks save
- Test vectors TV-1..6 from the worked example and EDATE edge cases, all passing

| Card | What | Done when |
|---|---|---|
| XLG-191 (built 83881ed7, 244141e4, 16567749) | Rules sheet with sections CD rules / adjustments / key dates / submissions / checks / risk and LD / report formats, one typed row per rule | PFCC Contract shows 64 rules in 8 sections (engine options on Bindings) and the counts match the library (F-STD-01, 02) |
| XLG-192 (built 83881ed7, 244141e4, 16567749) | CD rule section: base months per phase type (14 / 19 / 22), interval per further platform (15 / 10 d), EDATE month-end clamp, calendar vs working days, adjustment types with unit and quantity source | 31 Dec 2024 + 14 m gives 28 Feb 2026 and changing CD-05 to 10 d moves every CD2 by 10 x (n-1) (F-STD-02) |
| XLG-193 (built 83881ed7, 244141e4, 16567749) | Check section: Exhibit C checks, the Fuse / DCMA 14 scheme and custom metrics, each with its clause | CHK-02 names scheme Operator B DWTS 2026 (18 metrics) and a check without a clause is draft (F-STD-04) |
| XLG-194 (built 83881ed7, 244141e4, 16567749) | Validation and draft state: schema check per field, unit and range, a rule without a clause is draft and its money results are left out | SUB-02 = 600 d blocks save and the LD-02 cap is not applied to any USD total while it is draft (F-STD-09) |
| XLG-195 (built 83881ed7, 244141e4, 16567749) | Test vectors inside the standard: the worked examples stored as input + expected, run on every save and before every Apply | TV-1..6 pass and an edit of ADJ-04 to 6 d fails TV-1 (20 May becomes 19 May) and keeps the rule draft (F-STD-13) |

**Board 68 Connections to the core engines** (`StdBindings.dc.html`). Must show:
- The Bindings sheet grouped by core engine: Spider minute CPM + RSC, P6 XER + options, AIRL, Fuse / DCMA 14, Acumen Risk, LD tables, report formats
- Each binding: rule, engine, the exact setting (priority start, retained logic, longest path, P80, 1,000 iterations seed 42, USD 45,000 / d) and the source it resolves to on PFCC
- Driver per CD = latest approved DWTS = P6 R14; the other 3 sources compare
- One unresolved binding (CHK-07 metric not in the scheme) that blocks Apply
- The evidence stamp on Phase E NTP#5 CD2: version, rule, extension, driver, options, data date, run time, core version

| Card | What | Done when |
|---|---|---|
| XLG-196 (built 16567749, 5a91e17c) | Engine binding: CPM profile (Spider minute / P6 options / day grid), P6 options set, Spider RSC options, AIRL on / off, which float defines critical, driver per CD | applying PFCC Contract sets P6 retained logic + longest path and Spider RSC priority start on PFCC, and the driver resolves to P6 R14 (F-STD-03) |
| XLG-197 (built 16567749, 5a91e17c) | Risk and LD binding: the P-level that counts (P80), iterations and seed, default distributions, weather hindcast, LD rate per CD code with cap and draft state | the run gives P50 / P80 / P90 per CD with seed 42 repeatable and a draft cap is not applied and the total is flagged (F-STD-05) |
| XLG-198 (built 16567749, 5a91e17c) | Evidence stamp and report: every CD, check and LD line states standard version, rule, extensions, engine, source, options, data date and run time | the Phase E NTP#5 CD2 stamp reads PFCC Contract 1.2.0 / CD-07 / no extension / P6 R14 forecast 22 Sep 2026 / 14 Sep 2026 in the evidence export (F-STD-12) |
| XLG-199 (built 16567749, 5a91e17c) | Binding resolution: each binding is checked against the installed core (engine present, setting valid, metric in the scheme); an unresolved one blocks Apply with its reason | CHK-07 shows unresolved and Apply refuses until it is fixed or removed (F-STD-03, 04) |

**Board 69 Apply a standard** (`StdApply.dc.html`). Must show:
- Apply dialog on PFCC Phase E Update 14 with steps: test vectors 6 / 6, bindings 20 / 20, preview, apply
- Options changed (5): longest path, retained logic, driver P6 R14, P80 with 1,000 iterations seed 42, Operator B DWTS 2026 metric set
- CDs moved 8 of 12 with the term that differs: NTP#5 CD2 03 Mar 2026 → 31 Jul 2026 (+150 d, chain: NTP#5 effective 26 Feb 2025 vs stated 27 Sep 2024)
- Checks newly failing (3) and newly passing (2), including NTP#6 CD2 float −18 d (EOT-11 submitted) and NTP#3 CD2 met 4 d early
- Saved version before Apply and Unapply that restores it (Phase F example)
- Run over 6 project sources: one row each, 4 ok, 2 with their error

| Card | What | Done when |
|---|---|---|
| XLG-200 (built 16567749, 5a91e17c) | Apply dialog with preview diff: options changed, CDs moved with the term that differs, checks newly failing / passing, nothing written before Apply | Phase E shows 5 options, 8 of 12 CDs (NTP#5 CD2 +150 d) and 3 fail / 2 pass, and Cancel leaves the workbook byte-identical (F-STD-07) |
| XLG-201 (built 16567749, 5a91e17c) | Apply in one step: test vectors, then binding resolution, then options, CDs and checks written together, with the evidence stamp | a failing vector or an unresolved binding stops Apply at its step and a successful Apply stamps every CD with PFCC Contract 1.2.0 (F-STD-07, 13, 03) |
| XLG-202 (built 16567749, 5a91e17c) | Unapply through the saved version: Apply saves "before <standard>" first, Unapply restores options, CDs and check results, History keeps both | Unapply on Phase F returns Update 9 exactly and the applied state is still listed (F-STD-07) |
| XLG-203 (built 16567749, 5a91e17c) | Run one standard over many projects and sources: one row each with CDs, failing checks and result; an unsolvable source is a row with its error | the PFCC run gives 6 rows, 4 ok, R13 "calendar missing" and PFDD "wrong standard", and writes the Std run sheet (F-STD-11) |

**Board 70 Standard packs** (`StdPacks.dc.html`). Must show:
- The Packs sheet: DSV / HLV / PLV book standards (rows 6-9), Report Standard 1.0.0 (row 12), PFCC Contract 1.2.0 and PFDD Contract 0.9.0-draft (row 13), with version, origin row, test count and state
- A binds matrix per pack: Spider CPM, Spider RSC, AIRL, P6, Fuse / DCMA, Acumen Risk, LD (draft marked)
- Operator B Client 2.0.0 over Contractor A Engineering 3.1.0: overridden rules with both values and the effect on PFCC, inherited rules marked
- The owner model: one core 2026.10 and one add-in build per client (Operator B contract build, Contractor A fleet build) with their packs and storage
- Release gate per build: test vectors, bindings resolve, no other tenant inside

| Card | What | Done when |
|---|---|---|
| XLG-204 (built 83881ed7, 244141e4, 16567749) | Shipped packs as Rules packages: the DSV / HLV / PLV book standards, Report Standard 1.0.0, PFCC Contract 1.2.0 and PFDD Contract 0.9.0-draft, each with version, origin, tests and what it binds | each of the 6 packs opens in Rules (board 67) and its binds row matches its Bindings sheet (F-STD-01, 03) |
| XLG-205 (built 83881ed7, 244141e4, 16567749) | Client pack over company pack: the client stores only its overrides, each shown with the company value and the effect on the project; the project level wins | Operator B Client 2.0.0 lists its overrides against Contractor A Engineering 3.1.0 and removing one restores the company value on PFCC (F-STD-08, 06) |
| XLG-206 (built 83881ed7, 244141e4, 16567749) | Per-client add-in on one core: a build = core version + client / company base + packs + tenant storage + ribbon tabs, released only when every test vector passes, every binding resolves and no other tenant's standard is inside | the Operator B build lists its client base + 4 packs and 31 passing vectors and the Contractor A fleet build carries no contract pack (F-STD-10, 01) |

## Test gates

Each card lands with a hand-computed synthetic test (`scripts/test-xlg-<area>.mjs`), in `scripts/ci-suites.mjs` and `test.yml`
in the same commit. The worked example is the first test vector of the CD rule engine: NTP 08 Mar 2024 -> EDATE +14 m =
08 May 2025 -> + 5 + 7 = CD1 20 May 2025 -> + 83 = CD2 11 Aug 2025; next NTP by the chain 08 Mar 2024 + 110 = 26 Jun 2024.
EDATE edge cases (31 Jan + 1 m = 28 / 29 Feb) are test vectors too. An optional real-file gate reads the owner's CD book through
`scripts/fixtures.mjs` keys (`xlsx-client-*`), prints counts and deltas only, and skips without them. `test:no-client-codes` must
stay green.

## Traceability

`F-CD-nn` (29) and `F-STD-nn` (13) are the feature ids of the owner-side survey of the CD book and two Exhibit C sources; `ExC4-nn`
are the numbered requirements of the Package 4 Exhibit C. The survey stays outside the repo because it quotes client files.
Coverage check 2026-10-20: every F-CD and F-STD id is cited by a card (zero gaps).

## Open owner questions

1. The file named as the Package 3 Exhibit C is the Package 4 tender Exhibit C (CFT Rev 00). Is there a Package 3 Exhibit C?
   Until then the Package 3 rules come from the CD book only (marked inferred).
2. Which calculation basis is the contract basis for Package 3 Phase E: Option 1 or Option 2?
3. Total-reuse platforms: keep both readings (14 d and 7 + 14 d) until the dispute closes?
4. LD cap for Package 3: confirm the clause (shown as draft, so not applied).
