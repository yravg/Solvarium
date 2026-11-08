# Contract tab: roadmap

Owner request (2026-11-08): a **Contract** tab that covers the standard industry scope of work (Exhibit A), the detailed work time schedule (Exhibit C), the Agreement, and Liquidated Damages, all linked to the schedule; every current scenario linked to a contract standard. Process: brainstorm, research, PRD, roadmap, canvas, app, deploy. PRD: `docs/requirements/contract-tab.prd.md`. Live state: `docs/handoff/contract-tab.md`. Research: `docs/research/contract-tab-research.md`, `docs/research/contract-tab-existing.md`.

Gap list (from the audit): no Exhibit A per pack; Exhibit C for one pack only; LD exposure flat; no event-to-notice generator; scenarios carry a string; three unlinked contract shapes; library prose has wrong FIDIC / AIA numbers.

| Step | Work | Acceptance | Who |
|---|---|---|---|
| CT-01 | Research, audit, PRD, roadmap | docs committed | lead (done) |
| CT-02 | Canvas of every screen on real chrome (B1 Neutral), Before / After, published, linked in mockups INDEX | artifact link; boards for Agreement, Milestones + LD, Exhibit A, Exhibit C, Exposure, Notices, empty and error states | worker + lead |
| CT-03 | Pure core `analysis/contract/`: `view.js` (milestone view over setup LD, EoT register, project.contract), `exposure.js` (per milestone, period, scenario; capped; drafts out), `notices.js` (event to notice row, form periods, barred) | hand-computed tests fail first, then pass; suite in ci-suites + test.yml | worker |
| CT-04 | Data: `forms.js` structured ld / notice numbers per library form; `exhibitA.js` scope template for 12 packs + road; default form per pack; `contracts.js` correction patch to the Skedy lead | tests: every library id has a forms row; every pack has an Exhibit A | worker |
| CT-05 | Exhibit C per form: pack rows mapped onto `excChecks` kinds, manual rows otherwise | each form yields a checklist; test per form | worker |
| CT-06 | Tab shell: ids, headerNav, App, i18n en + id, feature descriptor, window hosting F130-F133 panes | `test-ws-w2`, workspace suites green; tab opens | lead / worker |
| CT-07 | Screens: Agreement, Milestones + LD, Exhibit A, Exhibit C, Exposure (current / periods / scenarios), Notices + EoT | UI test per screen; 3 widths viewed; dark; keyboard | workers |
| CT-08 | Scenario links: structured agreement for 3 offshore, 12 packs, road km, via a sibling file | every scenario opens with an agreement | worker |
| CT-09 | Export, how-to, sample, What's new, CHANGELOG, registry rows | whatsnew and registry tests green | worker |
| CT-10 | Gate: full `npm test`, test:dead, build, size; manager review | green | lead |
| CT-11 | Merge to main (explicit paths), push; live deploy only on owner go | commit SHA | lead + owner |

Order: CT-03 and CT-04 run parallel to CT-02; CT-05 after CT-04; CT-06 after CT-03; CT-07 after CT-02 and CT-06.
Coordination: claim files with `node tools/coord.mjs` before editing; do not touch `offshoreScenarios.js`, `industry/*`, `agent.js`, `models.js`, `dcma.js`, `scheduleBuilder.js`. No new xlg core is added, so no engine-rs golden change.
Open questions: PRD section 8.
