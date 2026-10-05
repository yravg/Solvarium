# Rebrand note: SchedMate / AIRL to Solvarium

Owner decision 2026-10-05. Brand sheet: `solvarium-brand.html`; module map: `solvarium-engine-suite.md`.
**Trademark search is still open** (USPTO / WIPO classes 9 and 42; solvarium.com belongs to someone else). Nothing here claims a registered mark; use plain "Solvarium", no (R) or TM claim until it clears.

## Changed (display strings only)
- App title (`app/index.html`, single-file build `scripts/build-singlefile.mjs`): "Solvarium – Project Scheduling & Planning Software"; favicon and header mark are the brand SVG (`public/favicon.svg`, `src/views/BrandMark.jsx`); header lockup = mark + "Solvarium", tagline as tooltip.
- Default theme accent: Teal #0ea5a4 (was terracotta #D9482B), tokens in `src/styles.css` and `workspace/logic/a11y.js` kept equal. Light chrome unchanged (Q-UI-1); the dark header island keeps its green-black ink.
- Landing: H1 "Plan and schedule with every solver in one platform." (EN + ID), one-liner, mark + tagline, brand chart colours.
- i18n EN/ID/ws and the other locale files, help guides, legal drafts, sign-in and invite e-mails, share e-mail, billing descriptions, report/Excel/PDF footers (`Solvarium 1.1.0`), published-plan pages, offline HTML, API title, server console lines, deploy/README headings, `start.bat` / `stop.bat` text.
- Solver names: levelling is "SolvaLevel (AIRL)" (header button, view chip, KPI status "SolvaLevel · AIRL", scenario/what-if plan labels), optimiser result "SolvaOpt · AIRL" (KPI status, undo toast), Spider run "SolvaSpider · RSC", CPM plan "SolvaCPM". Agent system prompt calls itself SolvaAgent.
- Docs: `README.md`, `app/README.md`, `CLAUDE.md` title, `STATE.md` header line.
- Benchmark page generator `app/scripts/bench-engines-html.mjs` (SolvaBench wording, brand colours); `docs/snapshots/2026-10-05-engine-benchmark.html` regenerated.

## Deliberately left
- Code identifiers, file and folder names, repo name `yraverageSchedMate`, Hub project id, npm package `airl-scheduling-engine`, env vars `SCHEDMATE_*`, localStorage / IndexedDB keys, API routes, test names, XER / Spider export field names, file `kind` values (`schedmate-notes`, `schedmate-progress`), `ext.schedmate` data, `SchedMate Scripts` font family id.
- Stored-data strings: the acceleration memo prefix `SchedMate <rev> | measure ...` (patched into XER task memos and parsed back), calendar `PRODID`, the `system` author name in wiki/skills pages already saved in projects.
- Technical algorithm names AIRL, NSGA-II, DFPA, CPM, RSC, RCPSP, PSPLIB stay visible as descriptors.
- Trusted engine files (`engine.js`, `arcl.js`, `analysis/parity/*`): untouched.
- Source comments that say SchedMate, and the machine-translated locale glossary lists (the glossary now keeps "Solvarium" untranslated).
- Not yet done: per-tab "SolvaX (descriptor)" labels on every screen (Models tab list, Risk, Forensic tab titles). Roll out per `solvarium-engine-suite.md` rollout order, steps 2 and 3.
- `docs/` history, HANDOFF and CHANGELOG entries keep the old name as a record.
