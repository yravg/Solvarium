# 2026-11-15, Teams sprint S0

Sprint S0 of the Teams tab (docs/teams/PRD.md v0.2, cards C01-C03). No channel, message or hosting-page behaviour.

- ADR 0010 amends ADR 0009: group `teams`, tab `teamchat`, after Community, go key G S, Alt+Shift+0 for Learn at position 10. Width stays 80 px a group because Community measures about 80 px in Inter 12.5 px with the compact padding; a 72 px slot does not hold it. All ten groups show from 1,360 px. At 1,280 px Learn is under More. At 1,100 px six groups still show.
- ADR 0011 records hosting modes A (Solvarium server, the first release), B (customer's server, later) and C (Microsoft Teams, later).
- `TeamChatWindow` is an empty page, lazy-loaded from the Teams group. It is not the billing plan, the crew view, F74 or Settings > Team, and it is not `server/chat/`.
- Migration `044-teamchat.sql` (the number after `043-chat-sandbox.sql`; the roadmap's assumption of 044 matched the repo). One file for SQLite and PostgreSQL. Tables `tc_*` from PRD §9, including `client_msg_id` unique on (channel, user, client id), `tc_guests`, `tc_push_subscriptions`, `tc_hosting` and `tc_bridge_map`.
- Plan copies for later sprints: docs/teams/PRD.md, REF-ROADMAP.md, HANDOFF.md, INVENTORY.md, PARITY-CHECKLIST.md.

Verified on SQLite: `test:nav-ia`, `test:ws-w2`, `test:mode-tab`, `test:nav-mode`, `test:ws-w1`, `test:ids`, `test:whatsnew`, `test:server-db`. A headless Chrome pass on the dev server at 1,360 px showed all ten groups with no More menu, Community rendered at 80 px, and Teams opened the empty page. G then S opened `#tab=teamchat`. Alt+Shift+0 opened How it works. At 1,280 px Learn was under More. At 1,100 px six groups showed. PostgreSQL `test:server-pg` was not run (no `DATABASE_URL`). `test:ws-w2-ui` and `test:nav-ia-ui` were updated and not run as full suites. `test:shell` still fails on `ganttView.js` at 803 lines, and `test:jsx-literals` still fails on Gantt and U09 strings; neither file is part of this change.
