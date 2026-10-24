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
| P1 data packs and Spider-script commands | PLG-010 asset installers, tagged by key, byte-identical uninstall | done (branch plg/p1-data-scripts, not on main) | 1e366751, test:plg-assets 65 pass |
| P1 data packs and Spider-script commands | PLG-011 Spider-script commands: palette, ribbon Extensions group, Gantt row menu, dry run, Accept = one undo step | done (branch) | 34d45c07 + e1d134fd, test:plg-commands 43 pass |
| P1 data packs and Spider-script commands | PLG-012 F171 Extensions: Installed list, catalogue, consent dialog, install / uninstall | done (branch) | 1f64cbd0, test:plg-install 25 pass, test:plg-install-ui 12 ok (local, NOT_IN_CI) |
| P1 data packs and Spider-script commands | PLG-013 three first-party packs (offshore calendars, DCMA strict, look-ahead) | done (branch) | fdf3f8cd, test:plg-packs 28 pass |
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

PLG-020 must, before it passes project data: answer only messages whose `event.source` is the frame (origin `null`), close
self-navigation and WebRTC (PRD 6.3; the host already removes a frame that loads a second page), forward the user click to
`files.download` (`createHost(..., { userGesture })`), and proxy the tx / collection handles.

P1 limits (branch plg/p1-data-scripts): command registration lives in `plugins/commands.js` + `plugins/extBoot.js` because
`runtime.js`, `boot.js` and `manifest.js` were claimed by other tracks; reconcile with the JS commands of PLG-021 at merge. Uninstall
removes the project assets of the open project only. A check set attaches to the saved version's project id (an imported file attaches
nothing). The catalogue is not in the single-file build (no /extensions/). Jobs, risks, rates, workbooks and tour assets install but
have no consumer yet. The install logic is `workspace/logic/extInstall.js` (the plugins folder was claimed).

Next step: merge P1 to main, then the bridge PLG-020, which wires `plugins/host.js` `createHost(...).call` to the frame.
