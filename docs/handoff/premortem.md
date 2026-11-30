# Handoff: pre-mortem safeguards (roadmap: docs/roadmap/premortem-2026-11.md)

Updated 2026-11-30. All merged to main and pushed.

| Safeguard | State | Evidence |
|---|---|---|
| C1 built-app browser smoke in CI | done | `test:built-app-smoke`, proven red then green |
| C3 bundle budget | in progress | 1,680 to 1,342 KB gzip; ratchet `BUDGET_GZIP_KB` 1,347; target 1,300 (left: ganttView, tableEngine, ShellChrome, agent.js, dcma.js, io subset) |
| A4 XER round trip WBS names | done (synthetic) | `test-xer.mjs` "A4 pre-mortem"; real P6 re-import not checked |
| D3 cross-account isolation | done | `test:server-isolation`; 6 low findings open (see CHANGELOG) |
| B1 owner queue | done | `docs/handoff/owner-queue.md` |
| B4 runbook | done, not tested by a fresh session | `docs/runbook.md` |
| D1 backup + restore test | done (tooling) | `test:ops-backup`; VPS cron install UNVERIFIED |
| E1 product names ratchet | done | `test:product-names`; "Spider mode" / "P6 mode" naming is the owner's call |
| E2 licence list | done | `test:licences`, no GPL/AGPL/unknown |
| Step 1 wedge triage + Focus mode | done, provisional | `docs/roadmap/wedge-triage.md`; Focus mode off by default |
| Steps 2, 4 (partners, billing) | blocked on owner | owner-queue items 1, 3, 7 |

Known failures: the fast gate was never run end to end on a full checkout in this wave; under load about 10 suites failed in sparse worktrees (control-kpis path, managed-accounts, skedy-plugin, engine-rs, server-rs, sprj, p6mode, spidermode, rules, design-ui).

Next step: run `node scripts/run-suites.mjs` once on a full clean checkout (or trigger test.yml) and triage the red list.
