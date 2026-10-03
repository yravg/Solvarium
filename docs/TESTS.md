# Test map

Every test is a plain Node script in `app/scripts/`. There is no test framework. Run them from the `app/` folder. Each script prints one line per check and exits with a non-zero code when a check fails.

There are three kinds:

1. **CI suites**: npm scripts that `.github/workflows/test.yml` runs on every push to `main`, on every pull request and on every `v*` tag.
2. **Other unit suites**: npm scripts for the analysis screens and newer features. They run headless like the CI suites, but CI does not run them (apart from `test:analysis`, which the browser job runs). Run the ones that cover your change before you commit.
3. **Playwright UI scripts** and **client-fixture checks**: these need a running app or files that exist only on the owner's laptop. CI does not run them.

## 1. CI suites

The Node job runs these thirty-seven npm scripts in this order, then `npm run build`, then `test:singlefile-size` on that build (the thirty-eighth, below the table), then checks that `dist/data` does not exist. A second job (`e2e`) builds the app, serves it on :33033 and runs `test:analysis` (all `scripts/test-analysis-*.mjs`, including the browser part) and the Playwright UI and flow scripts of section 3 in Chromium.

| npm script | Script | What it covers |
|---|---|---|
| `test:engine` | `test-engine.mjs` | The in-app engine self-tests, the PSPLIB j30 optimum of 43 days, and the stored order that replays j12051_2 at exactly 227 days. |
| `test:agent` | `test-agent.mjs` | The scheduling agent on the construction dataset: intent parsing, `#` mentions, proposal edits, Accept with replanning, the schedule-health checks, the analysis presets (including Identify risks: determinism without a model, refusal of bad model figures, nothing written without Accept) and the model-setup server. |
| `test:timeline` | `test-timeline.mjs` | The vertical timeline layout. Pure layout math, no DOM. |
| `test:xer` | `test-xer.mjs` | P6 XER import, export and round trips, including calendars, constraints and actuals; the MS Project XML writer (`writeMSPXML`) round trip. Client files are optional (section 4). |
| `test:spider` | `test-spider.mjs` | Spider Project JSON and tab-text round trips on the demos in `app/public/uploads/spider-demo/`. |
| `test:xlsx` | `test-xlsx.mjs` | Excel vessel-Gantt import and export. Client workbooks are optional (section 4). |
| `test:progress` | `test-progress.mjs` | P6 rules in the engine: calendar exceptions, date constraints, data date and actuals, LOE spans, and unchanged results for projects without them. |
| `test:projects` | `test-projects.mjs` | The Projects store in `app/src/projects/store.js`: catalog clones, versions, guards, records and payload round trips. |
| `test:arcl` | `test-arcl.mjs` | The ARCL solver: its self-tests, its contract with the app shell, and the MTS priority rule. |
| `test:agent-sessions` | `test-agent-sessions.mjs` | Saved agent chat sessions: create, bucket by date, age labels and provider names; task presets; the knowledge network and the lessons that surface on a scope (`scopeLessons`). |
| `test:shell` | `test-shell.mjs` | App shell helpers: predecessor text, the P6 date format and the next-step picker. |
| `test:cpm-minutes` | `test-cpm-minutes.mjs` | The minute-resolution CPM: calendars, holidays, scheduling options, P6 parity and repeat-run timing. |
| `test:cpm-float-calendars` | `test-cpm-float-calendars.mjs` | Total float, free float and the critical flag in working days of the activity's own calendar on Mon-Fri, mixed 7-day / Mon-Fri and holiday networks (FS / SS / FF / SF, lags over a weekend, Riverside = 15 critical), the Monte Carlo kernel agreeing with `solveCPM`, and golden hashes proving that continuous-calendar results (j30, j120, drag figures, random 7-day networks) and every date of a Mon-Fri network are unchanged. |
| `test:spider-minute-cpm` | `test-spider-minute-cpm.mjs` | Spider Project's CPM on the minute CPM (profile `spider`): synthetic Spider JSON with hand-computed moments (lunch shifts, effective calendar = activity AND resource calendars, link-calendar lags, hammock, StartDir / FinDir, SF free float, exceptions with repeat, milestones that stay at the constraining instant), what the import keeps in `meta.spiderCal`, StartDir / FinDir as engine date constraints, and an optional gate against the owner's real Spider exports (`AIRL_SPIDER_DIR`, section 4; skips without them). |
| `test:spider-golden` | `test-spider-golden.mjs` | The Spider golden gate. Synthetic Spider networks with hand-computed activity DRAG in hours (removal drag on FS / SS / FF logic, negative drag, drag calendar activity / project / 24 h and days, volume lags that scale with their reference, duration adjustment, hammocks and milestones), project duration (working time with an activity executing), finish float and cost roll-up run everywhere. With `AIRL_SPIDER_DIR` it scores every owner export (ES, EF, LS, LF, TF, FF, critical, finish float and drag per activity; duration, finish and cost per project), prints a match table and FAILS below 100 % on a CPM export; without it that part SKIPS (CI). |
| `test:spider-floats` | `test-spider-floats.mjs` | The complete Spider float set on the minute CPM, hand-computed on synthetic Spider JSON: total / finish / free (per link type, SF on the successor's early finish) / super / flex reserves in hours AND days (total and finish float in the effective mean day, everything else in the plain one), SS + FF stretch and the accumulating super reserve, milestones, hammock, negative families under a FinDir ceiling, criticality (float <= 0.01 h, type P), calendar-day counts, project / WBS duration as the union of working time; the plumbing (reduced Spider source on the project, cloned by every version, dropped by the scenario store, `spiderAnalysis(project)`, stale detection); and an optional gate against the owner's real Spider exports (`AIRL_SPIDER_DIR`, section 4): every exported float field of 6 CPM and 6 resource-constrained exports, 100 % at 0.05 h; skips without them. |
| `test:spider-rsc` | `test-spider-rsc.mjs` | Spider Project's resource-constrained scheduling (RSC Advance) on the minute CPM (`analysis/parity/spiderRsc.js`): synthetic Spider JSON with hand-computed levelling (capacity and the jump to the blocker's finish, a start that rolls to the next shift and a finish that stays at shift end, the priority key field / Prior / duration / float, a resource calendar in the effective calendar, `Number x Load / 100`, crews, skill pools, unlimited resources, a hammock that never drives, StartDir, milestones, resource dependencies already in the file, generated dependencies with blocker and delay reason, determinism, RSC drag that exceeds the duration, the best-of-dispatch-variants option) and an optional gate against the owner's real Spider RSC exports (`AIRL_SPIDER_DIR`, keys `spider-rsc-a` to `spider-rsc-q`, section 4; skips without them): start / finish match before and after, generated dependencies, delay reasons, skill pools, Optimization Plus and drag. |
| `test:spider-app` | `test-spider-app.mjs` | The Spider minute engine inside the app, pure logic. The source kept on a project levels and drags like the full file; `io/spiderEdit.js` carries duration, lag, link add / remove / type, activity add / remove, capacity, demand, calendar (a file calendar or the built-in 5-day / 24/7), name and SNET / FNLT into the Spider source and reports the rest (other constraint types, an unknown calendar, a crew demand) as stale; the RSC run (levelled dates, delay reason, blocker, generated dependency, resource-constrained float, RSC drag, best of variants, day-grid adapter with peak-at-the-same-moment usage); the parity card model (CPM mode and levelled-export mode, tolerance 0.5 h, edited / stale are not failures); the Gantt columns (hours, days, signs, sort); the per-version profile record. The optional gate on the owner's exports (`AIRL_SPIDER_DIR`) scores the parity card (100 %), edits through the source against edits of the full file, and the levelled-export parity (17 / 17); skips without them. |
| `test:parity` | `test-analysis-parity.mjs` | The analysis CPM against P6 (F01, F02), the XML importers, and the parity gate. With `AIRL_P6_DIR` it also scores every `.xer` there (CI: synthetic stand-ins). |
| `test:xml` | `test-analysis-parity.mjs xml` | The P6 XML and MS Project XML section of the parity suite only, including the `writeP6XML` round trip through `p6xmlToTables`. |
| `test:cleanse` | `test-analysis-quality.mjs cleanse` | The cleanse section of the quality suite (F19): proposals, accept / reject, DCMA before and after. |
| `test:cleanse-rules` | `test-cleanse.mjs` | The cleanse rule set (US-CL01 / US-DG01): contract milestones, candidate lists, the 5 wd lag limit, LOE tags, split edits, redundant and reverse links, identity and ISO change log, revision label, batched gains. |
| `test:analysis-timecost` | `test-analysis-timecost.mjs` | Time-Cost: project setup money, the crash engine, the setup refusal and the step-0 check against the file's P6 driving flags, screens, acceleration and the accelerated XER. |
| `test:analysis-weather` | `test-analysis-weather.mjs` | Risk · Weather windows: empty state, hindcast summary with gap warnings, limits editor, allowance and delay table. |
| `test:server` | `test-server.mjs` | The API server modules on throwaway `node:sqlite` databases: migrations, plans, plan limits and the append-only plan audit. |
| `test:server-auth` | `test-server-auth.mjs` | API accounts over real HTTP on a random port: `/health`, register, sign-in, sign-out, organisations, invites and roles. |
| `test:server-ai` | `test-server-ai.mjs` | The `/api/ai` proxy: encrypted key storage, last-4 display, calls through the server with a fake provider, and the per-organisation request limit. |
| `test:server-tenants` | `test-server-tenants.mjs` | Tenant isolation: a member of one organisation can neither read, find nor change another's records, on every organisation-scoped route. |
| `test:server-backup` | `test-server-backup.mjs` | Daily database snapshots, 30-day retention, the weekly restore test and the operations-page status. |
| `test:server-account` | `test-server-account.mjs` | Account data export and admin deletion over real HTTP. |
| `test:server-usage` | `test-server-usage.mjs` | The usage recorder and the operations page, with a settable clock. |
| `test:server-audit` | `test-server-audit.mjs` | The append-only `audit_log` (POST / GET `/api/orgs/:org/audit`, UPDATE and DELETE refused even from SQL), the signed-in user taken from the session, and local rows migrated up once. |
| `test:roles` | `test-roles.mjs` | Project roles: the app's rules and the API refusing the same actions. |
| `test:plan-api` | `test-plan-api.mjs` | The Projects store against the plan API: slot counter, refusals (HTTP 402 with an `entitlement_*` code), weekly archive allowance, read-only state, the plan audit, and the records write gate (a write that skips the plan route is refused). |
| `test:plan-ui` | `test-plan-ui.mjs` | The Plan & limits screen rendered to static HTML with mock data. |
| `test:upload-local` | `test-upload-local.mjs` | Copying what this browser saved into an organisation through the records API. |
| `test:offline-zip` | `test-offline-zip.mjs` | The offline `index.html` of the ZIP export for a served build, the single-file build and the dev server. |
| `test:onboarding` | `test-onboarding.mjs` | The onboarding checklist: steps per user, ticked by app events, skip and restart. |
| `test:synth-fixtures` | `test-synth-fixtures.mjs` | The synthetic client fixtures: they import, solve and round-trip, the same seed gives the same bytes, and no client name appears in them. |
| `test:remote-store` | `test-remote-store.mjs` | Organisation storage for projects, versions, scenarios, sessions and lessons over real HTTP: a second browser of the same user sees them, another organisation sees nothing. |

`test:singlefile-size` (`test-singlefile-size.mjs`) runs after `npm run build` with `SINGLE_DIST=dist`, so it reuses that build. Without `SINGLE_DIST` it builds into a temp folder first (about 10 seconds). It bundles the single-file page with `build-singlefile.mjs` and checks: the file is at most `BUDGET_BYTES` (1,800,000 bytes, set in the script; the 2 MiB release ceiling is also asserted); the gzip payload inflates to exactly the bytes in `dist/assets` (the entry script and all ten locale chunks, so the page runs the same code as the web build); and the page has exactly the two inline classic scripts that Export ZIP rebuilds the page from. It prints the size, the headroom and where the bytes go. To measure by hand: `npm run build && node scripts/build-singlefile.mjs /tmp/single.html && wc -c /tmp/single.html`.

Run the Node job's suites in one line:

```bash
for s in engine agent timeline xer spider xlsx progress projects arcl agent-sessions shell cpm-minutes cpm-float-calendars spider-minute-cpm spider-golden spider-floats parity xml cleanse cleanse-rules analysis-timecost analysis-weather server server-auth server-ai server-tenants server-backup server-account server-usage server-audit roles plan-api plan-ui upload-local offline-zip onboarding synth-fixtures remote-store spider-rsc spider-app;  do npm run test:$s || break; done
```

## 2. Other unit suites

| npm script | What it covers |
|---|---|
| `test:analysis` | Runs every `scripts/test-analysis-*.mjs` in turn (23 scripts): quality, forensics, risk, Monte Carlo, time-cost, reports, narrative, weather, i18n and the browser part (`test-analysis-ui.mjs`, which needs a served build and Chromium). CI runs it in the browser job. |
| `test:guards`, `test:metrics`, `test:scorecard` | One section each of `test-analysis-quality.mjs`. |
| `test:schedule-builder` | The AI schedule builder chat, with a scripted mock model. |
| `test:project-setup` | The project setup screen: schema, validation and completeness. |
| `test:gantt-parity`, `test:gantt-layers` | Gantt Spider parity: settings clamping, layouts (owner/scope, JSON export/import, shared layouts), progress fill, link routing, time scale, float/ALAP/FLEX/compared layers, colour rules, filters, resource roll-up, panels, SVG/CSV export. |
| `test:e2e-gantt` | The Gantt settings panel in Chromium against a served build (`UI_URL`, default `http://localhost:33033`). |
| `test:crash`, `test:network`, `test:timelapse` | Time-cost: the crash engine, the logic network and time-lapse playback. |
| `test:contract`, `test:history`, `test:halfstep`, `test:tia`, `test:revision-diff` | Forensics: the EoT register, milestone history, half-step, time impact analysis and the change list. |
| `test:uncertainty`, `test:risk-correlation`, `test:risks`, `test:costrisk`, `test:scenarios` | Risk: ranges, correlation, the risk screens (register generators, accept / reject), cost-risk and LD-rate references, saved scenarios. |
| `test:montecarlo` | Monte Carlo (US-MC01): zero-variance equality, seed repeatability, the typed-array CPM kernel against `solveCPM` and the hour kernel against the hour CPM, block seeding, the worker pool (results identical for any worker count), streaming results, the iteration defaults and clamps, a **10,000-iteration x 5,000-activity timing run (must finish under 60 s)** and a 100,000-iteration memory run (peak resident under 1,500 MB). `MC_BIG=1` adds 100,000 x 5,000 (about a minute, peak under 2,500 MB); `MC_WORKERS=n` sets the pool size (default min(cores, 8)). Part of `test:analysis`. |
| `test:mc-benchmark` | The Monte Carlo benchmark (F45, `test-analysis-benchmark.mjs`): reference import, P50 / P80 / P90, criticality and tornado deltas against a tolerance, blocking on a different model, and the cost per iteration on a 5,000-activity network (`BENCH_ITER=n`, default 300). The references are synthetic. Part of `test:analysis`. |
| `test:submittal`, `test:portfolio`, `test:demo-data`, `test:reports` | The submittal gate, the portfolio, the demo analysis inputs and the report pack. |
| `test:server-tenants`, `test:server-backup` | The API: one organisation can never read or change another's records; daily database backups, retention and the restore test. |
| `test:billing`, `test:help` | Plans, billing and legal pages; the help centre and release notes. |
| `test:locale-parity` | The UI language never changes engine results or exports, in all twelve languages. |
| `test:reports-offline` | Builds the single-file HTML and generates every report in a headless browser with the network cut off. It needs a Chromium (see "Where Chromium comes from") and skips without one. |
| `test:xlsx-templates` | The Excel import-template registry (`io/xlsxTemplates.js`, P6 activity-table layouts) and the blank import templates of `io/importTemplates.js`. The real client template fixture skips when absent. |

## 3. Playwright UI scripts

These scripts drive the app in headless Chromium. Start the dev server first (`npm run dev`, port 33033), or point them at another address with `UI_URL=...`. CI runs them in the `e2e` job against a served build.

| Script | What it covers |
|---|---|
| `node scripts/test-projects-ui.mjs` | The Projects tab: shelves, the navigator, versions and delete. |
| `node scripts/test-io-ui.mjs` | The universal import, the export menu and the parity card. Uses client files when present. |
| `node scripts/test-spider-ui.mjs` (`npm run test:spider-ui`) | The Spider engine in the app on a synthetic Spider JSON: the calculation profile (header chip, Search settings, version properties, KPI stamp, saved with the version, survives a reload), the Gantt Spider columns (float, free float, super reserve, drag, criticality, effective calendar; hours and days; chooser; header sort; minute dates), Spider RSC from the Level menu (priority field, direction, best of variants, delay reasons, generated dependencies, RSC drag, Undo, AIRL unchanged), the Spider parity card (passed, a named miss, a levelled export), Dashboard and Data, edits through the Data tab and the agent that keep the source live, the stale notice and its two fixes, and the P6 profile switch. |
| `node scripts/test-shell-ui.mjs` | The app shell: landing page, switcher, Lab menu, KPI strip, next step with undo, and the predecessor check. |
| `npm run test:analysis-ui` | The analysis tabs (Assurance, Forensics, Risk, Time-Cost, Reports). Pass section names to run only some of them. |
| `node scripts/test-e2e-import.mjs`, `test-e2e-agent.mjs`, `test-e2e-versions.mjs`, `test-e2e-export.mjs` (`npm run test:e2e`) | The four end-to-end flows: import, agent accept, version saving, export. |
| `npm run test:store-local-ui` | The local store UI on the single-file build (`SINGLE_FILE=<path>`). |

### Where Chromium comes from

- The Playwright scripts (`test-*-ui.mjs`, `test-e2e-*.mjs`, `test:analysis-ui`) call `chromium.launch()`, so they use the browser Playwright downloaded for its own version: `npx playwright install chromium` (CI does this with `--with-deps`).
- The server PDF renderer (`server/pdf.mjs`), `test:reports` (headless print and server PDF) and `test:reports-offline` use `launchChromium()`, which tries in order: the path in `SCHEDMATE_CHROMIUM`; Playwright's own download; a `chromium` or `chromium-NNN/chrome-linux/chrome` under `PLAYWRIGHT_BROWSERS_PATH`; the same under `/opt/pw-browsers`. It adds `--no-sandbox` when running as root. Only paths that exist are tried.
- With no Chromium the PDF route answers HTTP 501 `{ code: 'pdf-unavailable' }` (the app falls back to the browser's print-to-PDF) and the Chromium parts of `test:reports` and `test:reports-offline` print a skip line and pass.

## 4. Client-fixture checks (`AIRL_P6_DIR`)

Real P6 and Excel client files never enter the repository. `app/scripts/fixtures.mjs` reads them from the folder in `AIRL_P6_DIR`. The file names come from `app/scripts/fixtures.local.json`, which is gitignored.

- Checks that use them: `test:xer`, `test:xlsx`, `test:parity` and `test-io-ui.mjs`.
- Spider Project exports (the full `ProjTabJSONExport` files with the calendars, days and assigns tables) are read the same way from `AIRL_SPIDER_DIR`; `fixtures.local.json` (or the JSON file named by `AIRL_SPIDER_MAP`) maps the keys `spider-client-a` to `spider-client-f` to file names. `test:spider-minute-cpm` then scores ES / EF / LS / LF / TF / FF / critical against what Spider exported (tolerance 0.5 h); `test:spider-floats` scores the whole float set (keys `SPIDER_FLOAT_KEYS` in `fixtures.mjs`: the `-cpd` CPM exports with the drag / super / flex options, and the resource-constrained `-rsc` / `-dep` / `-opt` exports evaluated on their own levelled dates) at 0.05 h; `test:spider-golden` reads the same keys and, for drag, an optional `spider-client-a-cpd` ... twin per key (the withCPD export, which carries `f_DRAGH`); it also scores finish float, drag (0.05 h), project duration (0.01 h), finish and cost. With the variable unset all print one SKIP line, which is what CI does.
- When a file is missing, the check prints `SKIP` and the suite still passes.
- CI generates synthetic stand-ins with `node scripts/synth-fixtures.mjs /tmp/synth-fixtures` and sets `AIRL_P6_DIR=/tmp/synth-fixtures` (decision D6). The folder carries `fixtures.map.json`, so `test:xer` and `test:xlsx` import, solve and round-trip those files instead of skipping. Checks tied to real client values (data-date gains, vessel counters) run only on the owner's laptop.
