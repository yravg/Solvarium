# New schedule wizard: roadmap

Owner request (2026-11-08, verbatim): "We should have the workflow of creating new schedule from beginning, have several template question to have the standard good like spider project files and we can drag n drop the data existed to be updated and become schedule right away. Do we already have that workflow yet ? That's very important I think."

Answer: parts yes, the one flow no. See PRD section 2. PRD: `docs/requirements/new-schedule.prd.md`. Live state: `docs/handoff/new-schedule.md`.

Gap list: no standard question set; no project-card defaults; no merge of a dropped file into a project being built; no single chain drop -> map -> merge -> CPM -> DCMA; only 2 parametric templates.

| Step | Work | Acceptance | Who |
|---|---|---|---|
| NS-01 | Audit, PRD, roadmap, handoff | docs committed | lead (done) |
| NS-02 | Research: Spider project card + help topic, P6 new-project wizard, MSP/Primavera templates, 3 published question sets; `docs/research/new-schedule-research.md` | question list with source per question | worker |
| NS-03 | Canvas of every screen on real chrome (B1 Neutral), Before/After, published, link in mockups INDEX | artifact link; boards: entry, 9 questions, drop-in, merge review, result + DCMA | lead |
| NS-04 | Pure core `analysis/newschedule/`: `questions.js` (standard set, defaults, validation), `merge.js` (plan, apply), `standard.js` (My standard JSON) | `test:new-schedule-core`, failing first, hand-computed cases (ID match, WBS+name match, add, keep, drop) | worker |
| NS-05 | Templates: raise parametric packs to the 12 industry packs + road + offshore, each with pack defaults for calendar, WBS mask, resources | every pack builds, CPM solves, no cycle | worker |
| NS-06 | Window shell: descriptor, entry points (Home, Projects, File > New, Dropzone), i18n en + id | opens from all four; workspace suites green | lead |
| NS-07 | Screens: questions 1-9, drop-in, merge review, result | UI test per screen; 3 widths; dark; keyboard | workers |
| NS-08 | Chain: Accept = one transaction, CPM, DCMA card, version 1, undo | A1, A4 | worker |
| NS-09 | Agent door: prefill from a sentence, rules path + model path | chat opens wizard prefilled; no direct edit | worker |
| NS-10 | Samples (synthetic xlsx/xer), in-app how-to, What's new, CHANGELOG, registry row, export to Spider/XER/Excel | whatsnew + registry tests green | worker |
| NS-11 | Gate: `npm test`, `test:dead`, build, size; manager review | green | lead |
| NS-12 | Merge to main (explicit paths), push; live deploy only on owner go | commit SHA | lead + owner |

Order: NS-02 and NS-03 first (design before code, house rule). NS-04 can start with NS-03 (pure, independent). NS-05 after NS-02. NS-06/07/08 after NS-03 and NS-04. NS-09/10 last.
Coordination: claim files with `node tools/coord.mjs` before editing. Do not touch `engine.js`, `scheduleBuilder.js` internals (call it), `contracts.js`, `offshoreScenarios.js`.
Open questions: PRD section 8.
