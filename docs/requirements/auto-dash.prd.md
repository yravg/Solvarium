# Auto dashboards: 300 checked templates, auto dashboard, new forms, recreate (AUTO-DASH)

Status: DRAFT 2026-11-05, written overnight by the lead's design agent; the owner confirms (see the handoff). Builds on the Dashboard ([dashboard.prd.md](dashboard.prd.md), DSH) and the Format pane and styles ([dashboard-format-styles.prd.md](dashboard-format-styles.prd.md), DFS).
Plan: [../roadmap/auto-dash.md](../roadmap/auto-dash.md). Live state: [../handoff/auto-dash.md](../handoff/auto-dash.md). Evidence: [../research/auto-dash-research.md](../research/auto-dash-research.md) (15 planner questions Q1-Q15, anti-slop rules R1-R12, recreate literature).
Design canvas: `docs/design/autodash-canvas/` (source, Before / After on the real app). Published canvas (private): https://claude.ai/artifact/Soaw4oWKD24GXgX3pheuZs (13 boards, A00-A10).

## 1. Problem

Skedy can add a widget, apply one of 17 built-in templates and change format, but it cannot build a good dashboard on its own. Evidence from the running app (Riverside demo, 2026-11-04, canvas Before views):
- The Executive template on a project without a baseline shows a pie with one 100 % slice, a "Critical 0" tile and "No baseline schedule given" in the finish tile. Nothing checks a page before it is shown.
- The widget editor's Form tab offers 13 forms. `scatter`, `timeloc`, `network`, `ganttstrip`, the duration distribution and C42 scenario comparison draw from the shared synthetic fixture (`app/src/dashboard/forms/sample.js`), not from the open project.
- The catalogue (C01-C48, `catalogue.js`) has no finish-date bridge, stage bar, status strip cell or milestone trend analysis, which the research found in planner practice (research section 1-2).
- There is no way to start from a picture of a dashboard someone likes.

## 2. Evidence (code facts, 2026-11-05)

- Templates: 17 in `app/src/dashboard/templates.js` (`tpl-exec` … `tpl-modes-materials`); `suggestTemplates` ranks them (`suggest.js:76`).
- Forms: 30 in `FORM_KEYS` (`describe.js:12`); the editor offers a subset; `sampleResult` draws a form with no project data (`WidgetEditor.jsx:72`).
- Skedy's dashboard tools: `parseDashIntent` → `normalizeDashArgs` (the trust boundary for every door) → `runDashTool` (proposal card, Accept) in `app/src/agent/dashChat.js` and `app/src/dashboard/tools.js`. `create_from_template` exists; nothing picks a template from the project profile.
- Lessons: `airl.agent.lessons.v1` in localStorage (`app/src/agent/CLAUDE.md`); `brain.js` never calls the engine.
- Research: 15 questions mapped to metrics and forms; R1-R12 each checkable in code; vision models read layout, form and text reliably, numbers not (ChartQAPro, ChartMimic, DePlot).

## 3. Users

- **Planner:** builds the weekly board; wants cause and float detail (Q2-Q4, Q7, Q9, Q15).
- **PM (project manager / controls lead):** wants status, cost, resources and look-ahead in one page (Q1, Q5, Q6, Q11, Q12).
- **Client:** reads a shared board; wants milestones, progress and the finish, no internals (Q1, Q8, Q10).
- **Executive:** one screen, a few numbers with variance, risk to the finish (Q1, Q12, Q13).
- **Not for:** BI designers who want free-form canvases; numbers copied out of somebody else's screenshot.

## 4. Approaches

- **A. Grammar + gate + model as drafter (recommended).** Templates are generated from a small grammar (question × audience × project kind) and filled per data tier; every template, generated or drafted by the model, passes one gate (R1-R12 plus data checks) in code. The model only proposes; `normalizeDashArgs` and the gate decide. Trade-off: the grammar needs care up front; in return 300 templates cost one generator and one gate.
- **B. 300 hand-written templates.** Rejected: 300 files to keep in step with every catalogue change; no way to prove they all pass.
- **C. Model writes each dashboard live, no templates.** Rejected: not deterministic, not testable offline, and the research shows models produce the slop patterns (pie, gauge, decoration) the rules forbid.

## 5. Hypothesis and metrics

We believe a gated template grammar, an auto proposal and structure-only recreate will let any user get a fit-for-purpose board in one Accept. We will know when:
- 300 of 300 templates pass the gate on the construction demo (test);
- the stress run over every P6 file in `AIRL_P6_DIR` has zero crashes and a pass rate per template ≥ 90 % where the data tier allows the template (local report);
- recreating our own 12 reference boards from their screenshots scores ≥ 0.85 structure match (test, fixed set);
- a planner accepts the auto proposal without removing more than 1 tile in a timed walk (owner check).

## 6. Requirements

### 6.1 Template grammar (300 templates)

A template is a page (4-9 tiles, R12) for one **question set × audience × project kind**, filled by **available data**.

| Axis | Values | Count |
|---|---|---|
| Lead question | Q1-Q15 (research section 2); each template answers its lead question first and adds up to 3 supporting questions from a fixed affinity table | 15 |
| Audience | planner, PM, client, executive (sets density, tile count, wording, which supporting questions) | 4 |
| Project kind | building, infrastructure (linear), plant / industrial, shutdown / turnaround, portfolio (multi-project) | 5 |
| Available data (tier) | D0 logic only · D1 + baseline · D2 + resources / cost · D3 + progress / EVA · D4 + risk runs | applied at fill time |

15 × 4 × 5 = **300 template specs**. Data tier does not multiply the count: each tile names the tier it needs and a fallback tile for lower tiers; a tile with no fallback is dropped and the gate re-checks the page.

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-01 | A generator builds the 300 specs from the grammar tables; the output is deterministic (same tables → same ids and order) and each spec is a list of DSH widget descriptions plus layout, lead question, audience, kind and tier needs. | 300 unique ids `Qnn-aud-kind`; two runs give equal JSON | `test-autodash-grammar.mjs`: count, uniqueness, determinism, every description passes `normalizeDescription` |
| AD-02 | Each template's title and tile titles state the message from live values (R1), e.g. "Finish slipped 12 d since May". | No template ships a bare metric name as its only title | same suite: title has a computed part |
| AD-03 | Gallery and generator UI: filter by question, audience, kind; each card shows its gate result on the open project (pass, or the failing rule), a preview and Apply. Apply is one undo step. | Apply then Undo restores the page set | `test-autodash-ui.mjs` (browser): filter, preview, apply, undo |

### 6.2 Quality gate

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-10 | One pure function `gatePage(page, project, schedule)` checks R1-R12 (research section 3) in code: one question per tile with a computed title; at most one accent hue per tile; no pie or doughnut over 3 parts, no radar, gauge or 3D; bullet not gauge; series style from series role; time on the horizontal axis; no decoration; bar axes from zero and shared scales where compared; KPI tiles carry a delta; DCMA thresholds labelled as guidance; empty tile says why; 7-9 tiles, ordered status → cause → action. | Each rule has a failing and a passing fixture | `test-autodash-gate.mjs`: 12 rules × fail / pass |
| AD-11 | The gate also checks: data present for every tile on this project (else fallback or drop); no empty tile and no duplicate tile (same query and form); every text fits its tile at the page style (measured text width vs tile width, 11 px floor); colour contrast ≥ 4.5:1 for text and ≥ 3:1 for marks against the tile background, in light and dark. | The Before page (pie 100 %, "Critical 0", no baseline) fails with 3 named reasons | same suite + the Before page as a fixture |
| AD-12 | The gate result is shown, never hidden: pass, or the list of failed rules with the tile and a fix ("swap pie for bar"). Fixes the gate can make itself (swap form, add delta, drop duplicate) are offered as one Accept. | Fix-all on the Before page gives a passing page | same suite |

### 6.3 Generative layer

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-20 | The model may draft a new template or page from a research question and the project profile. The draft is tool calls only (`create_from_template`, `add_widget`, `set_query`, `format_widget`); every call goes through `normalizeDashArgs` and `runDashTool`, then the whole page through `gatePage`. | A draft with a gauge or an unknown key is refused or fixed before the user sees it | `test-agent.mjs` cases + `test-autodash-gate.mjs` |
| AD-21 | A drafted template that passes the gate on 3 different projects can be saved as a company template (existing store), tagged "drafted by Skedy". Nothing lands without the gate. | Save is disabled with the reason until 3 passes | `test-autodash-ui.mjs` |

### 6.4 Stress run

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-30 | `npm run stress:autodash` runs every template on every P6 file in `AIRL_P6_DIR` (Node, no browser): import, schedule, fill, gate. Report: pass rate per template, per rule, per file tier; crashes with stack. | Zero crashes; run summary printed | `stress-autodash.mjs`; SKIPs when `AIRL_P6_DIR` is missing (CI) |
| AD-31 | The report stays local: `.local/autodash/stress-<date>.json` and `.html`, git-ignored; file names appear only as hashes in anything printed to the console, never in a tracked file or commit (client data policy). | `git status` clean after a run; the commit-msg hook stays green | same script + `test-no-client-codes.mjs` |
| AD-32 | Every failing (template, rule) pair becomes either a fix in the grammar or a Skedy lesson (AD-40). | Second run shows fewer failures or a lesson per remaining pair | report diff |

### 6.5 Skedy memory and lessons

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-40 | Lessons from the stress run and from user actions (removed tile, swapped form, rejected proposal) are stored in the existing lessons store with the key `dash:<rule or template>`; Skedy reads them before it proposes. | After a user removes the pie twice, the next proposal has no pie | `test-agent-sessions.mjs` lesson cases |
| AD-41 | Skedy remembers the audience and style the user picked per project (memory store), and says so in the proposal ("for the client, as last time"). | Reason line names the remembered audience | same suite |

### 6.6 Auto dashboard

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-50 | "Make me a dashboard" (or the Dashboard empty page button "Let Skedy propose"): Skedy reads the project profile (kind, data tier, baseline, resources, costs, risk runs, progress) and lessons, picks the best passing templates, and shows a proposal card: ghost pages, gate result, and one reason per tile ("Finish slip: baseline present, finish moved 12 d"). | Nothing changes before Accept; Accept is one undo step | `test-agent.mjs` + `test-autodash-ui.mjs` |
| AD-51 | The card lets the user switch audience and drop tiles before Accept; the card re-gates live. | Dropping 3 tiles from a 7-tile page warns R12 lower bound | same |

### 6.7 New chart forms and live data

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-60 | **Waterfall / bridge** (finish date: baseline finish → each delay cause → forecast finish; cost: budget → changes → EAC; float bridge). Uses the existing `waterfall` form key with real drawing and a bridge query. | Finish bridge sums to the forecast finish on the demo | `test-dash-forms.mjs` form + UI look test |
| AD-61 | **Stage bar** for permits, RFIs, submittals, NCRs (count and age by stage), horizontal, not a funnel shape. | Stage totals equal the register count | same |
| AD-62 | **Status strip cell**: a percent-stacked bar (not started / in progress / done) inside a table row per WBS or package. | Row shares sum to 100 % | same |
| AD-63 | **Milestone trend analysis (MTA)**: forecast date of each milestone plotted against report date; a 45° line marks done. | Needs ≥ 2 saved versions; else says why (R11) | same |
| AD-70 | The 6 sample-only forms draw from the open project: **scatter** (finish vs cost per scenario or risk iteration), **time-location** (activity location code × time), **network** (activity logic, critical path), **Gantt strip** (activities of the filter), **durations** (distribution of activity durations), **C42** scenario comparison (F60 versions). | On Riverside each shows project numbers, not fixture numbers; with no data each says why | `test-dash-forms.mjs`: values ≠ `FIXTURE` and = query result |

### 6.8 Recreate from image, video or link

| ID | Requirement | Acceptance | Test |
|---|---|---|---|
| AD-80 | Input: drop an image (PNG / JPG), a video (key frames picked by scene change, max 6, each treated as an image) or a link. A public link is fetched as HTML / JSON first; a login-protected link asks for a screenshot instead. | Each input type reaches the spec step | `test-autodash-recreate.mjs` with fixed inputs |
| AD-81 | The vision step returns a **widget spec only**: layout slot, chart form, series roles, title text, guessed filters, style tokens (density, palette family, radius). Each binding (form, source, measure, period) has a confidence 0-1; below 0.6 Skedy asks. **No number from the image is ever used**: the query layer fills every tile from the open project. | A spec with a numeric value field is rejected by `normalizeDashArgs` | same + `test-agent.mjs` |
| AD-82 | The spec is mapped to our catalogue (nearest form allowed by R3; a gauge becomes a bullet with a note) and gated before it is shown. | A recreated pie of 6 parts arrives as a ranked bar, with the reason | same |
| AD-83 | A **match score** is shown: structure (slots, forms, titles, order; weight 0.7) and look (pixel similarity of a grey-scale render at the same size; weight 0.3), each part listed. | Our own 12 reference boards score ≥ 0.85 | same, fixed set in `app/scripts/fixtures/recreate/` (synthetic only) |
| AD-84 | Images and frames go to the model only as the owner allowed (2026-11-04: owner-given screenshots and videos may be sent); the user sees "sent to <provider>" before sending; nothing is kept after the session unless saved as a template. | Consent line shown; no file kept | `test-autodash-ui.mjs` |

## 7. Scope

- **MVP (steps 2-4, 7):** AD-01..03, AD-10..12, AD-50..51, AD-60..63, AD-70.
- **Later (steps 5, 6, 8):** AD-20..21, AD-30..32, AD-40..41, AD-80..84.
- **Out of scope:** reading numbers from images; live dashboards of other tools (Power BI service, Tableau Server); `.pbix` import; templates for non-schedule domains (sales, HR) from the Drive library; a true funnel shape.

## 8. Milestones

Follow the roadmap steps 2-8 (live data, new forms, grammar + gate, generative layer, stress run, auto dashboard, recreate). Every step lands with its tests, a What's new line and the handoff update.

## 9. Open questions (decided overnight by lead, owner to confirm)

- [ ] Project kinds: building, infrastructure, plant / industrial, shutdown / turnaround, portfolio. Proposed as listed.
- [ ] Audiences: planner, PM, client, executive (task list), instead of the research set (executive, planner, site, cost). Proposed: task list; site and cost views become supporting questions.
- [ ] Templates as generated data at build time (a JSON in the bundle) or generated at runtime from the tables? Proposed: runtime, deterministic, cached.
- [ ] Vision provider for recreate: the active Models tab provider, or a fixed one? Proposed: active provider; refuse when it has no vision.
- [ ] Match-score weights 0.7 / 0.3. Proposed as listed, tuned on the fixed set.
- [ ] Stress report location `.local/autodash/`. Proposed as listed.

## 10. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Gate too strict: few templates pass on thin data | medium | empty gallery | tier fallbacks; the gate names the missing data |
| Text-fit check differs between Node and browser | medium | false passes | measure with the same font metrics table in both; UI test confirms |
| Model drafts slip past rules | low | slop on screen | drafts are tool calls through `normalizeDashArgs` + gate; no direct edit |
| Client file names leak in the stress report | low | policy breach | local git-ignored path; hashes in console; commit-msg hook |
| Recreate over-promises numbers | medium | wrong board trusted | numbers never taken; binding confidence shown; asks below 0.6 |

---
*Status: DRAFT, requirements only. Implementation plan in the roadmap.*
