# PRD / roadmap: Solvarium Extensions and Community (PLG, COM)

Status: owner request 2026-10-24 ("apply the same custom plugins and communities, follow how zzTakeoff does that, make our app and
engine able to do the same, tailored for our app; plans, goals and design; be more ambitious"). Draft 1, for owner review.
Handoff (live state): `docs/handoff/extensions-community.md`. Cards: `PLG-nnn` (extensions), `COM-nnn` (community), `RS-PLG.n` (Rust).
Design board (private until the owner shares it): https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv (10 boards; boards 8-10 are interactive Community pages).

Reference material (outside the repo, never copied in): `E:\devReference\zzTakeOff\` (three knowledge zips, the plugin capture zip,
`community-prd.html`). Read first: `HOW-PLUGINS-ARE-BUILT.md` in the plugin zip, then `prd/plugins/plugins-prd.md` and
`prd/community/community-prd.md` in part 1. **Clean room:** that code and text belong to zzTakeoff and its plugin authors. We copy
behaviour, never code, doc text, names, icons or screenshots. Every API name, placement id and file name below is ours.

## 1. Vision

Solvarium becomes a platform, not only an app. A company can build, version, deploy and share its own **extensions**: windows,
commands, data packs and, unlike the reference, **engine rules** that the CPM, levelling, risk and quality checks call. Planners meet
in a **Community** inside the app, where a question carries a reproducible, anonymised schedule and a calc stamp, a showcase post
carries an installable pack, and a feature request shows the real build status from the board.

Three things the reference does not have, and that only a scheduling engine can offer:

1. **Engine extensions with a determinism certificate.** A priority rule, a duration model, a check pack or a risk rule plugs into
   the engine's callers. Engine math stays trusted: `engine.js` and the Spider engine are untouched, the plugin only supplies inputs
   (an order, a duration, a calendar), and the test kit proves the same input gives the same output (hash twice, every fixture).
2. **Reproducible schedule questions.** "Ask the community" builds a repro pack: logic, durations, calendars and constraints kept;
   names, codes, notes and dates anonymised (client data policy). A reader clicks **Open in sandbox** and sees the same numbers.
3. **Agent-native building.** The command registry, the agent schedule API and the workspace API already have schemas. One schema
   source generates the SDK types, the AI guide, the try-it console and the MCP tools. The in-app agent writes a working copy, runs
   the test kit and shows a diff. A person always presses Deploy.

## 2. Goals (each one measurable)

| Id | Goal | Measure |
|---|---|---|
| G1 | A planner ships a working extension in under 1 hour with AI help | timed walk: Build with AI, Look-ahead window, test kit green, deploy, a colleague opens it |
| G2 | Zero risk outside granted scopes | `test:plg-sandbox` escape suite (network, storage, parent DOM, eval, timers) all refused; every write undoable and audited |
| G3 | No extension installed means no change | every golden hash, `test:engine`, `test:nfr-gates` and the single-file size budget unchanged |
| G4 | Data packs are first-class | half the reference store is data only; a `.solx` with no code installs templates, calendars, codes, layouts, fields, check sets |
| G5 | Engine rules are deterministic and stamped | every engine-rule output carries `plugin@version` in the calc stamp; test kit runs twice per fixture, same hash |
| G6 | Works in every way Solvarium ships | single-file and static build (install from file), server mode (org store), desktop (Tauri, offline cache), Excel add-in host |
| G7 | Community answers schedule questions with evidence | a calculation question carries a repro pack + calc stamp; a reader reproduces it in one click |
| G8 | Roadmap honesty | a feature request's status follows its board card and the What's new registry, not a hand edit |
| G9 | One runtime, three apps later | the manifest, bridge and SDK carry no Solvarium-only names in the shared layer, so Hub and Milestone adopt it with an adapter |

## 3. Non-goals for v1

Paid extensions and revenue share (open question). Extensions that call the internet (only admin-approved connectors, phase 7).
Code that runs outside a worker or a sandboxed frame. Extensions that change `engine.js` or the Spider math. Public anonymous
community access. Direct messages.

## 4. What the reference does, and what we do instead

| Reference behaviour (observed) | Solvarium design |
|---|---|
| Plugin = scripts + components + data assets | Same three, plus **engine rules**, **agent tools**, **importers / exporters**, **help pages and tour steps**, **locale strings** |
| Components = one HTML file, about 1M characters cap; big ones pack gzip + base64 | Multi-file components in one `.solx` zip (`io/safeZip.js`), 2 MB per component; no packing trick needed |
| Iframe `allow-scripts allow-modals`, CSP to one libs CDN | `srcdoc` frame, opaque origin, CSP meta `connect-src 'none'`; libraries come from the host's pinned set, inlined, so it works offline and in the single file |
| Scripts run synchronously in the host page | Two script kinds, neither in the host page: **Spider scripts** (the F71 language, data only, the registry runs them) and **JS commands** in the existing skill sandbox worker; all async |
| 33 namespaces, flat `X.list / insert / update` | `sol.*` namespaces built from what exists: the workspace api, the 364-command registry, the agent schedule API. Writes go through `api.commit` as one undo step |
| Three settings stores + local DB | Four tiers: device, user, org, and **project** (`project.ext['x:<key>']`, saved and cloned with every version, so extension data follows schedule updates) plus collections |
| Store without authors, ratings or a permission list | Author + verified badge, scopes in plain words at install, ratings after install, versions with diffs, discussion = a Community thread |
| Sandbox = dev projects; Deploy per version; Customize forks | Sandbox = a clone of the open version (store version clone) with a banner; versions, deploy, rollback, fork with upstream notice |
| MCP relayed through an approved browser tab | Same tab relay, plus headless org runs through `server/scripts.mjs` sessions; tools generated from the schema; no deploy tool |
| Community channels, statuses by hand, Ready to Test panel | Same channels tailored to scheduling; status synced from the board and What's new; Test It flips the feature's own switch (Solvarium already ships new work behind switches) |

## 5. What already exists and gets reused (read before building)

| Need | Existing code | Role in this PRD |
|---|---|---|
| A place for every screen | `workspace/registry.js` `defineFeature`, lazy `load`, palette F28, Project Window, hotkey sheet, tips | Extension windows register as runtime descriptors `X:<key>:<component>`; they appear everywhere for free. Needs `registerRuntime(desc)` / `unregister(id)` |
| The app API for a window | `workspace/api.js` `makeApi(app)` | The bridge exposes a scoped subset; no second API |
| One write path with undo | `api.commit(project, label)`, `api.setExt` | Every extension write; `sol.changes.transaction` = one commit |
| Command schema and policy | `logic/cmdRegistry.js` (364 Spider commands + `SM_` extensions, params, `minRole`, `policyOf`, `argDigest`) | Schema source for `sol.cmd.*`, the AI guide, MCP tools, audit digests |
| Script language and runner | `logic/cmdScript.js`, `cmdSession.js` (headless, dry run, exit codes), F71 editor, `scriptHooks.js`, `scriptBindings.js` | Extension "Spider script" commands and event hooks |
| Sandboxed JS | `logic/skillSandbox.js`, `skillWorkerCore.js` (worker, globals removed, code scan, propose / commit change sets) | JS command runtime and engine-rule runtime |
| Approval levels | `agent/tiers.js` T0 read, T1 propose, T2 commit, T3 export / send; `logic/routines.js` | Scope model maps onto tiers |
| Agent schedule API | `agent/scheduleApi.js` (AGT-001) | `sol.schedule.*` read and propose surface |
| Server tenancy, roles, audit | `server/records.mjs`, `auth.mjs`, `audit.mjs`, `scripts.mjs` (tokens), `sandbox.mjs` (node `--permission`), `triggers.mjs`, `publicApi.mjs` (webhooks) | Org store, deploys, audit rows `plugin@version`, scheduled runs |
| Comments, mentions, live push | `server/collab.mjs` (threaded comments, @mentions, SSE stream, presence) | Community comments and live updates |
| Help, tour, release notes | F38 docs hub, F102 What's new (`logic/whatsNew.js`), `agent/training` | Help Center, Product Updates, Inside Track |
| Feature switches | the parity waves ship every new item behind a switch whose default keeps today's output | Ready to Test = flip that switch for one user |
| Edition gating | `test:edition-gating` | Dev Tools and engine rules gated per edition |
| Packages | `io/safeZip.js` | `.solx` read with size and path guards |
| Calc stamp | `analysis/parity/stamp.js` `setCalcStamp`, `calcStamp()` | Engine-rule plugins add `plugin@version` |
| Rust engine | `engine-rs/` (WASM default in the browser) | Engine-rule hosts stay in JS first; WASM rules in phase 7 |

## 6. Extension design (PLG)

### 6.1 The package: `.solx`

A zip (read with `io/safeZip.js`) with `solvarium-extension.json` at its root and files beside it.

```json
{
  "key": "acme.lookahead",
  "name": "Three-week look-ahead",
  "version": "1.2.0",
  "apps": ["solvarium"],
  "minApp": "2026.10",
  "author": { "name": "Acme Planning", "verified": false },
  "icon": "calendar-range",
  "scopes": ["schedule:read", "ui:dialogs", "files:export", "storage:project"],
  "windows":  [{ "id": "board", "entry": "board/index.html", "placements": [{ "at": "ribbon.group", "tab": "progress", "openAs": "window" }] }],
  "commands": [{ "id": "print", "kind": "spider-script", "file": "print.spd", "placements": [{ "at": "palette" }] },
               { "id": "tag", "kind": "js", "file": "tag.js", "placements": [{ "at": "gantt.rowMenu", "when": { "selected": "activity" } }] }],
  "engine":   [{ "id": "trade-first", "point": "priority.rule", "file": "rules/tradeFirst.js" }],
  "assets":   { "templates": ["packs/lookahead.json"], "layouts": ["gantt/lookahead.layout.json"], "fields": ["fields.json"] },
  "agentTools": [{ "id": "lookahead_for", "tier": "T0", "command": "print" }],
  "help":     [{ "topic": "board", "file": "help/board.md" }],
  "locales":  { "en": "i18n/en.json", "id": "i18n/id.json" },
  "notes":    "Adds the trade filter."
}
```

Content kinds, cheapest first: **assets** (data, no code), **Spider-script commands** (data the registry runs), **JS commands**
(worker), **windows** (sandboxed frame), **engine rules** (worker, pure, deterministic), **agent tools** (a command the chat agent
may call at its tier). The manifest validator (`plugins/manifest.js`) rejects unknown keys, absolute or `..` paths, a scope the
content does not need, and a placement the app does not have.

### 6.2 Asset kinds (data packs)

Each asset kind writes into a store Solvarium already has, tagged with the extension key so uninstall removes exactly it:
project templates and planner-job templates (`agent/templatePack.js`), calendars and holiday sets, code structures and WBS
templates, user fields (F74 / F66), Gantt layouts (`analysis/gantt/layouts.js`), report layouts (F116 / reports), DCMA and quality
threshold sets (`analysis/quality` `THRESHOLD_SET`), risk register templates (`analysis/risk`), script library entries (F71), skill
wiki pages (F86), resource and rate libraries (XLG rates), Excel workbook standards (F137-F139), What's new / tour steps.

### 6.3 Runtimes

- **Window (component).** `<iframe sandbox="allow-scripts" srcdoc=...>`: no `allow-same-origin`, so an opaque origin with no cookies,
  storage or parent DOM. A CSP meta tag first in the document: `default-src 'none'; script-src 'unsafe-inline' blob:; style-src
  'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'`. Libraries (`{{lib:echarts@5}}`) are
  inlined by the host from a pinned, hashed set shipped as lazy chunks, so nothing is fetched and the single file still works.
  `allow-modals` stays off: dialogs go through `sol.ui`. Server mode may later serve frames from a separate origin for defence in depth.
  `connect-src` does not stop a frame from navigating itself or from WebRTC: as built (PLG-003) the host removes the frame on any load
  after the first; the bridge (PLG-020) must answer only messages whose `event.source` is that frame with origin `null`, and must close
  the navigation and WebRTC paths (separate locked-down origin or a CSP block where browsers support it) before it passes project data.
- **JS command.** The skill sandbox worker (`skillWorkerCore.js`) with the `sol` SDK in place of `ctx`. 30 s default budget, cancel.
- **Spider-script command.** `cmdSession` on a copy (dry run), the result is a proposal; with `schedule:write` granted and the
  planner's click, the proposal commits. Same exit codes and log as F71.
- **Engine rule.** A worker per extension, warm, with a deterministic shim: `Math.random`, `Date`, `performance.now`, timers and
  `crypto` replaced or removed; a seeded RNG comes from the host. Input and output are JSON and validated against the point's schema.
- **Crash containment.** A frame silent for 10 s or with 50 uncaught errors a minute shows "Extension stopped" with Reload and Report
  (Report = a prefilled Community bug post, section 7.5).

### 6.4 The bridge

`MessageChannel` handshake: the frame posts `{ sol: 1, ready, key, component }` with a port; the host keeps it and sends the init
payload (key, version, granted scopes, theme tokens, locale, role, context: project, view, selection, placement args, channel token).
Request `{ v: 1, id, method, args }`, answer `{ v: 1, id, ok, data | error: { code, message } }`. Codes: `SCOPE_DENIED`, `NOT_FOUND`,
`VALIDATION`, `CONFLICT`, `VIEWER`, `READ_ONLY_PROJECT`, `RATE_LIMITED`, `TIMEOUT`, `INTERNAL`. Port closed rejects every pending
call. Events host to frame: `selection.changed`, `project.opened`, `cpm.solved`, `plan.levelled`, `data.changed { kind, ids }`,
`theme.changed`, `placement.invoked { args }`, `view.changed`, coalesced to 20 a second. The SDK (`sol.js`, under 6 KB) gives
`await sol.activities.list({ filter })`, `sol.on(event, fn)`, `sol.context()`, `sol.theme`. All calls are async.

### 6.5 API surface `sol.*` (one schema, `plugins/schema.js`)

| Namespace | Methods (first set) | Backed by | Scope |
|---|---|---|---|
| `context` | `get()` | makeApi | none |
| `project` | `current()`, `versions()`, `properties()` | store, makeApi | `project:read` |
| `activities`, `links`, `resources`, `calendars`, `codes`, `fields` | `list / get` | scheduleApi, project | `schedule:read` |
| `cpm` | `current()` (follows the calc profile: Spider minute CPM or day grid), `floats(ids)`, `critical()` | `api.cpm()`, `spiderAnalysis` | `schedule:read` |
| `changes` | `propose(changeSet)`, `transaction(label, async tx => ...)`; `tx` has `fields.set(id, key, value)`, `activities.update(id, patch)`, `links.add / remove`; the whole callback is one `api.commit` (one undo step), nothing is written if it throws | scheduleApi propose, `api.commit` | T1 `schedule:propose`, T2 `schedule:write` |
| `engine` | `recalc()`, `level(opts)`, `drag(ids)`, `risk({ iterations, seed })`, `dcma()` | existing engine calls on a copy | `engine:run` |
| `cmd` | `run(name, args)`, `script(text, { dryRun })`, `list()` | cmdRegistry, cmdSession | the command's `minRole`, `schedule:write` for writers |
| `selection` | `get()`, `set(ids)` | makeApi | `schedule:read` |
| `dates` | `addWorkdays(date, n, calendar?)`, `workingTime(from, to, calendar?)`, `format(date, unit)` | engine calendars, Spider calendar model | none |
| `views` | `gantt.layouts()`, `gantt.apply(layout)`, `filters.apply(...)` | ganttLayouts | `ui:views` |
| `reports` | `list()`, `run(id, params)`, `addLayout(def)` | reports | `reports:read / write` |
| `files` | `download({ name, mime, data })`, `pick({ accept })` | host save / picker, user click | `files:export`, `files:import` |
| `storage` | `device / user / org / project .get / set / remove / keys`, `collection(name)` | prefs, server records, `ext` | `storage:*` |
| `ui` | `toast`, `confirm`, `prompt({ fields })`, `openWindow`, `openPanel`, `navigate`, `badge` | makeApi, shell | `ui:dialogs` |
| `agent` | `ask(text)` (an answer, never an edit), `tools()` | agent pipeline | `agent:ask` |
| `community` | `compose({ channel, title, body, repro })` opens the composer prefilled; never posts by itself | section 7 | `community:compose` |

The one schema generates: `sol.d.ts` for the editor, the AI guide (Copy AI context), the try-it console list, the MCP tool list, and
the plain-language scope text of the install dialog. A test fails when a method has no schema or a schema has no method.

As built (P0, 2026-10-24, branch `plg/p0-foundation`):

- `plugins/schema.js` holds 69 method rows (`METHODS`), the `tx` rows (`TX_METHODS`), the collection handle (`COLLECTION_METHODS`),
  `EVENTS` and `ERROR_CODES` (`SCOPE_DENIED`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `VIEWER`, `READ_ONLY_PROJECT`, `RATE_LIMITED`,
  `TIMEOUT`, `QUOTA_EXCEEDED`, `INTERNAL`). Each row names its backing (`via`): a `makeApi` key, a `scheduleApi` key, a `cmdRegistry` /
  `scriptApi` export, a module export or a host hook; `test:plg-schema` checks every one exists. Generators: `solDts()`, `aiGuide({ files,
  manifest })`, `mcpTools()` (reads and propose only: no transaction, UI, file, storage or command-run tool), `scopeText(scopes, lang)`.
- `plugins/host.js` `createHost(app, record, { confirm, prompt, pickFile, args })` answers `{ v: 1, id, method, args }` with
  `{ v: 1, id, ok, data }` or `{ v: 1, id, ok: false, error: { code, message } }`. It checks the manifest scope first, then the role
  (`VIEWER`) and an archived project (`READ_ONLY_PROJECT`) before any write. Reads are copies. `changes.transaction` edits a copy and makes
  one `api.commit` when the callback returns; a throw writes nothing. `cmd.run` / `cmd.script` run on a copy unless the manifest has
  `schedule:write` and the call passes `dryRun: false`. Storage is one JSON object per tier and extension (64 KB a value); `project`
  storage lives in `project.ext['x:<key>']`, report layouts in `project.ext.PLG.reportLayouts`. Rate limits and timeouts belong to the
  bridge (PLG-020).
- Runtime windows (PLG-003): `workspace/registry.js` `registerRuntime(desc)` / `unregister(id)` / `runtimeFeatures()` /
  `onRuntimeChange(fn)` for ids `x:<key>:<window>`; `app.wsFeatures()` appends them after the built-in F / U list, so the palette, the
  Project Window and the hotkey sheet show them and uninstall closes their window. An extension hotkey never takes a built-in one.
  `plugins/boot.js` is imported lazily by the window host after the first paint; with nothing installed every list is the built-in one.
  The frame is `workspace/windows/XFrameWindow.jsx`: `srcdoc` with the CSP meta first (`plugins/runtime.js` `FRAME_CSP`), sandbox
  `allow-scripts` only.

### 6.6 Scopes, mapped onto the existing tiers

T0 (read): `project:read`, `schedule:read`, `reports:read`, `storage:*` (own data only), `ui:dialogs`, `ui:views`, `agent:ask`.
T1 (propose): `schedule:propose`, `engine:run` (on a copy). T2 (commit): `schedule:write`, `calendars:write`, `resources:write`,
`reports:write`. T3 (leaves the app): `files:export`, `community:compose`, later `connectors:<name>`. Rules: an extension never exceeds
the calling user's role (a viewer gets `VIEWER` on any write, the same refusal `makeApi` gives today); an archived or read-only
project refuses writers like `policyOf`; a new version that adds scopes needs admin consent before deploy; an unattended run (hook,
routine, agent) stops at its approval tier and leaves a confirmation card, as routines do.

### 6.7 Placements (Solvarium surfaces)

`ribbon.group` (any tab of the grouped ribbon, decision D11, or an "Extensions" tab), `main.tab`, `dock.right` (inspector tab),
`dock.bottom` (bottom panel tab), `projectWindow.tile` (U01), `palette` (F28, with a hotkey), `gantt.rowMenu`, `gantt.barMenu`,
`link.menu`, `resource.menu`, `wbs.menu`, `inspector.section` (activity inspector), `gantt.column` (a computed field in Select fields),
`kpi.card`, `dashboard.tile`, `validation.check` (Validation tab, DCMA list), `level.menu` (Level caret: a priority rule),
`file.import` / `file.export` (Import and Export menus), `report.export`, `xl.ribbon` (Solvarium for Excel host, `xlhost/ribbon.js`),
`agent.tool`, hooks `project.opened`, `project.saved`, `cpm.solved`, `plan.levelled`, `progress.updated` (`scriptHooks` /
`scriptBindings`), and `routine.cadence` (triggers, server mode). Options per placement: open as window / panel / dialog / popover,
position, when selected (activity, milestone, link, resource, WBS), when view (Gantt, network, table, histogram), when calc profile
(day, spider, p6), label, icon, tooltip (every control has one, `quick/TipLayer.jsx` rules), help topic.

### 6.8 Storage

`device` = localStorage (`airl.x.<key>.*`), `user` = user settings (server) or localStorage, `org` = org records
(`server/records.mjs`, tenant check, 404 for strangers), **`project` = `project.ext['x:<key>']`**, saved with every version, cloned by
Save version, kept by scenarios, so extension data has history and follows schedule updates. Collections (`storage.collection(name)`:
insert, get, update, remove, find) live on IndexedDB locally and as org records on the server. Quotas: 64 KB per key, 5 MB per
extension per project, shown in Dev Tools; `QUOTA_EXCEEDED`.

### 6.9 Lifecycle

Working copy `*` (author and sandbox only) -> Create version (semver, notes, static scan) -> Deploy (one live version per extension
per org; rollback = deploy an older one) -> Update notices. **Sandbox** = a clone of the open version (or a demo project: 1km road #5,
construction demo, j30) with an orange banner; it never syncs back. **Customize** forks an installed extension into an editable org
copy with an upstream link ("upstream has 1.3", diff view). Uninstall removes placements at once; data is kept 30 days, export first.

### 6.10 Engine extension points (the engine stays trusted)

| Point | Extension supplies | Host does | Proof in the test kit |
|---|---|---|---|
| `priority.rule` | a key function or an order for the serial scheme | AIRL `makeOrder` alternative, Spider RSC priority field; the order replays through plain `airl(project, order)` (invariant) | same order twice; replay equals; j30 never below optimum 43 |
| `duration.model` | durations from quantities and rates (productivity, crew size, weather factor) | proposal of new durations, never a silent edit | hand-computed fixture |
| `calendar.pack` | holiday and shift sets by country or site | calendars asset + exceptions | dates on fixtures |
| `check.pack` | quality checks (DCMA-like) with thresholds and drill-down ids | Validation tab rows, health score | each check on a synthetic net |
| `risk.model` | distributions, correlation, event rules | Monte Carlo through `mcPool` with the host seed | P50 / P80 equal for a seed |
| `cost.rule` | cost and rate rules | cost roll-up input | totals hand-computed |
| `field.calc` | a computed column | `gantt.column`, Select fields | per row |
| `objective` | an objective for generative strategies | `generateStrategies` Pareto front | front equal for a seed |
| `import.format` / `export.format` | a parser to the project shape / a writer from it | Import / Export menus, round-trip check | round trip equals |

With no engine rule installed every path is byte-identical (G3). With one, the calc stamp lists `key@version#rule` and every export
and report carries it. Phase 7: an engine rule may ship as WASM (a Rust crate built with the `rust-mixed` skills), metered by fuel.

### 6.11 Dev Tools (F170) and the build loop

Avatar menu > Dev Tools (hidden when the policy is off or the role is not `builder`). Opens in the sandbox by default. Left tree:
Extension > Windows / Commands / Engine rules / Assets; installed ones grey, own ones with a badge (Development / Deployed 1.2 /
Update available). Overview: icon picker (the app's line icons, or upload), counts with New, details, versions table (Create version,
Deploy, Rollback). Editor: the F71 editor extended with HTML / JS / CSS modes, multi-file tabs, completion from `sol.d.ts`, lint,
live preview beside it. Console: logs and bridge calls with timings. Try-it console (sandbox only). Copy AI context (guide; guide +
file; guide + whole extension). **Build with AI**: the connected model (`agent/models.js`, Claude login included) writes the working
copy from a prompt, the test kit runs, the diff shows, the person accepts. Local loop: `node scripts/solvarium-ext.mjs dev | pack |
test | push` (pairs with Dev Tools by a code, hot-reloads the preview).

### 6.12 Store (F171)

Entry: avatar menu and the Projects home. Nav: All, Installed, Company, Updates. Categories tailored: Progress and field, Analysis and
forensics (TIA, windows, drag), Quality checks, Reports and dashboards, Import and export, Integrations, Resources and levelling
rules, Cost and EVM, Risk, Templates and packs, Offshore and marine, Excel, AI and agents. Card: icon, name, author and badge,
version, installs, rating, short text, Install. Detail tabs: Overview, Permissions (scopes in plain words), Versions (notes, diff),
Discussion (a Community thread), Docs. Install dialog: included list, scopes, terms checkbox, Install disabled until ticked; with
"admin approval" on, a member gets Request install. Visibility: company-private (no review), unlisted link, public (reviewed:
manifest valid, static scan, size, no obfuscation, scope reasons). Ratings one per company after install. Where it lives: static and
single-file builds have the Installed list, install from a `.solx` file and a curated first-party catalogue; server mode adds the org
store (`server/extensions.mjs`); the public store is a hosted service in phase 7.

### 6.13 Security and administration (F172)

Settings > Extensions: disable Dev Tools, disable agents / MCP, deploy only versions (no working copy), admin approval for installs,
public store on or off, a scope ceiling. Audit: every bridge write is an audit row (`server/audit.mjs`, actor `user`, `agent:<name>`
or `x:<key>@<version>`, method, ids, argument digest as `argDigest` does) and an updates-feed line locally. Static scan at version:
dynamic import, `eval`, `Function`, constructor tricks, base64 blobs over 50 KB, `parent` / `top` access (the skill scan, extended).
Emergency disable per org and a global kill list. Host-rendered text is escaped. No secrets in v1. **Client data:** an extension
has no network API (`connect-src 'none'`, no network in workers; self-navigation and WebRTC: see 6.3, closed by PLG-020); data leaves only through `files.download` after a user click or
a Community post the user previews and sends.

### 6.14 Agents and MCP (F173 settings pane)

`/mcp` in `deploy/serve.mjs` and `modelsetup.mjs` server mode: JSON-RPC tools generated from the schema (registry commands, `sol.*`
reads, propose), relayed to the open tab after the user approves "let this agent use this tab", or headless for org scripts through
`server/scripts.mjs` sessions with a personal token. Read-only connections allowed. Settings lists connections (scope, last used,
Revoke). No deploy tool. Extensions may add agent tools: the chat agent sees them in grounding and calls them at their tier, so a
look-ahead extension answers "what starts in the next three weeks for trade X" in chat.

## 7. Community design (COM)

### 7.1 Service

`server/community.mjs` on the existing db layer (`db/index.mjs`, SQLite or PostgreSQL), one migration list entry, app key
`solvarium` so Hub and Milestone join later as tenants of the same service. Comments, @mentions, the SSE stream and presence reuse
`server/collab.mjs`; roles from `auth.mjs`; every status, moderation and role change goes to `audit.mjs`. Rich text is sanitised on
the server against an allow-list. Rate limits: 5 posts and 30 comments an hour a user. Static and single-file builds show a cached
read-only view (last 50 posts) and a "Connect to a Solvarium server" notice.

REST contract (COM-001, `server/community.mjs`; the screens track codes against it). Every route needs a signed-in session (no
anonymous access, section 3) and takes `?app=solvarium` (default; another app key is another tenant: its posts never show here).
Errors are `{ error }` with 400 / 403 / 404 / 409 / 413 / 429 (`retryAfter` in s). A company post (`org` set) is 404 for anyone who is
not a member of that organisation. **Staff** = the instance admins (`SCHEDMATE_ADMIN_EMAILS`, the `admins` of `createApp`); a
**moderator** of a post = staff, or an owner of the post's organisation (decision 10.4). Rows: post `{ id, app, org, channel, type,
title, excerpt, body (sanitised HTML, detail only), status, author, authorId, company (null unless the poster turned it on, 10.8),
card, repro: { activities, profile, stamp, resultHash } | null, replies, staffReplied, accepted, locked, hidden, mergedInto,
reactions: { same, helpful }, createdAt, updatedAt }`, comment `{ id, postId, parentId, author, authorId, body, system, hidden, staff,
reactions: { helpful }, createdAt }`.
Rendering: post and comment `body` is the only HTML (already sanitised by the allow-list); every other field (title, excerpt,
author, company, card, repro.stamp, notification text, system comment text in the audit detail) is plain text and must be rendered as
text (React children, `textContent`), never through `innerHTML` or a Markdown renderer. A repro pack is checked by `validatePack`
(`community/repro.js`: horizon at most 20,000 days, bounded counts, 7-day weeks, links to activities in the pack) on post and on Open in sandbox.

| Method and path | Body / query | Answer | Who |
|---|---|---|---|
| `GET /api/community/channels` | | `{ app, staff, groups: [{ id, name, badge, channels: [{ id, name, desc, staffOnly, readOnly, following }] }], types, statuses }` | any |
| `GET /api/community/posts` | `channel, status, type, q, org, cursor, limit` (20, max 50) | `{ posts, next, counts: { all, <status>: n } }`, newest first; `q` matches title and body | any |
| `GET /api/community/posts/:id` | | `{ post, comments, mine: { reactions, following } }` (repro in full on the post) | any reader |
| `POST /api/community/posts` | `{ channel, type, title, body, repro?, card?, org?, showCompany? }` | the post; the poster follows it | any; staff-only channel: staff |
| `POST /api/community/posts/:id` | `{ title?, body? }` | the post (edit) | author, moderator |
| `POST /api/community/posts/:id/comments` | `{ body, parentId? }` (one reply level: a reply to a reply is a reply to its parent) | the comment | any reader; locked: moderator |
| `POST /api/community/posts/:id/react` | `{ kind: 'same' \| 'helpful', commentId?, on? }` (toggle without `on`) | `{ reactions, mine }` | any reader |
| `POST /api/community/posts/:id/accept` | `{ commentId \| null }` | the post (`accepted`) | poster, moderator |
| `PUT /api/community/posts/:id/status` | `{ status, note? }` | the post; audit row + system comment | staff; company post: moderator |
| `GET / POST / DELETE /api/community/subscriptions` | `{ target: 'channel:<id>' \| 'post:<id>' }` (DELETE also `?target=`) | `{ subscriptions }` | any |
| `POST /api/community/reports` | `{ postId, commentId?, reason }` | `{ id }`; moderators are notified | any reader |
| `GET /api/community/notifications` / `POST .../notifications/read` | `{ ids? }` (none = all) | `{ notifications, unread }` | own |
| `GET /api/community/mod/reports` | `status` (open / resolved) | `{ reports }` | staff (org owner: own org's posts) |
| `POST /api/community/posts/:id/mod` | `{ action: hide \| unhide \| lock \| unlock \| move \| merge, channel?, into?, reason? }` | the post; audited | moderator |
| `POST /api/community/comments/:id/mod` | `{ action: hide \| unhide, reason? }` | the comment; audited | moderator |
| `POST /api/community/reports/:id/resolve` | `{ note? }` | `{ resolved }`; audited | moderator |
| `GET /api/community/audit` | `limit` | `{ rows }` (status, moderation, sync rows of the community trail) | staff |
| `POST /api/community/sync` | `{ cards: [{ code, state }], switches?: { <code>: defaultOn } }` | `{ moved: [{ post, from, to }] }`; system comment per move (COM-005) | staff |
| `POST /api/community/release-notes/sync` | | `{ created }`: one Release notes post per What's new release, once | staff |
| `GET / PUT /api/community/test-it` | `{ feature, on }` | `{ switches: { <code>: true } }` (per user, Test It) | own |

Limits: 5 posts and 30 comments an hour a user (429), title 200 chars, body 20,000, repro pack 1 MB (its `packHash` is checked on the
server). Sanitiser allow-list: `p br strong b em i u code pre ul ol li blockquote h3 h4 a` and no attribute but `a href` with
`http:`, `https:` or `mailto:` (written with `rel="noopener nofollow"`); every other tag is dropped with its text kept, and `script`,
`style`, `iframe`, `object`, `embed`, `svg`, `math`, `template`, `textarea`, `noscript`, `title` with their content. Audit rows go to
`audit.mjs`: the post's organisation for a company post, else the app's community account (`community_apps`, created on first use).
Comments live in `community_comments` (a public post has no organisation, so collab.mjs's `comments` table cannot hold them); they
keep collab's rules (threaded by `parentId`, `mentionsIn` for @mentions) and a company post's comment is published on collab's stream
of that organisation. Channels: the ids `cpm lev cost risk tia par idea bug dev show book` (Community), `xl p6 sp msp ifc`
(Integrations), `rel beta` (Blog: staff-only post), `docs vid` (Help: read-only). Post types: `question`, `howto` (How do I), `calc`
(Calculation question: repro pack required), `bug`, `feature`, `discussion`, `announcement` (staff).

### 7.2 Channels (Solvarium)

Community: CPM and scheduling Q&A, Resources and levelling, Cost and earned value, Risk and Monte Carlo, Forensics and delay (TIA,
windows), Spider and P6 parity (a question here links to a parity row), Feature requests, Bug reports, Extensions and API (developer
help), Showcase (layouts, dashboards, packs; permission reminder), Training workbook (one thread per exercise). Integrations: Excel
add-in, P6 / XER, Spider, MS Project, IFC / BIM. Blog (staff): Release notes (fed by What's new), Inside Track (Ready to Test panel).
Help: Documentation (F38), Training videos (`agent/training`), the What's new tour. Post types: Question, Discussion, Feature request,
Bug report, Announcement (staff), and **Calculation question** (repro pack and calc stamp required). Statuses: none, Under review,
Planned, In progress, Ready to test, Completed, Closed.

### 7.3 What makes it ours

- **Repro pack** (`community/repro.js`, pure): from the open version or a selection, keep logic, durations, lags, calendars,
  constraints, resources and demands, calc options and the calc stamp; replace names with `A1..An`, resources with `R1..Rn`, codes
  and WBS names with neutral labels, shift dates to a fixed epoch, drop notes, user fields and file paths. The composer shows exactly
  what will be sent and a check that no original name survives (the `test:no-client-codes` rule run on the pack). Readers click
  **Open in sandbox** (a sandbox project from the pack) and see the same CPM; a staff answer can attach a fixed pack.
- **Installable posts**: a Showcase post can attach a `.solx` or one asset (a Gantt layout, a check set, a script); readers press
  Install (the store dialog, same scopes and consent).
- **Status from the board**: a feature request links to a card (`PLG-012`, `XLG-135`, a Hub card). The card's state and the What's
  new registry set the status (Planned, In progress, Ready to test when the feature ships behind its switch, Completed when the
  switch default flips); a system comment says who or what changed it.
- **Test It**: an Inside Track item flips that feature's switch for the user only, with a banner and a one-click way back.
- **Ask the community** from inside the app: the calc log, an error boundary, a DCMA result, a parity card mismatch, an extension
  crash. Each prefills the right channel, the app version, engine (`js` or `wasm`), calc profile and, if the user ticks it, a repro pack.
- **Solver challenge**: a standing Showcase board where `priority.rule` and `objective` extensions run on PSPLIB j30 / j60 / j120 and
  the construction demo in the sandbox; scores are deterministic (seed, budget), so the leaderboard is reproducible.
- **Agent help**: the chat agent can search the community (read only) and suggest an existing answer before a person posts; a
  duplicate check on new titles.

### 7.4 Screens (F174 Community, F175 Post, F176 Composer, F177 Moderation)

As the reference PRD (`community-prd.md` sections 7-9: sidebar groups, search on Enter with every filter in the URL, status tabs and
funnel, row anatomy, post detail with flat comments and reactions, collapsed composer, full-page new post, bell subscriptions, empty
and loading states), with our names and look. Plus: repro pack card on a post (activity count, calc stamp, Open in sandbox), install
card, card link chip, "From the app" context chip. One level of reply nesting (`collab.mjs` already threads by `parentId`).

Page anatomy as drawn on design boards 8-10 (lightweight pages in the app's own look: dark chrome header, cream panel, teal accent,
Space Grotesk + IBM Plex Mono; no extra UI library):

- **Channel page (F174):** left sidebar in four groups. Community: All channels, CPM and scheduling Q&A, Resources and levelling,
  Cost and earned value, Risk and Monte Carlo, Forensics and delay, Spider and P6 parity, Feature requests, Bug reports, Extensions
  and API, Showcase, Training workbook. Integrations (badge "in progress"): Excel add-in, P6 and XER, Spider Project. Blog: Release
  notes (fed by the What's new tour), Inside Track (Ready to test switches). Help: Documentation, Training videos. Main column:
  channel icon, title, one-line description, Follow bell (per channel), New post; search on Enter; status tabs All / Planned /
  Under review / In progress / Completed / Ready to test with counts; rows with title, two-line excerpt, reply count, status chip,
  post type, repro pack chip (activity count and profile), board card chip, "Solvarium team replied", relative age, two avatars;
  an empty state with Clear filters.
- **Post page (F175):** breadcrumb, type and status chips, author, body, the repro pack card (counts, engine, profile, data date,
  result hash, the poster's numbers, Open in my sandbox, which confirms the same hash), "I see this too", Follow, replies with
  Mark as answer by the poster, reply box with Attach repro pack; side panel with status, the same pack on the other engines
  (day grid, Spider, P6 options, each with its stamp) and related threads.
- **New post (F176):** opened from the calc log with the question and pack filled in; post type cards, channel, visibility
  (community or company channel), title with "maybe already answered", body; repro pack scope (driving path, selection, whole
  project) and what leaves the computer (replace names and codes on by default, calendars, resources, costs, notes), a preview of
  the first rows and a warning when real names would be posted; calc stamp in the side panel.

## 8. Steps (order, acceptance)

Feature ids reserved: F170 Dev Tools, F171 Store, F172 Extensions policy, F173 Agents and MCP, F174-F177 Community, F178 Solver
challenge. Code lives in `app/src/plugins/` (runtime, pure where possible), `app/src/community/` (pure: repro, status sync), windows
in `workspace/windows/`, server in `server/extensions.mjs` and `server/community.mjs`.

| Phase | Card | Step | Done when (observable) |
|---|---|---|---|
| P0 foundations | PLG-001 | Manifest schema and validator, `.solx` read / write on `safeZip`, local registry (IndexedDB, in-memory in node) | `test:plg-manifest`: valid, invalid key, `..` path, unknown placement, scope not needed, oversize; round trip equals |
| | PLG-002 | `plugins/schema.js`: the `sol.*` schema from makeApi, scheduleApi and cmdRegistry; generators for `sol.d.ts`, AI guide, scope text | a method without schema fails the test; the guide lists every method with an example |
| | PLG-003 | Runtime registry: `registerRuntime / unregister` in `workspace/registry.js` for `X:` descriptors | an installed window shows in the palette, Project Window and hotkey sheet; uninstall removes it; F-series untouched |
| P1 data and scripts | PLG-010 | Asset installers for the kinds in 6.2, tagged by key; uninstall removes exactly them | install then uninstall leaves every store byte-identical |
| | PLG-011 | Spider-script commands: placements `palette`, `ribbon.group`, `gantt.rowMenu`; run as dry run -> proposal -> Accept | a script command proposes, Accept commits one undo step, Undo restores |
| | PLG-012 | Installed list (F171 local part), install from file, consent dialog with scopes | Playwright: install a pack, see it, uninstall |
| | PLG-013 | Three first-party packs: offshore calendars, DCMA strict check set, look-ahead layout + script | each installs on the 1km road #5 demo and changes what it says |
| P2 code | PLG-020 | Window frame + bridge + SDK (`sol.js`), events, crash containment | `test:plg-bridge` (node, fake ports) and `test:plg-sandbox` escape suite all refused |
| | PLG-021 | JS commands in the skill worker with the `sol` SDK | a JS command proposes; network, storage, eval refused |
| | PLG-022 | Scope guard, viewer and read-only refusals, rate limits, audit rows | each refusal code reached by a test |
| | PLG-023 | Dev Tools F170: tree, editor modes, preview, console, try-it, sandbox clone + banner, Copy AI context | G1 walk timed in a Playwright script with a scripted build |
| | PLG-024 | Test kit `scripts/solvarium-ext.mjs test`: mocked bridge, fixture projects, determinism (twice, hash) | the three first-party extensions pass; a nondeterministic sample fails |
| P3 engine | PLG-030 | Engine-rule host (deterministic shim, seeded RNG, schema check) | `Math.random`, `Date`, timers refused; output outside schema refused |
| | PLG-031 | Points `priority.rule`, `check.pack`, `field.calc`, `calendar.pack` | j30 rule replays through `airl`; Validation shows the pack; column fills; golden hashes unchanged without them |
| | PLG-032 | Points `duration.model`, `risk.model`, `cost.rule`, `objective`, `import.format`, `export.format` | each with a hand-computed fixture |
| | PLG-033 | Calc stamp carries `key@version#rule`; every export shows it | stamp test on CSV, XER, PDF |
| P4 org | PLG-040 | `server/extensions.mjs`: org store, versions, deploy, rollback, customize fork, update notices, retention | `test:server-ext` on SQLite and PostgreSQL; a stranger gets 404 |
| | PLG-041 | Policy F172 and audit view; static scan at version; kill list | each switch hides or refuses what it says |
| | PLG-042 | Hooks and routines placements (`cpm.solved`, `project.saved`, `routine.cadence`) through `scriptBindings` and `triggers.mjs` | a hook runs once, never re-enters, stops at its tier |
| P5 community | COM-001 | `server/community.mjs`: channels with flags, posts, comments (collab), reactions, statuses, subscriptions, search, rate limits, sanitiser | `test:server-community`: tenant isolation, staff-only channel, status audit, sanitiser allow-list, limits |
| | COM-002 | F174-F176 screens with URL filters, empty and loading states, offline cache | Playwright walk on a seeded community |
| | COM-003 | Repro pack + Open in sandbox | pack of the construction demo has no original name; sandbox CPM equals the source CPM |
| | COM-004 | Ask the community from the calc log, error boundary, DCMA, parity card, extension crash | each prefills channel and context |
| | COM-005 | Status sync from cards and What's new; Test It switch for one user; Release notes from What's new | a card state change moves the chip and posts a system comment |
| | COM-006 | Installable posts; Discussion tab of a store listing = its thread | install from a post through the same consent |
| | COM-007 | Moderation F177 (hide, move, merge as duplicate, lock), report content, notifications centre | each action audited |
| P6 agents | PLG-050 | Build with AI in Dev Tools (models.js providers), working copy only, test kit, diff | a scripted provider builds the look-ahead window and it passes the kit |
| | PLG-051 | `/mcp` server: generated tools, tab relay with approval, headless org runs, read-only, revoke | `test:mcp`: no deploy tool, a revoked token refused, writes audited as `agent:<name>` |
| | PLG-052 | Extension agent tools in the chat agent at their tier; community search in the agent (read only) | `test:agent` stays green; a tool above its tier becomes a card |
| P7 reach | PLG-060 | Public store service, review queue, ratings, verified authors | one external author published end to end |
| | PLG-061 | Shared runtime package for Hub and Milestone (`@yr/plugin-runtime` shape: host, sdk, schema; app adapters) | the same `.solx` with `apps: [...]` runs in two apps |
| | PLG-062 | WASM engine rules (Rust, fuel metering) | a Rust `priority.rule` equals its JS twin on j30 |
| | PLG-063 | Connectors with admin-held secrets; scheduled server runs (`sandbox.mjs`) | a connector call is the only network an extension gets, audited |
| | COM-010 | Solver challenge F178 with a reproducible leaderboard | two runs of the board give the same ranking |

Order: P0 -> P1 -> P2 -> P3 and P4 in parallel -> P5 (can start after P0 on its own branch) -> P6 -> P7. Sizes (one builder):
P0 1 week, P1 2, P2 3, P3 3, P4 2, P5 4, P6 2, P7 open.

## 9. Invariants and gates

No extension installed = byte-identical: golden hashes, `test:engine` (j30 43, j12051_2 227), drag fig1, `test:nfr-gates`. The
runtime is lazy: the main chunk grows under 8 KB gzip, single-file budget (3.6 MB) holds. `engine.js` and the Spider math are not
edited. Every new suite goes into `test.yml` and `scripts/ci-suites.mjs` in the same commit. i18n: every string en + id.

## 10. Open questions (owner)

The P0 build took the defaults below on 2026-10-24 so work could start. Each is marked "default taken 2026-10-24, owner may change".

1. Paid extensions: ever, or free only? Default taken 2026-10-24, owner may change: free only in v1; no payment tables.
2. Public store and public community: hosted by us on the VPS (one service for three apps) or per app? Default taken 2026-10-24, owner
   may change: self-hosted in this repo's server (`server/*.mjs`, the VPS deploy), one service per app.
3. Sandbox data: a clone of the open version only, or also a full org copy? Default taken 2026-10-24, owner may change: a clone of the
   open version only.
4. Who reviews public submissions, and in how many days? Default taken 2026-10-24, owner may change: org admins review org submissions;
   the public review queue exists but needs an admin to act on it.
5. Engine rules in the default edition, or a higher edition only? Default taken 2026-10-24, owner may change: in every edition; an
   admin can switch them off in the F172 policy.
6. Can a fork of a public extension be republished (licence field)? Default taken 2026-10-24, owner may change: yes, when the manifest
   licence permits it.
7. Community identity: one account across Hub, Solvarium and Milestone? Default taken 2026-10-24, owner may change: the existing server
   auth account.
8. Show the poster's company on posts (privacy for construction clients)? Default taken 2026-10-24, owner may change: hidden by default.
9. May a hook block a save (validation) or only warn? Default taken 2026-10-24, owner may change: warn only.

## 11. Risks

Sandbox escape through a browser bug (mitigation: opaque origin, no network CSP, worker globals removed, server mode separate
origin later, kill list). Scope creep from the reference's 33 namespaces (mitigation: the schema test, first set only). Repro pack
leaking client data (mitigation: preview + automatic name check before send, opt-in). Single-file budget (mitigation: lazy chunks,
libraries never in the main chunk). Determinism of engine rules on different machines (mitigation: shim, seeded RNG, the
`test:determinism-x` matrix runs the first-party rules).
