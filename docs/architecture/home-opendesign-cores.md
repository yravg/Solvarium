# Home Open-Design pure cores (HOD Phase 1)

Contracts for the three pure modules behind the Home Open-Design work (PRD `docs/requirements/home-opendesign.prd.md`, boards HM19–HM24). They were ported from Clausarium `app/src/core/home-side.js`, `home-work-tabs.js` and `home-cli.js`. They live here and not in the source files because of the repo's comment-line ratchet (`test:rules`). Test: `npm run test:home-od-core`.

## homeSide.js

```text
Contract: the Home side menu's hide/show state (HOD-005, board HM19; ported from Clausarium core/home-side.js).
  initialSide(saved) -> { hidden, auto, dismissed }   saved = the last manual choice ('1' hidden, anything else shown).
  sideOnChat(state, inUse) -> state   inUse = the Home chat has messages or is streaming: hide the menu automatically,
    unless the person hid it or opened it during this chat (then leave it). When the chat is idle again, undo only the
    automatic hide, and clear the "opened during this chat" mark.
  sideOnHide(state) -> state   a person pressed Hide: hidden, and it stays hidden across chats and reloads.
  sideOnShow(state, inUse) -> state   a person pressed Show: shown; opening it during a chat keeps it open for that
    chat, opening it while the chat is idle leaves the automatic rule on for the next chat.
  sideSaved(state) -> '1' | '0'   what to remember in the browser for the next visit (manual choice only).
Units: booleans only; an automatic hide never overrides a manual one. Source of rule: owner feedback 23-Nov-2026
("enable open & hide button ... when the chat is being used, to autohide this panel").
```

## homeWorkTabs.js

After P4 it keeps only `AUTO_OPEN_MIN`, `QUICK_SCREENS`, `FILE_FILTERS`, `fileKindOf`, `fileMatches`, `normalizeBrowserUrl`, `shouldAutoOpenWork` and `plusRows(q, catalog, openable, isOpen)`, which gives the `+` rows: create new (F203, F182), F<n> screens by code or name (at most 8), and Files. The work pane itself is the HUB-001 dock zone. The block below is the P1 history.

```text
Contract: pure state helpers for the Home right-side Work Area (HOD, boards HM21 / HM22; ported from Clausarium core/home-work-tabs.js).
  FILES_TAB   the pinned Files tab; it is always first and never closes.
  QUICK_SCREENS   the `+` picker's screen rows: permanent F<n> codes only (OD-Q5: rendered natively in the WindowHost dock).
  tabForScreen(id, props, label) -> { id, kind: 'screen', screenId, props, label } | null   id must be F<n>.
  tabForFile({ name, path, url }) -> { id, kind: 'file', fileKind, label, path, url } | null
  fileKindOf(name) -> 'schedule' | 'excel' | 'pdf' | 'doc' | 'other'; fileMatches(filter, name) for the Files view filters.
  normalizeBrowserUrl(raw) -> http(s) URL | ''   only http and https; anything else (javascript:, data:, file:) is ''.
  tabForBrowser(rawUrl, label) -> { id, kind: 'web', url, label } | null   the WEB tab (the only <iframe> kind, OD-Q5).
  openWorkTab(state, tab, maxTabs = 8) -> { tabs, active }   dedupes by id, evicts the oldest unpinned tab past the cap.
  closeWorkTab(state, id) -> { tabs, active }
  clampSplitPct(pct) -> 28..62 (default 42)   the chat / work split, percent of the width taken by the chat.
  popOutTarget(tab) -> { open, props } | { url } | null   Pop-out: the real F<n> window (r=F<n> link) or the web URL.
  workPaneMode(width) -> 'split' | 'drawer'   below RAIL_NARROW the Work Area is a drawer.
  shouldAutoOpenWork({ width, chatStarted, dismissed, open }) -> boolean   OD-Q4: only at >= 1280 px, never after a dismiss.
Pure: no DOM, fetch, storage or clock.
```

## homeCli.js

```text
Contract: pure cores for the Home CLI Terminal Studio and the unified engine picker (HOD, boards HM20 / HM23; ported from Clausarium core/home-cli.js).
  parseAnsi(raw, { rows, cols }) -> Array<{ spans: Array<{ text, cls }> }>   2D VT100 cell grid: SGR to token classes (never raw hex),
    \r overwrites, \b, cursor moves, erase, alt screen (?1049h / ?1049l), OSC / charset stripped.
  cliProviderId('claude') -> 'cli:claude'; parseCliProviderId('cli:claude') -> 'claude'.
  cliAuthBadge(cli) -> { tone, key }   key is an i18n key (ws.home.od.*).
  buildEngineMenu(providers, clis, activeCli) -> { localClis, apiProviders, installedCount, runner }
  resolveCurrentEngine(currentProvider, providers, clis) -> { kind: 'cli' | 'api' | 'rules', id, cliId, short, ready }
    with nothing connected the engine is Skedy · Rules (offline fallback, HOM-012), never 'none'.
  slashCommandsFor(cliId, scheduleLabel) -> chips { id, label, send, titleKey }   Solvarium chips: /health, /critical, Inspect <schedule>.
  mergeTermBuffer(prev, chunk, maxChars) -> bounded string; stripAnsiPlain(raw) -> plain text.
  formatTermSelectionForChat(cliName, cwd, output, maxChars) -> a fenced quote for the chat composer (Send to Chat).
  cliStudioVisible(probeStatus) -> boolean   OD-Q2: the CLI Terminal segment shows only when the local
    /api/agents/cli probe answered 200 (localhost, Tailscale desk, Tauri); hosted SaaS answers 501 local_only and it hides.
Pure: no DOM, fetch, storage or clock.
```

## solvarium-cli-pty

Rust crate `engine-rs/crates/solvarium-cli-pty` (OD-Q1, `portable-pty` =0.9.0, the same pin as Clausarium `cli_term.rs`). It is a library (`Manager`) plus a sidecar binary. Requests come in one JSON object per stdin line; replies and events go out one JSON object per stdout line. Closing stdin stops every session.

| op | args | reply |
|---|---|---|
| `clis` | none | `{ clis: [{ id, name, installed }] }` |
| `spawn` | `cli, cwd, rows, cols` | `{ session }`, or `404` (not an installed CLI), `429` (6 running) |
| `input` | `sid, data` | `{}`, or `404`, `409` (ended), `413` (over 64 KiB) |
| `resize` | `sid, rows, cols` | `{ rows, cols }` (clamped to 5..200 × 20..500, default 30 × 110) |
| `snapshot` | `sid, after` | `{ data, session }`: the scrollback after seq `after` (ring of 512 KiB) |
| `kill` | `sid` | `{}`; the session leaves the list |
| `list` | none | `{ sessions }` |

Every reply echoes `re`. A failed reply is `{ ok: false, status, error }`. Events: `{ ev: 'out', sid, seq, data }` and `{ ev: 'exit', sid, state, exit_code }`.

Security rules:
- Only the allowlisted programs start: `claude`, `codex`, `gemini`, `opencode`, each found on PATH.
- `SOLV_CLI_PTY_FAKE=<absolute file>` adds a `fake` CLI. Only the tests use it.
- No argv comes from the request.
- `cwd` must be an absolute, existing folder; otherwise the home folder is used.
- API-key variables (`STRIP_ENV`) are removed from the environment, so the CLI runs on the person's own sign-in.
- `TERM=xterm-256color` is set.

Tests: `cargo test --release -p solvarium-cli-pty` (unit tests, plus `tests/fake_cli.rs`, which drives `/bin/cat` and `/usr/bin/env` in a real PTY).

## Node proxy (app/cliPty.mjs)

The local dev and preview server mounts it as the `cliPty` vite plugin. It starts the sidecar lazily: `SOLV_CLI_PTY_BIN`, or else `engine-rs/target/release/solvarium-cli-pty`.

Routes:
- `GET /api/agents/cli`: the probe. `200` shows the CLI Terminal (`cliStudioVisible`).
- `GET` / `POST /api/agents/cli/sessions`
- `GET` / `DELETE /api/agents/cli/sessions/:sid`
- `POST .../input`, `POST .../resize`
- `GET .../stream?after=n`: SSE. A `snapshot` event comes first, then `out` / `exit`. It subscribes before taking the snapshot, so no chunk is lost between the two.

Guards:
- `sec-fetch-site: cross-site` gets 403.
- A caller that is not this computer (`isHostOwner`) gets 403.
- POST bodies must be JSON (415 otherwise) and at most 128 KiB (413).
- `sid` must match `pty-<n>`.
- Only `cli, cwd, rows, cols` / `data` / `rows, cols` reach the sidecar.
- No sidecar built: `503 pty_unavailable`, so the terminal stays hidden.

Test: `npm run test:cli-pty`. Its end-to-end case skips when the sidecar is not built.

## Local-only guard

The hosted web server (`deploy/serve.mjs`, `LOCAL_ONLY`) and the hosted API (`server/cli/routes.mjs`, `localOnlyRoutes()`) answer `501 { error: 'local_only' }` for `/api/agents/cli*` and `/api/fs/pick-folder`. The desktop sidecar can pass its own `opts.cliApi` to serve.mjs (P5).

## homeStrip.js

```text
STRIP_TABS = ['recent', 'ms', 'props', 'demos']; stripTab(stored) -> a valid tab, default 'recent' (HOD-005, board HM19).
milestoneRows(project, cpm, isoOfDay, limit = 5) -> [{ id, name, day, date, tf, crit }]   dur 0 activities the CPM solved, by early start; crit = TF <= 0.
healthRow(findings) -> { pass, warn, fail, scored, tone } | null   the DCMA findings already run (app.state.dcma); null until a run.
pendingProposals(msgs) -> [{ t, summary, edits, dash }] newest first   only proposal.status 'pending'. Accept in the strip calls v.onAgentDecide(t, true),
  the same path as ProposalCard (toolGate, commit, undo); a dashboard proposal has Review only (its own card draws the diff).
demoRows(catalog, limit) -> demos then templates; stripCounts({...}) -> the tab badges.
Pure: no DOM, fetch, storage or clock. View: app/src/views/HomeLowerStrip.jsx (tab per user in localStorage solvarium.home.strip.v1:<user>).
```

## homeDesk.js and HomeDeskChips.jsx (P3)

`app/src/views/homeDesk.js` probes `GET /api/agents/cli` once per page load and shares the result. `useDesk()` returns `{ status, clis, local, refresh }`; `local` is `cliStudioVisible(status)`, so it is true only on a 200.

`HomeDeskChips.jsx` renders three pieces, all hidden unless `local`:
- **`LocalCliSection`:** the model picker's `extra` slot (HOD-010). `cliPickRows` maps a CLI to its login provider (`LOGIN_PRESET`). A ready provider is picked through `agChat.onProvider`, as the Models tab does; one that is not signed in opens Models; a CLI that is not installed is `aria-disabled`.
- **`FolderPick`:** HOD-012. `GET` / `POST` / `DELETE /api/fs/grants` and `POST /api/fs/pick-folder`.
- **`SolvMcpChip`:** HOD-014. `GET /api/agents/cli/mcp`, the "Give to local CLIs" switch (`solvarium.home.mcp.v1`, default on, OD-Q6; P5 reads it when it starts a CLI), Open Connections (F173), and Copy MCP config with a `textarea` + `execCommand('copy')` fallback.

Folder grants live in `app/fs-grants.local.json` (gitignored). Each grant is the real path (`realpath`) of an absolute, existing directory. Grants are deduplicated, capped at 20 (409), and only this computer may use them. The native dialog is `osascript` on macOS, PowerShell `FolderBrowserDialog` on Windows and `zenity` on Linux; a cancel grants nothing.

Not built in P3:
- **Agent Skills toggles (HOD-013):** they wait for the owner's decisions D1–D4 in `docs/requirements/agent-doc-skills.prd.md`. A toggle with no skill runtime behind it would be a dead control.
- **Separate `AttachTray` (HOD-015):** the composer's existing attach + `homeRefs` cards already cover it.

## useCliTerminal.js / HomeCliTerminal.jsx (P5)

- `useCliTerminal({ enabled })` returns `{ sessions, sid, cur, buf, err, busy, size, start(cli, cwd), send(data), resize(rows, cols), stop(), pick(sid), clear(), refresh() }`.
- The current sid is kept in `sessionStorage['solvarium.home.pty.sid']`; on mount it reattaches if that session is still listed. The stream is SSE `/stream?after=0`: `snapshot` replaces the buffer, `out` appends (batched per animation frame through `mergeTermBuffer`), `exit` refreshes the list.
- `start` posts `{ cli, cwd, rows, cols, mcp: mcpOn() }`. The proxy refuses a cwd outside the grants (403). The sidecar adds the solv.* MCP only when `SOLV_CLI_PTY_MCP_NODE` / `SOLV_CLI_PTY_MCP_SCRIPT` are set in its own env (the Node proxy sets them to `process.execPath` and `server/bridge/solv.mjs`): never from a request.
- `POST /api/agents/cli/rescan` restarts the sidecar when no session runs (it reads PATH at start) and answers the CLI list.
- `keyToPty(e)` maps keys on the focused screen: Ctrl+letter to control bytes, arrows / Home / End / Delete / PageUp / PageDown to VT sequences.
- Send to Chat sets `app.state.homePrefill` with `formatTermSelectionForChat`; HomeComposer takes it into its box. Nothing is sent.
