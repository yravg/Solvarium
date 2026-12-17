# Handoff: Solvarium AI & Agents Hub, OpenXER Agent Parity & App Redundancy Revamp

## Continue Prompt (Paste into Any Agent to Resume Stage 2)

```text
Resume Solvarium AI & Agents Hub, OpenXER Parity & Redundancy Revamp (Stage 2 Build).
Repo: /Users/ricodmarlon/orca/workspaces/Solvarium/agent-hub-revamp-stage1 (branch: yravg/agent-hub-revamp-stage1; branch Stage 2 waves from this commit or merge to main first).
Read first:
1. docs/specs/agent-hub-revamp.md (root-cause audit, 36-row AHR01..AHR36 coverage matrix, Remove/Merge/Keep redundancy matrix, Rust API contract, and 3-wave disjoint build plan)
2. docs/design/agent-hub-revamp-canvas/canvas-states.json (4 boards, 16 buildable states)
3. docs/design/agent-hub-revamp-canvas/project/Main.dc.html (cover + links to AHR-01..AHR-04)

Execute Phase 2 in 3 clean waves (Wave A and Wave B have disjoint files and can run in parallel; Wave C integrates on top):
- Wave A (Rust backend + roster purge): engine-rs/crates/solvarium-server/src/routes/{ai,mcp,skills,chat}.rs + app/src/agent/roster.js + app/scripts/test-agent-roster.mjs
- Wave B (F215 AI & Agents Hub + Settings redundancy cleanup + fid-lock): F215Window.jsx + app/src/views/settings/{SettingsTab,model,aiPages,providers,accountsPage}.jsx + app/scripts/fid-lock.json
- Wave C (OpenXER Chat F217 + AI Agents menu + F173 Connect + F216 Doctor + F206 29-Skills): p6mode/menu.js, Ribbon.jsx, AgentTab.jsx, AgentDrawer.jsx, F173Window.jsx, F206Window.jsx, F216Window.jsx, F217Window.jsx

Mandatory gates before reporting done:
- Rust: cargo test --release && cargo clippy --release --all-targets -- -D warnings
- JS/TS: npm run test:rules && npm run typecheck && npm run test:fid-lock && npm run test:cpm-props && npm run test:engine && npm run build
- Live Playwright E2E at 1440x900 + 1024x768: 0 page errors, 0 personal bots in models-agents, 0 horizontal overflow, real click-from-start verification of canvas-states.json.
- Public-repo clean-room law: 0 personal bots, 0 personal emails/paths, 0 proprietary project files.
```

---

## Status Table

| Stage / Item | Status | Evidence / Path |
|---|---|---|
| Root-cause audit (Skedy personal-bot leakage & `inApp` bug) | **done** | Confirmed `app/src/agent/roster.js:92-121` (9 hardcoded personal Hermes bots) + `app/src/views/settings/aiPages.jsx:90` (`kind === 'app'` mislabelling 13 team specialists as `Hermes only`) |
| Spec, Rust API contract, 36-row Coverage Matrix & Redundancy Matrix | **done** | `docs/specs/agent-hub-revamp.md` (`AHR01`..`AHR36`, 100% mapped to `S01`..`S04`) |
| Live `1600×900` Before screenshots + real chrome slices | **done** | `docs/design/agent-hub-revamp-canvas/project/img/` (`b-skedy-team.png`, `b-chat-panel.png`, `b-agents-tools.png`, `b-settings-hub.png`, `c-*.png` from `http://127.0.0.1:33036/`) |
| `/spec-to-canvas` real-chrome design boards (`AHR-01`..`AHR-04`, `Main`, `Index`) | **done** | `docs/design/agent-hub-revamp-canvas/project/` + `build.mjs`, `boards.mjs`, `kit.mjs`, `sample-agent-hub.js` |
| `lint_boards.mjs` & `canvas-states.json` | **done** | `4/4 boards pass`; `manifest: 4 boards, 16 states -> docs/design/agent-hub-revamp-canvas/canvas-states.json` |
| `tastestack` slop-scan & WCAG contrast | **done** | `tastemaker scan · 6 files · score 99 (A) · 0 errors · 0 warnings · 4 info`; all 8 contrast pairs AA/AAA (`5.59:1`..`17.93:1`) |
| `render_boards.mjs` headless Chromium check | **done** | `6/6 ok` (`0` console errors, `0` broken images, `0` horizontal overflow); heights recorded in `heights.json` |
| Stage 2 Build (Waves A, B, C) | **open** | Ready for immediate automode dispatch |

---

## Canvas Summary

- **Generator:** `docs/design/agent-hub-revamp-canvas/build.mjs`
- **Sample Data (clean-room):** `docs/design/agent-hub-revamp-canvas/sample-agent-hub.js` (`Helios Offshore Platform — Phase 2`, `HLP-204`, Data Date `15-Oct-26`)
- **Manifest:** `docs/design/agent-hub-revamp-canvas/canvas-states.json` (4 boards, 16 states)
- **Boards:**
  - `project/Main.dc.html` (Cover & Status, `1600×1000`)
  - `project/Index.dc.html` (Coverage Matrix `AHR01`–`AHR36`, `1600×1320`)
  - `project/AHR-01-agent-hub.dc.html` (`S01`, `F215` AI & Agents Hub + Cleaned Skedy Team, 5 states, `1600×3088`)
  - `project/AHR-02-chat-panel.dc.html` (`S02`, `F217` / `F8` OpenXER-Parity Chat Panel, 4 states, `1600×2965`)
  - `project/AHR-03-agents-tools.dc.html` (`S03`, `AI Agents` Menu + `F173` Connect + `F216` Doctor + `F206` 29-Skills, 4 states, `1600×2878`)
  - `project/AHR-04-redundancy-revamp.dc.html` (`S04`, App-Wide Redundancy Revamp & 14→9 Nav Cleanup, 3 states, `1600×2175`)

---

## Recommended Phase 2 Execution Strategy

**3 waves (Wave A + Wave B in parallel, then Wave C):**
- **Wave A** (`engine-rs/crates/solvarium-server/src/routes/{ai,mcp,skills,chat}.rs` + `app/src/agent/roster.js` + `test-agent-roster.mjs`) and **Wave B** (`F215Window.jsx` + `app/src/views/settings/*` + `fid-lock.json`) touch **strictly disjoint files** and can execute safely in parallel.
- **Wave C** (`p6mode/menu.js`, `Ribbon.jsx`, `AgentTab.jsx`, `AgentDrawer.jsx`, `F173Window.jsx`, `F206Window.jsx`, `F216Window.jsx`, `F217Window.jsx`) runs after Wave A+B land, wires every UI surface to the new Rust endpoints, runs the full Trust Ladder + Playwright click-from-start harness against `canvas-states.json`, and finishes with Spekin dual review (Spec + Standards).

## Not Checked / Out of Scope in Stage 1
- No production Rust or React app files were modified in Stage 1 (per Stage 1 stop condition).
- Claude Design remote artifact upload was not invoked (headless Orca worker has no Claude.ai Artifact tool; all `.dc.html` boards, `canvas.json`, `canvas-states.json`, and `heights.json` are committed locally in the repo as the single source of truth per Portable Handoff Rule 3).
