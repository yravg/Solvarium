# Roadmap: Community plugins and agent doors (CPA)

PRD: [docs/plans/community-plugins-agent.prd.md](../plans/community-plugins-agent.prd.md). Live state: [docs/handoff/cpa.md](../handoff/cpa.md).
Canvas (milestone 0): https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3, source `docs/design/cpa-canvas/build.mjs`.
This file changes only when scope changes.

## Goal

Five community plugins on the Store, one agent loop (discover, install, propose, Accept, report, ask for help, improve, publish),
and four doors on one schema (in-app agent, MCP, the `solv` CLI, WebMCP) that give the same answer for the same input.

## Gap list (2026-11-03, from the repo)

| Area | Today | Gap |
|---|---|---|
| Plugin 1 Fragnet and EOT | `draftFragnet`, `fragnetAnswer` in `app/src/agent/analysisLive.js` (chat only); TIA store in `analysis/forensics` | no core shared by the doors, no EOT notice draft, no window, no pack |
| Plugin 4 Field progress | `progressFromAttachment` (`agent/progressAttach.js`), `parseProgress`, `progressAnswer`, `statusUpdate` (chat only) | no core for the doors, no window, no pack |
| Plugins 2, 3, 5 | engine rule host, offshore calendars pack, forensics monthly | nothing built for them |
| Help tool | none | answers from plugin help pages with sources; Community post draft when unanswered |
| MCP / CLI | `server/bridge` (tools, stdio, HTTP, exit codes 0-7) | no `solv.cpa.*` tools, no REPL, no SKILL.md, no registry file, no installer |
| WebMCP | none (`modelContext` not in the tree) | tab registers the same tools, behind a switch, default off |
| Pack windows | `sol.changes.propose` takes six edit fields | no structural (insert activity) or progress edit field: a PLG-002 schema change |

## Steps (each with observable acceptance)

| # | Step | Acceptance |
|---|---|---|
| 0 | Canvas CP01-CP09, owner approval | owner approves the canvas (the manager cannot approve without a mandate) |
| 1 | Cores `app/src/cpa/fragnet.js`, `progress.js`, `help.js`, `registry.js` | `test:cpa`: late permit 10 wd before A4 on the construction demo gives 21/11/2024 -> 05/12/2024 (+10 wd), tie-ins A3 -> F1 -> A4; field sheet gives 2 matched, ZZ9 refused; deterministic twice; project unchanged |
| 2 | Bridge tools `solv.cpa.fragnet / progress / help / registry` | CLI and MCP `tools/call` hash equal to the core; `bridge.manifest.json` and `bridgeVersion` bumped |
| 3 | CLI parity: `solv repl` (bare `solv` in a TTY), `server/bridge/SKILL.md`, `server/bridge/registry.json` | scripted REPL lists the CPA tools; staleness test fails on an old registry or a SKILL.md missing a tool |
| 4 | WebMCP `app/src/plugins/webmcp.js` | off by default; on + no browser support registers nothing; on + `navigator` or `document.modelContext` registers CPA tools + `sol_*` MCP tools, no write tool; same hash as the other doors |
| 5 | Help tool on the in-app agent | chat question about a CPA plugin answers with sources, never an edit |
| 6 | Pack windows (needs PLG-002 schema rows, owner) | `.solx` packs `cpa.fragnet`, `cpa.progress` on the Store; install then uninstall byte-identical |
| 7 | Milestone 4: plugins 2 and 3 | per PRD 5 acceptance |
| 8 | Milestone 5: plugin 5, all five on the public store | per PRD 5 acceptance |

Order: 0, then 1-4 (MVP doors, no UI change), 5, 6 after the schema decision, then 7, 8.
New suite `test:cpa` goes into the fast gate (`app/scripts/ci-suites.mjs`) and `.github/workflows/test.yml` in the same commit.

## Open questions (owner)

Recommended defaults from the delivery manager (2026-11-03), not yet confirmed by the owner:
- Q1 the five plugins as listed: yes.
- Q2 EOT notice: one neutral template, "draft for review" on every export.
- Q3 rate library: community-contributed with a licence field, no copied norm books.
- Q4 WebMCP: switch default off; detect `navigator.modelContext` and `document.modelContext`.
- Q5 installer host: deferred; document `node server/bridge/solv.mjs` from the repo.
- Q6 Hub card code for the commit footer: owner to pick (no made-up code).
- Q7 pack windows: deferred until the owner decides the PLG-002 schema row for structural / progress edits.
