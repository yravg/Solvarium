# Test suites and gates (full catalogue)

Moved verbatim from CLAUDE.md "Commands" on 2026-10-16. The hot commands (test:engine, test:agent, test:agent-sessions, npm test, test:fast) stay in CLAUDE.md. Run from `app/`. Machine notes: STATE.md "Running the tests on this machine". Registry of features to suites: [../registry/README.md](../registry/README.md).

- `npm run test:surface` — every control in `docs/registry/surface.json` still has its id in src; with `UI_URL` it also crawls the running app. A control leaves the map only through `removed` with a reason.
- `npm run test:design-ui` — fast gate: every shared piece in `src/design/ui` renders with its labels, states and disabled, arrow keys skip disabled items, every `ui-*` class has a rule, and raw `<select>` in `src/views` stays at or under `MAX_RAW_SELECTS`.
- `npm run test:b1-atoms` — fast gate: `vendor/yravg-b1/atoms.css` is the output of `scripts/gen-b1-atoms.mjs`, and every declaration in it sits verbatim in the B1 rule its comment names; a changed value, an unknown source file or an unnamed rule fails.
- `npm run test:cpm-float-calendars` — total float / critical flag are WORKING days of
  the activity's own calendar (P6 / Spider maths), never elapsed grid days; byte-identical
  results on continuous calendars. Must stay green.
- `npm run test:spider-minute-cpm` — Spider's CPM on the minute CPM (`networkFromSpider` +
  `solveTimeCpm`, profile `spider`): effective calendar (activity AND assigned-resource calendars,
  lunch shifts), link-calendar lags, non-driving hammock, StartDir floor / FinDir ceiling, SF free
  float, milestone settle. Synthetic Spider JSON with hand-computed moments; the gate against the
  owner's real Spider exports reads `AIRL_SPIDER_DIR` + `fixtures.local.json` keys `spider-client-a..f`
  and SKIPS without them. Must stay green.
- `npm run test:spider-golden` — the Spider golden gate: activity DRAG in hours on the Spider minute CPM
  (`analysis/parity/spiderDrag.js` `computeSpiderDrag`: removal drag, signed, uncapped, drag calendar
  activity / project / 24 h, volume lags scale with their reference, f_Adjusted stretch), project duration =
  working time with an activity executing, finish float, cost roll-up (`spiderProject.js`). Synthetic
  hand-computed networks run in CI; against the owner's exports (`AIRL_SPIDER_DIR`, keys `spider-client-a..f`
  and `-cpd` twins) it prints a match table and FAILS below 100 % on a CPM export. Must stay green.
- `npm run test:spider-floats` — the complete Spider float set (total / finish / free / super / flex in hours and days, negative
  families, criticality, calendar days, project / WBS duration as the union of working time), the Spider source kept on the project
  (`project.spiderSource`, cloned by versions, dropped by the scenario store) and `spiderAnalysis(project)`. Synthetic hand-computed cases
  plus the optional gate on the owner's real exports (`AIRL_SPIDER_DIR`, keys `SPIDER_FLOAT_KEYS` in `scripts/fixtures.mjs`: CPM exports
  and resource-constrained exports on their own levelled dates); skips without them. Must stay green.
- `npm run test:spider-rsc` — Spider's resource-constrained scheduling (RSC Advance) on the minute CPM
  (`analysis/parity/spiderRsc.js`): serial priority-list scheme, earliest resource-feasible start by
  event jumps to the blocker's finish, effective calendars (resource calendars) in levelling, demand
  `Number x Load / 100`, crews, skill pools, generated finish-to-start resource dependencies with blocker
  and delay reason, hammocks non-driving, RSC drag (removal + re-levelling), and the explicit
  `bestOfDispatchVariants`. Synthetic hand-computed cases run in CI; the gate on the owner's RSC exports
  reads `AIRL_SPIDER_DIR` + keys `spider-rsc-a..q` and SKIPS without them. Must stay green.
- `npm run test:spider-avail` — F57 availability periods in the Spider leveller (hand-computed 5 -> 3 mid-project, weekly repeat, raised Number): `spiderRsc.js` `capacityAt`, the Optimization verifier and the day-grid overloads read the period Number; synthetic only. Must stay green.
- `npm run test:spider-matfund` — F59 stock balance and F64 funding inside the Spider leveller (F18 flags Level materials / Level funding, opt-in): `limitUse.js` turns them into cumulative `opts.limits`, `spiderRsc.js` holds back the consumer that would overdraw (hand-computed delivery, fund tranches, kit sets), a never-replenished balance warns (`run.limitWarnings`); synthetic only. Must stay green.
- `npm run test:prev-version` — Previous version levelling method (RCS-009): F18 version select (other versions of the open project), `logic/prevVersion.js`, Spider RSC `opts.previous` and the day-grid F18b `previousVersion` option; a missing version aborts as `prevVersionMissing`; Advanced on the day grid. Hand-computed, no real-export check.
- `npm run test:spider-app` — the Spider minute engine inside the app (pure logic, no DOM): the reduced source keeps the resource
  model, `io/spiderEdit.js` (edits of the day-grid project carried into the Spider source: duration, lag, links, activity add / remove,
  capacity, demand, calendar, name, SNET / FNLT; any other constraint and a crew demand are reported and keep the project stale),
  `analysis/parity/spiderLevel.js` (RSC run, delay reasons, generated dependencies, RC float, day-grid adapter, RSC drag),
  `spiderParity.js` (the parity card: CPM and levelled-export modes), `analysis/gantt/spiderCols.js`, `projects/spiderCalc.js` (the
  profile record carried by every version). The optional gate on the owner's exports (`AIRL_SPIDER_DIR`) scores the parity card
  at 100 %, edits through the source against edits of the full file, and the levelled-export parity (17 / 17). Must stay green.
- `node scripts/test-spider-ui.mjs` — Playwright smoke on a SYNTHETIC Spider JSON built in the test: calculation profile (chip, Search
- `npm run test:f185-ui` (UI_URL) — Recipes window (F185, ALICE parity) in the dev harness, light and dark: empty state on the demo, Zones placeholder model and re-zoning sweep, IFC file mapped to recipes, kept sequence, What If scenario with scatter and card, no page or console errors. Browser only (NOT_IN_CI). The logic suites run as `npm run test:alice` (fast gate).
  settings, version properties, KPI stamp), Gantt columns (hours / days, chooser, header sort, minute dates), Spider RSC from the Level
  menu, parity card, Dashboard, edits that keep the source live (Data tab, agent), the stale notice and its fix, reload and Save version.
- `npm run test:spider-app` — the Spider engine inside the app, pure logic: edits that keep the Spider source live, the RSC run and its day-grid adapter (usage counts crew members and
  the skill-pool member picked), variable load (counted, warned), versions saved before the resource columns / fingerprint (`migrateSpiderSource`), RSC drag off the UI thread (worker pool and
  16 ms slices give the one-go numbers; Cancel), the parity card model, Gantt columns, the saved profile. Optional gate on the owner's exports. Must stay green.
- `npm run test:agent-spider` — the chat agent on a Spider project answers (when / critical / duration / zero float / float / drag / rc duration), grounds the model and states proposal and Accept
  numbers from the Spider CPM / RSC plan the Gantt shows (same cell formatters), says so when the Spider view is stale, and is byte-identical on every other project (golden hashes). Must stay green.
- `node scripts/test-spider-library-ui.mjs` — Projects "Project folders" shelf with a temporary folder of synthetic Spider JSON (writes and restores `app/library.local.json`): Open keeps the Spider
- `node scripts/test-main-bugs-ui.mjs` — UI guards for the bugs found while mocking the main pages: Agent composer controls stay inside the card (tab and dock), Compare change-type list stays in its panel, the demo score is marked as demo, the what-if says which schedule it measures.
- `node scripts/test-schedule-pages-ui.mjs` — UI guards for the Schedule group pages on the shared pieces: SolvaDrag at 1600 and 1024 (rail default and stored state, every column shows, no sideways scroll, Run all, zero, reset, mode switch, what-if); Time and cost at 1600 and 1024 (no sideways scroll, comparison behind its tab, one step, Candidates right tabs); Simulate at 1600 and 1024 (rails, histogram rows, activity box, light bar, speed); How it works at 1600 and 1024 (every step, no sideways scroll, stepping controls); the Gantt bars at 1600 and 1024 (one 28 px foot, materials said once, library select in playback, flat settings tabs, layout reachable).
  source, the profile chip, the parity card; "+ My projects" keeps the source in the saved version.
- `npm run test:deploy` — the deploy kit (`deploy/`, `.github/workflows/deploy.yml`, `.dockerignore`): scripts parse, no secrets committed, compose / Caddy basic auth /
  workflow checked, `deploy/serve.mjs` in-process, and with a working Docker daemon the image is built and the container answers `/`, `/api/model-setup`, shows the commit stamp,
  keeps the keys volume across restarts and holds no `*.local.json` / client data (SKIPs that layer without Docker; `DEPLOY_TEST_DOCKER=0` skips it on purpose). Must stay green.
- `deploy/local.sh` (Windows `start-preview.bat`) — the built app on http://localhost:33033: Docker (same image and compose as the VPS) or `vite preview` without it.
- `npm run test:generative` — generative what-ifs (GEN-010..013, PlanLab / ALICE parity): `agent/generative.js` `applyIntent` per kind
  (add / scale a vessel or crew, resequence, swap, parallelise, change method, weather downtime) on the construction demo and a synthetic
  offshore T&I project with SIMOPS exclusion, hard logic always wins (no cycle, CPM solves), clarify cases, EN + ID parser
  (`resolveGenerativeIntent`; the 37 core cases untouched), scenario + comparison table from chat (fake app and headless harness), the model
  path (`generativeFromModel` validated by `applyIntent`), `workspace/logic/generate.js` `generateStrategies` (Pareto front finish vs cost,
  deterministic for a seed, budget, exclusion and time windows respected, off the page from 2,000 activities). Must stay green.
- Spider parity run suites (waves 1-3 and round 2; all in `npm test` through `ci-suites.mjs` FAST and in `test.yml`; `npm run <name>`, or `node scripts/<file>.mjs` from `app/`):
  CPM and options `test:sch002` (F19 direction, target, ASAP / ALAP), `test:sch003` (NLT, negative float), `test:sch005-013-007` (without floats, delay reason, report), `test:adjust-mostlikely`;
  levelling `test:spider-varload`, `test:hammock-min`, `test:teams-level`, `test:spider-interrupt`, `test:satellite`, `test:rcs-relprio`; cost and finance `test:npv-irr`, `test:funding-cashflow`, `test:cost-tables`, `test:res-periods`, `test:finmile`; editions and tables `test:edition-gating` (`-ui` runs against a dev server), `test:ref005`, `test:table-objects`;
  tables, portfolio, UI `test:compare-objects`, `test:portfolio-shared`, `test:portfolio-activity`, `test:table-generic`, `test:parity-structs`, `test:parity-structs-props`, `test:lob-balance`, `test:gantt-lowerpanes`, `test:window-commands`;
  scripts, reports, risk, export `test:script-cmds`, `test:rpt-parity`, `test:risk-parity`, `test:p2-scenarios`, `test:export-raster`; Spider app `test:spider-noleak` (no growth across edits), `test:spider-progress`; wave 4 `test:cpm-incr-prop` (incremental CPM), `test:dgrid` + `test:dgrid-ui` (day-grid backward / ALAP), `test:cmd-rega` + `test:cmd-regb` (command registry A-M / N-Z), `test:audit1-gaps`, `test:audit2-rows` (gap-audit evidence), `test:parity-robust` (fuzz of the importers and engines), `test:jsx-literals` + `test:i18n-parity-rows` (i18n guards), `test:edition-gating-ui`;
  probe packs (synthetic or `AIRL_SPIDER_DIR`, skip without) `test:probe-realexp`, `-cpmA`, `-cpmB`, `-rscB`, `-mode`, `-matcost`, `-v26`.
- Wall-clock and environment gates, CI only (`NOT_IN_CI` / own jobs, not in `npm test`): `test:nfr-gates` (golden hashes, TZ and locale, budgets, 5,000-activity Spider echo; `NFR_SLACK=3` on shared runners, `NFR_BUDGETS=off` to skip timing),
  `test:nfr-capacity` (100,000 activities, 10,000 resources, 1,000 user fields, 100 structures), `test:determinism-x` (6-cell OS x Node matrix in the `determinism` job), `test:nfr-journal`, `test:cpm-incremental`, `test:perf-subrows`, `node scripts/probe-parity.mjs`.
  `test:spider-app` can crash with 0xC0000005 on Node 24 / Windows under heavy parallel load (worker create / terminate churn); the stand-in pool `spider-drag-lib.mjs` leases threads, re-run if it still dies, and its 200 ms gap check is load-sensitive.
- `npm run test:whatsnew` — the What's new tour registry (`workspace/logic/whatsNew.js`: releases, entries, steps, Coming soon; every build-status board has an entry, no dead window / tab / testid, filter + search, seen marks with blocked storage, en/id keys, and the `scripts/whatsnew-add.mjs` helper on a temp copy). Must stay green. `node scripts/test-whatsnew-ui.mjs` (dev server, `UI_URL`; `VERIFY=1` plays every entry and lists steps that find no control) walks the tour on the 1km road #5 demo.
- `npm run test:gridcraft` — GridCraft mount (docs/roadmap/gridcraft-link.md): the palette finds F115 and F127 by "gridcraft"; `scripts/build-gridcraft.mjs` pin parsing and stamp check (output commit == the Milestone `crafts/NOTICE.md` pin, real-output check skips without the output or Milestone); `deploy/serve.mjs` `GRIDCRAFT_CSP` only on `/gridcraft/`; the F182 bridge (`logic/gridcraftBridge.js`: origin AND source trusted, message parsing, workbook-only saves within the upload limit) and the reviewed save (cell diff, one pending change, accept / reject / undo). Browser half: `scripts/test-gridcraft-ui.mjs`. Must stay green.
- `npm run test:cadcraft-pin` — IFC / BIM 3D step 1 (docs/roadmap/ifc-bim-3d.md): `app/scripts/cadcraft.pin.json` (BimCraft repo, tag, full sha, no patches) and `scripts/build-cadcraft.mjs` output check: `ifc/api.js`, stamp commit == pin, LICENSE and NOTICE present, only engine / manifold-3d / licence files allowed, no copyleft (MPL, GPL) text, `app/.cadcraft/` and `app/public/cadcraft/` gitignored and untracked. Real output checks skip without the output (`npm run build:cadcraft`). Must stay green.
- `npm run test:bim-engine` — IFC / BIM 3D step 2: `src/bim/engine.js` (the only file that imports `/cadcraft/`) on synthetic one-storey frames built in the test, in IFC2X3, IFC4 and IFC4X3: spatial tree project > site > building > storey > wall with GlobalIds, attributes, property set and quantity set values, one mesh whose world box is 4 x 3 x 0.2 m (Y up), manifold-3d on; unsupported schemas refused with readIfc's message before the engine; a missing engine throws code `engine`. Skips without `app/public/cadcraft`. Also: the meshes own their buffers and clone plainly (the worker transfers them); production runs the engine in `src/bim/ifc.worker.js` under `IFC_WORKER_CSP` (deploy/serve.mjs) while the app page keeps no `wasm-unsafe-eval`; `F187Window.jsx` reaches it only through `ifcClient.js`; `deploy.sh` copies the stamped engine (`cadcraft_output`). Must stay green.
- `npm run test:bim-ribbon` — IFC / BIM 3D step 3: `src/workspace/logic/bimRibbon.js`, the BIM workspace (F187) ribbon list: ten reference tabs in order, 96 commands, every icon in `p6Icons.js`, every command and dock names a row of `docs/requirements/ifc-bim-3d.coverage.md`, stages built or B1..B5, built = View > Workspace only, `cleanLayout` refuses unknown names; the canvas `docs/design/ifc3d-canvas/ribbon.mjs` re-exports it. Must stay green.
- `npm run test:bim-scene` — IFC / BIM 3D step 3a: `src/bim/scene3d.js`, the three.js scene of an opened model without a GPU: one mesh per part keyed by element, bounds through the part matrix, IFC colour alpha kept, Fit and the seven predefined views frame the whole model, render modes (shaded, wireframe, edges), opacity 10 to 100 % times the IFC alpha, selection highlight and restore, ray pick, dispose; step 6 setStates (4D colours under the selection, transparent / hidden not started, own or chosen done colour, user-hidden stays hidden, 4D off restores, opacity after 4D); window select inside / touching, hidden skipped, Selection Modes new / add / intersect / subtract, Isolate With Dim. Must stay green.
- `npm run test:bim-explorer` — IFC / BIM 3D step 4: `src/bim/explorer.js`, the Building Explorer trees: four tabs in the reference order, Elements (category > family (count) > element, readable labels without name or family), Spatial Structure (project down, elements outside the structure listed), Systems (or empty with the reason), Workset Structure (IFC has none), rows with expand / filter, three-state dot, 100 000 elements build and flatten under 1.5 s; `scene3d.js` setHidden. Must stay green.
- `npm run test:bim-panes` — IFC / BIM 3D step 4: `src/bim/panes.js` (settings cleaned field by field, quantities from file units to metric or imperial with decimals, a non-SI unit shown as stored, Project Information statistics) and the `scene3d.js` helpers for the explorer menu and Lock (bounds of some elements, picks skip hidden and locked elements, Fit frames the visible elements); step 5 links (`src/bim/links.js`, `src/bim/counts.js`): F12 group binds read through unchanged, GlobalId links, move / unlink, stale elements and deleted activities listed, link by rule with a preview (class word, level with L1 short form, family, name; ambiguous elements left unlinked), the Gantt Elements field and the F24 filter Elements = 0; step 6 (src/bim/fourd.js): element states equal the IFC tab fourD on five days, legend counts, Schedule Viewer week / month / duration-weighted %, 4D colour settings. Must stay green.
- `scripts/test-f187-ui.mjs` (`test:f187-ui`, browser, `UI_URL`) — F187 in the ws harness, light and dark at 1024 px: ten tabs switch, a not-built command is aria-disabled with its stage, File menu and Exchange page, Windows hides a dock, Reset Layout, layout export / import through the real file chooser and download, keyboard, no overflow or console errors; step 3a: File > New from IFC refuses an unsupported schema by name, draws the synthetic frame (`scripts/lib/ifc-frame.mjs`) with WebGL (SwiftShader in headless), credit line, Predefined Views, orbit drag, Fit, click pick, render mode, opacity, Pan mode, Home key; step 4 on the two-wall frame: Elements tab counts, expand all, row click shows property and quantity sets, dots hidden / partly visible, Show / Isolate on the selection, filter, Spatial Structure, Systems, Workset empty reason, tree keyboard, a 3D pick opens the tree to the element; step 4 rest: title, Project Information tabs, Rename Project, Find Elements, explorer right-click and Shift+F10 menu, Lock, hover tooltip, Settings (background, units); step 5: Schedule Editor dock, Link Selection, both-way highlight, task keyboard, Unlink, Link by Rule preview and cancel, Find In; step 6: Schedule Animation legend, step size, step forward by one day, scrub to the finish (all done in 3D), ArrowLeft, Space play / pause, Display Selection, View > Schedule overlay, Schedule Settings, Reset clears 4D; 3D tools: Ortho / Perspective, window select left to right (locked skipped) and right to left, Subtract, Set Rotate Type, the view right-click menu (Select Visible, Isolate With Dim, Undo Visibility, Entire Category, Previous Selection, Hide Selected, Show All) and Shift+F10 with focus back to the view (skips 3D without `app/public/cadcraft`).
- `npm run test:signin-ticket` — GridCraft steps 6 + 7 (docs/plans/gridcraft-shared-signin.md): `server/signin-ticket.mjs` on real accounts and project access: off without secret / audience, a ticket only for a signed-in member who may open the project (demo, own, granted; others 404), 60 s expiry, single use (the jti row), audience, tamper (project, user, organisation, expiry, signature, secret, version, junk), access re-checked at redeem (a refused ticket stays burnt), workbook name / hash / size bound and validated, routes and the cookie. The client half (`logic/milestoneHandoff.js`: availability probe, ready-message trust, the flow) is in `test:gridcraft`. Must stay green.
- Record a finished item in the What's new tour: `node scripts/whatsnew-add.mjs --release <id> --id L-14 --status new --title "..." --summary "..." --step "F19|f19-cpm-dir|Point at this.|{\"page\":\"cpm\"}" [--gap "..."]` (`--release-new "id|yyyy-mm-dd|Title"` starts a release, `--dry` prints only), then `node scripts/test-whatsnew.mjs`.
- Every other suite must stay green too: `test:timeline`, `test:xer`,
  `test:spider`, `test:xlsx`, `test:progress`, `test:projects`, `test:arcl`,
  `test:shell` (predecessor parser, P6 dates, KPI next step), the API server suites `test:server`, `test:server-db`,
  `test:server-auth`, `-ai`, `-tenants`, `-backup`, `-account`, `-usage`, `-audit`, `test:roles`, `test:plan-api`,
  `test:remote-store` (SQLite; the same on PostgreSQL with `DATABASE_URL=postgres://... npm run test:server-pg`).
  `test:xer`, `test:xlsx` and `scripts/test-io-ui.mjs` read real P6/Excel
  files from `AIRL_P6_DIR` (default: the owner's OneDrive P6 folder) and SKIP
  what is missing; fixtures are never copied into the repo. Client file
  names live in the gitignored `app/scripts/fixtures.local.json` (keys such
  as `xer-client-a`, read by `scripts/fixtures.mjs`), never in tracked files.
- CI: `.github/workflows/test.yml` runs every suite + build with
  `AIRL_P6_DIR` pointing nowhere, so fixture checks skip there. `npm run test:ci-suites` fails when a
  `test:*` script is neither a CI step nor on `NOT_IN_CI` (with its reason) in `scripts/ci-suites.mjs`:
  a new suite goes into test.yml in the same commit.
- `node scripts/test-aicap-ui.mjs` — AI Capabilities on the Models page: nav, Agents (Skedy, detected CLIs), Local hosts (metadata refused), a private base URL refused on a card, the fallback order, Settings > AI Capabilities; restores the setup. Dev server; `SHOTS=<dir>` saves screenshots.
- `node scripts/test-models-ui.mjs` — header model readout (one green dot per connected provider), Models tab health strip, model names,
  Test chat (needs a connected provider, skips without one).
- UI smoke (dev server on :33033): `node scripts/test-projects-ui.mjs`,
  `node scripts/test-io-ui.mjs`, `node scripts/test-shell-ui.mjs` (landing,
  switcher, Lab menu, KPI next step + Undo). Set `UI_URL` for another port.
- `node scripts/build-singlefile.mjs out.html` — self-contained single-file
  build (after `npm run build`); embeds j12051_2.sm + best-order-227.json and
  stores the app + locale chunks as gzip/base64 inflated by a tiny loader
  (`DecompressionStream`). `npm run test:singlefile-size` holds the size
  budget (3.7 MB; ceiling 4 MiB, docs/RELEASE.md). Regenerate the committed
  root `airl-engine-singlefile.html` at every release.
- `npm run test:bridge` — the `solv.*` bridge (`server/bridge/`, roadmap docs/roadmap/solv-bridge.md): validator, manifest drift
  against `bridge.manifest.json`, audit lines, inbox names, remote callers, XER / MSPDI / xlsx round trips, j30 optimum 43 through
  `solv.schedule.optimize`, change-set preview, the scenario study and Excel scenario book (synthetic offshore campaign read back sheet by
  sheet), MCP protocol versions, stdio, the browser console (`solv console`: token, Host, Origin, loopback), Streamable HTTP (401 / 403 / 405 / 413 / 429, quota, tenants), CLI = MCP = core on the golden
  calls, `bridge.contract.json`. With `YRA_MCP_CMD` set it replays against yraverageMilestone (schema hashes, `yra.chart.create` /
  `yra.chart.render`); without it prints "skipped (YRA_MCP_CMD unset)".
