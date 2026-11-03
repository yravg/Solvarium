# AI Capabilities settings: live handoff

Roadmap: [../roadmap/ai-capabilities.md](../roadmap/ai-capabilities.md). Branch `claude/ai-capabilities-515b71`. Checkpoint (local, ignored): `.checkpoints/ai-capabilities.md`.

## Status (2026-11-03)

| Step | State | Evidence |
|---|---|---|
| 1 Server: presets, URL guard, agents, fallback | done | 0d5b20ac7; test:agent, test:security, test:server-ai, test:deploy, test:pl4-agent, test:system-one green |
| 2 Design board + manager approval | done, one condition (D1) | canvas https://claude.ai/artifact/GcmxLGgMMXtmjW3itqch2F; manager PASS 2026-11-03 with D1 |
| 3 UI | done | Models page = AI Capabilities nav; Settings > AI Capabilities; `node scripts/test-aicap-ui.mjs` 20/20 on :33047 |
| 4 Gate, review, CHANGELOG, PR | in progress | fast gate 263/263 after two fixes; test:server* family, security, deploy, dead, build green |

## Open

- D1 (manager, must fix before land): when a fallback provider answers, the chat label must name it (`out.via`, `out.viaModel`). One line in `app/src/state/agentChat.js` (modeTag), held by the stale claim `claude-chat-tab`; asked the starting session whether to take it.
- `test-e2e-wx-roster-ui` expects 13 roster agents, the roster has 25: fails on main too, not from this work.
- No `test:aicap-ui` npm alias: `app/scripts/ci-suites.mjs` is claimed by the cpa-continue session; run `node scripts/test-aicap-ui.mjs` with a dev server.
- The app chrome has no dark theme (F56 themes only the Gantt), so dark screenshots equal light.

## Known limits

- `app/netguard.mjs` copies `isPrivateAddress` from `server/guard.mjs` (that file is claimed by another session and `server/` is not in the web-app image); test-agent asserts both agree.
- No address pin on the local server: a DNS rebinding between the check and the fetch is not caught (the hosted API pins).

## Next

Fix D1 (via label), push the branch, open the PR, send the SHA to the manager for the land review.
