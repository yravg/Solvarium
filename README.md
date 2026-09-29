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

Nine suites must stay green; `app/README.md` lists them. CI
(`.github/workflows/test.yml`) runs all nine plus the build on every push to
`main` and on pull requests. Real P6 and Excel client files are read from
`AIRL_P6_DIR` on the owner's machine only; the suites skip them when missing.

## Where to read next

- `app/README.md` — features, tests and single-file build
- `CLAUDE.md` — short project context and invariants
- `HANDOFF.md` — design decisions and history
- `CHANGELOG.md` — release notes
- `DESIGN-BRIEF.md`, `chats/`, `project/` — the original Claude Design
  handoff bundle (reference only)

Client schedules in `app/public/data/` are gitignored and never enter the
repository or a production build.
