# Solvarium (repo SchedMate_AIRLSchedulingEngine) — project context

Production implementation lives in `app/` (Vite + React 18, plain JS/JSX).
`project/` + `chats/` are the original Claude Design handoff bundle (reference
only — do not edit). Full session history and decisions: `HANDOFF.md`.

**Start here: [docs/00-START.md](docs/00-START.md)** (one-page map: where truth lives, folders, how to find a feature, session start/finish). Process: [docs/WORKFLOW.md](docs/WORKFLOW.md).

## Proof

From `app/`: `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine`, `npm run test:ui-props`, `npm run bench:gate`. The rule list is `docs/rules/RULES.md`. The pyramid note is `docs/POTETO-PYRAMID.md`. A commit on `main` needs `Evidence: <command>`. Comment lines may not grow. There is no comment ban.

## Commands (hot ones; the full suite catalogue is [docs/architecture/suites.md](docs/architecture/suites.md))


Windows (project root):
- `start.bat` — `npm install` if needed, then `npm run dev` on port 33033
- `stop.bat` — kill whatever is listening on port 33033

From `app/`:
- `npm install` then `npm run dev` → http://localhost:33033 (port is pinned)
- `npm run build` → `dist/`
- `npm run test:engine` — engine self-tests + j30 optimum (=43) + j12051_2
  stored order replay (=227 d). Must stay green.
- `npm run test:agent` — agent pipeline: intent parsing, scoping, proposal
  edits, apply+replan, structural add/remove, crews from chat, crash advice,
  health checks (strict DCMA 14 default: 14 numbered checks + 4 Solvarium extras; the Validation tab set keeps its 13), accuracy benchmark (rule parser must pass
  every `evalset.js` case), normalizeArgs coercions, grounding, Anthropic
  wire format, and the model-setup server (keys hidden, blank keeps,
  disconnect clears, unknown provider 400, cross-site 403).
  Must stay green.
- `npm run test:agent-sessions` — session store, task presets (every preset
  must parse on the construction project), knowledge network and lessons.
- `npm run test:dcma-strict` — the strict DCMA 14 default (audit v2 C1-C10): 14 checks, DCMA thresholds (Riverside lags 3 / 41 FAIL),
  `n / N (%)` over incomplete work, #11 / #13 / #14 N/A without a baseline and unscored, Solvarium extras apart, read-only presets,
  Spider / RCS profile (volume lags informational, resource-critical #12 on a Spider RSC run) and `preExportDcma`. Must stay green.
- `npm test` — the fast gate (`FAST` in `scripts/ci-suites.mjs`: the must-stay-green suites above, no
  browser); `npm test -- test:xer test:tia` runs just those. `npm run test:dead` — no src module
  unreachable from `main.jsx` / the ws harness and no export used nowhere (`KEEP` lists the Node-only and
  outside-service modules on purpose). `npm run coverage` — c8 over the fast gate (`npx -y c8@10`, text summary
  + `app/coverage/index.html`, gitignored); `npx -y c8@10 --include=src/** node scripts/run-suites.mjs test:engine`
  for one suite. Engine + agent + shell measured 72 % lines / 68 % branches / 38 % functions of the code they load.
- `npm run test:fast` — the same suites in parallel (`scripts/run-tests.mjs`: 8 groups `test:g:<group>`, `--changed`, `--list`, `--json`);
  same results as one by one, about 3x faster. `test:run-tests` checks it covers every suite.
- CI rule: `.github/workflows/test.yml` runs every suite + build with `AIRL_P6_DIR` pointing nowhere, so fixture checks skip there. `npm run test:ci-suites` fails when a `test:*` script is neither a CI step nor on `NOT_IN_CI` (with its reason) in `scripts/ci-suites.mjs`: a new suite goes into test.yml in the same commit. Every other suite in suites.md must stay green too (`test:timeline`, `test:xer`, `test:spider`, `test:xlsx`, `test:progress`, `test:projects`, `test:arcl`, `test:shell`, the `test:server*` family, `test:registry`).
- Client fixtures: `test:xer`, `test:xlsx`, `scripts/test-io-ui.mjs` read real P6/Excel files from `AIRL_P6_DIR` and SKIP what is missing; fixtures are never copied into the repo; client file names live in the gitignored `app/scripts/fixtures.local.json`.

## Where things are (details moved out on 2026-10-16, nothing dropped)

- [docs/architecture/architecture.md](docs/architecture/architecture.md): engine, ARCL, App.jsx, views, Gantt/Timeline parity, Rail, Projects store, client data policy, Monte Carlo, deploy, server/DB (decision D1), io, scenarios, warm starts.
- [docs/architecture/agent.md](docs/architecture/agent.md): `src/agent/` (normalizeArgs, providers, evalset, DCMA, sessions, presets, templates, brain), Models tab, composer, drawer.
- [docs/architecture/spider-engine.md](docs/architecture/spider-engine.md): Spider minute CPM, float set, RSC, in-app profile, drag pool.
- [docs/architecture/suites.md](docs/architecture/suites.md): every test suite and what it guards.
- Area rules (purpose, invariants, tests, gotchas): `app/src/agent/CLAUDE.md`, `app/src/analysis/CLAUDE.md`, `app/src/workspace/CLAUDE.md`, `app/src/io/CLAUDE.md`, `server/CLAUDE.md`.
- Feature registry: [docs/registry/README.md](docs/registry/README.md). PRDs: [docs/requirements/](docs/requirements/README.md). Decisions: [docs/decisions/](docs/decisions/README.md). Handoff history: [docs/handoff/](docs/handoff/README.md). Moves: [docs/MOVES.md](docs/MOVES.md).

## Hard rules that live in the architecture files (kept here on purpose)

- `src/engine/engine.js` is trusted math: change only with a failing test to justify it; deterministic (one seeded RNG; same dataset+seed+budget gives the same schedule).
- `src/App.jsx` chained setStates must use the functional form (React 18 batching bug class, see docs/handoff/).
- Chat agent: args ALWAYS pass through `normalizeArgs` then `agent.resolveEditIntent`; the model can never edit directly.
- Durations/lags are integer working days on the engine's day grid; day 0 = project start (KPI date picker, default 2024-07-15).
- Client data policy: client schedules stay in their own folders (`app/library.local.json`, gitignored); never commit client schedules or copy P6 fixtures into the repo.
- Client codes, IDs, project / file names never go in a tracked file or a commit message. Run `bash tools/install-hooks.sh` once per clone: the commit-msg hook (`test-no-client-codes.mjs --commit`) refuses such a commit; never `--no-verify`. History was rewritten on 2026-10-18 for this.
- Spider engine, AIRL and `engine.js` stay separate: the day-grid engine and the agent are untouched by Spider work; every day-grid edit passes through `spiderSyncEdit`.

## Working discipline (every session, every subagent)

Karpathy's four principles lead; the ponytail ladder serves them; terse prose is only a tool. Accuracy is never traded for brevity.
1. Think before coding: state assumptions and the smallest verifiable plan; if two readings exist, say so, do not pick silently.
2. Simplicity first: least code that passes. Ladder before writing any: skip it → reuse it from this repo → stdlib → native browser feature → installed dependency → one line → minimum viable code. Read the real code flow first.
3. Surgical changes: touch only what the task needs; match surrounding style; mention unrelated findings, do not fix them.
4. Goal-driven loops: failing test first, then pass, then stop. Run the suites of the areas touched while iterating, the full gate once at the end.
Never cut: input validation at trust boundaries, undo / version save, security checks, accessibility, errors the user can see.
Prose: short and direct in commits and reports; never compress code, commands, paths, errors, security or irreversible warnings. UI strings stay normal product English. Before reporting, review your own diff for bloat (unused option, duplicate helper, speculative abstraction) and delete it.

## Spec and architecture: mattpo practice (owner, 2026-11-25; applies to every session and subagent)

Source: the `mattpo` plugin in `yravg/yra-skills` (pinned Matt Pocock skills plus a manager; PR #1, install `/plugin install mattpo@yra-skills`, run `/mattpo:mattpo-mode <outcome>`). Not Matt Pocock's own plugin and not an endorsement. Until it is installed in the session, follow the order below by hand and say so in the report.

1. Clarify first (grill): one consequential question at a time with a recommended answer; do not ask what the repo, the PRD or a decision already answers.
2. Spec before code for any new feature, add-in or architecture change: `docs/requirements/<name>.prd.md` with problem, glossary, decisions, tickets, open questions, non-goals. Glossary (domain words), decisions (ADR in `docs/decisions/`) and standards (this file, area `CLAUDE.md`) stay in separate places; a spec never restates a standard.
3. Tickets are vertical slices, each ending in something a person can see or a command that proves it, in dependency order, with blockers named.
4. Architecture work (deep modules, a hotspot report, a refactor) is proposed as a report; the owner picks. No scheduled or unrequested refactor.
5. Implement test-first (failing test, then pass), review against a pinned diff base with standards and spec judged separately, hand off with a context packet (`STATE.md` and `HANDOFF.md` as today).
6. Publishing, commit to main, merge, deploy, hook install and snapshot apply stay off until the owner asks. Report what was not checked.
First spec written under this rule: `docs/requirements/case-packs.prd.md`.

## Session sync (sessions do not share memory — the repo does)

- Start of a session: run `bash tools/session-start.sh` (branch vs origin, last commits, `STATE.md`, builds the Graft graph in the background), then read `STATE.md`, the newest sections of `HANDOFF.md` and `docs/WORKSPACE.md` (workspace contract: one descriptor per screen, lazy windows, `makeApi`). A session sees only what is pushed on its branch: check out `claude/determined-lamport-360cmn` (or the default branch once it is merged).
- `STATE.md` is the one short page (under 40 lines): replace its facts at the end of every session or wave, then append the detail to `HANDOFF.md`. Commit and push both.
- Graft (`graft/`, gitignored): `npx -y @nanonets/graft ask "<question>"` and `skeleton <file>` locate code cheaply; the match is lexical, so confirm with Grep before editing. Do not run `graft init` (it rewrites instruction files and hooks).
- End of a session or wave: append a dated section to `HANDOFF.md` (what merged, what is open, how it was verified), commit and push the branch. Anything not in the repo is lost to the next session.
- Delivery manager (`.claude/agents/solvarium-manager.md`): one agent holds the picture of every PRD, deliverable, test gate and release. Any session, Hermes bot or shell asks it or reports to it with `FROM=<your name> bash tools/manager.sh "<message>"` (headless, one call at a time, memory in `.checkpoints/manager.md`); the owner talks to it with `claude --agent solvarium-manager`. Report a finished PRD row or a failing gate to it. It never pushes or deploys without the owner.
- Commits: claim files with `node tools/coord.mjs` before work. Commit every finished unit at once (stage only your own files, never `git add -A`), end the body with `PRD: T-xx-yy`. The owner reviews only after all work is finished, so nothing finished may stay uncommitted. Do not run `hub.mjs` or `board_claim`.
- Agent briefs, scratch notes and local credentials stay out of the repo; decisions that matter go in `HANDOFF.md`.

## Invariants (self-tested — do not break)

- j301_1: CPM 38, optimum 43; the search must reach 43 and never go below.
- j12051_2 (`public/uploads/j12051_2.sm`): stored order replays to exactly
  227 d (PlanLab AIRL reference: P6 312 · Spider 249 · PlanLab 227); the
  engine currently reaches 226 d via warm-started search.
- Drag fig1: A=3 B=3 C=2 D=0; reverse-path drag −5; calendar drag 3 > dur 2.
- The best order from any optimizer must replay identically through plain
  `airl(project, order)`.

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.

<!-- claude-reflect: learned rules (saved from the band; edit freely) -->
## Learned rules
- New tab rule (owner, 2026-11-02): every new feature or improvement gets a What's new entry (the New tab) in the same commit: `node scripts/whatsnew-add.mjs` (from `app/`), then `node scripts/test-whatsnew.mjs`. The commit-msg hook refuses a `feat` or `perf` commit that does not stage `app/src/workspace/logic/whatsNew.js`, unless its body has the line `What's new: none (<reason>)`. Subagents that cannot touch `whatsNew.js` report the entry text; the lead records it. Re-run `bash tools/install-hooks.sh` in each clone to get the updated hook.
- Worktrees: keep at most ~5 live under `E:\devSchedule\wt-*`. Create sparse: `git worktree add --no-checkout <path> -b <branch>` then `git -C <path> sparse-checkout set app server tools` and `git -C <path> checkout` (skip `chats/`, `project/`, `docs/`, `hub-project/` unless the task touches them). Never make a plain folder copy of the repo. Remove the worktree (`git worktree remove <path>`) once its branch is merged; the branch stays.
- When implementing UI from the design mock, match its font families and sizes exactly, even where this conflicts with existing styles or test thresholds.
- Missing-feature audits must check against the Spider help files as well as the PRD and PARITY_RESUME.md.
- Keep AUTH-MODE internal-only for now; accounts may open only the demo project and their own projects unless the owner/admin grants permission.
- For this repo, commit changes directly to main and push to live instead of opening new branches or PRs; if the user doesn't reply within 10 minutes, do so without waiting.
- Use colored icons for all submenu bar icons at the top of the app, not monochrome ones.
<!-- end claude-reflect -->

## GridCraft upstream (shared with yraverageMilestone)

- yraverageMilestone holds the only pin of https://github.com/storytold/gridcraft (`crafts/NOTICE.md`, `tools/build-crafts.mjs`). Solvarium builds from that pin, output gitignored; never commit upstream source, never edit upstream.
- Solvarium tailoring (F127, F115, F144, `io/fieldXlsx.js`) stays in our own layer. Before building a spreadsheet feature, check upstream GridCraft and the Milestone Crafts screen first, so nothing is built twice.
- Plan and live state: `docs/roadmap/gridcraft-link.md`, `docs/handoff/gridcraft-link.md`.
