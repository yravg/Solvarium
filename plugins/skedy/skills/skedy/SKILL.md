---
name: skedy
description: Core facts for Skedy planning work in the Solvarium repo - where the engine, agent, industry packs and parsers live, the skedy.mjs commands, and the QA gate. Use at the start of any schedule build, review, update or delay task, and when unsure which Skedy leaf applies. For managed multi-step work use /skedy-mode.
---

# Skedy

Skedy is the schedule agent in Solvarium (Vite + React app in `app/`, plain JS). This plugin makes a session work like a principal planning engineer on it.

## Where things live (from the repo root)

| Need | Path |
|---|---|
| CPM engine (trusted math) | `app/src/engine/engine.js` `solveCPM` |
| Industry packs (single source) | `app/src/agent/industry/` (`index.js`, `contracts.js`, `standards.js`) |
| Principal-planner checks | `app/src/agent/plannerChecks.js` `plannerReview` |
| Scenario runner (offshore) | `app/src/agent/workflow/scenarioRun.js` `runScenario` |
| Period update | `app/src/agent/update/periodUpdate.js` `runUpdate`, `updateCycle` |
| DCMA 14 | `app/src/agent/dcma.js` `runHealth`, `dcmaSummary` |
| P6 and Spider import | `app/src/io/xer.js` `xerToProject`, `app/src/io/spider.js` `spiderToProject` |
| Agent rules | `app/src/agent/CLAUDE.md` |
| Roadmap and handoff | `docs/roadmap/skedy-principal-planner.md`, `docs/handoff/skedy-principal-planner.md` |

## Commands (run from `app/`)

Plain text by default, `--json` for JSON. A path that does not exist gives one clear line. Nothing writes into the repo; `--out` writes only under `app/.probe/`.

- `node scripts/skedy.mjs packs` - table of industry packs: id, label, calendar, cadence, contracts.
- `node scripts/skedy.mjs pack <id>` - one pack in full.
- `node scripts/skedy.mjs contract <id>` - one contract family.
- `node scripts/skedy.mjs standard <id>` - one standard.
- `node scripts/skedy.mjs review <file.xer|spider.json|sprj.json> [--industry <id>]` - DCMA summary plus the pack's planner checks.
- `node scripts/skedy.mjs update <baseline> <v2> [<v3> ...]` - update cycle table and narrative.
- `node scripts/skedy.mjs scenario [<id>]` - offshore scenario stage table.
- `node scripts/build-skedy-plugin.mjs [--check] [--zip <path>]` - render or check the generated industry references.

Tests: `node scripts/test-skedy-plugin.mjs`, `node scripts/test-industry-packs.mjs`, `node scripts/check-dead.mjs`.

## Rules from the agent code that matter here

- The model never edits directly. Args pass `normalizeArgs`, then `agent.resolveEditIntent`; the planner accepts.
- `engine.js` is trusted math and deterministic; change it only with a failing test.
- Durations and lags are integer working days on the engine's day grid; day 0 is the project start.
- Client schedules stay local (`library.local.json`, `fixtures.local.json`, gitignored). Client codes and names never enter a tracked file or a commit.
- The npm shim can be broken on Windows; run `node scripts/<file>.mjs` from `app/`.

## QA gate

Before anything leaves the session:
1. Every date, float and critical path comes from a command run in this session.
2. `skedy.mjs review` shows no unexplained DCMA fail and no planner-check miss, or each one is listed with its reason.
3. Every finish movement has a path and a cause.
4. Contract statements name the family and quote the clause or the default.
5. No client data, code or name in any file or message; no secret.
6. The generated references are current: `node scripts/build-skedy-plugin.mjs --check`.
