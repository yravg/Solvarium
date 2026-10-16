# START HERE (AI agents and new humans)

## What this is
Solvarium (repo `SchedMate_AIRLSchedulingEngine`; the display brand changed, code, repo and storage keys keep the old names, see [brand/README-rebrand.md](brand/README-rebrand.md)): scheduling and planning software for construction and offshore projects. One Vite + React 18 app in `app/` (plain JS/JSX, local-first), a deterministic scheduling engine (AIRL / ARCL placement, CPM, drag, Monte Carlo), a Spider Project parity layer (minute CPM, floats, resource-constrained scheduling), a P6 / Excel / Spider importer set, a chat agent that proposes edits (never edits itself), and an optional API in `server/`. Live: https://solvarium.yraveragehub.io. Local desk: `start.bat`, http://localhost:33033.

## Where truth lives (highest wins)
1. **Source and tests** (`app/src`, `app/scripts/test-*.mjs`): what the product does today. A green skip is not proof (real-export gates skip without `AIRL_SPIDER_DIR`).
2. **Registry** ([registry/features.json](registry/README.md)): one record per window and per Spider help topic, with status, code and suites.
3. **PRD** ([requirements/](requirements/README.md)): what we promised; status per row in the PRD's own table.
4. **Handoff** ([handoff/](handoff/README.md), `HANDOFF.md` index): history, reasons, assumptions. Can be stale; `STATE.md` is the current one-pager.
Decisions are in [decisions/](decisions/README.md) (ADR). If two disagree, trust the higher one and fix the lower one.

## Folder map
| Path | Holds |
|---|---|
| `CLAUDE.md`, `AGENTS.md`, `STATE.md` | rules, board/coordination rules, current state (read STATE first) |
| `app/src/{engine,agent,analysis,workspace,io,projects,views,i18n}` | the product; area rules in `CLAUDE.md` inside `agent/`, `analysis/`, `workspace/`, `io/` |
| `app/scripts/` | every test suite (`test-*.mjs`), runners, `ci-suites.mjs` (which suites run where) |
| `server/`, `deploy/` | optional API (+ its `CLAUDE.md`); Docker/Caddy/VPS deploy kit |
| `tools/` | `coord.mjs` (claims), `session-start.sh`, `manager.sh`, `registry-check.mjs` |
| `docs/requirements/` | PRDs and gap audits (`docs/prds/` keeps a few files that code reads) |
| `docs/registry/` | feature registry |
| `docs/architecture/` | architecture, agent, Spider engine, full test-suite catalogue |
| `docs/decisions/` | ADRs |
| `docs/parity/` | Spider help-topic audit (`spider-help/`, from the wave-A branch), PlanLab and benchmark pointers |
| `docs/handoff/` | session history by period |
| `docs/qa/`, `docs/reviews/`, `docs/references/` | QA runs, strict reviews, benchmarks and reference notes |
| `docs/ops/` | deploy, live sync, restore |
| `docs/plans/`, `docs/snapshots/`, `docs/archive/` | plans and owner decisions; dated demos; superseded files |
| `project/`, `chats/` | original Claude Design handoff bundle: reference only, do not edit |
Every move: [MOVES.md](MOVES.md). Deeper reading: [WORKSPACE.md](WORKSPACE.md) (feature-screen contract), [ARCHITECTURE.md](ARCHITECTURE.md), [TESTS.md](TESTS.md), [RELEASE.md](RELEASE.md).

## Find a feature
1. Search `docs/registry/features.json` for the window id (`F19`), a title word, or a Spider help topic. The record gives `code`, `tests`, `prd`, `status`, and for a gap what is missing.
2. Not there: `rg` the title in `app/src/workspace/features/` (descriptor keywords) and `app/src/i18n/ws/`; or the code graph (`npx -y @nanonets/graft ask "<question>"`, lexical, confirm with Grep).
3. Open the PRD row named in `prd`, then the newest `docs/handoff/` section that mentions the id.

## Start a session
1. `bash tools/session-start.sh` (branch vs origin, last commits, STATE.md, builds the code graph when `graft/` is missing).
2. Read `STATE.md`, the newest section of `docs/handoff/`, and the area `CLAUDE.md` of the folder you will touch.
3. Claim work: `node tools/coord.mjs status`, then `claim --as <you> --area "..." --files "..."`. Claim the Hub card (`board_claim`) when a card exists. Work in your own worktree (`git worktree add --no-checkout`, sparse; max about 5 live under `E:\devSchedule\wt-*`); the :33033 main checkout holds other agents' uncommitted work, do not edit there.
4. State assumptions and the smallest verifiable plan first (CLAUDE.md "Working discipline"). Failing test, then code.

## Finish a session
1. Run the suites of the areas you touched, then the gate `npm test` from `app/` (or `node scripts/run-tests.mjs`); `npm run build` and `test:singlefile-size` when the bundle changed.
2. Registry: update the records you touched (`node tools/registry-check.mjs`).
3. Commit your own files only (never `git add -A`), body ends `PRD: T-xx-yy` (Hub card code), then trailer line. `node tools/coord.mjs check --as <you>` before commit; release the claim after.
4. Append a dated `## YYYY-MM-DD, <topic>` section to the newest `docs/handoff/` file (merged / open / how verified); replace the facts in `STATE.md` (under 40 lines). Push the branch; do not merge or push main without the owner.

## Test gate
`npm test` (the FAST list in `app/scripts/ci-suites.mjs`) must stay green; invariants: j301_1 optimum 43, j12051_2 replays to 227 d, drag fig1 A=3 B=3 C=2 D=0, golden hashes. `test:ci-suites` forces every new `test:*` script into `test.yml` in the same commit. Suite catalogue: [architecture/suites.md](architecture/suites.md). On this Windows machine the `npm` shim is broken: run `node scripts/<file>.mjs` from `app/`.

## Coordination rules (short)
- Cursor, Claude Code and Hermes bots edit this repo at once: claim files, never touch another agent's claimed or uncommitted files, heartbeat on resume, release when done (`.claude/skills/coordinate/SKILL.md`).
- Delivery manager (`.claude/agents/solvarium-manager.md`, `bash tools/manager.sh "<message>"`) holds the PRD / gate / release picture; report finished PRD rows or failing gates to it. It never pushes or deploys without the owner.
- No client data in the repo; no `pkill -f`, no `rm -rf`; keep-both when merging `package.json`, `test.yml`, `App.jsx` mixins and the registry.
- Process and naming: [WORKFLOW.md](WORKFLOW.md).

## Links
[STATE.md](../STATE.md) · [CLAUDE.md](../CLAUDE.md) · [AGENTS.md](../AGENTS.md) · [HANDOFF.md](../HANDOFF.md) · [requirements/](requirements/README.md) · [registry/](registry/README.md) · [decisions/](decisions/README.md) · [architecture/](architecture/README.md) · [ops/DEPLOY.md](ops/DEPLOY.md) · [ops/SYNC-LIVE.md](ops/SYNC-LIVE.md)
