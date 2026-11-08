# New schedule wizard: handoff

Roadmap: `docs/roadmap/new-schedule.md`. PRD: `docs/requirements/new-schedule.prd.md`. Branch `ns/new-schedule`, worktree `E:\devSchedule\wt-new-schedule` (from main 9bbba1908).

| Step | State | Evidence |
|---|---|---|
| NS-01 audit, PRD, roadmap, handoff | done | this commit |
| NS-02 research | done | cc82c2cba, docs/research/new-schedule-research.md (11 questions, header map, 18 merge cases) |
| NS-03 canvas | done | https://claude.ai/artifact/5NMQ2BkUSazoooyArnnz5q (14 boards NS01-NS14, motion table per board, Replay), docs/design/new-schedule-canvas/ (build.mjs, README with link row), OS ring "New Schedule Canvas"; slop scan 100, min contrast 5.13:1. Not viewed: every board at every width; live animation timing not frame-checked; dark uses proposed tokens |
| NS-04 pure core | in progress | merge.js 0b1ea0534, questions.js efc71373b (test:new-schedule-core). Open: build.js (answers -> project via scheduleBuilder.checkSpec/templateLib), file adapter (rows -> partial answers; predecessor/resource/qty/cost columns), PDF fill via io/pdfText.js, duplicate file ids suffix -2 (research E4; merge.js now skips + warns) |
| NS-05 templates | partial | packs carry no materials/rates; Q9 empty by default (known gap) |
| NS-06 shell | done | F190 window (workspace/features/F190.js, windows/F190Window.jsx, windows/newschedule/*), entries: Home start card, Projects Start row, File menu, Home import check "Use as base"; test:new-schedule-ui (local) |
| NS-07 screens | done | 11 question forms (Screens.jsx), summary, drop-in with mapping preview, thinking, merge review, result with bars and DCMA card (Panels.jsx); accept through app.builderOpen; i18n en + id; viewed at 1440 / 1024 / 390 |
| NS-08 chain | done | build / adapter / pdf wired through windows/newschedule/seam.js; test:new-schedule-ui drops XER, P6 XML, MSP XML, text PDF (badge + cite + merge counts), bad PDF and loop file (A5: reader text, answers kept, nothing written), Accept = version 1 and one Undo; commits 4f2e3c074, a82f58eee |
| NS-09 agent door | done | analysis/newschedule/intent.js (newScheduleIntent, prefillWizard) + a rules branch in state/agentChat.js before the builder branch; test:new-schedule-core (test-new-schedule-intent.mjs) + chat check in test:new-schedule-ui |
| NS-10 samples, docs | done | app/public/uploads/new-schedule-sample.csv, CHANGELOG, registry F190 |
| NS-11 gate | done | full gate: remaining reds equal main (ws-c10, help, acumen-risk-golden, analysis-reports, analysis-i18n); alerts-server, transport-client flaky under load, green alone |
| NS-12 merge + push | in progress | merged to main by lead session |

Open questions for the owner: PRD section 8 (Q1-Q3, defaults taken).
Known failures: none from this feature. What's new entry: send text above to the owner of whatsNew.js.
Next step: NS-02 research and NS-03 canvas in parallel; NS-04 failing test first.
Answer given to owner (2026-11-08): parts exist (blank start, catalogue + 2 parametric templates, AI builder with six questions, Import wizard F16, Home Dropzone); the joined flow does not.
Note: the dispatch brief was cut off after "Foll" (owner request line); scope taken from the visible text.

Owner decisions: 2026-11-08 scope PDF in v1 (text only via io/pdfText.js, shows source of each read value). Dropped file goes into the wizard (PRD D11).
Workers running (2026-11-08): ns-canvas (NS-03). Next: after canvas, screen workers (NS-07) in wt-ns-* worktrees.

## NS-06/07 notes (ns-ui, 2026-11-08)
- What's new entry text (whatsNew.js belongs to another session, not edited): "New schedule: answer a short set of standard questions or drop an Excel, CSV, P6, Spider or PDF file; it asks only what is missing, shows what merges, builds a checked schedule with a DCMA card and opens it as a new project, version 1." Indonesian: "Jadwal baru: jawab pertanyaan standar atau letakkan berkas Excel, CSV, P6, Spider atau PDF; hanya yang kurang ditanyakan, perubahan ditampilkan, jadwal dibangun dengan kartu DCMA dan dibuka sebagai proyek baru, versi 1."
- Registry row F190 pending: docs/registry/features.json is claimed by claude-dashboard (stale), not taken over. Lead or owner adds the row.
- CHANGELOG entry pending: CHANGELOG.md is claimed by solvarium-ff (stale). Lead adds it.
- Home now shows seven starts (New schedule after New project); test-home-starts and test-home-tab-ui updated.
- openBuilt (agent/scheduleBuilder.js) takes res.code and skips ai_built when the wizard passes its own project code.
## Follow-up (ns-ui, 2026-11-08)
- Fixed on the way: a schedule file keyed activity requirements by resource id (build made a second resource sized to the first row and failed over_cap); the PDF reader returns { text }, the seam passed the object; floating window lost its footer (min-height 520); seventh Home start card now spans the row.
- Agent door: "new schedule for a 12 km pipeline starting 5 Jan 2027" (also "jadwal baru untuk ...") opens F190 with the pack, start date and km filled (source You, cite quotes the sentence). Name and code are still asked. No model, no edit: answers are validated by questions.js. Only "new schedule for/of/from/with" and a bare "new schedule" route here; "create a schedule for X" stays on the Schedule Builder. shortcut: km is stored in the scope answer and shown, the template is not resized by it yet.
- Checked in screenshots: Indonesian (title bar "New schedule F190" is the feature name, English like the other windows), floating 1440 / 1024 / 390, reduced motion. The app has no dark theme or theme switch (F56 is IDE themes only), so dark was not checked. The 390 px overflow is the host (page is 1024 wide with no wizard open), not the wizard.
- test-home-tab-ui: 157/158; "Copy details" fails on the clipboard read in headless and fails the same on the 33033 tree. The Stop click is fixed in the test (onboarding toast).
- Known host issues, not fixed here: the Skedy floating button covers the bottom right of a docked pane (footer padded to clear it); at 390 px the docked pane is wider than the viewport.
