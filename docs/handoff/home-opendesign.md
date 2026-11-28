# Handoff: Home Tab Open-Design & Interactive CLI Studio (Phase 0)

## Continue prompt (paste into any agent)

```
Repo: https://github.com/yravg/yravgSolvarium (branch: yravg/yravgsolvarium-agent-task; or latest main after Phase 0 merges).
Read AGENTS.md, then:
1. docs/handoff/home-opendesign.md (this file)
2. docs/requirements/home-opendesign.prd.md
3. docs/roadmap/home-opendesign.md
4. docs/design/home-tab-canvas/README.md (boards HM19–HM24 in project/ and renders/)

Phase 0 is approved (2026-11-28, every OD-Q takes its recommendation).
- Run `node tools/coord.mjs status` and claim Phase 1 files.
- Start Phase 1 of docs/roadmap/home-opendesign.md (test-first pure cores: homeSide.js, homeWorkTabs.js, homeCli.js + Rust PTY crate / Node proxy contract).
Checks before any commit: `node tools/coord.mjs check --as <you>`, `npm run test:rules`, `npm run typecheck`, `npm run test:design-tokens`, and phase-specific tests.
```

---

## Status Table

| # | Item | State | Evidence |
|---|---|---|---|
| 1 | Reference inspection (Clausarium `S02.jsx`, `screens/home/*`, `core/home-*.js`, `2026-11-26-home-cli-chat-revamp.md` + Solvarium `HomeTab.jsx`, `HomeComposer.jsx`, `HomeThread.jsx`, `server/chat/`, `server/bridge/`, `engine-rs/`) | done | Completed 2026-11-28 |
| 2 | Draft PRD (`docs/requirements/home-opendesign.prd.md`, `HOD-001`–`HOD-056`) | done | Covers 3-stage Home, Solvarium domain mapping, zero removed controls, Accept-proposal rule, offline `Skedy · Rules` fallback, `F<n>` window rules, cloud vs local security boundary |
| 3 | Draft Roadmap (`docs/roadmap/home-opendesign.md`, `P0`–`P6`) | done | Test-first phases, Rust `portable-pty` + Node proxy architecture note, dependency graph |
| 4 | Canvas boards `HM19`–`HM24` in `docs/design/home-tab-canvas/build.mjs` + `Index.dc.html` | done | `build.mjs` (`26` boards) + `render.mjs`: `errs []`, `0` horizontal/vertical overflow (`pg`, `notes`, `cf` all clean), `0` broken images, PNGs visually verified in `docs/design/home-tab-canvas/renders/` |
| 5 | Owner approval of PRD, `OD-Q1`–`OD-Q6`, and `HM19`–`HM24` PNGs | done | 2026-11-28 owner: "CONTINUE with all recommendation" — every OD takes its recommendation |
| 6 | Phases P1–P6 implementation | open | P1 started 2026-11-28 |

---

## Open Decisions for Owner Review

| # | Decision | Blocking | Recommendation |
|---|---|---|---|
| `OD-Q1` | **Backend PTY host:** Rust crate/sidecar (`engine-rs/crates/solvarium-cli-pty` on `portable-pty` 0.9, proxied by Node `server/cli/` locally & embedded in Tauri) vs pure Node `node-pty`? | P1 | **Rust crate/sidecar (`portable-pty` 0.9)** — matches Clausarium's proven `cli_term.rs`, avoids `node-gyp` native rebuild breakage, and embeds directly in `solvarium-desktop`. |
| `OD-Q2` | **Cloud SaaS (`solvarium.yraveragehub.io`) CLI Terminal tab:** Hide the `CLI Terminal` segment when running on multi-tenant cloud SaaS, or show it disabled with a "Desktop app required" badge? | P2 | **Hide on cloud SaaS** (zero dead controls), auto-show on `localhost`, Tailscale desk, and Tauri desktop. |
| `OD-Q3` | **Landing `HomeLowerStrip` tabs:** `Recent Schedules` (default, Cards\|Table), `Milestones & KPIs`, `Pending Proposals`, `Demos & Templates`. | No | Confirm these 4 tabs. |
| `OD-Q4` | **`HomeWorkPane` auto-open:** Auto-open pinned `Files` tab on first chat message at ≥1280 px (unless dismissed), or only when user clicks a screen/file/`+`? | No | **Auto-open pinned `Files` tab** at ≥1280 px (matches Clausarium); never auto-open below 1100 px. |
| `OD-Q5` | **Work Area `F<n>` rendering:** Render Solvarium `F<n>` screens natively via `WindowHost` dock zone (`HUB-001`) and use `<iframe>` only for `WEB` Browser tabs? | P4 | **Native `WindowHost` dock zone for `F<n>` + `<iframe>` for `WEB` only.** Shared live state, zero double-boot, 100% `F<n>` compliant. |
| `OD-Q6` | **Auto-inject `solv.*` MCP bridge into Local CLIs:** Pass local `solv.*` MCP config to launched Claude Code / Codex sessions when the `solv.* MCP` chip is ON? | No | **Yes** (read-only + `solv.changeset.preview` tools; writes stay proposal-only behind `Accept`). |

---

## Canvas Source & Local Rebuild

- Generator: `docs/design/home-tab-canvas/build.mjs`
- Renderer: `docs/design/home-tab-canvas/render.mjs`
- Built boards: `docs/design/home-tab-canvas/project/HM19-*.dc.html` through `HM24-*.dc.html`, plus updated `Index.dc.html` and `canvas.json`.
- Rebuild & verify locally:
  ```bash
  node docs/design/home-tab-canvas/build.mjs
  node docs/design/home-tab-canvas/render.mjs docs/design/home-tab-canvas/project docs/design/home-tab-canvas/renders HM
  ```
- Owner artifact view (publish when on owner machine): `https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA`

---

## What Was Not Checked (Phase 0)

- No app source files (`app/src/`, `server/`, `engine-rs/`) were modified in Phase 0 by design.
- No live PTY or browser app tests were run yet (those begin in Phase 1).
