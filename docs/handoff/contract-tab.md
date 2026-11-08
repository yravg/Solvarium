# Contract tab: handoff (live state)

Roadmap: `docs/roadmap/contract-tab.md`. PRD: `docs/requirements/contract-tab.prd.md`. Research: `docs/research/contract-tab-research.md`, `docs/research/contract-tab-existing.md`. Branch `ct/contract-tab`, worktree `E:\devSchedule\wt-contract-tab`. Lead checkpoint `.checkpoints/lead.md`.

| Step | State | Evidence |
|---|---|---|
| CT-01 research, audit, PRD, roadmap | done | committed 2026-11-08 |
| CT-02 canvas | done | https://claude.ai/artifact/DtX5tgDsSAEFih8JSYKAWh (13 boards, 20 states, private); docs/design/contract-canvas/. Not viewed: boards CT04, CT05, CT06, CT08; live artifact asset loading. Ribbon, rail icon, dark theme are approximations. |
| CT-03 pure core | done | 3437bd9b3; test:contract-core 31 cases pass (lead re-ran) |
| CT-04 data | done | bcef71062; test:contract-data 143 pass (lead re-ran); test was written first but not run failing first |
| CT-05 Exhibit C per form | done as data (scheduleReq.js exhibitCFor, 9 auto + 5 manual + 2 submissions per form); screen in CT-07 | bcef71062 |
| CT-06 tab shell | done | f2af38655; tab id contract, F189, group Plan after Data, Go key N (owner: next free, after Plan); test-ws-w2, nav-mode, ids, workspace, ws-w3, registry-check, build green (lead ran) |
| CT-07 screens | done | afb556b8b, aa1186c54, 54d57aba6; six sections; shell fits 390 px (02e5da57f); UI smokes test:contract-*-ui run locally (NOT_IN_CI) |
| CT-08 scenario links | done | devAgreement.js + devFolder.js: the 16 Development items get a labelled synthetic CT01 on the pack default form when created; projects seeded before this keep none and show the Create agreement empty state; test:contract-dev |
| CT-09 export, docs | done | LD sheet CSV (sheet.js, Milestones button), how-to in the tab, sample (Load sample), registry row F189, CHANGELOG, suites.md; What's new text sent to the Skedy lead (whatsNew.js is theirs) |
| CT-10 gate | in progress | fast gate run after merge of origin/main 515f15238 |
| CT-11 merge, deploy | open (deploy needs owner go) | |

Open questions for the owner: PRD section 8 (Q1 to Q4).
Known: most clause numbers are "verify" (research read commentary, not form text). FIDIC numbering (Skedy lead review): 1999 = 8.4 EoT, 8.6 rate of progress, 8.7 Delay Damages; 2017 = 8.4 Advance Warning, 8.5 EoT, 8.7 rate of progress, 8.8 Delay Damages. The first research draft mixed editions and is fixed. Q1-Q4 have lead defaults (PRD s8). sk-packs-a is editing `contracts.js`; send patches to the Skedy lead, read main after it lands. The marine charter weather standby correction is unconfirmed.
Open technical points: exposureByPeriod prices only the whole-works milestone (updateCycle reports project finish only); view.js swallows a malformed XLG contract; forms.js is not imported by notices.js (caller passes forms[id].notice); test:dead needs KEEP entries until the tab imports the modules (added in check-dead.mjs). contracts.js patch list sent to the Skedy lead 2026-11-08.
Next step: merge to main, push, owner go for live deploy. Gaps: 60-day look-ahead (F133 holds it); viewer read-only, dark theme, keyboard focus, Indonesian strings, canvas boards CT04/05/06/08 not viewed; EoT add untested on a project with a register; ipd library id (new on main) got a forms row.
