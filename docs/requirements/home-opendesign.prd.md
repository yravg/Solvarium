# PRD: Home Tab Open-Design & Interactive CLI Studio (HOD)

Owner: Enrico. Status: **Approved 2026-11-28** (owner: "CONTINUE with all recommendation" — PRD, boards HM19–HM24 and the recommended default of every `OD-Q1`–`OD-Q6`). Phase 1 in progress.
Builds on: [home-tab.prd.md](home-tab.prd.md) (`HOM-001`–`HOM-114`), [home-hub.prd.md](home-hub.prd.md) (`HUB-001`–`MOD-012`), and Clausarium's shipped Open-Design / Claude Desktop Home reference (`S02.jsx`, `docs/handoff/2026-11-26-home-cli-chat-revamp.md`).
Roadmap: [../roadmap/home-opendesign.md](../roadmap/home-opendesign.md).
Handoff: [../handoff/home-opendesign.md](../handoff/home-opendesign.md).
Canvas: `docs/design/home-tab-canvas/project/` (version 6, boards `HM19`–`HM24`).

> **Phase 0 Gate (passed 2026-11-28):** No app code is written until the owner approves this PRD, resolves open decisions (`OD-Q1`–`OD-Q6`), and signs off on canvas boards `HM19`–`HM24`.

---

## 1. Problem & Goal

Solvarium's Home tab (`HomeTab.jsx`, `HomeComposer.jsx`, `HomeThread.jsx`) already provides a clean landing page, schedule drop/import check, inline chat thread, billing/BYOK model picker, and the Home menu bar + side menu. However, planners working locally on desktop/Tailscale still bounce between Solvarium, their OS file explorer, and external CLI terminals (Claude Code, Codex, OpenCode, Gemini CLI, Kimi) when inspecting schedule files, running scripts, or reviewing multiple schedule screens beside a chat.

Clausarium proved an **Open-Design / Claude Desktop** 3-stage Home pattern (`Landing` → `Active Chat + Split Work Area` ↔ `Interactive CLI Terminal Studio`) that keeps every file, screen, browser preview, and local CLI session inside one calm workspace.

**Goal:** Bring Clausarium's 3-stage Open-Design Home UX and Live CLI Studio into Solvarium—adapted 100% to Solvarium's scheduling domain, design tokens (`app/src/styles.css`), `F<n>` window system, `solv.*` MCP bridge, offline `Skedy · Rules` fallback, and hard Accept-proposal safety rule—without removing a single existing Solvarium control.

---

## 2. Domain Mapping (Clausarium → Solvarium)

| Clausarium Concept | Solvarium Equivalent | Notes |
|---|---|---|
| 3-stage Home (`S02.jsx`: Landing / Chat / Terminal) | 3-stage Home (`HomeTab.jsx`: Landing / Chat + Work Area / CLI Terminal) | Preserves Home menu bar, collapsible side menu, `ModBands`, `HomeKpiWarn`, `HomeFirstLook` |
| `HomeModeBar` (Chat ↔ CLI Terminal) | `HomeModeBar` (Chat ↔ CLI Terminal) | Segmented tablist above composer/stage; live green dot + running pill when a PTY is active; hides Terminal launch in cloud SaaS mode |
| `ChipPick` (Unified Engine Picker) | Unified `ModelPicker` (Local CLIs + API Providers + Auto / Rules) | Merges Local CLIs (`cli:<id>`) with Solvarium's existing `Auto`, Credits, BYOK, Compare, and `Skedy · Rules` fallback; 1-click "Terminal" launch icon per installed CLI |
| `FolderPick` (Folder grants) | `FolderPick` (Project & schedule folder grants) | Grants local directories (XER/XML/XLSX/Spider folders) to Skedy/CLI/Files tab in local/desktop mode; disabled with tooltip in cloud SaaS mode |
| `SkillsPick` (Anthropic Agent Skills) | `SkillMenu` + Agent Skills toggle | Preserves existing Solvarium `SkillMenu` presets; adds toggleable Agent Skills (`xlsx`, `docx`, `pdf`, `pptx`, schedule-review skills) |
| `DesktopCommanderChip` | `SolvMcpChip` (`solv.*` MCP Bridge) | Shows live `server/bridge/mcp.mjs` (`solv.*`) connection status (30+ scheduling tools: CPM, level, health, Monte Carlo, scenarios); clicking opens Connections / MCP setup |
| `AttachTray` + `useComposerDrop` | Unified `AttachTray` + `HomeDrop` / `HomeImport` | Schedule files (`.xer`, `.xml`, `.p6xml`, `.sprj`, `.sm`, `.xlsx`, `.csv`) still route to `importFile(file, { preview: true })` check; reference files/folders attach as `homeRefs` cards (fan-out stack > 4) |
| `HomeLowerStrip` (Recent COPs / Clocks / Comments / Projects) | `HomeLowerStrip` (**Recent Schedules** Cards\|Table / **Milestones & KPIs** / **Pending Proposals** / **Demos & Templates**) | Defaults to Recent Schedules (Cards with live activity thumbnails \| Table switch, `HOM-031`), preserving `Go to Plan →` |
| `HomeWorkPane` (`42/58` split, pinned `Files` tab, `+` picker, `WEB` tab, viewport/zoom, Pop-out) | `HomeWorkPane` (`42/58` split, clamped `28%–62%`, pinned `Files` tab, `+` picker, `F<n>` screens, `WEB` tab, viewport/zoom, Pop-out) | Extends `HUB-001`–`HUB-010`: every Solvarium screen keeps its permanent `F<n>` number; Pop-out opens the real `F<n>` float or main tab via `app.wsOpen(id, props)` |
| `HomeFilesView` (Mini Crafts folder tree) | `HomeFilesView` (Schedule & Granted Folder Tree) | Scoped to granted folders + project files; filters: All / Schedules (`.xer/.xml/.sprj/.sm`) / Excel / PDF / Docs; clicking a schedule offers Import/Preview or GridCraft (`F182`) |
| `HomeCliTerminal` (`useCliTerminal`, `home-cli.js`) | `HomeCliTerminal` (Interactive PTY Studio) | 2D VT100 cell-grid ANSI renderer (`?1049h`/`?1049l`), multi-session switcher, CWD bar, inline Claude Code PTY sign-in, Solvarium-aware slash chips (`/health`, `/critical`, `/help`, `/model`, `/compact`, `Inspect <schedule>`), `Send to Chat` |
| `home-side.js` (Auto-hide side menu) | `home-side.js` integrated into `HomeTab.jsx` | Auto-hides left side menu when Chat thread, Work Area, or CLI Terminal is active; manual Hide/Show always wins and persists per user |

---

## 3. Hard Invariants (Non-Negotiable)

1. **Zero Controls Removed:** Every existing control in `HomeTab.jsx`, `HomeComposer.jsx`, and `HomeThread.jsx` stays live and reachable (Menu bar, Side menu, BillingSwitch, Credits/BYOK, Compare, Web search, ModSlash `/`, Open in Assist, Undo, Proposal Accept/Reject).
2. **Accept-Proposal Rule (`HOM-055`, `HUB-023`):** Neither Skedy, nor a Local CLI (`cli:<id>`), nor `solv.*` MCP tools, nor a SolvaMod may directly mutate the open schedule. Every edit intent passes through `normalizeArgs → resolveEditIntent → ProposalCard → Accept` (one undoable step).
3. **Offline Rules Fallback (`HOM-012`, `HOM-063`, `X-001`):** With no internet, no API key, and no local CLI installed, Home works fully offline using `Skedy · Rules` + deterministic feature catalogue + local schedule importers + `F<n>` screens in the Work Area.
4. **`F<n>` Workspace Window Rules (Owner Rule 18-Nov-2026):** Every screen opened in or popped out from the Work Area keeps its permanent `F<n>` code (never changed or reused; new windows take the next free number `F202+`, guarded by lock-file test), displays `F<n>` in its title, supports float/drag/resize/min/max/dock, favourite star, and `r=F<n>` URL reload.
5. **Tokens Only & Clean Data:** 100% CSS custom properties from `app/src/styles.css` (zero raw hex/px outside tokens, passing `npm run test:design-tokens`). Zero client names, project codes, or private files in code, tests, docs, or canvas renders.
6. **Cloud SaaS vs Local/Desktop Security Boundary:** Local OS PTY terminals (`/api/agents/cli/sessions/*`) and native OS folder pickers (`/api/fs/pick-folder`) are **strictly local-host / Tauri desktop / single-user Tailscale desk only**. On multi-tenant cloud SaaS (`solvarium.yraveragehub.io`), these endpoints are disabled (`501 local_only`) and the UI degrades gracefully (hiding or marking Local CLIs as "Desktop app required").

---

## 4. Functional Requirements

Priority: `P0` = required for initial release; `P1` = fast follow; `P2` = future.

### 4.1 3-Stage Home & Auto-Hide Side Menu (`HOD-001`–`HOD-009`)

| ID | P | Requirement | Acceptance Criteria |
|---|---|---|---|
| `HOD-001` | P0 | Home operates in three seamless stages: **Landing** (idle), **Active Chat + Work Area** (split), and **CLI Terminal Studio**. | Switching between Chat and CLI Terminal via `HomeModeBar` preserves active chat messages, composer draft, open Work Area tabs, and running PTY sessions without reload. |
| `HOD-002` | P0 | `HomeModeBar` renders a segmented `role="tablist"` (`Chat` \| `CLI Terminal`) plus right-aligned status metadata (`N local CLIs ready`, or a clickable live-dot pill `<CLI> running`). | Clicking `CLI Terminal` switches to Terminal stage; clicking the running pill from Chat jumps directly to the active PTY session. In cloud SaaS mode without local bridge, shows a non-blocking "Desktop CLI" info state. |
| `HOD-003` | P0 | Auto-hide left side menu (`core/home-side.js` state machine): automatically collapses when Chat thread, Work Area, or CLI Terminal is active, leaving a slim reveal strip (`Show Home side menu`), and restores when returning to idle Landing. | Manual `Hide` persists across reloads and never auto-reopens. Manual `Show` during an active chat/terminal keeps it open for that session (`dismissed: true`) and re-arms auto-hide once idle. Unit-tested in pure core. |
| `HOD-004` | P0 | Landing hero keeps time-of-day greeting (`HOM-006`), schedule context line (`HOM-005`), `HomeKpiWarn`, `HomeFirstLook`, and `ModBands`. | All existing `test:home-tab` assertions remain green. |
| `HOD-005` | P0 | `HomeLowerStrip` replaces the un-tabbed Recent block on Landing with a 4-tab underline strip: **Recent Schedules** (default, Cards\|Table switch + `Go to Plan →`), **Milestones & KPIs** (overdue/upcoming milestones & DCMA flags), **Pending Proposals** (count badge, Accept/Review links), and **Demos & Templates**. | Switching tabs is instant, keyboard-accessible (`role="tablist"`), and preserves `Cards \| Table` preference per user (`HOM-031`). |

### 4.2 Unified Engine Picker, Folder Grants, Skills & `solv.*` MCP (`HOD-010`–`HOD-019`)

| ID | P | Requirement | Acceptance Criteria |
|---|---|---|---|
| `HOD-010` | P0 | Unified Engine Picker (`buildEngineMenu` / `resolveCurrentEngine` in `core/home-cli.js`) combines **Local CLIs** (Claude Code, Codex, OpenCode, Gemini, Kimi, Hermes, Cursor Agent, Pi) and **API Providers** (Auto, Server Credits, BYOK, Compare, offline `Skedy · Rules`) in one popover. | Installed CLIs sort first with active runner on top and auth status badge (`Signed in`, `Sign in`, `Installed`, `Not installed`). Selecting `cli:<id>` routes GUI Chat turns to that local CLI; clicking its inline Terminal icon launches an interactive PTY session in one click. |
| `HOD-011` | P0 | Direct `cli:<id>` GUI Chat streaming: sending a message while a Local CLI is selected streams output into the standard `HomeThread` (with NDJSON partial token + tool-call streaming for `cli:claude`). | Schedule edit suggestions returned by `cli:<id>` still route through `resolveEditIntent` → ProposalCard → Accept; direct schedule mutation is impossible. |
| `HOD-012` | P0 | `FolderPick` popover in the composer lets planners grant local folders (native OS picker, Project root, Browse dialog, Upload folder, Paste path, Recent folders) and revoke any grant with one click. | Granted folders appear in the chip label (`<name>` or `<name> +N`), scope the Work Area's pinned `Files` tab, and pass as `cwd` / context to Skedy and CLI Terminal. |
| `HOD-013` | P0 | `SkillsPick` integrates with existing `SkillMenu`: keeps Solvarium's scheduling presets and adds toggleable Agent Skills (`xlsx`, `docx`, `pdf`, `pptx`, schedule-audit) with persistent on/off state. | Toggling a skill persists and shows `Skills · N` count on the chip; offline mode disables server-only skills with a clear tooltip while keeping local presets live. |
| `HOD-014` | P0 | `SolvMcpChip` shows active `solv.*` MCP bridge status (`server/bridge/mcp.mjs`) when enabled (e.g., `solv.* MCP · 30 tools`) and opens Connections / MCP settings on click. | Hidden when bridge is off or unavailable; when on, injected into Local CLI sessions so CLIs can call read-only `solv.schedule.*` and `solv.changeset.preview` tools. |
| `HOD-015` | P0 | Unified `AttachTray` + drop overlay: dropping or attaching schedule files triggers the existing `importFile(file, { preview: true })` check inside the composer (`HOM-021`–`027`); non-schedule files/folders appear as animated attachment cards (fan-out stack when > 4, respects `prefers-reduced-motion`). | Every existing import guard test (`HOM-060`, `HOM-061`) stays green; dropping multiple reference files shows removable cards with status text. |

### 4.3 Resizable Right Work Area & Pinned Files Tab (`HOD-020`–`HOD-034`)

| ID | P | Requirement | Acceptance Criteria |
|---|---|---|---|
| `HOD-020` | P0 | Active Chat stage splits horizontally into **Chat column (left)** and **Work Area (right)** with a draggable divider (`42% / 58%` default, clamped `28%–62%` via `clampSplitPct`, persisted per user). | Dragging divider resizes smoothly with 0 horizontal overflow; double-clicking resets to `42/58`; keyboard arrow resize supported on `role="separator"`. |
| `HOD-021` | P0 | Pinned **Files** tab (`FILES_TAB`, `DIR` badge, non-closable) auto-opens as tab #1 when a chat becomes active (unless explicitly dismissed by user in that session) and auto-refreshes when a chat turn ends. | Renders `HomeFilesView`: granted folder scope chips, expandable folder tree (`+`/`-`, recursive counts, Expand/Collapse all, With files only, Schedules only), category pills (`All`, `Schedules`, `Excel`, `PDF`, `Docs`), search, and one-click open/import. |
| `HOD-022` | P0 | Up to 8 tabs in Work Area (`openWorkTab` / `closeWorkTab` in `core/home-work-tabs.js`), each with kind badge (`DIR`, `F<n>`, `SCH`, `XLS`, `DOC`, `WEB`), title, and close `×` (except pinned `Files`). | Clicking a Solvarium `F<n>` feature chip, `HomeStarts` item, or file opens it in a Work Area tab without leaving Home. |
| `HOD-023` | P0 | Rich `+` Picker popover (outside scrolling tab strip so never clipped): search input, category pills (`All`, `Screens`, `Schedules`, `Excel`, `PDF`, `Docs`), `CREATE NEW` (`New Browser`, `New Sheet (GridCraft F182)`, `New Schedule`), `OPEN SCREEN` (Solvarium `F<n>` screens: Gantt, SolvaHealth F85, Calendars F03, Resources, Monte Carlo, DCMA, etc. with `Open` badge), and `OPEN A FILE` (recent files from `HomeFilesView`). | Typing filters screens and files live; `Esc` or outside click closes popover. |
| `HOD-024` | P0 | Top-right Work Area action bar: `Browser` button (opens new `WEB` tab), `Export` / Download button (when a file tab is active), `Pop-out ↗` button (moves `F<n>` screen to a floating window or main tab via `app.wsOpen`, preserving `r=F<n>` URL; opens external URL in new browser tab for `WEB`), and `Close Work Area ✕`. | Pop-out never reloads state unnecessarily and obeys `F<n>` window rules. |
| `HOD-025` | P0 | Work Area sub-toolbar (Row 2, shown for non-Files tabs): `Reload ↻`, URL bar (`normalizeBrowserUrl` + `Go`) for `WEB` tabs or `F<n>` route pill for screen tabs, and **Viewport / Zoom controls** (`Full 100%`, `Desktop 1280px`, `Tablet 820px`, `Phone 390px`, plus `75% / 90% / 100% / 125%` zoom). | Changing viewport/zoom scales the active tab preview cleanly inside the pane without causing page-level horizontal overflow. |
| `HOD-026` | P0 | Coexistence with Session Rail (`HM17` / `SES-001`): when both Work Area and Session Rail are open on wide viewports (≥1440 px), Session Rail collapses to its 40 px icon strip by default so Chat + Work Area keep full breathing room; clicking the rail icon expands it. | Zero overlap, `scrollWidth <= innerWidth + 2`. |

### 4.4 Interactive CLI Terminal Studio (`HOD-035`–`HOD-046`)

| ID | P | Requirement | Acceptance Criteria |
|---|---|---|---|
| `HOD-035` | P0 | `HomeCliTerminal` provides a live interactive PTY terminal inside Home with CLI selector (`Claude Code`, `Codex`, `OpenCode`, `Gemini`, `Kimi`, `Hermes`, `Cursor Agent`, `Pi`), auth badge, running/exited state pill, and `Start CLI / Restart`, `Stop`, `Clear`, `Copy`, `Send to Chat` actions. | Copy works on both HTTPS and plain HTTP (`navigator.clipboard` + hidden `textarea` + `execCommand('copy')` fallback). |
| `HOD-036` | P0 | Pure 2D VT100 cell-grid ANSI renderer (`parseAnsi` in `core/home-cli.js`) supporting SGR colours mapped to Solvarium CSS token classes (zero raw hex), `\r` overwrites, `\b`, cursor positioning, erase sequences, and alternate screen buffer (`?1049h` / `?1049l`). | Passes pure unit tests for SGR tokens, spinner overwrites, alt-screen enter/exit, and bounded 200K char ring buffer. |
| `HOD-037` | P0 | Multi-session persistence & switcher: reloading the page auto-reattaches to running PTY sessions (`GET /api/agents/cli/sessions`); when ≥2 sessions run, a session switcher bar lists each (`<name> · <last4>`) with `aria-pressed`. | Switching sessions replays the buffered stream cleanly via `GET /api/agents/cli/sessions/{id}/stream?after=0`. |
| `HOD-038` | P0 | Solvarium-aware slash chips bar: `/help`, `/model`, `/compact`, `/status`, `/clear`, `Ctrl+C`, plus a schedule-aware prompt chip (`Inspect <schedule name>` or `Inspect folder`). | Clicking a chip sends the exact command + `\r` (or `\u0003` for `Ctrl+C`) to the active PTY stdin. |
| `HOD-039` | P0 | Inline Claude Code PTY sign-in flow: when Claude Code is installed with `auth === 'required'`, an inline banner offers `Sign in with Claude Code`, opens the OAuth URL, accepts the pasted sign-in code, and refreshes CLI status on completion. | Works without leaving Home; Cancel cleanly aborts the sign-in PTY. |
| `HOD-040` | P0 | `Send to Chat` button formats the plain-text terminal output (`formatTermSelectionForChat`) into a markdown code block, switches `HomeModeBar` to `Chat`, and pre-fills the composer draft (never auto-sends without user action). | User can review, edit, and press Enter to ask Skedy to summarize or draft a schedule proposal from the terminal output. |
| `HOD-041` | P0 | Command input bar supports Enter to send, Shift+Enter for newline, Up/Down command history (50 entries), `Ctrl+C` (SIGINT when input empty), and `Esc` (`\u001b`). | Keyboard-only navigation works without trapping focus. |

### 4.5 Responsive 1024 px, Empty, Offline & Error States (`HOD-050`–`HOD-056`)

| ID | P | Requirement | Acceptance Criteria |
|---|---|---|---|
| `HOD-050` | P0 | **1024 px narrow layout (`HOM-080`, `HUB-006`):** Side menu starts closed; `Start from` switches to 2 columns; Work Area slides over as a right drawer (`≤ 90%` width, dimmed scrim, `Esc` closes and restores focus); `HomeModeBar` and composer chips wrap cleanly with `0` horizontal overflow. | Verified at `1024 × 768` in Playwright (`scrollWidth <= innerWidth + 2`, `0` clipped controls). |
| `HOD-051` | P0 | **No-project state (`HOM-040`–`043`):** Schedule chip reads `No schedule`; schedule-dependent starts are `aria-disabled` with reason; Work Area screen tabs requiring a schedule show `Needs an open schedule` with `Open a schedule`; CLI Terminal still works on granted folders. | Matches `HM06` and `HM24` boards. |
| `HOD-052` | P0 | **Offline `Skedy · Rules` fallback (`HOM-012`, `HOM-063`):** When API providers and local CLIs are unreachable, engine chip reads `Skedy · Rules`, a polite status note explains why, and rule-engine + feature-catalogue answers continue working. | Verified with network blocked. |
| `HOD-053` | P0 | **No-CLI-installed state:** Selecting an uninstalled CLI in Terminal stage shows a clean card with install command, `Copy` button (with HTTP fallback), `Rescan CLIs`, and `Open Models`. | Matches `HM24` board; `Start CLI` stays disabled with tooltip. |
| `HOD-054` | P0 | **Accessibility & i18n (`HOM-070`–`082`, `X-002`):** Every new string lives in `app/src/i18n/ws/home.js` (`ws.home.od.*`) in EN and ID; keyboard tab order, ARIA roles (`tablist`, `dialog`, `separator`, `alert`, `status`), 4.5:1 contrast, and `prefers-reduced-motion` hold. | `test:jsx-literals`, `test:i18n-parity-rows`, `test:a11y-i18n`, `test:design-tokens` all pass. |
| `HOD-055` | P0 | **Bundle budget (`X-003`):** `HomeWorkPane`, `HomeFilesView`, `HomeCliTerminal`, and `FolderPick` lazy-load on demand so initial bundle stays within `test:perf-budget`. | `npm run test:perf-budget` stays green. |
| `HOD-056` | P0 | **New tab & Feature Registry (`X-004`):** Each shipped phase adds `whatsNew.js` entries and updates `docs/registry/features.json` without changing existing `F<n>` numbers. | `test:whatsnew-rule` and F-number lock test pass. |

---

## 5. Open Decisions for Owner Review

| # | Question | Blocking? | Recommended Default |
|---|---|---|---|
| `OD-Q1` | **Backend PTY host:** Build the interactive PTY engine as a small Rust sidecar/crate (`engine-rs/crates/solvarium-cli-pty` using `portable-pty` 0.9, proxied by Node `server/cli/` locally & embedded in Tauri desktop), or a pure Node `node-pty` module in `server/cli/`? | Yes (for P1) | **Rust crate/sidecar (`portable-pty` 0.9)** — matches Clausarium's battle-tested `cli_term.rs`, gives zero native-addon rebuild pain across Node versions, and compiles directly into Tauri 2 desktop (`solvarium-desktop`). |
| `OD-Q2` | **Cloud SaaS (`solvarium.yraveragehub.io`) CLI Terminal tab:** Hide the `CLI Terminal` segment completely when running on multi-tenant cloud SaaS, or show it disabled with a "Available in Desktop / Local Desk" badge? | Yes (for P2) | **Hide on cloud SaaS** (cleanest UX, zero dead controls), and show automatically on `localhost`, Tailscale local desk, and Tauri desktop when `/api/agents/cli` answers `200`. |
| `OD-Q3` | **Landing `HomeLowerStrip` tabs:** Confirm the 4 tabs: `Recent Schedules` (default, Cards\|Table), `Milestones & KPIs`, `Pending Proposals`, `Demos & Templates`. | No | Keep these 4 tabs; `Recent Schedules` stays default so `HOM-031` is preserved verbatim. |
| `OD-Q4` | **`HomeWorkPane` default open behaviour:** Auto-open the pinned `Files` tab on the first chat message (Clausarium behaviour), or wait until the user clicks a screen/file/`+` button? | No | **Auto-open pinned `Files` tab** on wide screens (≥1280 px) when a chat starts, unless the user closed it (`workDismissed`); never auto-open at `< 1100 px`. |
| `OD-Q5` | **Work Area `F<n>` rendering:** Render Solvarium `F<n>` screens natively inside `HomeWorkPane` via the existing `WindowHost` dock zone (`HUB-001`, zero iframe overhead, live shared state) and use an `<iframe>` only for `WEB` Browser tabs? | Yes (for P3) | **Native `WindowHost` dock zone for `F<n>` screens + `<iframe>` for `WEB` tabs only.** Faster, instant shared schedule state, and 100% faithful to `HUB-001` & `F<n>` rules. |
| `OD-Q6` | **Local CLI `solv.*` MCP auto-injection:** Automatically pass Solvarium's local `solv.*` MCP bridge config to launched Claude Code / Codex PTY sessions when the `solv.* MCP` chip is ON? | No | **Yes**, read-only + `solv.changeset.preview` tools by default; any schedule write remains proposal-only (`Accept` in Solvarium). |
