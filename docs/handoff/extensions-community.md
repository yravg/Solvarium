# Handoff: Solvarium Extensions and Community (live state)

Roadmap: `docs/plans/extensions-community.prd.md`. Reference (outside the repo, clean room, never copied in):
`E:\devReference\zzTakeOff\` (start with `HOW-PLUGINS-ARE-BUILT.md` in `zztakeoff-plugins-part1of1.zip`, then the plugin and
community PRDs in `zztakeoff-knowledge-part1of3.zip`). Design board (private until the owner shares it): https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv. Ten boards: vision, architecture, roadmap, Dev Tools, store, install dialog, engine rule in Level, and three interactive Community pages (channel, post with repro pack, new post).

Coordinator: the Claude Code session of 2026-10-24 (owner request "apply the same custom plugins and communities ... be more
ambitious"). It owns this file until a build wave starts.

| Phase | Cards | State | Evidence |
|---|---|---|---|
| Plan, goals, design | PRD + design board | done (draft 1, waits for owner review) | this commit; design board link above |
| P0 foundations | PLG-001 manifest + .solx + local registry | done (branch `plg/p0-foundation`, not on main) | f01e5d46, test:plg-manifest 77 pass |
| P0 foundations | PLG-002 one `sol.*` schema + host | done (branch `plg/p0-foundation`, not on main) | 47dfd63a, test:plg-schema 474 pass |
| P0 foundations | PLG-003 runtime `x:` descriptors + sandboxed frame window | done (branch `plg/p0-foundation`, not on main) | cf0ab0f3, test:plg-runtime 38 pass; main chunk +366 B gzip |
| P1 data packs and Spider-script commands | PLG-010..013 | open | |
| P2 windows, JS commands, Dev Tools, test kit | PLG-020..024 | open | |
| P3 engine extension points | PLG-030..033 | open | |
| P4 org store, policy, hooks | PLG-040..042 | open | |
| P5 Community | COM-001..007 | open | |
| P6 agents and MCP | PLG-050..052 | open | |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-060..063, COM-010 | open | |

Open questions (owner): the nine in PRD section 10. P0 took the defaults written there ("default taken 2026-10-24, owner may change"):
free only, self-hosted in this repo's server, sandbox = clone of the open version, warn-only hooks, and the rest.

Known failures: none. Known limits of P0: the IndexedDB backend of the local registry is not tested in node (memory backend only); a saved
window layout that holds an `x:` window can drop it when extensions boot after the layout loads; the frame has no bridge yet (PLG-020), so
an extension window shows its HTML but cannot call `sol.*`; `storage.collection` is one localStorage value (64 KB).

Next step: review and merge `plg/p0-foundation` (PLG-001..003, module map in `app/src/plugins/README.md`); then P1 (PLG-010..013) and the
bridge PLG-020, which wires `plugins/host.js` `createHost(...).call` to the frame.
