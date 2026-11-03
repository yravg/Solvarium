# PRD: Home as hub — work pane, Skedy that knows every feature, Session rail, SolvaMods

Owner: Enrico. Status: approved 2026-11-02 (canvas version 5 boards HM16 to HM18; Q1 to Q6 take the recommended defaults). Every row is `missing` until its phase lands.
Canvas: https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA (version 5, boards HM16 onward, owner approval pending).
Builds on: [home-tab.prd.md](home-tab.prd.md) (Home steps 2 to 6 built, PR yravg/yravgSolvarium#17), the extension system ([../plans/extensions-community.prd.md](../plans/extensions-community.prd.md), `app/src/plugins/`), the agent ([../architecture/agent.md](../architecture/agent.md)).
Rule for this PRD: no app code until the owner approves the canvas boards (owner rule of the Home tab, `docs/design/home-tab-canvas/README.md`).

Owner request, 2026-11-02 (verbatim):
> That Home tab basically can have "Browser/Artifacts" like that corresponds with what being work on like Claude Code or like "New" tab that when we click the new feature/improvement, it will pop out on the right part so that we can work directly from the Home tab. That way to minimize the work from here and there, basically the Home tab like Hub of all features and agent really understand and can work on any features.
>
> Yes, and have "Session rail" just like what we have on Claude Code right now, and have SolvaMods which behave like ClaudeMods.

## 1. Problem statement

A planner reaches Solvarium's 180-plus screens through eleven ribbon groups, a palette, menus and windows. Day-to-day work therefore means moving between tabs and remembering where a feature lives. Each move breaks the line of thought, and features stay unused because nobody finds them; the New tab lists updates, but opening one leaves Home. Skedy can answer questions about the schedule, but it does not know the app itself. It cannot say "this is in Calendars, here it is", and it cannot keep the work it started in view. Past conversations sit in Assist's history list, not beside the work. Teams also want to add their own small tools (a look-ahead band, a weekly report command) without waiting for a release.

Cost of not solving it: features are paid for but not found, onboarding stays slow, and Skedy is limited to schedule Q&A.

## 2. Goals

| # | Goal | Measure (target, stretch) |
|---|---|---|
| G1 | A planner finishes common tasks without leaving Home | Of features opened in a visit that started on Home, the share opened in the work pane (target 60 %, stretch 80 %, after 30 days) |
| G2 | Features get found | Distinct features opened per user per week (+30 % against the 30 days before launch) |
| G3 | Skedy answers "where / how do I" questions about the app correctly | Catalogue eval set: right feature in the top answer (target 90 %, stretch 97 %), wrong answers with a confident tone at 0 % |
| G4 | Past work is picked up, and nothing waits unseen | Sessions resumed from the rail per active user per week (target 2); proposals left pending over 24 h (−50 %) |
| G5 | Teams extend Solvarium safely | Mods installed per active organisation (target 1 within 60 days); mod-caused schedule changes that skipped Accept: 0 |

The measures come from the local usage counters Solvarium already keeps (no new tracking service; see section 9). They are counted per browser, plus per organisation when the server store is on.

## 3. Non-goals

| Non-goal | Why |
|---|---|
| A second window manager for the pane | The pane is a dock zone of the existing window system (`WindowHost`, `workspace/logic/dock.js`). A new manager would fork every one of the 180-plus windows. |
| Skedy changing data without Accept, from any surface (pane, rail, mod, slash command) | Hard rule: model args go through `normalizeArgs` then `resolveEditIntent`, and every change is a proposal. Not negotiable. |
| A public mod marketplace with payments | The Store (F171), the company store and publishing (F180) exist. Pricing and payouts are a separate initiative. |
| Real-time multi-user co-editing of a session | Sessions are per user. Sharing is a read-only link at most (section 5.3, P2). |
| Mods replacing core screens or the engine | A mod adds UI and runs sandboxed; `engine.js` and core windows stay untouched (trusted math rule). |
| Cloud-only behaviour | Everything works offline first. The model and the server store are added on top when present. |

## 4. Personas and user stories

Personas: **Planner** (builds and updates schedules daily), **Lead planner / reviewer** (checks other people's schedules, approves changes), **Org admin** (decides which mods are allowed), **Mod author** (power user who writes a mod, or asks Skedy to).

Planner
1. As a planner, I want a feature I click on Home (New tab item, menu item, start, Skedy chip) to open on the right of Home, so that I keep my question, my schedule context and the feature side by side.
2. As a planner, I want several features open as tabs in that pane, so that I can compare (for example Calendars and Health) without juggling windows.
3. As a planner, I want to ask "where do I set holidays?" and get the right screen with an Open button, so that I do not hunt through ribbons.
4. As a planner, I want Skedy to open and explain a feature for me, and to propose changes I then accept, so that it saves me clicks but never changes my plan behind my back.
5. As a planner, I want a session rail on the right of Home (like Claude Code's) that shows my open schedule, what Skedy knows, what is connected, what the session produced, its changes waiting for Accept and its running jobs, so that I see and control the whole session in one place.
5b. As a planner, I want to switch to yesterday's session from that rail and get its thread and open features back, so that I pick up where I left it.
6. As a planner offline (on site, no network), I want the pane, the catalogue answers and my sessions to keep working, so that Home is still my hub without a connection.

Lead planner / reviewer

7. As a reviewer, I want the rail's Changes section to list every proposal waiting for my Accept, with its impact and checks, so that no proposal sits unseen.
8. As a reviewer, I want a mod's band (for example "critical path changed since the last update") at the top of Home, so that I see what changed without running checks by hand.

Org admin

9. As an admin, I want to allow or block mods by permission tier and turn all mods off at once (safe mode), so that I control what runs in my team's Solvarium.

Mod author

10. As a mod author, I want to describe a mod in one sentence and have Skedy draft it, so that I can make small tools without learning the whole SDK.
11. As a mod author, I want my mod to add a pane panel, a band, a status-bar item, a slash command or a Home menu item, so that it fits where planners already look.

Edge and error stories

12. As a planner, when a feature needs an open schedule and none is open, I want the pane to say so with Open a schedule, not show an empty or broken window.
13. As a planner, when a mod crashes, I want only that mod's panel to show the error with Disable mod, so that Home keeps working.
14. As a planner at 1024 px wide, I want the pane to slide over the page and close with Esc, so that nothing is clipped or lost.

## 5. Requirements

Priority: P0 = cannot ship without; P1 = fast follow; P2 = future, design for it now. Acceptance is checklist or Given / When / Then.

### 5.1 Work pane on Home (HUB-001 to HUB-019)

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HUB-001 | P0 | Home has a work pane on its right. It is a dock zone of the existing window system (`WindowHost`, `dock.js` zone `right`), shown on Home only, never a second window manager. | Opening a feature from Home calls `app.wsOpen(id, props)` with the pane as target. The same window code runs in the pane and as a float. `test:workspace` and `test:surface` stay green. |
| HUB-002 | P0 | The pane opens from: a New tab entry or tour step clicked on Home, a Home menu item that opens a window, a Start from that opens a window, a side-menu add-in, and a Skedy action chip "Open <feature> →". | Given Home is open, when the user clicks any of the five, then that feature shows in the pane and Home keeps its composer and thread. Other tabs keep their current behaviour. |
| HUB-003 | P0 | Several open features are tabs in the pane, each with its title, Close, and Pop out (to a float or to its main tab). | 3 features open → 3 tabs. Close removes one. Pop out moves it without reloading. Ctrl+W closes the active pane tab when the pane has focus. |
| HUB-004 | P0 | The pane can be resized and collapsed. Width, open tabs and collapsed state are remembered per user (the existing layout store `airl.ws.panels.v1`). | Reload → same width, same tabs, same active tab. |
| HUB-005 | P0 | Keyboard: a shortcut toggles the pane, focus moves into it, tabs work with Left and Right, Esc returns focus to the composer. Every control has a label (a11y gates). | `test:a11y-i18n` and `test:jsx-literals` stay green. The UI smoke drives the pane by keyboard only. |
| HUB-006 | P0 | Below 1100 px the pane slides over the page as an overlay. Esc or a click outside closes it. No horizontal scroll, no control lost. | At 1024 × 768: no sideways scroll, pane width ≤ 90 % of the page, Esc closes it, focus returns. |
| HUB-007 | P0 | A feature that needs an open schedule (`projActive()` empty) shows in the pane as an empty state with the reason and Open a schedule, not as a broken window. | No project → the pane tab shows "Needs an open schedule" and the open action. No page error. |
| HUB-008 | P0 | A window that fails to load shows the error in its pane tab only (`LazyBody` boundary). Home and the other tabs keep working. | A forced chunk-load failure shows the error card in that tab. The composer and the other tabs still work. |
| HUB-009 | P1 | When the user asks Skedy about something open in the pane, Skedy knows which feature is open (the pane state is part of the grounding). | "What does this screen do?" with Calendars open → an answer about Calendars. |
| HUB-010 | P1 | The New tab opens its tour in the pane on Home, and each entry has "Try it here", which opens that feature in the pane. | Clicking an entry's Try it here opens its window id in the pane. |
| HUB-011 | P2 | Split the pane into two side-by-side features. | Designed so the zone model allows 2 columns. Not built in v1. |

### 5.2 Skedy understands every feature (HUB-020 to HUB-039)

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| HUB-020 | P0 | A feature catalogue is built at build time (pure module, deterministic) from the feature descriptors (`app/src/workspace/features/*.js`: id, name, category, keywords, state, minRole, hotkey), the command registry (`commands.js`), the What's new entries (`whatsNew.js`), the help pages and the Home menu model. Each record gives name, purpose (one sentence), where it lives (tab, group, menu path), what it needs (open schedule, role, edition), and how to open it (window id or command id). | A test asserts that every feature descriptor and every Home menu command has a catalogue record, every record's open target exists, and the same source gives the same catalogue byte for byte. |
| HUB-021 | P0 | Offline answers: "where / how / what is" questions about the app are answered from the catalogue by the rule engine, with an Open chip. | Given no model, when the user asks "Where do I set calendars?", then the answer names Calendars (F03), says where it lives, and offers Open Calendars →. |
| HUB-022 | P0 | Online answers: with a model connected, the catalogue records that match are the model's grounding. The model may only name features that are in the catalogue; an answer naming an unknown feature is replaced by the offline answer. | Stubbed model naming "F999" → the offline answer shows. The eval set `evalset.js` gains catalogue cases, and the rule parser passes every one (`test:agent`). |
| HUB-023 | P0 | What Skedy may do without asking: open a feature, switch the pane tab, explain, navigate, run read-only checks. What needs Accept: anything that changes data, through the existing proposal path (`normalizeArgs` → `resolveEditIntent` → proposal → Accept). | A test feeds a model reply with an edit tool call from a catalogue answer and asserts it becomes a proposal, never a direct commit (`test:agent`, `test:pl5-worker` boundary). |
| HUB-024 | P0 | An action chip "Open <feature> →" is part of Skedy replies on Home and in Assist. On Home it opens in the pane, in Assist as a float (current behaviour of `kbChat.js`). | Clicking the chip on Home → the pane. In Assist → a float. Same window id. |
| HUB-025 | P1 | Skedy can drive a feature step by step ("set the holiday calendar to 2025 public holidays"): it opens the feature, fills a proposal, and waits for Accept on the proposal card, not inside the window. | The scripted flow ends with one proposal card. The schedule is unchanged until Accept. Accept is one undo step. |
| HUB-026 | P1 | The catalogue answers in English and Indonesian (feature names through `tr`). | The ID locale gives Indonesian names for every record that has an `ws.*` name. |
| HUB-027 | P2 | Mods add their own catalogue records, so Skedy can open a mod's panel. | The catalogue builder reads installed mod manifests at runtime. |

### 5.3 Session rail (SES-001 to SES-019)

Reference: the owner's screenshot of the Claude Code session panel, 2026-11-02. It is a panel on the right of the session, opened by a list icon, with these sections from top to bottom: Environment (the working branch), Context (how much of the context window is used, by kind, with "Compact session"), Connectors (how many are connected), Outputs (files and artifacts the session made, "Show more"), Changes (pull requests with +/- lines, check status and "Mark ready") and Background tasks (running tasks with their age and a stop box, then "N finished"). The Solvarium Session rail is the same panel for a Skedy session, with Solvarium's own content.

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| SES-001 | P0 | Home has a Session rail: a collapsible panel at the far right of Home, opened and closed by a list icon (the same glyph role as the Claude Code session panel icon). It shows the current Skedy session, never a list of floating windows. When the work pane is open, the rail sits to its right and can be collapsed to the icon. | The icon toggles the rail. Open or closed is remembered per user. At 1024 px it starts closed and opens as an overlay (Esc closes it). |
| SES-002 | P0 | Environment section: the open schedule and its version (as the branch line in Claude Code), the data date, and the engine mode (day grid or Spider). A click opens the schedule picker. | With Riverside Depot open, the section reads the schedule name, version and data date, matching the status bar. |
| SES-003 | P0 | Context section: how much of Skedy's context the session uses, by kind (messages, schedule facts, catalogue, memory and lessons, tools), as a bar with the percentage, plus "Compact session" (summarise older turns into the session memory). Offline it shows the rule engine's grounding size. | The numbers equal the grounding that is sent (`buildGrounding`). Compact reduces the message share and keeps a summary turn. |
| SES-004 | P0 | Connectors section: the model providers and integrations connected (Models tab, P6, MS Project, Spider, Excel, MCP agents), as a count with a list on open, each with its status. | With no model, it reads "0 connected" and offers Connect a model (opens Models). |
| SES-005 | P0 | Outputs section: what this session produced (reports, exports, proposals, scenarios, charts), newest first, "Show more" after five. A click opens the output in the work pane. | Generating a report in the session adds it to Outputs. A click opens it in the pane. |
| SES-006 | P0 | Changes section: the session's proposals and accepted changes (the Solvarium form of Claude Code's pull requests), each with its title, the number of edits, impact on the finish (+/- days), its check status (DCMA, guards), and the action: Review (opens the review card), Accept or Reject. Accepted ones show "Applied" with Undo while it is still possible. | A pending proposal shows Review and Accept. Accept applies it through the existing path (one undo step) and the row turns to Applied. |
| SES-007 | P0 | Background tasks section: running jobs of this session (optimize, levelling, Monte Carlo, import, mod runs), each with its age and Stop, then "N finished" that opens the list. It uses the existing job store (`wsJobs`). | Starting an optimize shows a running row with its age. Stop ends it. When it finishes, the "finished" count goes up. |
| SES-008 | P0 | Session switcher at the top of the rail: the current session title, a list of past sessions of this schedule (from `agent/sessions.js`), and New session. Resuming a session brings back its thread on Home and its open pane tabs. | Choosing yesterday's session loads its thread and the 2 pane tabs it had open. |
| SES-009 | P1 | Sessions and their outputs sync across devices when the server store is on (`remoteStorage.js`), with no change offline. | With the API on, a session from device A shows on device B after reload. |
| SES-010 | P1 | Sessions of all schedules: the switcher can list every schedule's sessions, grouped, the open schedule first; search and pin. | 2 schedules give 2 groups, the open one first. A pin survives reload. |
| SES-011 | P2 | Share a session read-only inside the organisation. | Designed so a session can be serialised read-only. Not built in v1. |

### 5.4 SolvaMods (MOD-001 to MOD-029)

Owner, 2026-11-02: "Solvamods built as UI contribution points because we already have Add-ins and Community features that can add plugins/mods." So a SolvaMod is a Solvarium extension (`.solx`, `app/src/plugins/`) that uses new UI contribution points. It reuses the manifest, the Store (F171), the install consent (`extInstall.js`, tiers T0 to T3), the extension policy (F172), publishing (F180), the Web Worker sandbox (`skillSandbox.js`, `plugins/jsCommand.js`) and hooks (`plugins/hooks.js`: `project.opened`, `cpm.solved`, `project.saved`, `plan.levelled`, `progress.updated`).

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| MOD-001 | P0 | New contribution points in the extension manifest: `homePanel` (a panel in the work pane), `band` (a strip at the top of Home), `statusItem` (a status-bar item), `slashCommand` (a `/name` command in the Home and Assist composers), `homeMenuItem` (an item in a Home menu tab). `validateManifest` checks each one. | A manifest with each point validates. An unknown point or a malformed one is refused with a clear error at install. |
| MOD-002 | P0 | Mod UI renders from data the mod's worker returns (a small declarative view: text, list, table, badge, button), not mod-supplied HTML or JS on the page. | A mod returning `<script>` text shows it as text. No `innerHTML` from mods (`test:safe`-style source check). |
| MOD-003 | P0 | A mod never changes the schedule directly. A data change goes through `changes.propose` → the proposal card → Accept (one undo step), as for extension hooks today (tier T1 cap for unattended runs). | A mod calling commit without Accept is refused by the scope guard. The schedule hash is unchanged until Accept. |
| MOD-004 | P0 | Permissions are declared and shown at install (existing consent dialog by tier). An update asks only for new scopes. The org policy (F172) can block tiers. | Installing a mod with `schedule:write` shows the T2 row. A policy blocking T2 refuses the install with the reason. |
| MOD-005 | P0 | A Mods screen on Home: installed mods, on/off per mod, permissions, errors, and Safe mode (all mods off at once, remembered). | Safe mode on → no mod band, panel, status item or command renders. Off → they come back. |
| MOD-006 | P0 | A crashing or slow mod is contained: its panel shows the error with Disable mod. A wall-clock budget per run (existing sandbox budget). Home keeps working. | A mod throwing on render → only its panel shows the error. A mod looping → cut at its budget. |
| MOD-007 | P0 | Slash commands: typing `/` in the Home or Assist composer lists the commands from enabled mods (and built-ins if any), with their description. Running one goes through the mod's worker and returns text, a view, or a proposal. | `/weekly-lookahead` lists, runs, and posts its result in the thread. Any change it makes is a proposal. |
| MOD-008 | P0 | Offline: installed mods run offline. Install from the Store needs a connection; install from a `.solx` file works offline. | Offline: an installed band updates after recalculation. A file install works. |
| MOD-009 | P1 | "Make a mod": the user describes a mod in one sentence, Skedy drafts the manifest and worker code, shows the permissions it needs and a preview, and the user installs it locally (unpublished, own browser). | "Show a band when the finish slips more than 5 days" → a draft mod with `band` and the `cpm.solved` hook, previewed, installable. |
| MOD-010 | P1 | Example mod shipped with the app (off by default): "Critical path watcher", a band that says what changed on the critical path after each recalculation. | Enabling it and recalculating shows the band with the change. Disabling hides it. |
| MOD-011 | P1 | Mods can add catalogue records (HUB-027) so Skedy can open a mod's panel. | Asking "open the look-ahead" opens the mod's panel. |
| MOD-012 | P2 | Mods shared through the company store with review; ratings. | Designed on the existing company store. Not built in v1. |

### 5.5 Cross-cutting (X-001 to X-009)

| ID | P | Requirement | Acceptance |
|---|---|---|---|
| X-001 | P0 | Everything in this PRD works offline. The model and the server store are added when present. | The UI smoke runs the pane, catalogue answers, rail and an installed mod with the network blocked. |
| X-002 | P0 | Strings in `ws.*` for every language (EN and ID reviewed). Tokens only. a11y and i18n gates green. | `test:jsx-literals`, `test:i18n-parity-rows`, `test:a11y-i18n` green. |
| X-003 | P0 | Bundle: the pane, rail, catalogue and mod host load on demand. The initial bundle stays within the budget of `test:perf-budget` (950 KB gzip). | `test:perf-budget` green after each phase. |
| X-004 | P0 | Every new feature and improvement has a New tab entry in the same commit (owner rule, commit-msg hook). | `test:whatsnew-rule` green. Each phase adds its entries. |
| X-005 | P0 | No client data in code, tests, pictures or commits (repo rule). | The commit-msg hook passes. |

## 6. Capability contract (implementation-facing)

CAPABILITY
- A planner works from Home only. Any feature opens in a right-hand pane that reuses the window system. Skedy knows the app's features from a deterministic catalogue and can open, explain and drive them, with every data change behind Accept. Past sessions are one click away in a rail. Teams add small sandboxed tools (mods) that render in the pane, as bands, status items, menu items and slash commands, under the same permission and Accept rules.

CONSTRAINTS (fixed)
- The model never edits directly: args → `normalizeArgs` → `resolveEditIntent` → proposal → Accept. This applies to Skedy, the pane, slash commands and mods alike.
- `engine.js` is untouched. Mods cannot reach the engine except through the existing guarded SDK (`scheduleApi`, scope guard).
- Left panel rule: one icon column; lists open in the left panel; no floating list windows.
- Offline first. The server store and the model are optional layers.
- Initial bundle ≤ 950 KB gzip. The new code loads on demand.
- No client data anywhere tracked.

ACTORS AND SURFACES
- Planner, reviewer, org admin, mod author.
- Surfaces: Home page (composer, first look, pane, rail in the side menu, bands, status bar), Assist (chips, slash commands), New tab, Mods screen, Store (F171).

STATES AND TRANSITIONS
- Pane tab: closed → loading → ready | needs-schedule | error. A pane tab can be popped out (float or main tab) and back.
- Session: new → running → waiting-for-accept → done | failed. Each transition updates the rail's Changes and Background tasks. Accept or Reject leaves waiting-for-accept.
- Rail: collapsed (icon) ↔ open; below 1100 px open means overlay.
- Mod: not installed → installed (disabled) → enabled → running → error (contained) → disabled. Safe mode overrides enabled.

INTERFACES AND DATA
- Pane: a dock zone `home-right` in the layout store; `app.wsOpen(id, props, { target: 'home-pane' })`. The session saves `{ paneTabs: [{ id, props }], active }`.
- Catalogue: `catalogue.json`-shaped data built from descriptors, commands, What's new and help, `{ id, name, purpose, where, needs, open: { window | command }, keywords, lang }`, plus a pure `findFeature(query) → [{ id, score, why }]`.
- Sessions: the existing record `{ id, title, project, version, preset, created, updated, turns, tags, forkOf }` gains `status`, `pinned`, `paneTabs`, `outputs: [{ kind, id, title, at }]`, `changes: [{ proposalId, title, edits, finishDelta, checks, state }]`. The migration is additive; old records read as `done`, unpinned, with no outputs or changes. Background tasks come from `wsJobs`, filtered by the session id.
- Context: the rail reads the grounding sizes from `buildGrounding` (agent), so the numbers are the ones actually sent.
- Mods: the manifest gains `contributes.homePanel | band | statusItem | slashCommand | homeMenuItem`. The worker returns a view tree `{ type: 'text'|'list'|'table'|'badge'|'button', ... }`. Commands return `{ text } | { view } | { proposal }`.

SECURITY AND POLICY
- Mods run in a Web Worker with a wall-clock budget. There is no DOM access and no page HTML, so the view tree is rendered by Solvarium.
- Scopes per tier (T0 to T3). Unattended runs (hooks, bands) are capped at T1 (proposal only). The org policy can block tiers and keys (kill list). Safe mode is per user and per admin.
- The catalogue is read-only data. It never carries secrets or client names.

OBSERVABILITY
- Local counters only (no tracking service): features opened in the pane vs elsewhere, catalogue answer hit and miss, sessions resumed, mod errors. These are kept in the existing usage store and shown in a small "Usage" view for the owner (P1).

## 7. Success metrics

Leading (2 to 4 weeks after each phase)
- Pane adoption: share of Home visits that open at least one feature in the pane (target 40 %).
- Catalogue: hit rate on the eval set (target 90 %), and "Open" chip clicks per catalogue answer (target 0.5).
- Rail: share of new questions asked inside a resumed session (target 25 %); median time from proposal to Accept or Reject (−30 %).
- Mods: share of mod runs that end in an error (target < 2 %), and Safe mode toggles (watch only).

Lagging (1 to 3 months)
- G1 to G5 in section 2.
- Fewer tab switches per working session (−25 %).

## 8. Open questions

| # | Question | Who | Blocking? | Recommended default |
|---|---|---|---|---|
| Q1 | The Session rail is a right-hand panel like Claude Code's. The owner rule says lists open in the left panel. Is the rail allowed on the right because it is a session panel, not a list? | Owner (design) | Yes, for phase 2 | Yes: the rail stays on the right like Claude Code, collapsible to its icon. The past-session list inside it is a dropdown, not a floating window. |
| Q2 | Does the pane open on Home only, or also on every tab (replacing the right dock there)? | Owner | No | Home only in v1. Other tabs keep the right dock. |
| Q3 | Can a mod be installed by any planner, or only by an admin? | Owner (policy) | Yes, for phase 3 | Any planner for T0 and T1 mods (read and propose). T2 and T3 need an admin. Matches F172 today. |
| Q4 | Do slash commands also include built-ins (for example `/health`, `/critical`, `/summary` from the presets)? | Owner | No | Yes. The presets become built-in slash commands; mods add more. |
| Q5 | Does Skedy's catalogue cover add-ins and windows behind an edition lock? | Owner (edition) | No | Yes. It names them with the lock reason and an Upgrade link, never opens a locked window. |
| Q6 | Engineering: does every window render correctly inside a narrow dock zone (min width)? | Engineering | Yes, for phase 1 | Audit all windows at 420 px. A window below its min width opens as a float with a note. |

Decided 2026-11-02 by the owner: Q1 to Q6 take the recommended defaults above. Further questions on this PRD go to the delivery manager (`solvarium-manager`), who answers for the owner with the recommended default and best practice.

## 9. Timeline and phasing

No hard external deadline. Each phase is one PR, gated by its canvas board, its suites and the New tab rule.

| Phase | Scope | Depends on |
|---|---|---|
| 0 | Owner approves canvas boards HM16 onward and answers Q1 to Q6 | This PRD, canvas v5 |
| 1 | Work pane (HUB-001 to 008), action chip on Home (HUB-024), New tab Try it here (HUB-010) | Q2, Q6; the bundle plan (`test:perf-budget`) |
| 2 | Catalogue and offline answers (HUB-020, 021, 023), online grounding (HUB-022), Session rail P0 (SES-001 to 008) | Phase 1; Q1 |
| 3 | SolvaMods P0 (MOD-001 to 008), Mods screen, Safe mode | Phase 1; Q3; extension system |
| 4 | P1s: Skedy drives features (HUB-025), session sync (SES-006), Make a mod (MOD-009), example mod (MOD-010), catalogue in ID (HUB-026), mods in the catalogue (MOD-011) | Phases 2 and 3 |

Dependencies outside this PRD: the bundle plan (initial bundle ≤ 950 KB) must land first, because the pane and mod host add code; the engine-options baseline decision (`docs/handoff/engine-options-clash.md`) does not block this PRD.

## 10. Handoff

Needs owner approval of the canvas and answers to Q1 to Q6 first (product clarification). Then phase 1 is ready for direct implementation: `tdd-workflow` (failing test first), with `verification-loop` and the UI smoke at the end of each phase. Feature registry records (`docs/registry/features.json`) and the New tab entries are added in the phase that builds each feature.
