# Home as hub: live handoff

PRD: [../requirements/home-hub.prd.md](../requirements/home-hub.prd.md) (HUB-, SES-, MOD-, X- rows). Branch `claude/home-hub` (starts at 6789e2c, on top of the Home tab work of PR 17). Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA, version 5.

## State (2026-11-02)

Phase 0 done: the owner approved canvas version 5 on 2026-11-02 and took the recommended defaults for Q1 to Q6. Questions from now on go to the delivery manager (`solvarium-manager`, `bash tools/manager.sh` or the agent), who answers for the owner with the recommended default and best practice. `claude/kind-lovelace-ipayzf` (bundle work) is merged in.

| Phase | Scope | State |
|---|---|---|
| 0 | Canvas boards HM16 to HM18, owner answers Q1 to Q6 | approved 2026-11-02 |
| 1 | Work pane HUB-001 to 008, HUB-010, HUB-024 | built 2026-11-02 (see Phase 1) |
| 2 | Catalogue HUB-020 to 023, Session rail SES-001 to 008 | merged 2026-11-02 (catalogue fa911e9, rail a801525) |
| 3 | SolvaMods MOD-001 to 008, Mods screen, Safe mode | merged 2026-11-02 (08ee0af); MOD-009 / 010 (P1) open |
| 4 | P1 rows (HUB-009, 025, 026 rest; SES-009, 010; MOD-009, 010, 011) | merged 2026-11-03 (agent 0bc17ab, mods d0fae5a, rail 4071799) |

## Home chat inline (2026-11-03, branch `claude/home-chat-inline-c79863`)

Owner feedback 2026-11-03: the Home chat box outline is hard to see; a chat sent from Home should continue in the centre of Home, as in Claude Code. Board (Before = live app, After = on tokens): https://claude.ai/artifact/UkHgrxVMht4frMH3W39jPR. The manager approved the design for build with conditions C1 to C5 (logged in its `.checkpoints/manager.md`).

- HC1 outline (`home-page.css`): `.home-cmp` border 1 px `color-mix(in srgb, var(--muted) 75%, var(--surface))` (#8A8A8A: 3.45:1 on white; 4.56:1 in dark, which is the root invert filter); focus = accent border plus a 1 px accent ring. No hex literal; the drop highlight hides the border.
- HC2 thread: `HomeComposer` gains `onSent`; `HomeTab` then switches the centre column to the thread (`.home-thr`, `data-testid=home-thread`). The composer keeps its place in the React tree, so its turn tracking (Retry, Stop, outcome line, Open chips) survives the switch; it sticks to the foot of the view. `views/HomeThread.jsx` (lazy chunk) lays out `v.agMsgs` with Assist's own pieces imported from `AgentTab.jsx` / `AgentBits.jsx` (ProposalCard flat, Markdown, StepsFold, ProcessingSteps, MatchRows, AgentCards, Thumbs, RefChips, MsgTools); sends, Accept and Stop go through `v` (one chat engine, one session in `agent/sessions.js`, args still through normalizeArgs then resolveEditIntent). `role=log` on the thread (C1). Bar: Home (back to the hub, session kept, focus to the composer), title = the first question, Open in Assist, New chat (`v.onAgSessionNew`, disabled while a turn runs). The hub shows "Back to the chat (n messages)" while the session has turns. Thread mode is local to HomeTab: leaving the Home tab and coming back shows the hub with the Resume link.
- Not touched: `AgentTab.jsx`, `agentChat.js`, `DockAgent.jsx` (stale claim `claude-chat-tab`, no uncommitted work in that worktree); the floating Skedy button stays, the sticky composer pads 60 px under it when it shows.
- Tests: `test:home-thread-ui` 36/36 (new, browser, NOT_IN_CI like the other Home UI suites: C4 asked for test.yml, but the repo rule keeps dev-server suites local); `test:home-tab-ui` 157/158 (the red one is `navigator.clipboard.readText()` in headless Chromium, the import error panel's Copy details, untouched here); `test:home-pane-ui` 46/46; `test:session-rail-ui` 47/47; `test:solvamods-ui` 51/51. Fast gate (`run-tests.mjs`): 498/501; `home-pane` (wsOpen queue, 2) and `analysis-i18n` (1) fail on the base commit too, `deploy` passes alone (399). a11y-i18n, locale-parity, jsx-literals, i18n-parity-rows, dead, surface, build green.
- Follow-ups: at 1024 px the hint hides and Send no longer sits at the right end of the composer row (before this change too); the thread title is the session's first question.

## Phase 4 (merged 2026-11-03)

- Skedy (0bc17ab): HUB-009 the open pane tab is in the answer and the grounding (`paneFeature`); HUB-025 "Open <feature> and <edit>" opens the screen and fills ONE proposal (edit through `resolveEditIntent`, gated as T1, Accept is one undo step; the holiday-calendar example has no edit intent, so it is not the flow); HUB-026 104 of 174 screens get an Indonesian name; MOD-011 mod panels are catalogue records; HUB-024 Open chips in Assist (float there). `test:catalogue` 64.
- Mods (d0fae5a): MOD-010 Critical path watcher, a fourth first-party pack (`app/extensions/cp-watcher`, T0 band on `cpm.solved`, off until installed); MOD-009 Make a mod from one sentence: three offline templates (band, slash command with a table, panel with a list), a model only fills template settings, validated, preview in Mods, install through the Store consent. Store counts 3 -> 4; run `node scripts/build-extensions.mjs` after a pack change. The finish band compares with the first finish it saw (mods cannot read a baseline yet). `test:solvamods` 125, UI 51/51.
- Rail (45dd72d, 2c755a3, 4071799): SES-010 all schedules, search, Pin; SES-009 sync through the organisation storage under a per-user record `session/u.<user id>` with a 409 merge by session id; the server (`server/records.mjs`) makes that record private: another member, the org owner and a server admin get 403, lists show only the caller's own; legacy `session/all` untouched. Jobs carry the session id where Skedy starts them (optimize only today).
- Owner decision 2026-11-03: chat sessions are excluded from the organisation data export (`server/account.mjs`, the ZIP README says so) and from operator access (`server/operator.mjs`: not in the list, a read is 404 and writes no audit row). Tests: `test:server-account`, `test:server-operator`. Server backups (disaster recovery) are unchanged.
- Not run here: PostgreSQL (`test:server-pg` skips without a `postgres://` DATABASE_URL); records have no PostgreSQL-specific path.

## Next (follow-ups)

- P2 rows are designed for only (HUB-011 split pane, SES-011 shared read-only session, MOD-012 company store review); no build planned.
- Follow-ups found while building: a one-line `purpose` per feature descriptor (catalogue answers read better); 56 windows wider than 560 px (fix their layouts, then lower `minW` with `scripts/audit-pane-width.mjs --write`); connection state for P6 / MS Project / Excel / Spider in the rail; levelling and other jobs tagged with the session id (only optimize carries it).

## Phase 3: SolvaMods (merged 2026-11-02, 08ee0af)

- MOD-001 `validateManifest` checks `contributes` (homePanel, band, statusItem, slashCommand, homeMenuItem); MOD-002 `plugins/viewTree.js` + `views/mods/ModView.jsx` render view data as text only; MOD-003 mod runs use caller `'mod'` capped at T1 (`agent/tiers.js`), commit without Accept gets SCOPE_DENIED; MOD-004 F171 consent shows points and tier, Q3 enforced in `installPackage` (T2 / T3 need an admin); MOD-005 Mods screen F184 (opens in the work pane), Safe mode per user; MOD-006 2 s budget, a crash stays in its band or panel with Disable mod; MOD-007 `/` in the Home and Assist composers lists `/health`, `/critical`, `/summary` (presets through the normal agent path) and the mods' commands; MOD-008 offline install from `.solx`.
- Points: band at the top of the Home column, status item in ShellChrome, "From mods" group in the Home menu tabs, `homePanel` as runtime window `x:<key>:panel-<id>`. All lazy; with no mod installed the mod host does not load.
- Open: MOD-009 Make a mod and MOD-010 example mod (P1). A mod proposal follows the extension path, so auto-apply mode (if a planner turned it on) auto-accepts it as for extension hooks today. A slash command that returns a view shows as text in the Assist thread. The manifest keeps the existing key / scopes / commands names (HM18's sample used id / permissions / main).
- Tests: `test:solvamods` 78 (CI), `test:solvamods-ui` 31/31, plg / ext node suites green.
- Merge fix (startup): since WindowHost is lazy (bundle work bf21842), a `wsOpen` before it mounts found no feature and toasted "unknown feature" (`test:plg-install-ui` timed out). `wsOpen` now queues until `wsSetFeatureList`, which runs the queue after the render; `test:plg-install-ui` passes.

## Phase 2b: the Session rail (merged 2026-11-02, a801525)

- Core `workspace/logic/sessionRail.js`, view `views/SessionRail.jsx` + `session-rail.css` (prefix `srl-`), strings `i18n/ws/rail.js`; React.lazy from one slot in `HomeTab.jsx`. The rail portals itself into the shell's right edge slot (`.ws-edge-slot[data-edge=right]`), so it sits after the work pane; WindowHost untouched by it.
- `agent/sessions.js` gains an additive `patch(id, fields)` (status, pinned, paneTabs, outputs, changes); old records read as done, unpinned, empty. Accept / Reject call `app.agentDecide` (the proposal card path; Accept bumps editRev by exactly 1). Compact keeps the first question, pending proposals and the last 2 turns, one rules summary turn for the rest. `cancelJob` moved to `activityFeed.js`, shared with the activity centre.
- Open: Connectors reads model providers and started extensions only (P6 / MS Project / Excel / Spider have no connection state); Changes shows guard warnings, not a per-proposal DCMA score; context window per provider assumed (200k / 128k / 8k), tokens = chars / 4; jobs carry no session id, so Background tasks lists every running job.
- Merge fix: with the pane, the rail and the side menu open the Home menu bar overlapped. The menu bar now folds on the Home page's own width (`usePageWidth`, two groups below 800 px), and the pane overlays when docking it would leave Home under 600 px (`overlay(hostW, paneW, railW)`, `PAGE_MIN`).
- Tests: `test:session-rail` (CI), `test:session-rail-ui` 38/38, `test:home-pane-ui` 38/38 with the rail present.

## Phase 2a: the feature catalogue (merged 2026-11-02, fa911e9)

- `app/src/agent/catalogue.js` (pure, deterministic): 197 records from the descriptors, commands, Home menu and What's new; `findFeature`. Browser wiring `agent/catalogueApp.js`, loaded with `import()` from `agentChat.js` (a separate 8.9 KB chunk; the entry grew 356 bytes gzip).
- HUB-021: with no model the rule path answers where / how / what is / which / open questions (EN and ID) and sets `opens`, so Home shows the Open chip. Live check: "Where do I set public holidays?" names Calendars (F03) with Open Calendars.
- HUB-022: matching records go into an APP FEATURES grounding block; a model answer naming an unknown F/U id is replaced by the offline answer. `evalset.js` has 8 catalogue cases. HUB-023: a model edit tool call on a feature question becomes a pending proposal (test).
- Q5: edition-locked features are named with the lock reason and an Upgrade hint and get no Open chip.
- Open: most purposes are the category sentence (descriptors have no one-line `purpose`); feature names stay English in ID (HUB-026 partial); Assist shows no chip for `opens` yet.
- Tests: `test:catalogue` 37 (CI), `test:agent` green.

## Phase 1: the work pane (built 2026-11-02)

- The pane is the dock zone `home` of the window system (`workspace/logic/dock.js`: `ZONES`, `DOCK_DEFAULT.home` 560, width 420 px to 60 % of the window). No second window manager: tabs, Close, Pop out (the active tab only, `wsFloat`), resize and the layout store are the existing ones. `WindowHost` renders the zone on Home only (Q2); its tabs stay stored on the other tabs.
- Rules are pure in `workspace/logic/homePane.js`: `paneRoute` (on Home a plain `wsOpen` lands in the pane; an explicit mode, another tab, U01 and action features keep today's behaviour; a descriptor `minW` wider than the pane opens a float with a note, Q6), `needsSchedule` (by category, or descriptor `needs`), `overlay` / `overlayWidth` (below 1100 px, at most 90 %), `tabKey`, `replyOpens`.
- HUB-002: every opener on Home goes through `wsOpen`, so the menu, side menu, starts and chips land in the pane with no change of their own. HUB-007: `NeedsSchedule` in `WindowHost` replaces the built-in sample when no schedule is open. HUB-008: the existing `LazyWindow` boundary. HUB-010: Try it here in F102. HUB-024: Open chips under the Home composer from the reply's `opens` and sources.
- Keys: Ctrl+\ hides / shows the pane, Left / Right / Delete on a pane tab, Esc to the composer (and collapses the overlay). Ctrl+W is the browser's and is not taken.
- Q6 audit: `scripts/audit-pane-width.mjs [560] [--json] [--write]` (dev server) opens every window feature in the pane and measures sideways overflow outside a scroll box. At 560 px, 56 of 170 windows clip; `--write` gave each a `minW` in its own descriptor (560 + overflow, rounded up to 10; F03 keeps its hand-set 900). On Home those open as a float with a note, or in the pane once it is widened past their `minW` (up to 60 % of the window). Re-run it after a window's layout changes. Fixing the layouts of those windows so they fit is a separate job.
- Strings: `i18n/ws/hub.js` (EN + ID), loaded by WindowHost and the Home composer.
- Verified: `test:home-pane` (pure, CI), `test:home-pane-ui` 35/35 (dev server), `test:home-tab-ui` 158/158, `test:home-tab`, `test:home-composer`, `test:workspace`, `test:ws-w1`, `test:shell`, `test:jsx-literals`, `test:i18n-parity-rows`, `test:a11y-i18n`, `test:surface`, `test:dead`, `test:whatsnew`, `test:registry`, build. `test:perf-budget` stays red: 1279 KB gzip against 1278 before this phase (+1 KB, the chip helper and strings on Home), budget 950 KB.
- Gotcha found: class names `home` and `overlay` are global in the app (`.home` page root, `.overlay` modal); the pane uses `hpane` and `ovl`.

## Canvas version 5

Three boards in a row right of HM15 (canvas note "Version 5: Home as hub"), each with Before views from the live app and notes citing PRD rows.

- HM16 Work pane (HUB-): Before New, Before a feature (Store floats over Home), Three tabs, Skedy opens it (catalogue answer + Open Calendars chip, pane resized to 760 px), New: Try it here, Too narrow (Q6), Needs a schedule (HUB-007), Load failed (HUB-008), 1024 px overlay.
- HM17 Session rail (SES-): Before (Assist history), Rail open, With work pane, Switch session, No model, Rail closed, 1024 px, Claude Code map (each Claude Code section to its Solvarium section and data source).
- HM18 SolvaMods (MOD-): Before (Store), Band + panel + status item + Skedy › From mods menu group, Slash commands, Mods screen with a contained crash, Safe mode, Install consent, Make a mod (P1), Manifest and flow.

How it was made: `docs/design/home-tab-canvas/build.mjs` (section "Version 5"). Before captures and pane bodies are the live dev server on 2 Nov 2026 with the demo Riverside Depot, `/api/auth/me` answered 404 (the app's no-API state). Pane bodies are the real windows (F85 SolvaHealth, F03 Calendars) captured at pane width with their title row cut. The page, pane frame, rail and mod views are HTML on the tokens. Verified: `build.mjs`, `render.mjs` (`errs []`, no overflow, no broken image) and every changed render read.

## Findings from the captures (input for phase 1)

- Calendars (F03) clips at 560 px and still at 760 px (interval fields). Q6's audit is needed before the pane ships; recommended default: a window below its minimum width opens as a float with a note.
- SolvaHealth (F85) with no project open shows the built-in sample as if it were the user's schedule. HUB-007 replaces that with "Needs an open schedule" in the pane.
- Today the New tab opens the What's new tour in the left panel beside Home; a feature opened from Home floats over it.

## Owner decisions (2026-11-02)

Q1 rail on the right, collapsible; Q2 pane on Home only; Q3 any planner installs T0 and T1 mods, T2 and T3 need an admin; Q4 presets become built-in slash commands; Q5 the catalogue names locked add-ins with the reason and Upgrade, never opens them; Q6 a window below its minimum width opens as a float with a note. HM17 section order: as Claude Code.

## Known limits

- The status-bar mod item on HM18 is drawn over the real capture (dashed outline says so).
- Numbers in the rail (context %, outputs, tasks) and the mod band text are a layout draft; the build reads them from the session, `buildGrounding` and `wsJobs`.
- The title row capture shows "Sonnet" on the No model view; only the composer chip was changed to Rules.
- Bundle: the bundle work landed on `claude/kind-lovelace-ipayzf` at bf21842 (initial JS 1676 → 1278 KB gzip; budget 950 KB kept, `test:perf-budget` still red; the rest is listed in `docs/handoff/home-tab.md`, "Bundle budget"). Merge that branch into `claude/home-hub` before phase 1.
- For new UI strings after that merge: strings outside the shell load after first paint (`ws/late.js`, `refreshStrings`) and Indonesian loads only when chosen. Hub strings needed at first paint go in `ws/first.js`; the rest go in late or per-window clusters. `WindowHost` and `HelpHost` are `React.lazy`.

## Window fit at 560 px (2026-11-03, owner: "fix the 56 too-wide windows next")

- The first audit counted 56 windows, but its metric was wrong: it counted tables that scroll inside their own box. Rewritten `scripts/audit-pane-width.mjs` measures three things: `over` (the window itself is wider than the pane), `lost` (content cut off by a box that clips) and `cramped` (fields under 48 px). By that count 17 windows did not fit and 43 had a `minW` they did not need, so those 43 got their `minW` back off (cf1806a).
- `.ws-pane` is a CSS size container (`container: wspane / inline-size`, `ws.css`). Each window adapts under `@container wspane (max-width: N px)`, and N is never above the smallest float width, so the full-size windows did not change (pixel-compared before and after).
- 17 fixed in three parallel branches, all merged:
  - fit-a: F01, F02, F03, F04, F06, F07
  - fit-b: F11, F15, F21, F32, F52, F60 (new shared `windows/c02.css`, class `c02-split`)
  - fit-c: the other five
- No descriptor has a `minW` now. Q6 (open as a float with a note) stays wired for a future window that needs one.
- Gate: `npm run test:pane-fit-ui` (dev server, in `NOT_IN_CI`): all 171 windows open at 560 px, none is wider than the pane, cuts content off or squeezes a field.
- HUB-007 fix found on the way (7c20457): the pane's "Needs an open schedule" card checked only for a Projects store project, so a file imported from disk still got the card. `showsNeeds(feature, datasetKey)` now shows it only while the built-in sample is loaded.
- UI suites:
  - ws-w1-ui and xlg-book-ui failed because of pane routing. They now open their windows as floats; xlg-book-ui also confirms the import through the Home composer (HOM-023). Both pass.
  - ws-c01-ui, ws-c03-ui, ws-c05-ui and ws-c06-ui fail the same way on origin/main, so they are not from this branch.
- Full-width leftovers F32, F11 and F52 fixed (d1837ab, owner 2026-11-03):
  - F32: the components table is 1300 px; Code and Disc. % are 66 px; the actions column is 120 px.
  - F11: the Team column is 56 px with a 48 px field.
  - F52: the colour swatches are 48 px.
  - `test-pane-fit-ui --only=F11,F32,F52` passes at 560, 760, 1100, 1200 and 1400 px.
- Live (2026-11-03): PR #18 was merged into main as cbb4046 and deployed to production (deploy run 173, success).
- The other 8 windows also fit at full width (PR #20). Each width floor or wrap rule moved out of its `@container` block into the base style:
  - F15 and F21: names wrap in their cells (`c02.css`).
  - F64: the chart's right margin is 36 (was 16).
  - F67: the round picker has `min-width: 120px` (`c04.css`).
  - F01: the C01 colour picker and the duration fields are 48 px.
  - F04: `.f04-k` no longer shrinks.
  - F07: the palette pickers are 48 px.
  - F60: the book selects are 64 px.
- `test:pane-fit-ui` passes for all 171 windows at 560 px and at 1200 px.
- Narrow-layout note: F04's detail panel sits below the table in the pane, by design.
