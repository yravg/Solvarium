# Handoff: Home Tab Open-Design & Interactive CLI Studio (P0-P6 done 2026-11-28)

## Continue prompt (paste into any agent)

```
Repo: https://github.com/yravg/yravgSolvarium (branch main; this worktree pushes yravg/yravgsolvarium-agent-task to main).
Read AGENTS.md, then:
1. docs/handoff/home-opendesign.md (this file: status rows 1-16, known failures, not checked)
2. docs/requirements/home-opendesign.prd.md (approved 2026-11-28; every OD-Q1..OD-Q6 takes its recommendation)
3. docs/architecture/home-opendesign-cores.md (contracts: cores, PTY sidecar, proxy, 501 guard, useCliTerminal)
P0-P6 are done on main. Open items (none blocks a release): HOD-013 Skills toggles wait on the agent-doc-skills owner
decisions D1-D4; a real Claude Code / Codex session with the solv.* MCP was not driven end to end (only the fake CLI);
Windows .cmd shims and the Tauri desktop path were not run.
Run `node tools/coord.mjs status`, claim your files, failing test first.
Checks before any commit: node tools/coord.mjs check --as <you>; npm run test:home-od-core; npm run test:cli-pty
(build first: cd engine-rs && cargo build --release -p solvarium-cli-pty); cargo test --release -p solvarium-cli-pty;
npm run typecheck; npm run test:design-tokens; npm run test:jsx-literals; npm run test:i18n-parity-rows; npm run test:dead;
browser: SOLV_CLI_PTY_FAKE=/bin/cat npx vite --port 33121 --strictPort, then UI_URL=http://127.0.0.1:33121 node scripts/test-home-od-ui.mjs (104/104).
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
| 6 | P1 pure cores `homeSide.js`, `homeWorkTabs.js`, `homeCli.js` | done | `def584c1`; `npm run test:home-od-core` 23/23 |
| 7 | P1 Rust PTY sidecar `engine-rs/crates/solvarium-cli-pty` + Node proxy `app/cliPty.mjs` + 501 `local_only` guard (`deploy/serve.mjs`, `server/cli/routes.mjs`) | done | see the P1 commit after `def584c1`; `cargo test --release -p solvarium-cli-pty` 9/9 (real PTY with `/bin/cat`, `/usr/bin/env`), `cargo clippy --release --all-targets -D warnings` clean, `npm run test:cli-pty` 4/4 incl. end to end through SSE, serve.mjs 501 on 4 paths checked by hand |
| 8 | P2 tabbed lower strip (`HomeLowerStrip.jsx` + `homeStrip.js`: Recent schedules = existing HomeRecent, Milestones & KPIs, Pending proposals with Accept through `v.onAgentDecide`, Demos & templates) + side menu auto-hide on `homeSide.js` + `ws.home.od.*` EN/ID + What's new HOD-005 | done | `npm run test:home-od-core` 24/24; `UI_URL=… node scripts/test-home-od-ui.mjs` 35/35 at 1528 and 1024 px (0 page / console errors, no sideways scroll, Accept 5 -> 7 d) |
| 9 | `HomeModeBar` (Chat / CLI Terminal) | moved to P5 | a Terminal segment with no terminal behind it would be a dead control; it ships with `HomeCliTerminal` |
| 10 | P3 Local CLIs section in the model picker (`cliPickRows`, login provider pick), Folders chip (grants file + native dialog + paste, `/api/fs/*` local, 501 hosted), `solv.*` MCP chip (bridge tool count, Give-to-local-CLIs switch, Open Connections F173, Copy MCP config) + What's new HOD-010 | done | `test:home-od-core` 24/24, `test:cli-pty` 6/6 (grants rules, dialog, real bridge 63 tools), `test-home-od-ui` 46/46 |
| 11 | HOD-013 Agent Skills toggles, HOD-015 separate AttachTray | not built | skills wait for owner decisions D1–D4 (agent-doc-skills PRD); attach + `homeRefs` cards already cover AttachTray |
| 12 | P4 work area: Files screen F202 (granted folders, kind filters, Import check -> `app.importFile(file, { preview: true })`), Web preview F203 (http(s) only, sandboxed frame, Full/1280/820/390, zoom, reload, open in new tab), `+` in the existing Home pane (create new, F<n> search, Files), auto-open of F202 on the first chat at >= 1280 px unless the user hid it (OD-Q4), `/api/fs/list` + `/api/fs/read` inside grants only + What's new HOD-021 | done | `test:home-od-core` 23/23, `test:cli-pty` 7/7 (no `..` / symlink escape), `test-home-od-ui` 60/60 |
| 13 | P4 deviations | noted | the work pane is the existing HUB-001 dock zone (its width, Hide, overlay < 1100 px, Pop out = Float are kept), not a new 42/58 split; Files is closable (closing counts as dismissing the auto-open); the P1 tab-model helpers duplicated the dock and were removed |
| 14 | P5 CLI Terminal: Chat / CLI Terminal switch (local desk only, lazy `HomeCliTerminal.jsx` + `useCliTerminal.js` + `home-cli.css`), CLI + granted working folder (spawn refuses a cwd outside the grants, 403), sessions switcher, reconnect after reload (sessionStorage sid + SSE replay), slash chips, keys to the PTY, Copy, Send to Chat (`homePrefill`, never sends), no-CLI card with install commands + Rescan (`POST /api/agents/cli/rescan` restarts the idle sidecar), OD-Q6 `mcp: true` adds `--mcp-config` (Claude Code) / `-c mcp_servers.solv.*` (Codex) from the sidecar env only + What's new HOD-035 | done | cargo test 11/11 + clippy clean, `test:cli-pty` 7/7, `test-home-od-ui` 90/90 at 1528 and 1024 px with `SOLV_CLI_PTY_FAKE=/bin/cat` |
| 15 | P6 audit matrix: Indonesian strings, keyboard (+ opens with focus in search, Esc returns focus, Enter on the mode switch), hosted 501 `local_only` and offline (no CLI switch / Folders / MCP chip, Files says local only), 1528 + 1280 + 1024 px, 0 page / console errors; dark = the global token filter (no raw colours, `test:design-tokens`) | done | `test-home-od-ui` 104/104 |
| 16 | Full fast gate `npm run test:fast` | 20 of 676 fail | all 20 also fail on 91d8b8764 (before this session; checked one by one in a temp worktree) except `shell-map`, regenerated here and green; list under Known failures |
| 17 | Clausarium parity pass (2026-11-28): right-side `HomeHistoryPane` (pin-by-default, close/toggle, auto-hide with work pane < 1440 px), browser-style Home Work Area (`tabKindBadge` on tabs, `Browser` action button, Row-2 viewport/zoom sub-toolbar on `F<n>` screens, `28%–62%` clamped split + double-click `42/58` reset, `+` category pills & recent files, `F202` search + expandable folder tree), top `HomeModeBar` with CLI count & clickable running pill, 1-click CLI Terminal launch icon in Model Picker, and `Skill · Auto` default | done | `test:home-od-core` 25/25, `typecheck`, `test:design-tokens`, `test:jsx-literals`, `test:i18n-parity-rows`, `test:dead`, `npm run build`, `test-home-od-ui` 111/111 (0 page/console errors) |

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

## Known failures

- `test:fast` failures that predate this work (also red on 91d8b8764): analysis-i18n, engine-wasm, engine-rs, pl7-import, security (viewer script hash), deploy (flock on macOS), pl3-collab, ws-c11-server, pl2-collab, surface, ws-c11, ws-c07, run-tests (test:ui-props), pl2-reports, p6-dates, home-drop, context-files, key-storage. (not from this work, seen 2026-11-28 on macOS)

- `npm test`: `test:engine-rs` (goldens `airl.json`, `fields-finance.json`, `fields-risk.json` STALE: "the JS engine output changed") and `test:engine-wasm` (risk golden a20/pert/97.5). Engine code untouched here.
- `test:run-tests`: "every single-file test:* npm script is a runner suite: test:ui-props" (script from 2026-11-15).
- `test:deploy` stops at the autodeploy case on macOS (`flock: command not found`) before the serve.mjs block, so the new 501 lines in it ran only by hand here; CI (ubuntu) has flock.
- `test:home-tab-ui`: 26 ok, then FAIL "leaving Home brings the ribbon row back" and a timeout on `home-cmp-open-assist`; the same on the code before P2 (checked by swapping the files back).
- `test:home-drop` 3 FAIL on the accepted extensions (.mpp / .spp, from the .mpp reader commit `4a7550d03`); `test:surface`: `header-lang-toggle`, `rb-overflow` ids gone since the ribbon commit `4b6c7be9`.
- `test-home-od-ui` P5 block needs the dev server started with `SOLV_CLI_PTY_FAKE=/bin/cat`; without it the block skips (says so).
- Gemini CLI and OpenCode get no MCP injection (no command-line flag for it); the chip still copies the config.
- `test:perf-budget`: initial JS 1674 KB gzip before this session (91d8b8764, measured in a temp worktree), 1679 KB after P2–P4; budget 1300 KB.
- `test:rules` comment-lines reads 26212 while `src/engine/wasm/pkg/` (generated, gitignored, 123 comment lines) exists after `test:engine-wasm`; without it 26089 <= 26091.

## What was not checked (P1)

- The sidecar on Windows (ConPTY, `.cmd` shims through `cmd.exe /c`) and inside Tauri; the end-to-end proxy test skips on Windows.
- A real `claude` / `codex` session through the proxy (only `/bin/cat` and `/usr/bin/env` as the fake CLI).
- No UI uses the P1 modules yet (P2–P5).

## Premortem (2026-12-05)

If a planner opens Home and leaves in the first minute, the likely cause is three panes already open (side menu, history, Files) before they have asked anything. Simple is now the default density: those panes stay closed until Desk is chosen or a pane is opened by hand. Desk restores the side menu, history and the Files auto-open.

SCENALITE (patriaco.co.uk) says Apache 2.0 on the download page and ships only an unsigned Windows installer. No source repository was found. The installer was not downloaded and the screens were not copied. Scenario work that already exists stays F80, F153 and F154, linked from the Home Add-ins group.

## What Was Not Checked (Phase 0)

- No app source files (`app/src/`, `server/`, `engine-rs/`) were modified in Phase 0 by design.
- No live PTY or browser app tests were run yet (those begin in Phase 1).
