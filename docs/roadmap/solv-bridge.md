# Solvarium bridge: MCP server and CLI (`solv.*`)

Handoff (live state): `docs/handoff/solv-bridge.md`. Contract with yraverageMilestone: its `docs/architecture/app-bridge.md`
(section 3, the `solv.*` mirror) and its `docs/handoff/solvarium-bridge-for-solvarium.md`. Peer session agreed the
contract on 2026-10-26 (names, error codes, manifest hash, port 55190, `YRA_MCP_CMD` / `SOLV_MCP_CMD` replay).

## Goal

Any AI client (Claude Code, Claude Desktop, Cursor, Codex) or a script drives the Solvarium engine without the browser:
read a P6 / MS Project / Excel / Spider / PSPLIB schedule, solve it (CPM, AIRL levelling, optimizer, drag, health,
Monte Carlo), build many what-if scenarios from option factors, rank them, and write the planner's Excel scenario book
(one vessel-Gantt sheet per scenario, option matrix, impact summary, key dates, changes). Same tools from a terminal
(`solv`) and over MCP (stdio and Streamable HTTP with API keys, plans, quota, rate limit, audit).

## What exists before this work

| Surface | What | Keep |
|---|---|---|
| `app/src/plugins/mcp.js`, `server/mcp.mjs`, `app/mcpserver.mjs` (F173, PLG-051) | `sol_*` MCP tools over the open tab (relay) or a saved org version; no files, no scenarios | unchanged; the bridge runs those same methods on a staged project (`solv.project.call`) |
| `scripts/schedmate-cli.mjs` (F30) | pscript runner | unchanged |
| `io/readSchedule.js`, `io/xer.js`, `io/mspxml.js`, `io/xlsxGantt.js` | readers / writers, vessel-Gantt workbook, `scenariosToGanttWorkbook` | reused |
| `workspace/logic/scenarioOps.js` | `scenarioBook` (impact summary, scope, summary, changes), `changeSet`, `rankScenarios` | reused |
| `agent/agent.js` `resolveEditIntent`, `applyEdits` | plain-words edits | reused for scenario options |

## Steps

| # | Card | Step | Acceptance |
|---|---|---|---|
| 1 | BRG-1 | Core + registry + validator + manifest + audit (`server/bridge/core.mjs`) | `test:bridge` core block green; manifest drift test fails on a schema change without a version bump |
| 2 | BRG-2 | Project tools: import (text, base64, inbox basename, dataset), list, get, export (xer / mspdi / csv / xlsx / json), drop | XER round trip of the construction demo keeps 30 activities and the CPM finish |
| 3 | BRG-3 | Schedule tools: cpm, level, optimize (seeded), drag, health (strict DCMA 14), compare, montecarlo, project.call (sol.* methods) | j30 optimum reaches 43 through `solv.schedule.optimize`; same seed gives the same order |
| 4 | BRG-4 | Change sets: validate, preview (copy + replan, never the live project); edits structured or plain words via `resolveEditIntent` | a preview returns finish delta and the edit list; the source project is unchanged |
| 5 | BRG-5 | Scenarios: generate from factors (full factorial or listed combos, cap 64), run (CPM or AIRL), rank, book (.xlsx) | a synthetic offshore campaign with 2 factors x 3 options gives 9 scenarios, a book whose sheets read back with the same bars |
| 6 | BRG-6 | MCP stdio adapter (protocol 2025-11-25 / 2025-06-18 / 2025-03-26 / 2024-11-05), prompts, resources | stdio round trip: initialize, tools/list, tools/call; stdout only JSON-RPC |
| 7 | BRG-7 | Streamable HTTP adapter: hashed `solv_` keys, scopes, plans, monthly quota, rate limit, Origin check, 127.0.0.1 unless `SOLV_HTTP_PUBLIC=1`, body cap | 401 / 403 / 429 / 413 tests; a remote caller gets no inbox and no writes |
| 8 | BRG-8 | CLI `solv`: tool calls by `--json` or flags coerced from the schema, `--out` for files, `help <tool>`, `tools`, `mcp`, `serve`, `key` | CLI result deep-equals MCP `structuredContent` for every golden call |
| 9 | BRG-9 | Cross-app: `bridge.contract.json`, replay against yra (`YRA_MCP_CMD`), `solv.chart.items` in the yra item shape | replay passes when the peer is set, prints "skipped" when not |
| 10 | BRG-10 | CI and docs: suite in test.yml, `docs/architecture/suites.md`, install snippets | `test:ci-suites` green |
| 18 | BRG-18 | Feature + UI catalog MCP (`solv.catalog.*`) over registry features/surface for other apps and monitoring | `test:bridge-catalog` green; toolset `catalog`; resources `solv://catalog/*` |

## Rules (enforced in the core)

Read-only by default (`SOLV_BRIDGE_WRITE=1` adds write tools); a tool never takes a caller path, only ids, inline text
or an inbox basename; every input is checked against its schema; outputs live under the bridge workspace
(`.solv-bridge/`, gitignored, `SOLV_BRIDGE_DIR`); one audit line per call; no client file is copied into the repo.

## Open questions (owner)

| Question | Default if unanswered |
|---|---|
| Publish `solv` to npm / ship it in the desktop installer | Not published; `node server/bridge/solv.mjs` and the `solv` / `solv.cmd` wrappers |
| Hosted endpoint and billing (same as yra LINK-API.9/10) | Local only; plans free / pro in the key file |
| May a remote MCP caller push a project into the signed-in library | No: `solv.project.push` needs `SOLV_BRIDGE_WRITE=1` and is off for HTTP callers |
