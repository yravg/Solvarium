# Test map

Every test is a plain Node script in `app/scripts/`. There is no test framework. Run them from the `app/` folder. Each script prints one line per check and exits with a non-zero code when a check fails.

There are three kinds:

1. **CI suites**: npm scripts that `.github/workflows/test.yml` runs on every push to `main`, on every pull request and on every `v*` tag.
2. **Other unit suites**: npm scripts for the analysis screens and newer features. They run headless like the CI suites, but CI does not run them yet. Run the ones that cover your change before you commit.
3. **Playwright UI scripts** and **client-fixture checks**: these need a running app or files that exist only on the owner's laptop. CI does not run them.

## 1. CI suites

CI runs these fifteen npm scripts in this order, then `npm run build`, then checks that `dist/data` does not exist.

| npm script | Script | What it covers |
|---|---|---|
| `test:engine` | `test-engine.mjs` | The in-app engine self-tests, the PSPLIB j30 optimum of 43 days, and the stored order that replays j12051_2 at exactly 227 days. |
| `test:agent` | `test-agent.mjs` | The scheduling agent on the construction dataset: intent parsing, `#` mentions, proposal edits, Accept with replanning, and the schedule-health checks. |
| `test:timeline` | `test-timeline.mjs` | The vertical timeline layout. Pure layout math, no DOM. |
| `test:xer` | `test-xer.mjs` | P6 XER import, export and round trips, including calendars, constraints and actuals. Client files are optional (section 4). |
| `test:spider` | `test-spider.mjs` | Spider Project JSON and tab-text round trips on the demos in `app/public/uploads/spider-demo/`. |
| `test:xlsx` | `test-xlsx.mjs` | Excel vessel-Gantt import and export. Client workbooks are optional (section 4). |
| `test:progress` | `test-progress.mjs` | P6 rules in the engine: calendar exceptions, date constraints, data date and actuals, LOE spans, and unchanged results for projects without them. |
| `test:projects` | `test-projects.mjs` | The Projects store in `app/src/projects/store.js`: catalog clones, versions, guards, records and payload round trips. |
| `test:arcl` | `test-arcl.mjs` | The ARCL solver: its self-tests, its contract with the app shell, and the MTS priority rule. |
| `test:agent-sessions` | `test-agent-sessions.mjs` | Saved agent chat sessions: create, bucket by date, age labels and provider names. |
| `test:shell` | `test-shell.mjs` | App shell helpers: predecessor text, the P6 date format and the next-step picker. |
| `test:cpm-minutes` | `test-cpm-minutes.mjs` | The minute-resolution CPM: calendars, holidays, scheduling options, P6 parity and repeat-run timing. |
| `test:server` | `test-server.mjs` | The API server modules on throwaway `node:sqlite` databases: migrations, plans, plan limits and the append-only plan audit. |
| `test:server-auth` | `test-server-auth.mjs` | API accounts over real HTTP on a random port: `/health`, register, sign-in, sign-out, organisations, invites and roles. |
| `test:server-ai` | `test-server-ai.mjs` | The `/api/ai` proxy: encrypted key storage, last-4 display, calls through the server with a fake provider, and the per-organisation request limit. |

Run all fifteen in one line:

```bash
for s in engine agent timeline xer spider xlsx progress projects arcl agent-sessions shell cpm-minutes server server-auth server-ai; do npm run test:$s || break; done
```

## 2. Other unit suites

| npm script | What it covers |
|---|---|
| `test:analysis` | Runs every `scripts/test-analysis-*.mjs` in turn: the analysis screens for quality, forensics, risk, time-cost, reports, narrative, weather and i18n. |
| `test:parity` | The analysis CPM against P6 (F01, F02). With `AIRL_P6_DIR` it also scores every `.xer` there. |
| `test:xml` | The P6 XML part of the parity suite. |
| `test:guards`, `test:metrics`, `test:scorecard`, `test:cleanse` | One section each of `test-analysis-quality.mjs`. |
| `test:schedule-builder` | The AI schedule builder chat, with a scripted mock model. |
| `test:project-setup` | The project setup screen: schema, validation and completeness. |
| `test:gantt-parity`, `test:gantt-layers` | Gantt Spider parity: settings clamping, layouts (owner/scope, JSON export/import, shared layouts), progress fill, link routing, time scale, float/ALAP/FLEX/compared layers, colour rules, filters, resource roll-up, panels, SVG/CSV export. |
| `test:e2e-gantt` | The Gantt settings panel in Chromium against a served build (`UI_URL`, default `http://localhost:33033`). |
| `test:crash`, `test:network`, `test:timelapse` | Time-cost: the crash engine, the logic network and time-lapse playback. |
| `test:contract`, `test:history`, `test:halfstep`, `test:tia`, `test:revision-diff` | Forensics: the EoT register, milestone history, half-step, time impact analysis and the change list. |
| `test:uncertainty`, `test:montecarlo`, `test:risk-correlation`, `test:risks`, `test:costrisk`, `test:scenarios` | Risk: ranges, Monte Carlo, correlation, the risk screens, cost-risk and LD-rate references, saved scenarios. |
| `test:submittal`, `test:portfolio`, `test:demo-data`, `test:reports` | The submittal gate, the portfolio, the demo analysis inputs and the report pack. |
| `test:server-tenants`, `test:server-backup` | The API: one organisation can never read or change another's records; daily database backups, retention and the restore test. |
| `test:billing`, `test:help` | Plans, billing and legal pages; the help centre and release notes. |
| `test:locale-parity` | The UI language never changes engine results or exports, in all twelve languages. |
| `test:reports-offline` | Builds the single-file HTML and generates every report in a headless browser with the network cut off. It needs Playwright's Chromium. |

## 3. Playwright UI scripts

These scripts drive the app in headless Chromium. Start the dev server first (`npm run dev`, port 33033), or point them at another address with `UI_URL=...`. They are not in CI.

| Script | What it covers |
|---|---|
| `node scripts/test-projects-ui.mjs` | The Projects tab: shelves, the navigator, versions and delete. |
| `node scripts/test-io-ui.mjs` | The universal import, the export menu and the parity card. Uses client files when present. |
| `node scripts/test-shell-ui.mjs` | The app shell: landing page, switcher, Lab menu, KPI strip, next step with undo, and the predecessor check. |
| `npm run test:analysis-ui` | The analysis tabs (Assurance, Forensics, Risk, Time-Cost, Reports). Pass section names to run only some of them. |

## 4. Client-fixture checks (`AIRL_P6_DIR`)

Real P6 and Excel client files never enter the repository. `app/scripts/fixtures.mjs` reads them from the folder in `AIRL_P6_DIR`. The file names come from `app/scripts/fixtures.local.json`, which is gitignored.

- Checks that use them: `test:xer`, `test:xlsx`, `test:parity` and `test-io-ui.mjs`.
- When a file is missing, the check prints `SKIP` and the suite still passes.
- CI generates synthetic stand-ins with `node scripts/synth-fixtures.mjs /tmp/synth-fixtures` and sets `AIRL_P6_DIR=/tmp/synth-fixtures` (decision D6). The folder carries `fixtures.map.json`, so `test:xer` and `test:xlsx` import, solve and round-trip those files instead of skipping. Checks tied to real client values (data-date gains, vessel counters) run only on the owner's laptop.
