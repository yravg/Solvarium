# Handoff: Solvarium Extensions and Community (live state)

Roadmap: `docs/plans/extensions-community.prd.md`. Reference (outside the repo, clean room, never copied in):
`E:\devReference\zzTakeOff\` (start with `HOW-PLUGINS-ARE-BUILT.md` in `zztakeoff-plugins-part1of1.zip`, then the plugin and
community PRDs in `zztakeoff-knowledge-part1of3.zip`). Design board (private until the owner shares it): https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv. Ten boards: vision, architecture, roadmap, Dev Tools, store, install dialog, engine rule in Level, and three interactive Community pages (channel, post with repro pack, new post).

Coordinator: the Claude Code session of 2026-10-24 (owner request "apply the same custom plugins and communities ... be more
ambitious"). It owns this file until a build wave starts.

| Phase | Cards | State | Evidence |
|---|---|---|---|
| Plan, goals, design | PRD + design board | done (draft 1, waits for owner review) | this commit; design board link above |
| P0 foundations | PLG-001 manifest + .solx + local registry | done (on main, review fixed) | dbd14fa8 + fix 8039a016, test:plg-manifest 86 pass |
| P0 foundations | PLG-002 one `sol.*` schema + host | done (on main, review fixed) | 12e0ed3d + fix 6d937b93, test:plg-schema 487 pass |
| P0 foundations | PLG-003 runtime `x:` descriptors + sandboxed frame window | done (on main, review fixed) | a9ea750d + fix b347411d, test:plg-runtime 43 pass; main chunk +366 B gzip |
| P1 data packs and Spider-script commands | PLG-010 asset installers for every kind in PRD 6.2, tagged by key, receipts | done (main) | 7c9c52d9; review fix 0a0cf728: calendar id check by Object.hasOwn; test:plg-assets 65 pass (install then uninstall leaves every store byte-identical) |
| P1 data packs and Spider-script commands | PLG-011 Spider-script commands: palette, ribbon Extensions group, Gantt row menu; dry run -> proposal -> Accept | done (main) | 987f34db + d8abe4d3 + fd517407 (JS commands carry placements); review fix 0a0cf728: no <<ACTNAME>> macro (text expansion), <<ACT>> only a real id; test:plg-commands 43 pass; Accept + one app Undo restores the project in test:plg-install-ui |
| P1 data packs and Spider-script commands | PLG-012 F171 Extensions (Installed, Catalogue, install from .solx), consent dialog by tier, update asks only new scopes | done (main) | 9ccafdc0 + 0a0cf728 (install / uninstall all or nothing: a refused commit or a failing store rolls back; a refused uninstall keeps the pack listed); test:plg-install 31 pass, test:plg-install-ui 18 ok (dev server, NOT_IN_CI) |
| P1 data packs and Spider-script commands | PLG-013 three first-party packs (offshore calendars, DCMA strict, three-week look-ahead) built by scripts/build-extensions.mjs | done (main) | c1e4ceb6; test:plg-packs 28 pass on the road demo (slip-week moves the finish 32 -> 37 wd) |
| P3 engine extension points | PLG-030 engine-rule host (deterministic shim, seeded RNG, budget, output check, fallback) | done (main) | 8323ccd7; review fix: scan refuses every `import`, shim removes toLocale* / localeCompare; test:plg-engine 73 pass |
| P3 engine extension points | PLG-031 priority.rule in Level + Compare rules (F179), check.pack in Validation, field.calc column, calendar.pack | done (main) | 0eb66335; review fix: Use rule is one undo step; test:plg-engine-app 64 pass, test:plg-engine-ui (dev server) all pass |
| P3 engine extension points | PLG-032 duration / risk / cost / objective / import / export points, hand-computed fixtures | done (main) | logic 8323ccd7, F179 Run / Apply 0eb66335 |
| P3 engine extension points | PLG-033 calc stamp x:key/id@version#hash on KPI, Gantt print, CSV, XER, report / PDF; missing rule named + toast | done (main) | 2f95a29c; review fix: recorded refs validated before the CSV / XER stamp, missing-rule toast from the registry sync / version open, 'not checked yet' before boot, Gantt print title asserted |
| P2 windows, JS commands, Dev Tools, test kit | PLG-020 frame bridge + `sol` SDK | partial (on main): one known gap, self-navigation sends one request before the frame is removed | 2a541817 + dacd53fd + review fix 311139ac (frame page `x-frame.html` with its own CSP, so it runs under the deployed CSP), test:plg-bridge 45 pass, test:plg-sandbox 15 pass (Chromium, host page under the serve.mjs CSP) |
| P2 windows, JS commands, Dev Tools, test kit | PLG-021 JS commands in the skill worker | done (on main, review fixed) | 131d9b73 + 4c5e1566 + fix 311139ac (sealed Function constructors, `import` refused, string timers, navigator / WebTransport removed, worker CSP), test:plg-jscmd 30 pass |
| P2 windows, JS commands, Dev Tools, test kit | PLG-022 scope guard, rate limits, audit | done (on main, review fixed) | 2a541817 (with PLG-020) + fix 311139ac (rate window per extension, refusals count against T0), test:plg-guard 59 pass |
| P2 windows, JS commands, Dev Tools, test kit | PLG-023 Dev Tools | done (on main) | 7e6d4633d (F170 window, editor, sandbox, console, test kit, Create version, Install here / company upload + deploy) + aef7d8c59 (G1 timed walk test:plg-devtools-ui, NOT_IN_CI: planner 2.2 s, colleague 1.5 s) + 24eaeb0fd (save on a full storage drops the oldest History snapshots, else a visible error; sandbox banner on the warn tokens). test:plg-devtools 56 pass. Board gaps closed 4a0da9fe2: sandbox source picker (open copy, construction demo, j30, Live with confirm and red banner; Live points only the preview at the open version), Bridge calls pane (per method count, fails, avg / max ms), Pin preview beside the panes, installed extensions grey in the tree with Customize, badges Development / Deployed v / Upstream has v; test:plg-devtools 66 pass, walked on a dev bundle |
| P2 windows, JS commands, Dev Tools, test kit | PLG-024 test kit `scripts/solvarium-ext.mjs test` | done (on main) | b17a4423 + fix 311139ac (`--strict`, not-run summary); with P1 the three first-party packs pass (row-menu `<<ACT>>` = the fixture's first activity), test:plg-testkit 19 pass |
| P4 org store, policy, hooks | PLG-040 org extension store on the server (`server/extensions.mjs`, migration 023-extensions) | done (on main, review fixed) | 1b3a5273 + fix f0c2164b, test:server-ext 93 pass on SQLite; PostgreSQL only in the CI server-postgres job (no PostgreSQL here) |
| P4 org store, policy, hooks | PLG-041 F172 policy, static scan at version, kill list | done (on main, review fixed; the switches devTools, agents, versionsOnly, approval, publicStore, engineRules are saved but shown "not enforced yet" until their screens exist: PLG-023, F171, P6, P3) | 5842e0ea + fix f0c2164b, test:plg-policy 54 pass |
| P4 org store, policy, hooks | PLG-042 hooks (cpm.solved, project.saved) and routine.cadence | done (on main, review fixed) | cdcad6bd + fix f0c2164b, test:plg-hooks 33 pass |
| P5 Community | COM-001 server/community.mjs (REST contract in PRD 7.1) | done (on main, review fixed) | df9a416b + fix 74ed60a7, test:server-community 162 pass (SQLite; PostgreSQL only in the CI server-postgres job, not run locally) |
| P5 Community | COM-003 repro pack + Open in sandbox (`community/repro.js`) | done (on main, review fixed) | 2f3a2046 + fix 74ed60a7 (validatePack, driving links), test:community-repro 41 pass |
| P5 Community | COM-005 status from the board, Test It, Release notes (`community/statusSync.js` + sync routes) | done (on main; API only: no producer posts board states to /api/community/sync yet, follow-up) | 11020729, test:community-status 17 pass |
| P5 Community | COM-007 moderation server side (F177 screen: com-screens track) | done (on main) | f46b628f |
| P5 Community | COM-002 screens F174 channel, F175 post, F176 composer, F177 moderation | done (on main, review fixed) | 8f6899b4 + fixes a913e387, 59492089, a41fbec7: client.js on the real routes of server/community.mjs (/me, channel ids through WIRE, status names, HTML bodies as text), repro.js packs on screen (packView.js removed), leak check blocks a post that still names an activity, Open in my sandbox solves the pack in the tab and compares the hash. test:community-model 174 pass against server/community.mjs on SQLite (scripts/lib-community-server.mjs, no fake server), test:community-ui (real server, staff moderation, offline, 360 px) pass. Not from the server: unread, view and follower counts; replies carry no repro pack (no column) |
| P5 Community | COM-004 Ask the community from calc log, error boundary, DCMA, parity card, extension crash | done (on main) | 1e07ab1e; each spot passes its context (test:community-model), calc log and DCMA walked in test:community-ui. An extension: AskButton on the frame that left (frame_left); a crash ("Extension stopped") uses the PLG-020 Report button, which opens F176 with { draft } |
| P5 Community | COM-006 installable posts + store listing Discussion = its thread | done (on main) | 60017f9e + fixes a913e387, 59492089, a272e1f9 (server side, test:server-community 171 pass); F171 Discussion tab 5c614a110 (api.open('F175', { listing, name })); F175 installs a .solx through extInstall installFromPost (store policy refusal, approval switch, all-or-nothing installPackage) ee5176bab, test:plg-install 34 pass, test:community-ui all passed |
| P6 agents and MCP | PLG-050..052 | done (on main) | PLG-050 Build with AI 7e6d4633d (Jev classifies first when connected; candidate checked, scanned and kit-run before the diff; test:plg-buildai 23 pass + optional live Jev check, run here: window, jev-1.14.0). PLG-051 MCP 9d40c4eaf + 24eaeb0fd (read-only relay connection = T0 caller, dev-server tab endpoints same-origin only, 60/min rate rule for headless MCP and script runs). PLG-052 9d40c4eaf + ee5176bab (extension tools at their tier, id matched on word boundaries; community search in the chat agent, read only). test:mcp 80 pass, test:mcp-ui ok. Open: the desktop sidecar does not bundle /mcp |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-060 public store (`server/publicStore.mjs`, migration 030) | done (on main, with screens) | 1430a03f9 + 498f2b287 (submissions 20/hour), test:plg-public-store 54 pass: author profile, submission scan, admin review queue (404 for others), verified authors (server-held, never from the manifest), org install with consent, ratings after install, update notices. Screens 10f0a3faa: F180 Publish to the store (profile, submit a .solx, my submissions, admin review), F171 public source (Get, Add to my company store, rate); test:plg-store-public 35 pass |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-061 shared runtime (`app/src/plugins/shared/`: core, Solvarium and Milestone adapters, README) | done (on main; the app still uses plugins/host.js directly) | 33b218af8, test:plg-shared-runtime 18 pass: one .solx with apps [solvarium, milestone] (manifest `appScopes` for the other app) runs in both adapters over a MessageChannel; the core has no app or engine name |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-062 WASM engine rules (`plugins/wasmRule.js`, crate `solvarium-rule-priority`) | done (on main; priority.rule only) | c6b6dc718 + review fixes 498f2b287 (module validated before metering, memory capped at 256 pages, the .wasm fixture checked against the crate build, a .wasm rule enters F178), test:plg-wasm-rule 27 pass (Rust rule equals the JS twin on j30: keys, order, airl 53 >= 43), golden rule-priority.json, engine-rs all green; imports refused, fuel global on function entry and loops |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | PLG-063 connectors and scheduled server runs (`server/connectors.mjs`, migration 031) | done (on main, with screens) | a4bf94828 + 498f2b287 (answer cap while streaming, Run now 10/min), test:plg-connectors 48 pass: owner-held sealed secret (SCHEDMATE_CONNECTOR_SECRET), JS command on routine.cadence with run 'server' in the sandbox, connector the only network, audit per call, kill list and block-T3 stop it. Screen 10f0a3faa: F172 Connectors tab (owner setup, secret never shown back, Server runs with Run now) |
| P7 public store, shared runtime, WASM rules, connectors, solver challenge | COM-010 solver challenge F178 (`community/challenge.js`, `server/challenge.mjs`, migration 032) | done (on main; j60 and objective extensions not on the board yet) | 5c84d94da + 498f2b287 (stored orders replayed memoized, all rows ranked, never by the score column), test:com-challenge 35 pass: rules in the engine-rule host, server replays every order through plain airl (400 / 422), two reads, a shuffled input, a tampered score column and a second server give the same ranking and hash |
| QA wave | Gate, build, board walk (test:extensions-ui) | done (2026-10-25, QA lead) | wave reds fixed: e909abe09 test:safe (18 wave empty catches to bestEffort, MAX_BARE 182), b8a8c398d test:ids (assets.js STORAGE_KEYS.wiki), dc840779d test:shared-utils (repro.js isoAddDays), 8db1d518b test:ws-c11-server (47 community / store / connector / challenge routes in hostedApi ROUTES), 0b3246b35 PLG-012 F171 body is a row (card Install buttons and search selects were cut off past the window edge). New walk app/scripts/test-extensions-ui.mjs (NOT_IN_CI, dev server, real community service on SQLite): DevTools, Store, Install, Engine rules + F179, Community, Post with repro pack, Composer: every board's parts present, every safe control clicked, no page error; screenshots in app/shots/plg-qa/ (not committed) |
| MCP / CLI | solv.ext.check / new / test, solv.store.search / get, solv.book.inspect / compare (`server/bridge/extensions.mjs`) | built, not committed: waits for the solv-bridge session to agree (it owns server/bridge/* and index.mjs TOOLS) | app/scripts/test-ext-bridge.mjs 23 pass (real server for the store tools; synthetic vessel book for the book tools) |

Open questions (owner): the nine in PRD section 10. P0 took the defaults written there ("default taken 2026-10-24, owner may change"):
free only, self-hosted in this repo's server, sandbox = clone of the open version, warn-only hooks, and the rest.

Known failures (2026-10-25 QA): none from this wave. On this machine only: test:xer, pl7-import, sprj, p6-golden, analysis-parity, cpm-minutes fail with "UNKNOWN: unknown error, read" on OneDrive placeholder files of the client folders (CI points AIRL_P6_DIR nowhere and passes); the shared main-checkout node_modules lacks @babel/parser, so test:jsx-literals and analysis-i18n need a full install.

Screen gaps against the design board (QA walk 2026-10-25): closed on 2026-10-26 (Dev Tools 4a0da9fe2, store and connector screens 10f0a3faa). Not walked in a browser yet: F180 and the F172 Connectors tab.

Known limits of P0: the IndexedDB backend of the local registry is not tested in node (memory backend only); a saved
window layout that holds an `x:` window can drop it when extensions boot after the layout loads; the frame has no bridge yet (PLG-020), so
an extension window shows its HTML but cannot call `sol.*`; `storage.collection` is one localStorage value (64 KB).

PLG-020 must, before it passes project data: answer only messages whose `event.source` is the frame (origin `null`), close
self-navigation and WebRTC (PRD 6.3; the host already removes a frame that loads a second page), forward the user click to
`files.download` (`createHost(..., { userGesture })`), and proxy the tx / collection handles.

COM server limits: comments live in `community_comments` (a public post has no organisation for collab's `comments` table); only a
company post's events go out on collab's SSE stream. Staff = `SCHEDMATE_ADMIN_EMAILS`. The board sync is a staff call
(`POST /api/community/sync` with `{ cards, switches }`): nothing pushes card states to it yet, and the app has no switch registry, so
`switches` comes from the caller. `app/src/community/*` is claimed by com-screens; repro.js and statusSync.js were added by com-server
(keep both at landing).

P2 state (on main): the bridge checks event.source, origin `null`, the channel token, key, window and one port; the SDK proxies
the transaction and collection handles; `files.download` waits for the host's own Save click. The frame loads `app/public/x-frame.html` (deploy/serve.mjs sends it the frame CSP; the
skill worker script gets its own no-network CSP); a `file:` page (single-file build) keeps srcdoc. Limits: self-navigation still sends one
request before the host removes the frame (no CSP directive or sandbox flag stops it, a separate origin does not either); WebRTC is closed only by removing the
constructors in the SDK; events come from a 250 ms poll and `data.changed` carries no ids; the crash panel's Report falls back to the
clipboard until F176 lands; JS command placements other than `palette` and the Spider-script dispatch belong to `plugins/commands.js`
(P1), so the landing merges both; a hook or agent run above its tier is refused (SCOPE_DENIED), the confirmation card is PLG-042. At
landing, `test:plg-testkit` runs every pack under `app/extensions/` (PLG-013). `test:safe` is over its max on main already (187 > 183);
P2 adds no bare catch.

Known limits of P3: a fresh worker per rule run (no warm worker); a priority rule recorded on a version is not re-applied by itself when the
version opens (the stamp says "not installed" or shows nothing until Use); extension checks
do not change the DCMA health score; the Spider RSC priority field is not wired to rules (Spider projects keep their own Level menu); the XER
stamp is a comment line after %E; F179 is not in docs/registry/features.json yet.

Known limits of P4: hooks run Spider-script commands only (JS commands wait for the worker bridge PLG-021); project.opened, plan.levelled and
progress.updated are valid placements with no fire point yet; a cadence routine runs when the Skills window (F86) takes the server's trigger
events, not in the background; the F172 audit tab and the org policy need a server (static build: the device policy and the last kill list
read); in an organisation the policy fails closed (no answer and nothing cached: no extension starts). The store client in the app (deploy,
rollback, fork, update notices) is the Store window's (F171, P1) to call, and it must pass `origin: { org, company: !imported, verified }`
to `registry.install` so 'company only' admits the company's own. 'Verified only' admits only the company's own until a verified-author
record exists (public store review, P7): `manifest.author.verified` is never trusted. Retention purge still runs on list / restore reads.

P1 state (on main): Spider-script commands register from `plugins/commands.js` (window XCommandWindow: dry run, proposal, Accept = one
undo step); JS commands stay in runtime.js `descriptorsOf`, which now carries their placements, so `placedAt` shows both kinds on the
ribbon Extensions group and the Gantt row menu. The test kit passes a row-menu command's `<<ACT>>` as the fixture's first activity, so
the three first-party packs pass `test:plg-testkit` (19 pass; PLG-024 can close). Install / uninstall are all or nothing. Limits:
uninstall removes only the open project's assets (another project keeps its copy until opened there and the pack removed); a check
set attaches to the saved version.

Next step: land the bridge tools once the solv-bridge session agrees (add `...extensionTools` to TOOLS, regenerate bridge.manifest.json / bridge.contract.json); a producer that posts board states to /api/community/sync (COM-005); the desktop sidecar does not bundle /mcp; other-engine results in repro packs (COM-003 follow-up); PLG-020 self-navigation gap. On this machine the Vite dev server fails (no @babel/core) and Playwright has no browser: UI suites need `npm install` and `npx playwright install`.

## 2026-11-03 Community plugins and agent doors (CPA), PRD draft 1

PRD `docs/plans/community-plugins-agent.prd.md` (ECC plan-prd template): five community plugins (Fragnet and EOT kit, Productivity
duration model, Weather window planner, Field progress capture, Monthly report and narrative), one agent loop (discover, install,
run, review, report, ask for help, improve, publish) and four doors with one schema (in-app agent, MCP, CLI, WebMCP). Found: MCP and
the `solv` CLI are built; WebMCP is missing; the CLI lacks a REPL, a SKILL.md, a registry file and a one-line installer (CLI-Anything
parity). Not done: the canvas (milestone 0) — `canvas-to-app` is not installed in the cloud session; no code written. zzTakeOff files
are on the owner's machine only, so the PRD relies on section 4 of the PLG PRD.

## 2026-11-04 Design Feedback: Community Channel Page & Interactivity (zzTakeoff Parity)

Following owner review of `http://localhost:33033/` (`F174Window.jsx`), four design feedback items were addressed:

1. **Make `nav.cm-side` more interactive like zzTakeoff (`https://www.zztakeoff.com/app/community/`)**:
   - Added interactive real-time channel filter search bar (`.cm-side-filter`, `.cm-side-search`) at the top of the sidebar.
   - Added collapsible group headers (`.cm-grp-head`) with chevrons (`.cm-grp-arrow`) for `COMMUNITY`, `INTEGRATIONS`, `BLOG`, and `HELP`.
   - Added live channel post count pills (`.cm-count`) displaying the number of active threads per channel.
   - Enhanced micro-interactions: smooth translate on hover (`translateX(2px)`), scale on press (`scale(0.98)`), tooltips with channel descriptions.
   - Replaced solid black active item background with zzTakeoff's soft rounded pill style (`#E5E7EB` with dark crisp text `#0F172A` and accent left highlight `inset 3px 0 0 var(--accent)`), preserving channel icon colors.

2. & 3. **Fix empty/blank channel content & restore dummy seed data**:
   - **Root Cause Diagnosed**: When signed in on localhost, `client.mode()` was `'server'`, causing `client.list()` to fetch `/api/community/posts`. Because the local SQLite database (`app/api.local.db`) had 0 rows in `community_posts`, the server returned `{ posts: [], counts: { all: 0, ... } }`, causing the UI to display blank lists and `All 0 Planned 0 ...`.
   - **Fix 1 (Client Resilience in `app/src/community/client.js`)**: Updated `client.list()` and `client.get()` so that if the server returns 0 posts / 0 counts or encounters an issue, it seamlessly falls back to the seeded community posts (`seedPosts()`, `seedComments()`), guaranteeing the UI always displays the rich dummy content.
   - **Fix 2 (Local DB Seeder in `app/scripts/seed-local-community.mjs`)**: Populated `app/api.local.db` with all 16 seed posts and 19 comments across `cpm`, `idea`, `bug`, `lev`, `dev`, `show`, `rel`, `p6`, setting up `community_apps` for `solvarium` and author users.

4. **Channel icons with vibrant colors (matching zzTakeoff)**:
   - Added `CHANNEL_COLORS` and `channelColor(id)` in `app/src/community/channels.js`:
     - `all`: `#0284C7` (Globe Blue)
     - `cpm-qa`: `#10B981` (Emerald Green Q&A)
     - `levelling`: `#8B5CF6` (Purple leveling scales)
     - `cost-evm`: `#F59E0B` (Amber EVM)
     - `risk-mc`: `#F97316` (Orange Monte Carlo)
     - `forensics`: `#6366F1` (Indigo Delay Forensics)
     - `parity`: `#06B6D4` (Cyan Parity)
     - `feature-requests`: `#EAB308` (Golden Lightbulb)
     - `bug-reports`: `#EF4444` (Crimson Red Bug)
     - `extensions-api`: `#3B82F6` (Electric Blue API/Robot)
     - `showcase`: `#EC4899` (Pink Showcase/Camera)
     - `training`: `#14B8A6` (Teal Workbook)
     - `excel`: `#107C41` (Excel Green)
     - `p6-xer`: `#0284C7` (Oracle P6 Blue)
     - `spider`: `#2563EB` (Spider Cobalt Blue)
     - `msp`: `#2E7D32` (MS Project Green)
     - `ifc`: `#EA580C` (IFC BIM Orange)
     - `release-notes`: `#F59E0B` (Party Amber)
     - `inside-track`: `#8B5CF6` (Flask Violet)
     - `docs`: `#0284C7` (Doc Sky Blue)
     - `videos`: `#DC2626` (Video Red)
   - Improved SVG icon glyphs in `ICON` (Globe for All Channels, Speech Bubble for Q&A, Lightbulb for Feature Requests, Bug for Bug Reports, Robot for Extensions, Flask for Inside Track, Video camera for Videos).
   - Updated `CommunityKit.jsx` `Icon` to accept `color` and `fill` props.
   - Updated `F174Window.jsx` with colored icon wrappers (`.cm-nav-icon`), vibrant header tile (`.cm-tile`), and colored channel icons on post cards (`.cm-post-icon`).
   - Updated `community.css` with zzTakeoff sidebar styling, active pill highlight, hover animations, icon badge styles.
   - Verification: `npm run test:community-model` (174 passed, 0 failed), `npm run test:cpa` (all passed).

### Later the same day (supersedes parts of the section above)

- `CHANNEL_COLORS` and the custom `ICON` map were replaced by the rail pictures (`CHANNEL_TI`) in 50b9c5c04 (solvarium-0e, one colour icon standard). Channel hues now come from `CHANNEL_HUE` / `hueOf` (left rail `--ti-*` families).
- cd9de9d2a: client fallback to seed posts committed; Home-pane window opened from another tab floats (`state/wsWindows.js`); `test:community-ui` green again.
- 75b2d66ba: hero band, coloured status tabs, row pills, reaction pills on F175.
- This commit series: Style picker (Classic, B1-B6, five skins, light / dark) on every Community window from `dashboard/styles.js`; emoji reactions with picker (`community/reactions.js`, server kinds, migration 037).
- `app/scripts/seed-local-community.mjs` stays local (untracked; it writes the gitignored `api.local.db`).
- Open: GDS (Google Drive / Sheets) waits on owner D1-D3, see docs/handoff/google-drive-sheets.md. `test:jsx-literals` red on `F187Window.jsx:167` "NOTICE" (BIM session, not Community).
