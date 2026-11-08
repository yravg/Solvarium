# Contract tab: PRD

Status: draft 1 (2026-11-08). Sources: `docs/research/contract-tab-research.md` (published-form structure, clause tags confirmed / verify), `docs/research/contract-tab-existing.md` (what the app already has). Owner request is in `docs/roadmap/contract-tab.md`. All samples are synthetic; no client contract text, name, rate or clause is used.

## 1. Goal
One main tab, **Contract**, per project, that holds the contract facts a planner needs and ties them to the schedule: the Agreement (form, parties, key dates, milestones, LD), Exhibit A (scope by industry pack), Exhibit C (schedule requirements), and the notice / EoT / LD consequences of each update period and each what-if scenario.

## 2. Answer to the owner's question: where do Liquidated Damages live?
Not normally in Exhibit B. Practice (research section 1): the **LD rate, cap and sectional / milestone LDs sit in the Agreement body, the Contract Data / Particular Conditions / Contract Particulars, or a dedicated LD schedule**. The compensation exhibit (Exhibit B or Schedule of Prices) holds rates and prices, and gives the **contract price the cap is a percentage of** (market range 5 to 15 %, 10 % most common). So the tab shows LD inside the Agreement section, with a reference field (exhibit, clause, page) that may point anywhere, and reads the cap base from the price. Per form: FIDIC Delay Damages cl 8.8 (2017) and 8.7 (1999) with the rate in Contract Data or Particular Conditions; NEC4 option X7 with the rate in Contract Data part one, X5 for sections; JCT Contract Particulars with the cl 2.31 certificate before 2.32; AIA A101 agreement. Clause numbers not read from form text stay marked "verify".

## 3. Users and jobs
Planner: set key dates and LD once, see exposure on every update. Contracts / claims engineer: notice clock, EoT register, Exhibit C compliance. Project controls lead: exposure per scenario for decisions. Reader (owner): one page that shows contract position against the live forecast.

## 4. Scope (stories)
- CT-S1 Agreement: form (library id), edition, parties, currency, price, signed / commencement dates, governing law, exhibit index (letter, role, title, revision).
- CT-S2 Milestones and sections: id, name, type, contract date, revised date (from EoT register), linked activity id, LD rate and unit, bonus rate, section flag. Each LD rate carries exhibit + clause + page; without all three it stays a draft and is left out of every figure (existing rule, `ldRows`).
- CT-S3 LD terms: cap (amount or % of price), cap base, sole remedy flag, grace days, performance damages apart, aggregate cap, precondition note (for example the JCT certificate).
- CT-S4 Exhibit A: scope-of-work template per industry pack (WBS level 2 items, deliverables, interfaces, exclusions, owner of each); editable; linked to WBS ids.
- CT-S5 Exhibit C: schedule requirements per contract form (level, baseline due and review days, update interval, data-date rule, float owner, progress method, recovery trigger, software and native format). Rendered as the Exhibit C compliance checklist (reuse `excChecks.js`); a missing machine check stays a manual row.
- CT-S6 Exposure: per milestone, forecast finish minus contract date, in working days on the contract calendar, times rate, capped. Shown for the current schedule, for every saved update period (`updateCycle`), and for each saved scenario. Percent of cap used, drafts listed.
- CT-S7 Notices: generate a notice / claim row from each delay event (TIA event or manual) with the form's periods on the contract calendar; flag due soon and barred; feed the EoT register.
- CT-S8 EoT and TIA hooks: granted days move the revised date and the LD date; "assess this event" opens the TIA window on the event.
- CT-S9 Scenario link: every development scenario project (3 offshore, 12 industry pack references, 1 km road) carries a structured agreement (the pack's most usual form) so the tab is populated on open.
- CT-S10 Export: Agreement + milestone + LD sheet, Exhibit C checklist, notice register (xlsx / csv through the existing export centre).
- CT-S11 Library corrections: structured `ld` and `notice` numbers per form (sibling file `forms.js`) and further `contracts.js` fixes sent as a patch list to the Skedy lead (worker sk-packs-a is editing that file; build on its ids once on main).

## 5. Decisions (owner away; recorded with reason)
- D1 **One new record, no fourth store.** New `project.ext.CT01` (saved with each version, undoable) holds only what exists nowhere else: Agreement fields, exhibit index, Exhibit A items, schedule requirements, notice periods. Reason: three contract shapes already exist (audit section 2); duplicating dates or rates would drift.
- D2 **LD rate, cap and clause ref stay in Project setup** (`money`, `ldRefs`, `setLd`), the existing LD source of truth; the Contract tab edits them through `setLd`. Milestone dates and awarded days stay in the EoT register; CD dates stay in `project.contract` (XLG). The tab derives one milestone view over the three (pure `analysis/contract/view.js`).
- D3 **Working days for LD and EoT, calendar days for NTP / CD** (existing split). The exposure module keeps them apart.
- D4 **Tab id `contract`, next free F number (confirm; F188 latest).** Hosts F130 to F133 content as panes where they fit; no rebuild.
- D5 **New data in sibling files** (`analysis/contract/exhibitA.js`, `forms.js`) so held files (`offshoreScenarios.js`, `industry/*`, `contracts.js`) are not edited without the holder.
- D6 **Demo honesty:** a project without an agreement shows a labelled sample, as F130 does.
- D7 No legal advice: the tab states the form's published mechanism in plain words and tags "verify" where unconfirmed; the user's contract text always wins.

## 6. Acceptance (observable)
1. Open a scenario project: the Contract tab shows its form, milestones, LD with refs, Exhibit A and C. No empty tab.
2. Hand-computed: milestone due day 100, forecast 110 working days, rate 1000, cap 8000: exposure 8000 (cap hit), 100 % of cap; 3 days late gives 3000. Failing test first.
3. A draft LD rate (no clause) appears in the drafts list and in no total.
4. A delay event dated d with a 28-day notice period yields a notice row due d+28 on the contract calendar; after that date it reads barred.
5. The per-period table equals `updateCycle` finishes; the per-scenario table matches the scenario's finish.
6. Keyboard, dark mode, 1440 / 1024 / 390 px views checked; slop scan 0 errors.
7. `npm test`, `test:ci-suites`, `test:dead`, build and single-file size green; CHANGELOG, What's new, how-to and sample present.

## 7. Out of scope now
Contract text storage or drafting, legal analysis, e-signature, cost claims beyond LD and time, live deploy (needs the owner's go).

## 8. Open owner questions
Lead defaults (set 2026-11-08, the owner may override): Q1 default form per pack = first id of `pack.contracts`, shown as "typical, change it". Q2 a project with no agreement shows an empty state with "Create agreement"; development scenario projects get a filled synthetic agreement. Q3 LD rate carries a unit field (day / week), default day. Q4 `contracts.js` changes go as a patch list to the Skedy lead.
