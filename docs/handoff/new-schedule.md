# New schedule wizard: handoff

Roadmap: `docs/roadmap/new-schedule.md`. PRD: `docs/requirements/new-schedule.prd.md`. Branch `ns/new-schedule`, worktree `E:\devSchedule\wt-new-schedule` (from main 9bbba1908).

| Step | State | Evidence |
|---|---|---|
| NS-01 audit, PRD, roadmap, handoff | done | this commit |
| NS-02 research | done | cc82c2cba, docs/research/new-schedule-research.md (11 questions, header map, 18 merge cases) |
| NS-03 canvas | done | https://claude.ai/artifact/5NMQ2BkUSazoooyArnnz5q (14 boards NS01-NS14, motion table per board, Replay), docs/design/new-schedule-canvas/ (build.mjs, README with link row), OS ring "New Schedule Canvas"; slop scan 100, min contrast 5.13:1. Not viewed: every board at every width; live animation timing not frame-checked; dark uses proposed tokens |
| NS-04 pure core | in progress | merge.js 0b1ea0534, questions.js efc71373b (test:new-schedule-core). Open: build.js (answers -> project via scheduleBuilder.checkSpec/templateLib), file adapter (rows -> partial answers; predecessor/resource/qty/cost columns), PDF fill via io/pdfText.js, duplicate file ids suffix -2 (research E4; merge.js now skips + warns) |
| NS-05 templates | open | |
| NS-06 shell | open | |
| NS-07 screens | open | |
| NS-08 chain | open | |
| NS-09 agent door | open | |
| NS-10 samples, docs | open | |
| NS-11 gate | open | |
| NS-12 merge + push | open | |

Open questions for the owner: PRD section 8 (Q1-Q3, defaults taken).
Known failures: none (no code yet).
Next step: NS-02 research and NS-03 canvas in parallel; NS-04 failing test first.
Answer given to owner (2026-11-08): parts exist (blank start, catalogue + 2 parametric templates, AI builder with six questions, Import wizard F16, Home Dropzone); the joined flow does not.
Note: the dispatch brief was cut off after "Foll" (owner request line); scope taken from the visible text.

Owner decisions: 2026-11-08 scope PDF in v1 (text only via io/pdfText.js, shows source of each read value). Dropped file goes into the wizard (PRD D11).
Workers running (2026-11-08): ns-canvas (NS-03). Next: after canvas, screen workers (NS-07) in wt-ns-* worktrees.
