# Documentation audit and cleanup proposal (2026-11-25)

Status: PROPOSAL. No canonical document (CLAUDE.md, AGENTS.md, STATE.md, docs/architecture/*, docs/ARCHITECTURE.md, docs/00-START.md) was changed. Waiting for the owner's pick per step (section 7).

## 1. Sources, and what is not claimed

- **Source guidance read** (mattpo plugin, `yravg/yra-skills` PR #1 branch `cursor/mattpo-plugin-9375`, pinned upstream commit abeeaf95660ba9e8b7c753eb38f441ca707a8823, MIT, Matt Pocock): `domain-modeling`, `improve-codebase-architecture`, `writing-for-agents` SKILL.md, plus `mattpo/README.md` and `COVERAGE.md`.
- **Not read:** the NetworkChuck and Matt Pocock video (not available to me), and the skills `codebase-design`, `grill-with-docs`, `setup-matt-pocock-skills`, `wizard`. Nothing below is claimed to come from the video. If the video matters for conformance, paste its transcript.
- `/mattpo:mattpo-mode` is not installed in this session; the order was followed by hand.
- Each convention below is tagged **[source]** (stated in a skill file above) or **[ours]** (our adaptation or judgement).

## 2. What was verified (commands run in this container, Node v22.23.5)

| Check | Result |
|---|---|
| `cd app && npm ci` | exit 0 (needs network; no `node_modules` before) |
| `node scripts/test-engine.mjs` (= `npm run test:engine`) | exit 0, "All checks passed"; j301_1 CPM 38 and optimum 43 confirmed; the 227 d stored-order replay section exists (`test-engine.mjs:62`) |
| `node scripts/rules/run-rules.mjs` (`test:rules`) | exit 0 |
| `node scripts/test-cpm-props.mjs` (`test:cpm-props`) | exit 0 |
| `npx tsc --pretty false --noEmit -p tsconfig.json` (`typecheck`) | exit 0 |
| Every `test:*`, `bench:*`, `typecheck`, `coverage` name mentioned in CLAUDE.md, AGENTS.md, STATE.md, docs/WORKFLOW.md, docs/architecture/*, area CLAUDE.md files | all exist in `app/package.json` (`test:ws-` in two files is a prefix, not a script) |
| Every backticked path and markdown link in those files | all exist except gitignored local files (`*.local.json`, `app/coverage/`, build outputs) and two real issues in section 3 |
| Fast gate `node scripts/run-suites.mjs` (= `npm test`) | exit 1 after 299 s: 383 of 385 suites pass, 2 fail: `test:engine-rs` and `test:rust-check`. Cause, from the log: `rustc 1.97.0 is not supported ... requires rustc 1.99` (engine-rs pins `rust-version = "1.99"`; CI and the Dockerfile use 1.99.1). An environment gap, not a code regression; the two suites need Rust 1.99.1. Run while two benchmark jobs shared the CPU |

Not verified: `npm run test:ui-props` and `bench:gate` (browser and long runs), AGENTS.md live URLs and the Tailscale address, behaviour claims inside docs/architecture/*.md beyond file existence, and anything needing the owner's real client files (`AIRL_P6_DIR`).

## 3. Findings

**Stale or wrong (evidence)**
1. `docs/architecture/architecture.md:19` says `src/App.jsx` is one class component "holding all state/logic". The code mixes in action groups from `src/state/` (`App.jsx:105` `mixin(this, ioActions, projectActions, ...)`); `App.jsx` is 786 lines.
2. `STATE.md` says it stays under 40 lines (its own header and CLAUDE.md "Session sync"); it is 53 lines and 18.5 KB, and `tools/session-start.sh` prints all of it at every session start.
3. CLAUDE.md "Session sync" tells sessions to check out `claude/determined-lamport-360cmn`. That branch still exists on origin, but a pinned branch name is a trap; the rule should say "the current default branch or the branch you were given".
4. CLAUDE.md "CI rule" reads as if `.github/workflows/test.yml` always runs. It is `workflow_dispatch` only (owner 2026-11-20, Actions minutes ran out); the real gate is `deploy/autodeploy.sh` (runs `npm test` before a production deploy) and local runs.
5. CLAUDE.md "GridCraft upstream" names `tools/build-crafts.mjs`; it does not exist in this repo (it lives in the other repo). Reads as a path here.
6. `docs/ARCHITECTURE.md` is titled "SchedMate architecture" and `docs/architecture/README.md` calls it "older material kept in place". Naming differs across docs (SchedMate / Solvarium); the brand note exists (`docs/brand/README-rebrand.md`) but a reader has no glossary to settle it.
7. Setup commands are machine-specific: `start.bat`, `stop.bat`, `E:\devSchedule\wt-*`, `$HOME/AppData/Local/ms-playwright`, "the npm shim is broken: run node scripts/...". Nothing states the Node version (CI uses 24; I verified on 22.23.5), the install command (`npm ci`), or that two fast-gate suites need Rust 1.99.1 (this container has 1.97.0 and they fail on it) for a Linux or fresh session.

**Contradictions**
1. CLAUDE.md "Learned rules": commit directly to main and push to live, without PRs, and do it after 10 minutes without a reply. The mattpo rule I added on 2026-11-25 (item 6: "commit to main ... stay off until the owner asks") **contradicts it**. My edit is on the PR branch only; I recommend rewording mine to defer to that rule (section 7, step 2).
2. CLAUDE.md and AGENTS.md: "Do not run `hub.mjs` or `board_claim`". `docs/WORKFLOW.md` step 9 says `board_attach` the commit and `board_report` pass or fail, and `tools/manager.sh` calls `hub.mjs` for the Friday brief. Two instructions pull in opposite directions; the owner should say which holds.
3. CLAUDE.md lists suites as "Must stay green"; STATE.md records `acumen-risk-golden` red (8 open cells) in the same gate. "Must stay green" needs an explicit known-red list.

**Duplicated (one meaning in more than one place)**
1. "Coordination between agents" is in CLAUDE.md, AGENTS.md and `.cursor/rules/coordination.mdc` (and a skill, `.claude/skills/coordinate`). The test `app/scripts/test-coord.mjs` requires `tools/coord.mjs` to appear in CLAUDE.md, AGENTS.md, the cursor rule and the skill, so each may keep one line and a link.
2. The "Proof" paragraph in CLAUDE.md and "Trust ladder" in AGENTS.md overlap.
3. The command catalogue in CLAUDE.md ("Commands", about 40 lines) repeats `app/package.json` scripts and `docs/architecture/suites.md`. Three suites described only in CLAUDE.md (`test:dcma-strict`, `test:dead`, `coverage`) are missing from suites.md; they must be moved there first.

**Gaps**
1. No glossary or domain model exists (`GLOSSARY.md`, `CONTEXT.md`, `docs/glossary*` all absent; the words are scattered across PRDs and docs/brand).
2. No single place gives exact setup, build, test and verify commands for a fresh Linux or macOS session.
3. The 63 KB generated `docs/FEATURE-MAP.md` and 42 KB `HANDOFF.md` are large; they are not always-loaded, and must stay that way (check no always-loaded file tells agents to read them in full).

## 4. Proposed structure: one source of truth per subject

| Subject | Single source | Loaded | Notes |
|---|---|---|---|
| How to orient | `docs/00-START.md` (exists; "where truth lives, highest wins") | on demand, linked from CLAUDE.md | keep; it is already the index [ours] |
| Rules that must always hold | `CLAUDE.md`, target 5 to 6 KB: hard rules, invariants, working discipline, a link list | always | everything else moves out or is replaced by a link [source: sprawl, single source of truth, disclosed reference] |
| Current state | `STATE.md`, under 40 lines, only what is open or still true | at session start | history to `docs/handoff/` verbatim [ours] |
| Domain words | new `GLOSSARY.md` at the root, domain terms only, no implementation detail, created lazily | on demand | [source: domain-modeling]; a word is added when it is resolved, not in bulk |
| Decisions | `docs/decisions/` (our name for the source's `docs/adr/`) | on demand | [ours] keep the folder; an ADR only when hard to reverse, surprising and a real trade-off [source: domain-modeling] |
| Architecture | `docs/architecture/` (file-by-file) is the home; `docs/ARCHITECTURE.md` is reconciled (stale lines fixed, then merged or marked superseded) | on demand | no content dropped; the architecture review uses the source's vocabulary (module, interface, depth, seam, leverage, locality, deletion test) and is a report the owner picks from, written outside the repo [source: improve-codebase-architecture] |
| Setup, build, test, verify | new `docs/SETUP.md`: exact commands with Node version, `npm ci`, the proof list, expected result and rough time, Windows and Linux forms | on demand, one link from CLAUDE.md | built from the verified table in section 2 [ours] |
| Test suites | `docs/architecture/suites.md` (exists) | on demand | absorbs the CLAUDE.md-only suite descriptions |
| Coordination | `tools/coord.mjs` + `.claude/skills/coordinate/SKILL.md` | skill on demand | CLAUDE.md and AGENTS.md keep one line and the `tools/coord.mjs` string the test needs |
| Standards and gotchas per area | area `CLAUDE.md` files | when working there | unchanged |

Estimated always-loaded text: today CLAUDE.md 14.8 KB + STATE.md 18.5 KB + AGENTS.md 2.2 KB is about 35.5 KB (roughly 9,000 tokens at 4 characters per token, an estimate); proposed about 5.5 + 5.9 + 1.5 = 12.9 KB (about 3,200 tokens). Measured sizes are exact; token counts are estimates.

Writing rules applied to the cleaned files [source: writing-for-agents]: each fact lives once; do not copy what a command can look up (`package.json` scripts, directory layout); a pointer names the branch it serves and leads with its trigger word; prefer positive phrasing over prohibitions where a hard guardrail does not need one; prune no-ops and sediment. Nothing is deleted from the repo: text removed from an always-loaded file moves verbatim to a named target, recorded in `docs/MOVES.md`.

## 5. Guards before any edit

- Claim files with `node tools/coord.mjs claim`; stage only my own files.
- Keep the strings the tests read: `What's new: none (` and `whatsnew-add` in CLAUDE.md (`test-whatsnew-rule.mjs`); `tools/coord.mjs` in CLAUDE.md, AGENTS.md, the cursor rule and the skill (`test-coord.mjs`); `heartbeat on resume` in AGENTS.md.
- After each step run: `node scripts/test-coord.mjs`, `node scripts/test-whatsnew-rule.mjs`, `node scripts/test-no-client-codes.mjs` (needs the owner's local files; skip noted), `node scripts/rules/run-rules.mjs`, a link and script-name check like the one in section 2, and `bash tools/session-start.sh`.
- The cleanup changes no application code.

## 6. Pending owner decisions (not mine to settle)

1. Which holds: "commit directly to main without PRs" or branch and draft PR (this session's branch rule)? My CLAUDE.md item 6 depends on it.
2. `hub.mjs` / `board_*`: forbidden or required?
3. Is `.github/workflows/test.yml` staying manual-only?
4. Is a known-red list acceptable for suites marked "must stay green"?
5. ADR 0012 and 0013 meet the source's three-part test (hard to reverse, surprising, real trade-off); ADR 0014 (claim ladder) is closer to a standard than a decision and could move to a rules file. Owner to say.

## 7. Steps, each reversible and separately approvable

1. **STATE.md**: archive verbatim to `docs/handoff/state-archive-2026-11-25.md`; replace with a page under 40 lines of open items only (a draft exists; every URL in the old page is kept). Saves about 12.6 KB at each session start.
2. **CLAUDE.md**: reword my mattpo section to defer to the standing main-commit rule (or remove item 6) after decision 1.
3. **CLAUDE.md "Commands"**: move the three CLAUDE.md-only suite descriptions to `docs/architecture/suites.md`, replace the catalogue with a link and the must-stay-green names; fix the CI sentence and the GridCraft path; replace the pinned branch name.
4. **docs/SETUP.md**: new, from the verified commands.
5. **GLOSSARY.md**: new, small; only terms with a source in this repo (activity, link, calendar and working day, CPM, drag, levelling, makespan, PSPLIB, best-known, extension, case pack, claim ladder; AIRL and RSC defined by role because the repo never spells them out).
6. **Architecture docs**: fix the `App.jsx` statement; reconcile `docs/ARCHITECTURE.md` after a full read (not done yet); produce a hotspot report outside the repo if the owner wants one.
7. **Coordination and Proof duplicates**: reduce CLAUDE.md and AGENTS.md to one line each plus link, after the tests above pass.
