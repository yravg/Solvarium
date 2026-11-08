# New schedule wizard (build a schedule from standard questions and dropped data): PRD

Status: draft 1 (2026-11-08). Owner request in `docs/roadmap/new-schedule.md`. Slug `new-schedule`, codes `NS-nnn`.

## 1. Goal
One guided path, **New schedule**, that takes a planner from nothing to a calculated, checked schedule in minutes: a short fixed set of template questions (the same ones a Spider project card asks) sets up the project the standard way, and any existing data dropped on it (XER, P6 XML, MSP XML, Spider, Excel, CSV) fills or updates it. Result: a schedule that is scheduled (CPM), health-checked (DCMA) and saved, with no blank-screen start.

## 2. Answer to the owner: do we have it?
**Partly. The parts exist; the one workflow does not.** Audit of this branch (main 9bbba1908):

| Need | Exists today | Gap |
|---|---|---|
| Start a blank project | Projects > Start blank (`pv.createFrom('blank')`) | no questions, no standard setup |
| Start from a template | catalogue templates and demos (`workspace/catalog.js`, `createFrom(key)`); parametric templates (GEN-006: `templateLib.js`, 2 built-in, picker `TemplatePicker.jsx`) | 2 parametric templates only; catalogue ones are fixed copies; parameters are template-specific, not a standard set |
| Questions | AI builder chat, six scope questions (`agent/scheduleBuilder.js` STEPS: type, location, start, calendar, milestones, exclude) | free text, needs a model for good output; no project-card standard (units, calendars, WBS code mask, currency, resources) |
| Drop existing data | Home Dropzone + import check (`homeImport.js`), Import wizard F16 (`importWizard.js`: detect, dry-run, mapping, undo), Excel templates (`io/importTemplates.js`), learned column mapping | a drop **opens a separate project**; it cannot fill or update the project being built |
| Schedule at once | CPM on every open; builder runs `generate` then Accept | not chained: drop -> map -> merge -> CPM -> DCMA in one flow |
| Update an existing schedule from a file | progress return sheet (`importTemplates` progress, `portfolio.proposalsFromCsv`) | only progress, only by activity id |

So: no one flow joins questions + template + dropped data + schedule + check. That flow is this PRD.

## 3. Users and jobs
Planner: start a new project to the company standard without remembering settings. Planner with an old schedule: drop the Excel/XER and get a clean Spider/P6-standard schedule. Reviewer: see what was taken from the file, what was assumed, what failed.

## 4. Scope (stories)
- NS-S1 Entry points: Home "New schedule" start button, Projects Start row, ribbon File > New, Dropzone "Use as base for a new schedule". Same wizard from each.
- NS-S2 Standard questions (one screen each, all have a default, each skippable, back/forward, summary at the end):
  1. Identity: name, code, owner/client (client codes never enter tracked files), industry pack.
  2. Dates: start date (day 0), data date, finish target (optional).
  3. Calendars: work days per week, hours per day, holidays (pick a country list or paste), one project calendar plus up to 3 extra.
  4. Units and format: duration unit (working days, engine grid), currency, date format, language.
  5. Structure: WBS levels and code mask (default from pack), activity ID prefix and step, activity types allowed.
  6. Scope parameters: the chosen template's own parameters (floors, km, platforms, vessels).
  7. Resources and crews: roster from the pack, capacities, levelling on/off.
  8. Milestones and contract: key dates and LD hooks (feeds the Contract tab when present).
  9. Quality bar: DCMA 14 on/off, baseline-on-accept on/off, naming rules.
  Final list (research NS-02, `analysis/newschedule/questions.js`): 11 questions Q1 identity+pack, Q2 scope, Q3 start+data date, Q4 week, Q5 holidays+extra calendars, Q6 units, Q7 WBS+ID rule+activity codes, Q8 resources/crews/rates, Q9 materials+cost, Q10 key dates+contract, Q11 DCMA+baseline. This list supersedes the 9 above. Canvas: https://claude.ai/artifact/5NMQ2BkUSazoooyArnnz5q
- NS-S3 Template layer: the answers instantiate a template (reuse `genSource.instantiateTemplate`, `templateLib.buildTemplate`); packs: the 12 industry packs plus building, pipeline, offshore T&I, road; a pack supplies WBS, activities, logic, resources, calendar defaults.
- NS-S4 Drop-in at any step (or step 0): file(s) go through the existing readers (`readSchedule.detectFormat`, `importWizard`), then a **merge plan**: match by activity ID, then by WBS+name; matched rows update duration, dates, progress, calendar; unmatched file rows are added under their WBS (or an "Imported" WBS); template rows with no match stay (flagged "from template") or are dropped by choice. Spreadsheet columns use `importMapping` (learned mapping reused).
- NS-S5 Review before write: counts (matched, added, kept from template, dropped), assumptions list, errors from validators; nothing is written until Accept; Accept is one transaction, one undo step, saved as version 1 (same as builder `openBuilt`).
- NS-S6 Auto-schedule and check: CPM on Accept; DCMA 14 strict (`preExportDcma`) shown as a card; findings link to the fixing screen.
- NS-S7 Standard export: "Save as Spider project / P6 XER / Excel" using existing writers, so the new schedule leaves in the standard format.
- NS-S8 Remember: the answers are kept as a per-user "My standard" (defaults for next time) and can be exported/imported as JSON (same pattern as `templateLib` own templates).
- NS-S9 Agent door: chat "new schedule for a 12 km pipeline starting 5 Jan" opens the wizard prefilled (reuse `describe` pre-fill like ScheduleBuilder); the model never writes directly (normalizeArgs, resolveEditIntent rule holds).
- NS-S10 Samples, in-app how-to, What's new, CHANGELOG, registry row (house rule: done = samples + demo + how-to).

## 5. Decisions (owner away; recorded with reason)
- D1 **Reuse, do not rebuild.** The wizard is a shell over `scheduleBuilder` questions, `templateLib`, `importWizard`, `importMapping`, `preExportDcma`. New code is the standard question set, the merge plan and the flow. Reason: three of the five parts exist and are tested.
- D2 **Merge is pure and previewed.** `analysis/newschedule/merge.js` takes (templateProject, fileProject, options) and returns a plan; applying it is a separate step. Reason: engine is trusted math; no write without Accept.
- D3 **Match order: ID, then WBS+name (normalised).** Fuzzy name match is off by default and labelled when on. Reason: wrong merges are worse than added rows.
- D4 **No new dependency, no network needed.** Rules path works with no model; the model only prefills answers from a sentence.
- D5 **Day grid stays.** Durations integer working days; dates from a file convert on the engine's calendar; a file date that does not fit its calendar is reported, not silently moved.
- D6 **Client data policy holds.** Fixtures are synthetic; no client codes/names in files or commits.
- D7 **Spider standard = Spider project card + its default options**, taken from `docs/parity/spider-help` and `io/spiderModel.js`; each question names its Spider field. ASSUMED until checked against the help topic on creating a project (NS-02 reads it).

- D8 **Spider-quality target (owner brief).** Questions reach WBS/phases, project and per-resource calendars, resources and crews with counts and rates, materials, cost (rates, fixed cost), activity codes, milestones and contract dates (from the Contract tab form, F189), baseline (v1 = baseline candidate), data date. Each question: pack default, skippable, a line saying what it changes. Reference data: `app/public/uploads/spider-demo/1km_road_*.json`, Spider help files.
- D9 **Motion (owner follow-up).** Question cards enter, thinking state, drop zone receives a file, schedule assembles (bars draw in), summary. Uses `app/src/motion.css` + `util/motion.js`; off under reduced motion; design pass and QA gate through tastestack-mode. B1 Neutral, real chrome, fonts as the mock.
- D10 **Scope PDF IS in v1 (owner answer 2026-11-08).** Text only, no OCR, through `io/pdfText.js` (GEN-001, unpdf on demand, 60 pages / 24000 chars): no new dependency. The PDF pre-fills answers (scope, milestones, dates, exclusions); the wizard asks only what is missing and shows what was read and from where (page, quote) so the planner can correct it. Scanned PDFs: reported as unreadable, no OCR.
- D11 **Dropped file goes into the wizard, not the Home importer.** Home drop keeps importing as is; the wizard has its own drop step and a "Use as base for a new schedule" action on the Home import check.

## 6. Acceptance (observable)
- A1 From Home, New schedule -> answers defaults only -> Accept: a scheduled project opens, DCMA card shown, undo removes it.
- A2 Drop a 200-row Excel (id, name, duration, predecessor, start) at step 0: all rows land, links resolved, finish date equals CPM of the file's logic, differences against file dates listed (reuse GEN-004).
- A3 Drop an XER on a building template: matched activities take file durations/progress, template extras stay flagged, counts add up.
- A4 Same answers + same file + same seed give a byte-identical project (determinism).
- A5 Unreadable or oversized file: error panel with the reader's text; wizard state kept; no partial write.
- A6 Keyboard-only run through all screens; 3 widths; dark mode; en + id strings.

## 7. Out of scope (v1)
OCR of scanned PDFs; .mpp binary; multi-file portfolio merge; server-side wizard state.

## 8. Open questions (owner)
- Q1 Which Spider fields are the "standard" for your company (card fields, default calendar, code mask)? Default: the Spider project card as in the help files.
- Q2 On a merge, do template rows with no file match stay or go? Default: stay, flagged.
- Q3 Should "My standard" be per user or per organisation? Default: per user, export to share.
