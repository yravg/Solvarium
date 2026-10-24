# Handoff: Solvarium Extensions and Community (live state)

Roadmap: `docs/plans/extensions-community.prd.md`. Reference (outside the repo, clean room, never copied in):
`E:\devReference\zzTakeOff\` (start with `HOW-PLUGINS-ARE-BUILT.md` in `zztakeoff-plugins-part1of1.zip`, then the plugin and
community PRDs in `zztakeoff-knowledge-part1of3.zip`). Design board (private until the owner shares it): https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv. Ten boards: vision, architecture, roadmap, Dev Tools, store, install dialog, engine rule in Level, and three interactive Community pages (channel, post with repro pack, new post).

Coordinator: the Claude Code session of 2026-10-24 (owner request "apply the same custom plugins and communities ... be more
ambitious"). It owns this file until a build wave starts.

| Phase | Cards | State | Evidence |
|---|---|---|---|
| Plan, goals, design | PRD + design board | done (draft 1, waits for owner review) | this commit; design board link above |
| P0 foundations | PLG-001..003 | open | |
| P1 data packs and Spider-script commands | PLG-010..013 | open | |
| P2 windows, JS commands, Dev Tools, test kit | PLG-020..024 | open | |
| P3 engine extension points | PLG-030..033 | open | |
| P4 org store, policy, hooks | PLG-040..042 | open | |
| P5 Community | COM-001..007 | open | |
| P6 agents and MCP | PLG-050..052 | open | |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-060..063, COM-010 | open | |

Open questions (owner): the nine in PRD section 10. The first two that block a build: paid or free (affects the store tables), and
where the public store and community are hosted (VPS service for all three apps, or per app).

Known failures: none (no code yet).

Next step: owner reviews the PRD and answers PRD 10.1, 10.2 and 10.5; then P0 (PLG-001 manifest validator, failing test first) on
main, claimed with `node tools/coord.mjs claim --as <you> --area "extensions P0" --files "app/src/plugins/*,app/scripts/test-plg-*"`.
