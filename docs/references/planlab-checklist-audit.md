# PlanLab buyer-checklist audit of Solvarium (formerly SchedMate) (2026-10-05)

Checklist: PlanLab, "How to evaluate AI project scheduling software" (10 criteria, 1-5). The page returned 403 to the fetch tool, so the ten criteria are taken from the owner's list in `docs/plans/decisions-2026-10-05-review.md` (rule 3), not re-read from the page. Scores are my judgement; every score is backed by a file / test / run listed under it. "Run" = executed in this worktree on 2026-10-05 (origin/main 8ff4d540 + F51 commit).

Scale used: 5 = a buyer can verify the claim without caveat; 4 = built and tested, one named gap; 3 = built in part or proven only on synthetic / own data; 2 = mostly missing; 1 = absent.

| # | Criterion | Score |
|---|---|---|
| 1 | Executes, not only describes | **4** |
| 2 | Complex, real schedules | **3** |
| 3 | P6 / OPC / MSP round trip, no loss | **3** |
| 4 | Security and compliance | **3** |
| 5 | Customisation and extensibility | **4** |
| 6 | Grounding with visible sources | **4** |
| 7 | Auditability and rationale | **4** |
| 8 | Collaboration and read-only client | **3** |
| 9 | Scalability and portfolio | **3** |
| 10 | Implementation and support | **2** |
| | Mean | **3.3** |

## 1. Executes, not only describes: 4
- Chat edits become proposals with before / after, impact, Accept / Reject, one Undo step (`state/agentChat.js` `agentDecide`; `snapUndo` at :372-373). Generative what-ifs become scenarios with a comparison table (`agent/generative.js`, `workspace/logic/chatWire.js`). Optimise from chat (OPT-010).
- Auto-apply (AGT-003, owner decision): same Accept path, tagged `auto`, guards at > 50 activities / viewer / invalid (`agent/autoApply.js`). Run: `test:agent-apply` all passed.
- NEW this track, F51: "make the concrete crew 5 laborers" resolves a named crew to a `crews.setCrew` proposal with a change list (`agent/agent.js` `parseCrewEdit`, `crewProposal`, `applyStructural` type `crew`). EN + ID, started activities keep the old members, over-capacity is refused with a message. Run: `test:agent-crew` all passed; auto mode applies it through the same path.
- Accuracy: core eval 37/37 (100 %), broad 71/71, fp 0, 30 generative pending (`autoresearch/loop.mjs --baseline`, unchanged by F51). `test:agent`, `test:generative` 155/155, `test:autoresearch` 64/64 pass.
- Gaps: ENG-004 routines run from a button only, no host fires email / schedule-update / cadence triggers; the 30 generative eval cases are `pending` (they are scored through chatWire, not the rule parser); chat cannot yet edit every F-window object (skill pools, teams, periods).

## 2. Complex, real schedules: 3
- Engine: j30 / j60 / j120 benchmark spread, 37 instances, every makespan equal to the stored best, 0.00 % change (run: `node scripts/bench-optim.mjs`, 10 s; j30 46.8 %, j60 41.0 %, j120 27.5 % over the CP lower bound; the three challenge XERs SKIPPED, files not on this machine). Gate: `bench.yml`, > 1 % worse fails (OPT-021).
- Imported real files: `test:parity` run: 52 files, 41 pass, 8 rejected on a precondition, 3 fail (`scripts/test-analysis-parity.mjs`). ENG-013 open: 36 in-progress late-date mismatches plus 165 in fixtures 17-19 (STATE.md "Open").
- Spider minute CPM, RSC, floats, drag (suites in CLAUDE.md); P6 calendars, constraints, SS/FF/SF with lags, LOE / ALAP in `engine.js` and `analysis/parity/`.
- Gaps to 5: in-progress parity (ENG-013), OPT-020 head-to-head numbers against P6 / Spider / MSP on the three challenge XERs (rule 2 of the review), F57 per-day availability and F18 priority model behind a gated option, variable-load resizing is preview only.

## 3. P6 / OPC / MSP round trip, no loss: 3
- XER export keeps unknown source tables and re-points keys (`io/xer.js` `writeBackXER` :520, `roundTrip` :785). Runs: `test:pl2-schedule` 153 checks (CPM dates, logic, resources identical after import-export-import on j12051_2 and the demo), `test:pl3-io` 62 checks (codes, UDFs), `test:pl4-io` 31 checks (export is well-formed: keys, enums, dates). CI gate NFR-013.
- P6 XML (`io/p6xml.js`, `p6xmlWrite.js`) and MS Project XML (`io/mspxml.js` `isMSPXML` :15) imported; Spider JSON / sprj carried (`io/spider.js`).
- Gaps to 5: nobody has loaded an exported XER into P6 (cannot be checked in the repo, owner's hands: IMP-003); `.mpp` binary not read (IMP-004); no MSP export written; OPC connector is a synthetic stub (IMP-005, needs tenant + OAuth); P6 risk scoring levels are not in the file (IMP-001); IMP-001 "read every field like Spider Project" is the owner's must-have and is partial.

## 4. Security and compliance: 3
- Built: OIDC SSO with PKCE, JWKS, nonce, domain allow-list (`server/sso.mjs` `verifyIdToken` :19; Entra not tried live); tenant isolation incl. subdomain host (`test:server-tenants` passed); append-only audit (`server/audit.mjs`, `test:server-audit` passed); roles (`test:roles` passed); agent sandbox under `node --permission` with empty env and wall-clock kill (`server/sandbox.mjs`, `test:sandbox` passed); prompt-injection defence on inbound mail (`server/inboundAlert.mjs`, SEC-008); tier gate on every agent tool (`agent/tiers.js` `toolGate` :22); keys server-side; magic-link sign-in with hashed tokens.
- Gaps to 5 (PRD section 4): SEC-001 at-rest AES-256 not confirmed, TLS only at Caddy; SEC-004 no-retention LLM terms are the operator's choice; SEC-005 data residency missing; SEC-006 no point-in-time recovery; SEC-007 network block is in JS, kernel-level needs the container; SEC-009 ISO 27001 / Cyber Essentials Plus / SOC 2 not started; pen test none. Most of these are certificates and operations, not code.

## 5. Customisation and extensibility: 4
- Skills sandbox with typed `SCHEDULE_API` (AGT-001), script library and re-runnable workflows (`server/scripts.mjs`, ADM-011), per-tenant custom DCMA checks (`analysis/quality/customChecks.js`), wiki pages as agent instructions (KB-001), routines, optimiser levers per schedule (`ext.OPT.levers`, OPT-005), pluggable model providers (`agent/models.js`), public read-only REST + personal API tokens (`server/publicApi.mjs`, INT-003), 72 query templates, 13 presets.
- Gaps to 5: OPT-004 objective builder (weighted terms, milestone curves) missing; REST API is read-only (no write / change-set POST); no connector set beyond Excel / CSV (INT-001); UI-004 tab set per tenant.

## 6. Grounding with visible sources: 4
- Every answer carries a source chip with module, version, data date and parity (`agent/sources.js` `sourceReply` :119); activity ids are chips that open the Gantt; KB answers cite document, revision and line, and ask when sources conflict (`agent/kbChat.js` `kbReply`, KB-005); model path gets a grounding block of CPM / catalog / mentions (`agent/models.js` `buildGrounding`) and every model answer is validated by `agent.js` before it can become a proposal. Spider projects: same numbers as the Gantt (`test:agent-spider`).
- Gaps to 5: KB-002 ingest is "Label: value" lines only, no PDF / SharePoint / mail (GEN-001); the free-text part of a model's prose reply is not numerically cross-checked against the engine; `test:agent-spider` has 2 grounding-hash failures on main (STATE.md).

## 7. Auditability and rationale: 4
- Every Accept / Undo / import is an audit row with user, time, source and tag (`auto` for auto-apply), diff of changes (`diffProjects`, `agentChat.js` audit append), updates feed, lessons record request + summary + impact per accepted proposal, versions / tags / baseline compare, forensic TIA with fragnets, logbook F31, optimiser runs tagged by run id (OPT-008), research-loop ledger (AGT-020). Proposal text states what and why in one line and the before / after numbers.
- Gaps to 5: no per-change free-text rationale field the planner must or can fill; audit export is a download, not a signed / hash-chained log; no "why did the agent not do X" explanation for refused (clarify) requests beyond the clarify text.

## 8. Collaboration and read-only client: 3
- Presence, heartbeat, three-way `mergeEdits` with listed conflicts (`server/collab.mjs`, `test:server-collab` passed), comments + @mentions, access requests, roles viewer / planner / approver / admin with WBS-package and field-group grants (`workspace/logic/access.js`), shareable view links and a self-contained read-only Publish page / offline ZIP with notes and progress proposals sent back as files (`workspace/logic/publish.js`, F65). Trial expiry turns a user read-only (`test:trial`).
- Gaps to 5: sign-in-free viewer (F37b) deferred by owner; COL-002 server-side approver role needs a migration; real-time is heartbeat + merge on save, not live cursors; published pages are static snapshots (no live client link with comment threads on a tokenised URL).

## 9. Scalability and portfolio: 3
- Run: `test:pl2-schedule` 153 checks: CPM 10,000 activities 131 ms, QSRA 1,000 x 400 in 0.15 s; 400-activity reschedule < 1 s; 10,000 activities open in 1.3 s in the browser (NFR-001); row-windowed grid to 1,000,000; `solveCPM` no longer overflows above ~120,000. Level / Optimise / Monte Carlo / Drag leave the page from 2,000 (`workspace/logic/offPage.js`, `test:pl6-worker` 94 per STATE.md; not re-run). Programme / portfolio F75: members read-only, PBS, cross-project links, priorities, shared-resource levelling (`workspace/logic/portfolio.js`).
- Gaps to 5: NFR-003 remainder (Spider RSC levelling, domain Optimize and variant analyses still on the page); IMP-007 editing and main-view CPM in a worker at 1M not built; no measured multi-user load test; portfolio is a client-side read of member projects, no server-side roll-up across thousands of projects; WS-002 / WS-003 workspace home and project page columns partial.

## 10. Implementation and support: 2
- Present: Docker deploy kit + Caddy basic auth + GitHub deploy workflow (`deploy/`, `docs/ops/DEPLOY.md` 340 lines, `test:deploy` 393 checks), restore guide (`docs/ops/restore.md`), single-file offline build, 14-day trial and sign-up (T-15-02/03), blank import templates, onboarding tour, `docs/` and in-app wiki, recorded QA run of 38 UI suites (`docs/qa/2026-10-05-qa-run.md`).
- Gaps to 5: NFR-006 no SLA, no uptime monitoring; ADM-012 no region choice; no support process, status page, named onboarding plan or migration playbook from P6; no customer-facing user manual separate from engineering docs; billing live providers unverified (Xendit / Paddle); mail sender not real (`server/mail.mjs`).

## Gap list to reach 5 / 5

| ID | Criterion | Gap | Kind | Size |
|---|---|---|---|---|
| G1.1 | 1 | Trigger host that fires routines on email in / schedule update / cadence (ENG-004) | outside service / ops | M |
| G1.2 | 1 | Score the 30 generative eval cases through the real chat path, not "pending" | code | S |
| G1.3 | 1 | Chat edits for skill pools, teams, periods (F51 / F57), same Accept path as the new crew edit | code | M |
| G2.1 | 2 | Close ENG-013 in-progress parity (36 + 165 mismatches), then enable `scoreActive` | engine, gated | L |
| G2.2 | 2 | OPT-020 head-to-head table AIRL vs P6 / Spider / MSP from stored results in the owner's files | code + owner files | M |
| G2.3 | 2 | F57 per-day availability and F18 priority model, option-gated, PSPLIB clash check first | engine, gated | L |
| G3.1 | 3 | Owner loads an exported XER in P6 and reports (IMP-003) | owner | S |
| G3.2 | 3 | Read every P6 field like Spider (IMP-001 must-have), risk scoring matrix | code | M |
| G3.3 | 3 | `.mpp` reader (IMP-004, new dependency) and MSP XML export | code + dependency | L |
| G3.4 | 3 | Real OPC connector (IMP-005) | outside service | L |
| G4.1 | 4 | Confirm / enable at-rest AES-256 on the VPS volume and DB (SEC-001) | ops | S |
| G4.2 | 4 | Point-in-time recovery (SEC-006), residency choice (SEC-005, ADM-012) | ops | L |
| G4.3 | 4 | Kernel-level sandbox egress block in the container (SEC-007) | ops | M |
| G4.4 | 4 | ISO 27001 / Cyber Essentials Plus / SOC 2 readiness, pen test (SEC-009) | owner / certificate | L |
| G4.5 | 4 | Written no-retention LLM terms per provider (SEC-004) | owner | S |
| G5.1 | 5 | Objective builder (OPT-004) | code, needs F18 decision | L |
| G5.2 | 5 | Write endpoints on the public API with change-set review; connector set (INT-001) | code + services | L |
| G6.1 | 6 | PDF reader for the knowledge base (GEN-001, new dependency) and SharePoint / mail ingest | code + services | L |
| G6.2 | 6 | Cross-check numbers in a model's prose reply against the engine; fix the 2 `test:agent-spider` hash checks | code | M |
| G7.1 | 7 | Optional rationale field per accepted change, shown in audit and report | code | S |
| G7.2 | 7 | Hash-chained, exportable audit log | code | M |
| G8.1 | 8 | Sign-in-free tokenised read-only client link with comment thread (F37b, owner said Later) | code | M |
| G8.2 | 8 | Server approver role (COL-002 migration) | code | S |
| G9.1 | 9 | Finish NFR-003 (Spider RSC, domain Optimize, variants off the page) and IMP-007 editing at 1M | code | L |
| G9.2 | 9 | Multi-user load test and server-side portfolio roll-up | code + ops | L |
| G10.1 | 10 | SLA, uptime monitor, status page (NFR-006) | ops / owner | M |
| G10.2 | 10 | Onboarding and P6 migration playbook, user manual, support route | owner / docs | M |
| G10.3 | 10 | Real mail sender, live billing check | outside service | S |

## What was run for this audit
`test:agent-crew` (new), `test:agent` (all passed), `test:agent-apply`, `test:agent-sessions`, `test:generative` 155/155, `test:autoresearch` 64/64, `autoresearch/loop.mjs --baseline` (37/37, 71/71, fp 0), `test:pl2-schedule` 153, `test:pl3-io` 62, `test:pl4-io` 31, `test:sandbox`, `test:server-collab`, `test:server-tenants`, `test:server-audit`, `test:roles`, `test:analysis-parity` (41/52), `bench-optim` (0.00 % vs stored). Not re-run (taken from STATE.md / PRD rows, so treat as claimed, not measured here): `test:pl6-worker`, `test:deploy`, `test:trial`, `test:team`, the QA video run.
