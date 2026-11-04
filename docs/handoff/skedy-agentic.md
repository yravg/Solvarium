# Handoff: Skedy agentic

Roadmap: [../roadmap/skedy-agentic.md](../roadmap/skedy-agentic.md). Related: [learning-models](learning-models.md), [ai-capabilities](ai-capabilities.md), [intelligent-scheduling](intelligent-scheduling.md), [auto-dash](auto-dash.md). Updated: 2026-11-04.

## Status

| Step | State | Evidence |
|---|---|---|
| Survey and existing-work check | done | roadmap "What already exists", 2026-11-04 |
| A1 Turn traces | done (branch worktree-agent-a541884b649943c2e, not merged) | 8df5486fe; test:agent-traces 10/10, test:agent 405, test:agent-sessions 57, test:generative 155/155; fast gate not run (killed, low memory) |
| A2 Plan and execute | open | needs A1 |
| A3 Workflow automation | open | needs A2 |
| A4 Generative kinds and generator entry | open | |
| A5 Optimisation on train split | open | shared with learning-models step 5 |
| A6 Own model (optional) | blocked | needs 1,000 accepted traces, owner consent, licence, GPU |

## Decided overnight by lead, owner to confirm (2026-11-04)

- Recommended "expose Skedy tools over MCP" was already built (`/mcp`, PLG-051/052); dropped from the steps.
- Defaults for the four open questions in the roadmap are applied until the owner answers.

## Known failures

None from this work (plan only). Gate state on main: `test:agent` was red on the manager's earlier run (CSV check owed by claude-alice, decision D1); not re-run here.

## Next step

A1: write the failing `test:agent-traces` first, then `src/agent/traces.js`, then the Models-page export and setting. Claim `app/src/agent/traces.js`, its test and the Models export lines with `node tools/coord.mjs claim` before editing.
