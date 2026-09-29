# SchedMate · AIRL Scheduling Engine

A resource-constrained scheduling engine and simulator built around the AIRL
(Activity Iteration Resource Leveling) algorithm, with P6/Spider/Excel import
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

`airl-engine-singlefile.html` is an offline build that opens with a
double-click.

## Tests

Fifteen suites must stay green; `docs/TESTS.md` maps each one. CI
(`.github/workflows/test.yml`) runs all fifteen plus the build on every push to
`main` and on pull requests. `app/package.json` holds more `test:*` area
suites (analysis, forensics, reports and others) that run on a laptop only.
Real P6 and Excel client files are read from `AIRL_P6_DIR` on the owner's
machine only; the suites skip them when missing.

To run the fifteen CI suites from `app/`:

```bash
for s in engine agent timeline xer spider xlsx progress projects arcl agent-sessions shell cpm-minutes server server-auth server-ai; do npm run test:$s || break; done
```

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
