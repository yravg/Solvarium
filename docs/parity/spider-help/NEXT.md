# Spider parity: next wave (F) brief

Read this when you are asked to continue the Spider parity work. It is the single place that says what is open, how to work, and how to hand back. Update it at the end of every wave (replace facts, no history; history goes to `docs/handoff/`).

## State (after wave E, main contains merge 6d984c19)

- Truth: `docs/parity/spider-help/help-topic-audit-2026-10-15.md`, 332 rows keyed by `idx`. DONE 157, PARTIAL 156, MISSING 14, N/A 4, not verified 1. Registry ids are `HT-<idx>` in `docs/registry/features.json` (434 records).
- Source of truth for behaviour is the real Spider help: `C:\Program Files (x86)\English Spider\Desktop\Help\sp_eng.chm` (and `First.chm`). Decompile with `hh.exe -decompile <dir> sp_eng.chm` into your own empty directory. Check every row against the help text, not only the PRD or `PARITY_RESUME.md`.
- Backlog by area: `README.md` in this folder, section "Open work after waves A-D" (some rows closed since; the audit is authoritative).
- Wave F, selfields (2026-10-17, on main): row 109 Select fields DONE (Gantt Columns... opens the Spider window: 212 fields in 16 groups, Show / Delete, Expenditure and Risk frames for object groups, sortable field columns). Row 64 stays PARTIAL: 70 of 212 fields carry a value; the other 142 are planned for the Rust engine (RS-FLD brief, given to the owner). Per-object risk values are blank.

## Work packages (pick one; claim it; one branch each)

1. **calc**: variable load in Spider RSC (`analysis/parity/spiderRsc.js`, `io/spider.js`; the stale claim `probe-v26` must be released first by the owner: `node tools/coord.mjs release --as probe-v26`), rows 138-140, 383-384, 426, row 425 Basic Values (MC Start O/ML/P).
2. **views**: filter table groups, enumerable fields, layouts, and the Gantt / table / column PARTIAL rows in audit sections 2-3; plan view rows 344-348 left partial.
3. **risk-2d**: risk 430-431 (distribution properties, multi-project overlay), 451-457 (trend settings, templates, not verified), 2D-Modeling 98 and 100-103.
4. **owner decisions: do not build**, ask the owner: material income pricing 124-126, real FTP/SFTP receive 615/617-618/661, Users/Access books 547-550, documents in storage 491-503, Oracle PLS export. Semantics assumed where the help is silent (confirm, do not extend): state effect = added duration on named activities, calendar exception adds sampled duration, trigger bar = weighted mean.

## How to work

- Read first: `CLAUDE.md`, `docs/00-START.md`, `docs/WORKFLOW.md`, `docs/registry/README.md`.
- `node tools/coord.mjs status`, then claim your files. Never touch another agent's claimed or uncommitted files.
- Sparse worktree on its own branch from main: `git worktree add --no-checkout E:\devSchedule\wt-<name> -b parity/help-wave-F-<pkg>`, `git -C <path> sparse-checkout set app server tools docs .github deploy .claude`, `git -C <path> checkout`. Junction `app\node_modules` to the main checkout's. Dev server on its own port (never 33033). Max ~5 live worktrees. Remove the node_modules junction (`cmd //c rmdir`) before `git worktree remove`.
- Keep a checkpoint `.checkpoints/<your-name>.md` (under 40 lines, git-excluded); resume from it.
- The `npm` shim is broken here: run `node scripts/<file>.mjs`.
- Per row: failing test first, then code, then audit row to DONE with evidence path, `features.json` record, What's-new entry via `node scripts/whatsnew-add.mjs`. Never call a row DONE without a test that exercises it. `engine.js` changes need a failing test.
- Commit each finished row (own files only). Do not push or merge to main without the owner.

## Gate before reporting

`node scripts/run-suites.mjs` (fast gate), `node scripts/run-tests.mjs` (all), `test:ci-suites`, `test:dead`, `test:registry`, `vite build`, `test:singlefile-size`. Known baseline reds: `coord` (sparse worktrees only), `oper-fields`, `a11y-i18n`. `transport-client` and `nfr-gates` are flaky under load: rerun alone. Single-file budget is 3.7 MB with about 0.4% free: report the exact size, do not change the budget. Merging several branches: keep-both in package.json, `ci-suites.mjs`, `test.yml`, `i18n/ws/index.js`, `whatsNew.js`, catalog, registry, audit; recompute the audit header totals and regenerate `ciSuites.json` after the last merge.

## Report (under 30 lines)

Rows closed, rows still open and why, suite counts, branch head SHA, dev server URL. Then update this file's State section and `STATE.md`.
