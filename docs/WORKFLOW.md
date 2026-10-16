# Workflow: how work is filed and built

Short version of the lifecycle; the first-day map is [00-START.md](00-START.md).

## Lifecycle
1. **Idea.** Write it as a problem, not a solution. Owner-level choices become an ADR ([decisions/](decisions/README.md)) once answered.
2. **PRD.** Rows go in a PRD in [requirements/](requirements/README.md) (copy the structure of an existing one). Each row has a stable id, priority (P0-P2), status (done / partial / missing) and the gap in words. Add the PRD to the index table.
3. **Registry row.** Add or update the record in [registry/features.json](registry/README.md): id, title, area, `status: planned` (or `missing`), `prd`, intended `code` and `tests` (when they exist).
4. **Branch / worktree.** Own worktree, sparse (`git worktree add --no-checkout`, `git sparse-checkout set`), off the current main. Claim files with `node tools/coord.mjs claim`, claim the Hub card. Never edit the :33033 main checkout.
5. **Failing test first.** Pure logic as a node suite `app/scripts/test-<topic>.mjs` with an npm script `test:<topic>`; browser smoke as `test-<topic>-ui.mjs` (`test:<topic>-ui`, NOT_IN_CI with the reason). Real-export gates read `AIRL_SPIDER_DIR` / `AIRL_P6_DIR` and SKIP without them; also add a synthetic hand-computed case that runs in CI.
6. **Build.** Least code that passes ([CLAUDE.md](../CLAUDE.md) "Working discipline"). Engine and Spider-engine changes only with a failing test; anything touching AIRL results is option-gated, default off ([ADR 0003](decisions/0003-airl-reference-engine-option-gated.md)).
7. **Gate.** Suites of the touched areas, then `npm test`; `npm run build` and `test:singlefile-size` if the bundle changed; `node tools/registry-check.mjs`.
8. **Register.** Update the registry record (`status`, `code`, `tests`), the PRD row, and for a user-visible item the What's new tour (`node scripts/whatsnew-add.mjs ...`).
9. **Commit.** Own files only; body ends `PRD: T-xx-yy`; trailer `Co-Authored-By: ...`. `node tools/coord.mjs check` first, release the claim after. `board_attach` the commit, `board_report` pass or fail.
10. **Record.** Dated section in the newest [handoff/](handoff/README.md) file, then replace the facts in `STATE.md`. Push the branch; the owner (or the coordinator) merges.

## Naming
| Thing | Convention | Example |
|---|---|---|
| PRD row | `AREA-NNN` (3-letter area, 3 digits) | `RPT-002`, `SCH-014` |
| Windows gap | `W-nn` | `W-69` |
| Workspace feature | `F<nn>` (Spider features), `U<nn>` (shell/utility); file name = id | `F19`, `U04` |
| Hub card | `T-xx-yy` (use these in commits, not PRD row ids) | `T-62-01` |
| Help topic record | `HT-<idx>` from the help audit | `HT-376` |
| ADR | `NNNN-slug.md` | `0003-airl-reference-engine-option-gated.md` |
| npm suite | `test:<topic>`, browser `test:<topic>-ui`, workspace `test:ws-<cluster>` | `test:spider-rsc` |
| Branch | `parity/<stream>` (Spider parity, e.g. `parity/help-wave-A`), `docs/<topic>`, `wt/<track>`, `claude/<name>` | `docs/restructure` |
| Worktree | `E:\devSchedule\wt-<track>`, at most about 5 live | `wt-docs` |
| Handoff section | `## YYYY-MM-DD, <topic>` | `## 2026-10-14, w8-back` |
| Dated reports | `YYYY-MM-DD-<what>.md` in `qa/`, `reviews/`, `references/` | |

## Definition of done
- Behaviour covered by a suite that failed first and passes now; no suite that was green is red because of this change.
- Hard rules kept: input validation at trust boundaries, undo / version save, security checks, accessibility, visible errors. No client data. Strings in `app/src/i18n/ws/` for every language (`test:jsx-literals`, `test:i18n-parity-rows`).
- Assumed rules named as ASSUMED in the file header and the handoff section; unproven items stated as unproven.
- Registry record, PRD row and What's new entry updated; `registry-check` green.
- Own diff reviewed for bloat (unused option, duplicate helper, speculative abstraction) and trimmed.
- Committed and pushed on the branch; handoff section written; `STATE.md` facts replaced; claim and checkpoint released; nothing left running.

## Who owns what
| Who | Owns |
|---|---|
| Owner (Enrico) | decisions, merging to main, push, deploy, real-data gates, sign-offs |
| `tools/coord.mjs` | file claims shared by every worktree; stale claims after 24 h |
| Delivery manager (`solvarium-manager`) | picture of PRDs, deliverables, gate and releases; status and "what next"; never pushes or deploys |
| Hub board | cards (`board_claim`, `board_progress`, `board_report`, `board_attach`) |
| Each agent | its claim, its worktree, its checkpoint (`.checkpoints/<agent>.md`, git-excluded), stopping what it started |

## Spider help parity: audit, registry, suite
1. **Audit.** `docs/parity/spider-help/help-topic-audit-<date>.md` lists each help topic with DONE / PARTIAL / MISSING, evidence and size. It is a static grep audit, so a row is a claim to verify, not proof.
2. **Registry.** Each audited row is a `help-topic` record (`HT-<idx>`): `status`, `spider_ref`, `gap`, `windows`, `code`. A wave picks records by `status` and `size`.
3. **Suite.** A wave closes a record by writing a hand-computed synthetic test (`test:<topic>`), then setting `status` to `done` and filling `code` and `tests`. Where the owner's real exports exist (`AIRL_SPIDER_DIR`), the same behaviour is also checked against them (skips without; say so in the handoff).
4. **Re-audit.** The next audit file replaces statuses from evidence; disagreements between registry and audit are fixed in the registry, with the audit file cited.
Waves run on `parity/help-wave-<letter>` branches and are merged by keep-both (`package.json`, `test.yml`, `ci-suites.mjs`, `features.json`).

## Merging rules
Keep-both in `package.json`, `test.yml`, `ci-suites.mjs` FAST, `App.jsx` mixins and the registry; run the suite list, the build and `test:singlefile-size` before every push. Never commit another agent's WIP. No `pkill -f`, no `rm -rf`.
