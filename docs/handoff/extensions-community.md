# Handoff: Solvarium Extensions and Community (live state)

Roadmap: `docs/plans/extensions-community.prd.md`. Reference (outside the repo, clean room, never copied in):
`E:\devReference\zzTakeOff\` (start with `HOW-PLUGINS-ARE-BUILT.md` in `zztakeoff-plugins-part1of1.zip`, then the plugin and
community PRDs in `zztakeoff-knowledge-part1of3.zip`). Design board (private until the owner shares it): https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv. Ten boards: vision, architecture, roadmap, Dev Tools, store, install dialog, engine rule in Level, and three interactive Community pages (channel, post with repro pack, new post).

Coordinator: the Claude Code session of 2026-10-24 (owner request "apply the same custom plugins and communities ... be more
ambitious"). It owns this file until a build wave starts.

| Phase | Cards | State | Evidence |
|---|---|---|---|
| Plan, goals, design | PRD + design board | done (draft 1, waits for owner review) | this commit; design board link above |
| P0 foundations | PLG-001 manifest + .solx + local registry | done (on main, review fixed) | dbd14fa8 + fix 8039a016, test:plg-manifest 86 pass |
| P0 foundations | PLG-002 one `sol.*` schema + host | done (on main, review fixed) | 12e0ed3d + fix 6d937b93, test:plg-schema 487 pass |
| P0 foundations | PLG-003 runtime `x:` descriptors + sandboxed frame window | done (on main, review fixed) | a9ea750d + fix b347411d, test:plg-runtime 43 pass; main chunk +366 B gzip |
| P1 data packs and Spider-script commands | PLG-010..013 | open | |
| P2 windows, JS commands, Dev Tools, test kit | PLG-020 frame bridge + `sol` SDK | done (branch plg/p2-code-runtime, not on main) | 0a9aadd7 + 3339fc40, test:plg-bridge 45 pass, test:plg-sandbox 13 pass (Chromium); main chunk +211 B gzip |
| P2 windows, JS commands, Dev Tools, test kit | PLG-021 JS commands in the skill worker | done (branch plg/p2-code-runtime) | 5c045601 + 1f540524, test:plg-jscmd 24 pass |
| P2 windows, JS commands, Dev Tools, test kit | PLG-022 scope guard, rate limits, audit | done (branch plg/p2-code-runtime) | 0a9aadd7 (with PLG-020) + 3339fc40, test:plg-guard 58 pass |
| P2 windows, JS commands, Dev Tools, test kit | PLG-023 Dev Tools | open | |
| P2 windows, JS commands, Dev Tools, test kit | PLG-024 test kit `scripts/solvarium-ext.mjs test` | done for the samples (branch plg/p2-code-runtime); first-party packs wait for PLG-013 | 04116b04, test:plg-testkit 15 pass |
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

PLG-020 must, before it passes project data: answer only messages whose `event.source` is the frame (origin `null`), close
self-navigation and WebRTC (PRD 6.3; the host already removes a frame that loads a second page), forward the user click to
`files.download` (`createHost(..., { userGesture })`), and proxy the tx / collection handles.

P2 state (plg/p2-code-runtime): the bridge checks event.source, origin `null`, the channel token, key, window and one port; the SDK proxies
the transaction and collection handles; `files.download` waits for the host's own Save click. Limits: self-navigation still sends one
request before the host removes the frame (a separate locked-down origin is the full fix); WebRTC is closed only by removing the
constructors in the SDK; events come from a 250 ms poll and `data.changed` carries no ids; the crash panel's Report falls back to the
clipboard until F176 lands; JS command placements other than `palette` and the Spider-script dispatch belong to `plugins/commands.js`
(P1), so the landing merges both; a hook or agent run above its tier is refused (SCOPE_DENIED), the confirmation card is PLG-042. At
landing, `test:plg-testkit` runs every pack under `app/extensions/` (PLG-013). `test:safe` is over its max on main already (187 > 183);
P2 adds no bare catch.

Next step: P1 (PLG-010..013) and the bridge PLG-020, which wires `plugins/host.js` `createHost(...).call` to the frame.
