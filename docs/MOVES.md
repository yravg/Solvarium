# Moves (docs restructure, 2026-10-16, branch docs/restructure)

Old path -> new path. `git log --follow` works for the renames. Code comments and old HANDOFF text that still say the old path are not rewritten.

## Files moved with git mv

| Old | New |
|---|---|
| docs/prds/planlabai.prd.md | docs/requirements/planlabai.prd.md |
| docs/prds/f01-activity-properties-gap.md | docs/requirements/f01-activity-properties-gap.md |
| docs/prds/i18n-human-review.md | docs/requirements/i18n-human-review.md |
| docs/prds/spider-parity-status.md | docs/requirements/spider-parity-status.md |
| docs/prds/spider-windows-gap.md | docs/requirements/spider-windows-gap.md |
| docs/prds/spider-assumed-audit.md | docs/requirements/spider-assumed-audit.md |
| docs/prds/spider-reports-diagrams-parity.md | docs/requirements/spider-reports-diagrams-parity.md |
| docs/prds/agent-planlab-prd.html | docs/requirements/agent-planlab-prd.html |
| docs/prds/spider-baseline-10oct.md | docs/archive/2026-10/spider-baseline-10oct.md |
| docs/prds/spider-e2e-10oct.md | docs/archive/2026-10/spider-e2e-10oct.md |

`docs/prds/README.md` is now a redirect. Kept in docs/prds because tests or generators read the path: spider-commands-status*.md, spider-project-gap-audit.md, four-panel-layout-mock.html, spider-import-map.md, spider-probe-baseline.*, ui-v3/.

Links updated in: STATE.md, .claude/agents/solvarium-manager.md, .claude/commands/continue.md, .claude/prds/schedmate-agent.prd.md, .claude/skills/roadmap-solvarium/SKILL.md, docs/references/design-canvases.md. Not rewritten: comments in app/src and app/scripts that cite `docs/prds/planlabai.prd.md` and similar (cosmetic), generated docs/snapshots, docs/plans/canvas-alignment/schedmate-review.html, and history inside docs/handoff/.

## Split, not moved

| Old | New |
|---|---|
| HANDOFF.md (409 KB) | docs/handoff/2026-09.md, 2026-10-w1.md (1-5 Oct), 2026-10-w2.md (6-12 Oct), 2026-10-w3.md (13-14 Oct); HANDOFF.md is now an index. Text is unchanged (verified line by line), October is cut by week because one October file would be about 390 KB. |
| CLAUDE.md "Commands" test catalogue | docs/architecture/suites.md |
| CLAUDE.md "Architecture": agent and models | docs/architecture/agent.md |
| CLAUDE.md "Architecture": Spider bullets | docs/architecture/spider-engine.md |
| CLAUDE.md "Architecture": everything else | docs/architecture/architecture.md |

## Large generated files

No tracked file under docs/ is above 5 MB (largest: docs/prds/ui-v3/reach.json, 3.3 MB). `docs/prds/ui-v3/live-features.{a,b,c,d}.json` (about 16 MB each, 63 MB total) exist only in the main checkout and were already ignored by docs/prds/ui-v3/.gitignore; the root .gitignore now lists them too. Regenerate: run the crawl-live skill (.claude/skills/crawl-live) against the dev server, save the raw output next to live-report.mjs, then `node docs/prds/ui-v3/live-report.mjs`.
Outside docs/ and left alone (the app demo reads them): app/public/uploads/spider-demo/1km_road_1..5.json, 8 to 9.5 MB each, tracked.

## New

docs/00-START.md, docs/WORKFLOW.md, docs/MOVES.md, docs/requirements/README.md, docs/decisions/ (ADR 0001-0008), docs/architecture/README.md, docs/qa/README.md, docs/archive/README.md, docs/parity/README.md, docs/registry/, tools/registry-check.mjs, area CLAUDE.md files (app/src/agent, analysis, workspace, io, server).
