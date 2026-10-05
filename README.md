# Solvarium

**Solvarium, scheduling and planning software for construction and offshore projects.**
*Scheduling & Planning Intelligence.* The multi-solver scheduling and planning platform. CPM, levelling, optimisation, risk and generative what-ifs in one place. Powered by the Solvarium Engine Suite. Brand sheet: [docs/brand/solvarium-brand.html](docs/brand/solvarium-brand.html); what was renamed and what was kept: [docs/brand/README-rebrand.md](docs/brand/README-rebrand.md).

Solvarium includes SolvaLevel (resource levelling, whose default algorithm is the AIRL
(Activity Iteration Resource Leveling) algorithm), SolvaOpt (schedule optimiser hub), with P6/Spider/Excel import
and export, a scheduling agent, DCMA health checks and a local-first Projects
tab. The app is Vite + React 18 in plain JS.

## Run

Windows: double-click `start.bat` (installs dependencies if needed, then serves
http://localhost:33033). `stop.bat` frees the port.

Anywhere else:

```bash
cd app
npm install
npm run dev      # http://localhost:33033
npm run build    # production build in app/dist/
```

`start-preview.bat` / `deploy/local.sh` run the built app (Docker if it is running, else
`vite preview`). `airl-engine-singlefile.html` is an offline build that opens with a
double-click. To see every update live on a VPS (Docker, Caddy, password, GitHub Actions)
read [docs/ops/DEPLOY.md](docs/ops/DEPLOY.md).

## Tests

Every suite must stay green; `docs/TESTS.md` maps each one. CI
(`.github/workflows/test.yml`) runs the npm suites listed in `docs/TESTS.md` plus the build on every
push to `main` and on pull requests, and a second job runs the analysis suites with
a browser and the Playwright flows. `app/package.json` holds more `test:*` area
suites (Monte Carlo, risk, reports and others) that run on a laptop or in that
browser job. Real P6 and Excel client files are read from `AIRL_P6_DIR` on the
owner's machine only; the suites skip them when missing.

To run the CI suites (the list is in `docs/TESTS.md`) from `app/`:

```bash
for s in engine agent timeline xer spider xlsx progress projects arcl agent-sessions shell cpm-minutes parity xml cleanse cleanse-rules analysis-timecost analysis-weather server server-auth server-ai server-tenants server-backup server-account server-usage server-audit roles plan-api plan-ui upload-local offline-zip onboarding synth-fixtures remote-store; do npm run test:$s || break; done
```

### Running tests fast

`app/scripts/run-tests.mjs` runs the same suite files in parallel, each in its own process (stdin
closed, its own `TMPDIR`), and prints one table of time and result per suite plus the tail of every
failure. It finds every `scripts/test-*.mjs` by itself and sorts it into eight groups by file name:
engine, agent, io, workspace, server, analysis, ui-browser and perf. Nothing was removed: every
`test:*` script, `npm test` (the sequential FAST gate) and the CI steps work as before.

```bash
cd app
npm run test:fast                                # engine, agent, io, workspace, server, analysis in parallel
npm run test:g:engine                            # one group (test:g:agent, :io, :workspace, :server, :analysis, :ui-browser, :perf)
node scripts/run-tests.mjs --changed             # only suites whose imports reach a file changed since origin/main
node scripts/run-tests.mjs --changed --list      # dry run: which suites would run
node scripts/run-tests.mjs xer test:tia -j 4     # named suites, 4 workers
node scripts/run-tests.mjs --all --json          # every group (ui-browser needs UI_URL), JSON on stdout
```

There is one worker per CPU minus one, capped by free memory; set `-j N` or `TEST_JOBS` to change it.
Suites that rewrite a shared file or assert tight wall-clock limits (`SERIAL` in the script) run on
their own after the parallel phase. A run of the 190 non-browser suites on a 24-core laptop took 743 s
one by one and 235 to 335 s in parallel, with the same suites failing and passing.

To see the Riverside Depot demo: open http://localhost:33033, go to the
Projects tab, open the **Demos** shelf and pick **Riverside Depot — new build**.

## Where to read next

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — engine, agent, io and store
  boundaries, and which features need the dev server
- [docs/TESTS.md](docs/TESTS.md) — every test suite, what it covers and how to
  run it
- [docs/RELEASE.md](docs/RELEASE.md) — build, offline checks and tagging a
  release
- `app/README.md` — features, tests and single-file build
- `CLAUDE.md` — short project context and invariants
- `HANDOFF.md` — design decisions and history
- `CHANGELOG.md` — release notes
- `DESIGN-BRIEF.md`, `chats/`, `project/` — the original Claude Design
  handoff bundle (reference only)

Client schedules in `app/public/data/` are gitignored and never enter the
repository or a production build.
