# Contract tab: what Solvarium already has (audit, 2026-11-08)

Read-only audit on branch `ct/contract-tab`. Synthetic names only (PFCC / PFDD are invented). Paths are under `app/src/` unless noted.

## 1. Capability table

| Capability | Exists where | Verdict |
|---|---|---|
| NTP chain, CD1/CD2 from NTP + months + scope items, struck items, extensions | `analysis/xlg/cdRules.js` (`edate`, `cdFromNtp`, `ntpChain`, `timeToCd`, `DEFAULT_ADJ` O..X) | reuse as-is |
| CD register, NTP register, key dates, scope tree, strike effect, bases, history | `analysis/xlg/cdRegister.js` (`cdBook`, `cdRegister`, `ntpRegister`, `keyDates`, `scopeTree`, `strikeEffect`, `basesTable`, `cdTerms`, `cdHistory`, `addHistory`) | reuse as-is |
| Time to CD, driver picker, driving path, interfaces | `analysis/xlg/cdMonitor.js` (`monitorRows`, `sourceSpread`, `drivingPath`, `interfaces`) | reuse as-is |
| P-dates, LD exposure vs cap, dispute readings, EoT time bars, payment shifts | `analysis/xlg/cdRisk.js` (`pDates`, `ldExposure`, `disputeReadings`, `eotTracker`, `paymentShifts`) | reuse; `ldExposure` is one flat rate, no per-milestone rate and no per-period or per-scenario input: extend |
| Exhibit C compliance (auto/manual checks, evidence, submission calendar, 60-day look-ahead) | `analysis/xlg/excChecks.js` (`autoChecks`, `manualChecks`, `attachEvidence`, `markPass`, `checkSummary`, `submissionCalendar`, `lookAhead`) | reuse the engine; the pack is data (`PFDD` only), so one pack per form is missing |
| Rule standards (versioned, layered, pins, apply, unapply, LD total) | `analysis/xlg/rulesStd.js`, `rulesApply.js` (`ldTotal`, `applyStandard`), `rulesDemo.js` (`COMPANY`, `CLIENT`, `PFCC_STD`, `PFDD_STD` ...) | reuse; Exhibit C per form can be a Standard of section `chk` |
| Synthetic contract + pack | `analysis/xlg/contractDemo.js` (`PFCC`, `PFDD`, `demoSamples`) | reuse as demo fallback |
| Four windows | `workspace/features/F130..F133.js` + `workspace/windows/F130..F133Window.jsx`; glue `workspace/logic/xlgContract.js` (`contractOf`, `withOpenSchedule`, `liveTarget`, `EXT='F130'`) | reuse; the new tab can host them as panes |
| LD rate per milestone with exhibit/clause/page, draft rule, cap from contract value | `analysis/timecost/costs.js:55-133` (`ldRows`, `ldRefText`, `ldComplete`, `ldMissingParts`, `ldRefOf`, `setLd`, `ldCapFrom`, `ldStartOn`, delay-vs-cost curves) | reuse as-is (this is the LD source of truth) |
| LD share per activity, LD context (status none/draft/placeholder/referenced/confirmed) | `analysis/reports/ldShare.js` (`ldContext`, `ldShareOf`, `ldTotal`) | reuse as-is |
| LD exposure from a Monte Carlo run (P50/P80/P90 LD days, histogram, export) | `analysis/risk/exposure.js` (`ldDays`, `ldSummary`, `ldHistogram`, `ldBasis`, `exposureExport`) | reuse; whole-works only (tracked index k) |
| EoT register: milestones, claims, LD date = contract + awarded wd, time bar, contract working calendar, per-version storage | `analysis/forensics/eot.js` (`ldDate`, `claimStatus`, `registerTotals`, `validateRegister`, `contractSelector`, `loadRegister`, `saveRegister`, `eotRows`) | reuse as-is |
| Notice deadlines from events | `eot.js:192` `noticeDeadlines(reg, events, today, warn)` takes events `{id,date}` matched to claims that have no notice yet | extend: only works for events that already have a claim row; nothing creates a claim from a delay event |
| TIA events / fragnets / impact | `analysis/forensics/tia.js` (`tiaRun`, `eventRecord`, `nextEventId`, `tiaStore`), `windows.js` (`contractMilestones`, `floatErosion`, `concurrency`) | reuse as the delay-event source |
| Contract form library (FIDIC 2017/1999, NEC4 A-F, JCT, AIA, EPC, EPCI ...) with programme / updates / notices / eot / damages / float text | `agent/industry/contracts.js` (`CONTRACTS`, `contractById`, `CONTRACT_FAMILIES`), re-exported by `agent/industry/index.js` | reuse; prose only, no numbers (notice days, LD rate) |
| Standards library | `agent/industry/standards.js` (`STANDARDS`, `standardById`) | reuse |
| Industry packs | `agent/industry/index.js` `INDUSTRY_PACKS`, `packById`, `detectIndustry`, `industryProfile`; files offshore-oil-gas, building, road, bridge, rail, power-plant, renewables, process-plant, turnaround, mining, pipeline, data-centre | reuse; no pack carries an Exhibit A scope (see gaps) |
| Offshore scenarios | `agent/samples/offshoreScenarios.js:187,213,227` `contract:` is a free string ('EPCI lump sum ...'); `OFFSHORE_SCENARIOS`, `scenarioById` | missing structured contract (string only) |
| Period update cycle | `agent/update/periodUpdate.js` (`cadenceDates`, `runUpdate`, `updateCycle(versions)`) | reuse as the period axis; it reports finish slip, not LD |
| Projects store, per-version records, project fields | `projects/store.js` (`createStore`, CATALOG entries incl. `xlg-contract` demo at line 56; `contract_no` string field; `loadRecords`/`saveRecord` by kind with `carry`) | reuse |
| Contract demo project | `projects/xlgDemos.js:160-177` `contractProject()` puts `PFCC` and `PFDD` on the project as `contract` and `exhibitC` | reuse pattern |
| Per-window user additions | `api.ext(EXT)` / `api.setExt` (saved with version, undoable) | reuse |
| Excel export of CD register / look-ahead | `workspace/logic/exportCenter.js:35-36` (`cdreg`, `excla`) | reuse |

## 2. Data model today

There are THREE separate contract shapes. None references the others.

1. `project.contract` (engine project field, XLG): `{ id, name, standard, dataDate, basis ('opt2'|'opt1'|key), phases:[{id,name,months}], ld:{rate,currency,ref,status,cap:{pct,of,ref,status}}, ntps:[{id,phase,issued,stated,interval,platforms:[{id,items:[{code,qty}]}]}], bases:{id:{label,effective:{ntp:iso}}}, lines:[{id,days?,ntp,cd,status,platform?,code?}], cds:{'E#5/CD2':{actual?,planned?,maps:{p6,spider}}}, sources:[{id,label,dataDate,status}], forecasts:{cd:{source:iso}}, keyDates:[{id,ntp,label,months,actual?,forecast?,draft}], history:[], progress, interfaces:{interchange,storage,seasonal}, disputes:[{id,ntp,cd,platform,code,raised,letter,status,readings:[{party,days,book}]}], payments:[{id,label,amount,phase,offset}], eot:{notifyDays,noticeDays,events:[{id,first,label,notified,noticed}]} }`. Header at `cdRegister.js:1-9`; demo at `contractDemo.js:9`. Read via `workspace/logic/xlgContract.js:15` with PFCC fallback. LD here is ONE rate (`ld.rate`) plus one cap.
2. Exhibit C pack `project.exhibitC` (`excChecks.js:3-9`): `{ dataDate, anchors:{ED,NTP1,NTP2}, facts, auto:[{id,clause,req,kind,severity,...}], manual:[{id,clause,req,evidence,ticked,matched}], submissions:[{id,label,basis,offset|every,submitted,approved}], lookAhead:[...] }`. Check kinds are a closed table `KINDS` (wbsLevel, rollup, calendars, floats, critical, openEnds, timeBasis, native, lookAheadAge, keyDates, settlement, startMonth, seasonalCd, lastBay, spreadFloat): a new form's rule needs a new kind or reuse of one.
3. Project setup inputs (timecost, per project version): `money:{ldRate,ldCap,contractValue,ldCapPct,sectional:{id:rate},sectionalCap:{id:cap}}`, `ldRefs:{id:{exhibit,clause,page}}`, `ldSource`, `ldStart`, `contract:[{id,name,main,contractDate,ldDate,timeBarred}]` (`timecost/costs.js:19-20`). `ldRows(inputs)` -> `{key,id,name,whole,rate,cap,ref,ldDate,start,source,status:'empty'|'draft'|'referenced'}`. Draft rule: no exhibit+clause+page means left out of every exposure.
4. EoT register (`forensics/eot.js:7-9`, stored as per-version records `contract-milestone` + `contract-register`): `{ milestones:[{id,name,act,contract,ld,claims:[{ev,claimed,awarded|null,notice,noticeDays,limitDays,status}]}], calendar?, noticeLimitDays?, governing? }`. LD date is derived: `contract + awarded wd` on the contract calendar.

(1) and (4) both hold milestones, EoT and time bars with different field names (`cds`/`keyDates`/`eot.events` vs `milestones/claims`). (3) and (4) are already linked (setup reads the register via `contractSelector`). (1) is linked to neither.

## 3. Gaps against the target

| Target | State | Gap |
|---|---|---|
| Agreement key dates + milestones with LD rate/cap | Key dates exist in (1) `keyDates` (due = NTP effective + months, no rate). Milestone LD rates exist in (3) `sectional`/`sectionalCap` with exhibit/clause/page. | No single editable "Agreement" record joining key date, milestone id, LD rate, cap and clause ref. Needs a view model over (1)+(3)+(4), not a fourth store. Decide which one is the write target. |
| Exhibit A scope by industry pack | Only `scopeTree` (platform items priced in days, offshore adjustment codes O..X). Industry packs have no scope list. | Missing: per-pack scope-of-work template (offshore items exist as `DEFAULT_ADJ`; building, road, rail, etc. have none). New data file per pack or one `exhibitA.js` keyed by pack id. |
| Exhibit C programme requirements per form | One pack (`PFDD`) and company/client standards in `rulesDemo.js`; `CONTRACTS` has programme/updates/notices text per form but no machine checks. | Missing: a pack per contract form (FIDIC/NEC4/JCT/AIA/EPC/EPCI) mapping the prose to `auto`/`manual`/`submissions` rows. Reuse `autoChecks` kinds where they fit (calendars, floats, openEnds, lookAheadAge, keyDates). New kinds only where needed. |
| LD exposure per update period and per what-if scenario | `ldExposure(rows, ld)` takes one forecast per CD. `updateCycle(versions)` yields per-period finishes. Scenarios exist in `scenarios` store (`STORAGE_KEYS.scenariosPrefix`) and F185 what-if. | Missing: the join. For each period version (or each saved scenario) take the finish of the milestone activity, `ldRows` rate/cap/start, and compute LD days x rate capped. `ldShare.js` and `exposure.js` are per-activity / per-MC-run, not per period. Pure new module, no UI dependency. |
| Notice deadlines generated from delay events | `noticeDeadlines` needs a claim row per event; `eotTracker` (cdRisk) needs `eot.events` typed by hand; TIA events (`tiaStore`) have `date`, tag, via. | Missing: event -> claim/notice row generator that applies the form's notice period (from the contract library: FIDIC 28 d, NEC4 8 weeks) on the contract calendar, flags `barred`. Numbers are prose in `contracts.js`; they need structured `noticeDays`. |
| Every scenario project carries a contract | `offshoreScenarios.js` has `contract:` as a string only. Demo `xlg-contract` carries `PFCC`. | Missing: structured `project.contract` for each scenario (and for sample projects). `offshoreScenarios.js` is claimed by `claude-principal` (see 5). |

## 4. Integration points for a new "Contract" main tab

Pattern: a main tab is an id in `ids.js` TAB, listed in `MAIN_TABS`, put in one ribbon `GROUPS` entry, rendered in `App.jsx`, with an i18n label. Pages like `planlab`, `addins`, `community` are the closest precedent (a feature window rendered as a page).

1. `ids.js:7-11` add `contract: 'contract'` to `TAB`; label key is `ws.tab.contract`.
2. `i18n/ws/a11y.js` add `ws.tab.contract` EN + ID (label source, per `ids.js:4`); window strings in a new `i18n/ws/contract.js` (follow `i18n/ws/xlgcd.js`; check how `ws/*` files are registered in the i18n index).
3. `workspace/logic/headerNav.js:6` add to `MAIN_TABS`; `:16-30` add to exactly one group (suggest `analyse` or `plan`, or a new group); `GO_KEYS` line 54 needs a free letter (taken: O D G T A M C U R F P B I H L V E ...; `N`, `K`, `X`, `W`, `Y` look free but verify) because `test-ws-w2.mjs` checks every tab sits in one group and keys are unique.
4. `App.jsx:723-728` add `{this.state.tab === 'contract' ? <ContractPage api={this.wsApi()} /> : null}` beside planlab/addins/community; lazy import like `App.jsx:16-21`; add `'contract'` to the `kpiVisible` exclusion lists at `App.jsx:259` and `:578`. If the tab should be analysis-style (shared project context), add to `analysis/context.js:85` `ANALYSIS_TABS` instead, which does most of the above automatically.
5. `workspace/logic/tenantConfig.js:42` `visibleTab` already hides by id; nothing to add.
6. Feature registry: `workspace/features/F189.js`-style descriptor with `defineFeature` (next free F number: F188 is the latest; confirm), `workspace/catalog.js` is generated (line 977 holds F130), `docs/registry/features.json`, `docs/registry/surface.json` ids (F130 rows at line 1775), `workspace/logic/favs.js:35` already has a `contract` favourites group (F130 F131 F133 F149), `workspace/logic/projectWindow.js:38`.
7. Reuse, do not rebuild: host F130..F133 content via `contractOf(api)` in `xlgContract.js`; per-project user additions via `api.setExt`.
8. Tests: new `scripts/test-contract-*.mjs`, add `"test:..."` to `app/package.json`, `scripts/ci-suites.mjs` (`FAST` list around line 19-34 and the XLG block at 131-148), `.github/workflows/test.yml` (rule `test:ci-suites`), and `docs/architecture/suites.md`. If a pure core is added beside `analysis/xlg/*`, the Rust mirror (`engine-rs/.../contract.rs`, goldens `engine-rs/golden/xlg-contract.json`, `scripts/golden-xlg-contract.mjs`) will drift unless updated; engine-rs is claimed (see 5).
9. What's new: `node scripts/whatsnew-add.mjs` from `app/`, then `node scripts/test-whatsnew.mjs`; `feat` commit must stage `workspace/logic/whatsNew.js` or carry `What's new: none (<reason>)`. File is claimed by `claude-dashboard` (stale).
10. Projects Development folder: `sk/devfolder` is NOT merged (tip fbd884a88; adds `projects/DevFolder.jsx`, `devFolder.js`, `ProjectsHome.jsx`, `state/projects.js`, `i18n/ws/devfolder.js`). Nothing in this audit depends on it. Expect conflicts only in `ProjectsHome.jsx` and `i18n/ws/first.js` if the Contract tab touches them.
11. CHANGELOG entry under Unreleased in the same push (CHANGELOG.md is held by stale `solvarium-ff`; owner rule allows takeover, tell the holder).
12. Client data rule: demo contracts use invented names only; the commit-msg hook refuses client codes.

## 5. Risks and coordination (`node tools/coord.mjs status`, 2026-11-08)

Live (non-stale) claims that touch this work:
- `claude-principal` (Skedy principal-planner): `agent/samples/offshoreScenarios.js` (scenario contract field), `agent/plannerChecks.js`. Ask before editing scenarios; or add contracts by a sibling file that scenarios import.
- `packs-b2`: `agent/industry/{rail,power-plant,renewables,process-plant,turnaround,mining,pipeline,data-centre,standards-b2}.js`. Do not edit those; put Exhibit A scope in a new file keyed by pack id.
- `claude-principal-b4`: `agent/dcma.js`, `agent/scheduleBuilder.js`. `claude-principal-p5`: `agent/agent.js`, `agent/models.js`. Avoid.

Stale (>24h) claims on files the tab likely touches:
- `ag-rust`: `engine-rs/**` and goldens `xlg-cd.json`, `xlg-contract.json`, `xlg-rules*`. A new pure core under `analysis/xlg/` needs its Rust mirror via this claim.
- `claude-dashboard`: `workspace/logic/whatsNew.js`, `docs/registry/features.json`. `solvarium-ff`: `CHANGELOG.md`. The BIM claim covers `projects/store.js`, `projects/samples.js` (avoid or coordinate). `headerNav.js` and `App.jsx` appeared in no claim in the visible output (the list was cut at 40 lines), so run `coord.mjs status` and `claim` before editing.
- `ag-skedy`: `state/agent.js`, `i18n/en.js`, `i18n/id.js` (do not add the tab label there; use `i18n/ws/*`).

Other risks:
- Three overlapping contract shapes (section 2). Building a fourth store would duplicate; pick one write target (suggest keep (3)+(4) as the owner-decided LD source and make `project.contract` the dated-CD model) and derive views.
- `project.contract` demo fallback (`contractOf`) silently shows PFCC when a project has none; the new tab must say "demo" as F130 does (`demo` flag).
- `edate` clamps month ends and CDs are CALENDAR days, while the EoT register and LD dates are WORKING days on the contract calendar. Any LD-per-period maths must keep the two apart.
- Draft rule: an LD rate without exhibit, clause and page is left out of every figure; per-period exposure must apply `ldRefMissing` / `applyLdDrafts`-style filtering and show the draft list.
- Not run: no test suite was executed; line numbers are from reading the files in this worktree.
