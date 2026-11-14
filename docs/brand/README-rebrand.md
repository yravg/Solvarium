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
- Still open: SolvaRisk / SolvaForensic / SolvaHealth / SolvaCost / SolvaDrag descriptors live in the tab tooltip, not the ribbon label (header height); Agent, Reports, Import and Gantt tabs keep their plain names with the brand in the tooltip. Trademark search. Roll out the rest per `solvarium-engine-suite.md`.

## Second pass (wt/brand2)
- Models tab: new SOLVERS card (`models-solvers`): SolvaCPM (critical path), SolvaLevel (AIRL), SolvaOpt (AIRL, NSGA-II, DFPA), SolvaSpider (Spider-compatible CPM and RSC), SolvaGen (generative what-if scheduling), each with a one-line descriptor (EN + ID). Keys `modelsetuptab.solver*`.
- Tab and ribbon labels: Risk -> SolvaRisk, Forensics -> SolvaForensic, Time-Cost -> SolvaCost, Drag Lab -> SolvaDrag, Assurance -> SolvaHealth (`ws.tab.*`, brand words are the same in ID). Tooltips (`ws.hdr.h_*`) carry the descriptor: "Schedule risk analysis", "Delay analysis", "Time-cost trade-off", "Schedule quality, DCMA 14", plus SolvaGantt and SolvaReport. Window titles of F07, F16, F43, F47, F66, F72, F80, F85 start with SolvaGantt / SolvaImport / SolvaRisk / SolvaReport / SolvaTL / SolvaScenario / SolvaHealth.
- Header: Optimize keeps its short word; tooltip "SolvaOpt (schedule optimiser): ..."; Level tooltip "SolvaLevel (resource levelling, AIRL)"; search popover heading "SolvaOpt search (schedule optimiser)".
- Status bar: the version stays whole (flex none, title tooltip), project name and stamp truncate with an ellipsis; at 1024 px the version, bell and stamp stay readable (screenshots `E:/orca/brand2/statusbar-*.png`).
- Tests: `test-ids` (SolvaCost label), `test-a11y-i18n` (brand words are not translated), `test-spider-ui` (calc stamp says Solvarium), `nav-lib.mjs` accepts the new tab names.
- Not done: SolvaLook, SolvaLogic, SolvaTL, SolvaBench have no screen of their own to title (their features sit inside Gantt / Data / TL window); the remaining feature names (F01..F85) other than the eight above.
- `docs/` history, HANDOFF and CHANGELOG entries keep the old name as a record.

## Third-party names (2026-11-14, before public launch)
Primavera, Oracle, Spider Project, Acumen, Deltek, Microsoft Project and Excel appear in the app as file-format and compatibility words. Rules for the app, the site, ads and posts:
- Use the name only to say what Solvarium reads or writes ("opens P6 XER files", "imports Spider Project files"). Plain words, never their logos, colours or screenshots of their products.
- No claim of partnership, certification, endorsement or replacement ("P6-certified", "official", "the P6 killer"). A benchmark names the tool and the setting it was run with, and links the method so anyone can rerun it.
- The public pages carry the notice `landing.marks` (Landing.jsx, EN + ID): the names are their owners' trademarks and Solvarium is not affiliated with or endorsed by them.
- Have counsel read the launch page and the first ads before money is spent on them.
