# Roadmap: Home Tab Open-Design & Interactive CLI Studio

PRD: [../requirements/home-opendesign.prd.md](../requirements/home-opendesign.prd.md) (`HOD-001`–`HOD-056`).
Handoff: [../handoff/home-opendesign.md](../handoff/home-opendesign.md).
Canvas: `docs/design/home-tab-canvas/project/` (boards `HM19`–`HM24`).
Reference: `/Users/ricodmarlon/Developer/github/yravg/Clausarium` (`S02.jsx`, `screens/home/*`, `core/{home-work-tabs,home-cli,home-side}.js`, `cli_term.rs`).

---

## Architecture Note: Backend PTY & Local FS on Solvarium's Node + Rust Stack

Clausarium runs a single Rust HTTP server (`clausarium-server` with `portable-pty` 0.9). Solvarium currently runs a **Node HTTP server** (`server/index.mjs`, `server/chat/`, `server/bridge/`) alongside a **Rust workspace** (`engine-rs/` — pure scheduling/WASM crates + `solvarium-desktop` Tauri 2).

To keep Solvarium's Rust-first discipline and cross-platform reliability (macOS/Linux `openpty` + Windows ConPTY without `node-gyp` native rebuild issues):

1. **Rust PTY Engine (`engine-rs/crates/solvarium-cli-pty`):**
   - Port Clausarium's `cli_term.rs` contract into a dedicated Rust crate (`portable-pty` 0.9, `unsafe_code = "forbid"` note: if `portable-pty` stays a safe external crate, our crate keeps zero `unsafe` and passes workspace clippy lints).
   - Exposes a tiny loopback-only local agent helper (or Tauri command bridge in `solvarium-desktop`):
     - `GET /api/agents/cli` — detects installed CLIs (`claude`, `codex`, `opencode`, `gemini`, `kimi`, `hermes`, `cursor-agent`, `pi`), version, auth state, active runner.
     - `GET / POST /api/agents/cli/sessions` — list / spawn PTY session (6-session cap, 512 KB UTF-8 ring buffer, auto-reap, injects `CLAUDE_CONFIG_DIR`, enabled skills `--plugin-dir`, and `solv.*` MCP config when ON).
     - `GET /api/agents/cli/sessions/{id}/stream?after=<seq>` — SSE output stream (`event: out`, `event: exit`).
     - `POST /api/agents/cli/sessions/{id}/input` & `.../resize` & `DELETE .../{id}`.
     - `POST / GET /api/agents/cli/claude/login/*` — inline Claude Code PTY OAuth flow.
     - `POST /api/agents/cli/chat-stream` — headless `cli:<id>` streaming (`claude --output-format stream-json --verbose --include-partial-messages` for real-time NDJSON tokens/tool calls).
2. **Node Server Bridge (`server/cli/routes.mjs`):**
   - On local desk (`start.bat` / `:33033` / Tailscale single-user mode), `server/index.mjs` proxies `/api/agents/cli/*` and `/api/fs/{roots,tree,pick-folder,resolve}` to the local Rust PTY/FS helper (or spawns it lazily on first request).
   - On multi-tenant cloud SaaS (`SOLV_CLOUD_SAAS=1` / `solvarium.yraveragehub.io`), `/api/agents/cli/*` returns `501 { code: "local_only" }` and native FS routes are never mounted. The frontend detects this cleanly and hides/degrades local-only controls.
3. **Hard Safety Boundary:**
   - Local CLI sessions and `solv.*` MCP calls can inspect files and call `solv.schedule.*` / `solv.changeset.preview`, but **never** commit edits directly to the active schedule in browser state. Every edit intent lands as a `ProposalCard` requiring user `Accept`.

---

## Phased Build Plan (P0–P6, Test-First)

Every implementation phase follows Solvarium's Trust Ladder: failing unit/contract test first → pure core → UI/backend → `npm run test:rules` → `npm run typecheck` → `npm run test:design-tokens` → `npm run test:core` → `npm run build` → Playwright E2E at `1528×960` and `1024×768` (`0` page errors, `0` horizontal overflow).

| Phase | Scope | Deliverables & Files | Dependencies | Verification Gate |
|---|---|---|---|---|
| **P0** *(done, approved 2026-11-28)* | **Design, PRD, Roadmap, Handoff & Canvas Boards** | `docs/requirements/home-opendesign.prd.md`, `docs/roadmap/home-opendesign.md`, `docs/handoff/home-opendesign.md`, `docs/design/home-tab-canvas/build.mjs` (`HM19`–`HM24`), rendered PNGs | None | `build.mjs` + `render.mjs` (`errs []`, `0` overflow, `0` broken images), owner approves `OD-Q1`–`OD-Q6` and boards `HM19`–`HM24` |
| **P1** *(done 2026-11-28)* | **Pure Core Modules + Backend PTY/FS Contract** | Pure JS cores: `app/src/workspace/logic/homeSide.js`, `homeWorkTabs.js`, `homeCli.js` (2D VT100 `parseAnsi`, `buildEngineMenu`, `resolveCurrentEngine`, `slashCommandsFor`, `formatTermSelectionForChat`) + unit tests. Rust crate `engine-rs/crates/solvarium-cli-pty` + Node proxy `server/cli/routes.mjs` + cloud SaaS `501` guard + fake-CLI integration tests. | P0 approved (`OD-Q1`) | `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release`, `node app/scripts/test-home-opendesign-core.mjs`, `npm run typecheck` |
| **P2** *(done 2026-11-28; HomeModeBar moved to P5)* | **Open-Design Landing, ModeBar & Auto-Hide Side Menu** | `HomeModeBar.jsx`, `HomeLowerStrip.jsx` (4 tabs: Recent Schedules Cards\|Table, Milestones & KPIs, Pending Proposals, Demos & Templates), `homeSide.js` auto-hide wired into `HomeTab.jsx`, `app/src/i18n/ws/home.js` (`ws.home.od.*` EN+ID). | P1 (`OD-Q2`, `OD-Q3`) | `test:home-tab`, `test:home-tab-ui`, `test:design-tokens`, `test:jsx-literals`, `test:i18n-parity-rows`, Playwright landing check at 1528 px & 1024 px |
| **P3** *(done 2026-11-28; Skills toggles wait on agent-doc-skills D1–D4)* | **Unified Engine Picker, Folder Grants, Skills & `solv.*` MCP Chips** | Extend `ModelPicker.jsx` with Local CLIs + 1-click Terminal launch + `cli:<id>` streaming in `HomeComposer.jsx` / `HomeThread.jsx`; add `FolderPick.jsx`, `SolvMcpChip.jsx`, Agent Skills toggles in `SkillMenu.jsx`, unified `AttachTray.jsx` (keeping `HomeImport` check & guards intact). | P1, P2 (`OD-Q6`) | `test:home-composer`, `test:home-drop`, `test:home-import`, `test:agent` (proves Accept-proposal rule for `cli:<id>`), offline `Skedy · Rules` fallback check |
| **P4** *(done 2026-11-28 on the existing HUB-001 pane; Files F202, Web preview F203)* | **Resizable Right Work Area, Pinned Files Tab, `+` Picker & `WEB` Tab** | Lazy `HomeWorkPane.jsx` (`42/58` split, clamped `28%–62%`, drag handle), `HomeFilesView.jsx` (folder tree + schedule/file filters), rich `+` popover, native `WindowHost` dock rendering for `F<n>` screens (`OD-Q5`), `WEB` iframe tab with URL bar, viewport/zoom sub-toolbar, Pop-out `↗` preserving `F<n>` & `r=F<n>` URL, coexistence with Session Rail. | P1, P2 (`OD-Q4`, `OD-Q5`) | `test:ws-w2`, `test:workspace`, `test:surface`, `test:perf-budget`, Playwright split-resize + `+` picker + Pop-out + 1024 px drawer E2E |
| **P5** *(done 2026-11-28)* | **Interactive CLI Terminal Studio** | Lazy `HomeCliTerminal.jsx` + `useCliTerminal.js` + `home-cli.css` (token-only SGR classes): PTY ANSI view, slash chips, multi-session switcher + reload auto-reconnect, CWD bar, inline Claude Code PTY sign-in, `Send to Chat`, no-CLI-installed card with copy-install + Rescan. | P1, P2, P3 | Playwright E2E with deterministic mock PTY stream + live local desk smoke test (`claude` / `codex` session), HTTP clipboard fallback verified |
| **P6** | **Hardening, 1024 px, Accessibility, Docs & Launch** | Full 1024 px + EN/ID + dark/light + keyboard-only + offline + no-project + cloud-SaaS matrix audit; `whatsNew.js` entries; `docs/registry/features.json` check; side-by-side comparison vs `HM19`–`HM24`; `CHANGELOG.md` update. | P2–P5 | Full Trust Ladder green (`test:rules`, `typecheck`, `test:cpm-props`, `test:engine`, `test:ui-props`, `test:perf-budget`, `test:whatsnew-rule`, `test:a11y-i18n`), 0 console/page errors |

---

## Dependency Graph

```
P0 (PRD + Canvas HM19-HM24 + Owner Sign-off)
 └─▶ P1 (Pure Cores + Rust PTY Crate + Node Proxy)
      └─▶ P2 (Landing + HomeModeBar + HomeLowerStrip + Auto-Hide Side)
           ├──▶ P3 (Unified Engine Picker + FolderPick + Skills + solv.* MCP + AttachTray)
           │     └──▶ P5 (Interactive CLI Terminal Studio)
           └──▶ P4 (Resizable Work Area + Files Tab + '+' Picker + WEB Tab + F<n> Pop-out)
                 └──▶ P6 (1024 px + a11y + Offline/Cloud Matrix + What's New + Launch)
```

P3 and P4 can proceed in parallel in separate worktrees once P2 lands, coordinated via `node tools/coord.mjs`.
