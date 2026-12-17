# Handoff: Solvarium AI & Agents Hub, OpenXER Agent Parity & App Redundancy Revamp

## Continue Prompt (Paste into Any Agent to Resume / Maintain)

```text
Solvarium AI & Agents Hub, OpenXER Parity & Redundancy Revamp (Waves A + B + C) is SHIPPED on main.
Repo: yravg/Solvarium (branch: main).
Key files:
1. docs/specs/agent-hub-revamp.md (36 requirements AHR01..AHR36, redundancy matrix, Rust API contract)
2. engine-rs/crates/solvarium-server/src/routes/{ai,mcp,skills,chat}.rs + tests/agent_hub.rs
3. app/src/agent/roster.js (10 curated runnable in-app specialists; 0 personal Hermes bots)
4. app/src/workspace/windows/{F215Window,f215Model,F216Window,F217Window,f217Model,F173Window,F206Window}.*
5. app/src/workspace/p6mode/{actionsAiAgents,Bar,Menu,keys}.* + app/src/workspace/shell/{ShellBar,barActions}.* + app/src/views/AgentDrawer.jsx
6. app/scripts/{test-agent-roster,test-f215-hub,test-wave-c-agents,test-settings-shell,test-agent-hub-e2e}.mjs

Verify after any future edit:
- Rust: cd engine-rs && cargo fmt --all -- --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
- Frontend: cd app && npm run test:rules && npm run typecheck && npm run test:fid-lock && npm run test:design-tokens && npm run test:jsx-literals && npm run test:product-names && npm run test:a11y-i18n && npm run test:dead && npm run test:cpm-props && npm run test:engine && npm run build
- Full-stack Playwright E2E: UI_URL=http://127.0.0.1:<port> node app/scripts/test-agent-hub-e2e.mjs
```

---

## Status Table

| Stage / Item | Status | Evidence / Path |
|---|---|---|
| Stage 1: Root-cause audit, Spec (`AHR01`..`AHR36`), Redundancy Matrix & `/spec-to-canvas` boards | **done** | `docs/specs/agent-hub-revamp.md`, `docs/design/agent-hub-revamp-canvas/canvas-states.json` (4 boards, 16 states) |
| Wave A: Rust backend (`ai.rs`, `mcp.rs`, `skills.rs`, `chat.rs`) + Skedy personal-bot purge (`roster.js`) | **done** | Commit `bab3123b9`; `cargo fmt`/`clippy -D warnings`/`cargo test --release` pass; `test-agent-roster.mjs` 155/155 pass (0 personal bots, 10 runnable specialists) |
| Wave B: `F215` AI & Agents Hub (5 tabs) + Settings 14→9 consolidation & redundancy removal | **done** | Commit `050c7879c`; `test-f215-hub.mjs` 22/22 pass, `test-settings-shell.mjs` 35/35 pass |
| Wave C: API wiring alignment + `F216` Check Setup Doctor + `F217` Chat (`F8`, Float/Dock, SSE timeline, Excel TSV, Activity links, Rust CPM dry-run diff) + `F173` 7-client MCP + `F206` 29-skill playbooks + `AI Agents` top menu (P6 & Modern) | **done** | `fid-lock` 194 locked (highest `F217`), `test-wave-c-agents.mjs` pass, `test:design-tokens` pass, `test:jsx-literals` 3/3 pass, `test:product-names` pass, `test:a11y-i18n` 964/964 pass, `test:dead` 0 findings |
| Full-stack live Playwright E2E (compiled Rust `solvarium-server` + `app/dist/`, zero API mocks) | **done** | `app/scripts/test-agent-hub-e2e.mjs`: 50/50 passed across `1790x1000` and `1280x800` (`0` page errors, `0` runtime console errors, `0` Wave A/B/C API errors, `0` horizontal overflow) |
| Spekin Dual Code Review (independent Spec + Standards subagents) | **done** | All critical findings fixed (CSS contrast `--on-accent` + real `:root` tokens, `test:product-names`, `test:a11y-i18n`, `test:dead`, `wsCommit` dry-run apply, `app.state.selection` + `bus` filter, `ws-status-playbooks`, `Alt+I` in `p6mode/keys.js`, `Escape`/a11y labels) |

---

## Canvas Summary

- **Generator:** `docs/design/agent-hub-revamp-canvas/build.mjs`
- **Sample Data (clean-room):** `docs/design/agent-hub-revamp-canvas/sample-agent-hub.js` (`Helios Offshore Platform — Phase 2`, `HLP-204`, Data Date `15-Oct-26`)
- **Manifest:** `docs/design/agent-hub-revamp-canvas/canvas-states.json` (4 boards, 16 states)
