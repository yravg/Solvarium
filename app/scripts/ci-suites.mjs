// QA-20 / CODE-15: one list that says where every `test:*` npm script runs.
//   FAST     the gate `npm test` runs (scripts/run-suites.mjs): CLAUDE.md "must stay green" suites without a browser
//   NOT_IN_CI scripts that are deliberately not a step of .github/workflows/test.yml, each with the reason
// scripts/test-ci-suites.mjs fails when a test:* script is neither in test.yml (as `npm run <name>` or as its
// script file) nor in NOT_IN_CI, so a new suite cannot silently stay out of CI.
export const FAST = [
  // chat shell wave 2026-11-09 (docs/architecture/chat-contract.md)
  'test:server-chat', 'test:chat-grounding', 'test:chat-100', 'test:cost-actuals', 'test:cost-control', 'test:delay-events', 'test:claims-chat', 'test:tutorial-manifest', 'test:sched-defects', 'test:activity-list', 'test:progress-sources', 'test:drafts', 'test:review-update', 'test:forensic-chat', 'test:control-kpis', 'test:wf-people', 'test:plan-chat', 'test:agent-run', 'test:chat-billing', 'test:home-chat', 'test:settings-shell', 'test:skilllab', 'test:quality-pages', 'test:key-activate',
  'test:engine', 'test:agent', 'test:model-login', 'test:provider-accounts', 'test:managed-accounts', 'test:system-one', 'test:shell', 'test:proj-format', 'test:agent-sessions', 'test:planner-checks', 'test:skedy-offshore', 'test:jev-scope', 'test:industry-packs', 'test:skedy-b4', 'test:skedy-p5', 'test:skedy-plugin', 'test:skedy-explore', 'test:dcma-strict', 'test:alice', 'test:agent-insights', 'test:agent-memory', 'test:agent-memory-wire', 'test:agent-templates', 'test:agent-apply',
  'test:timeline', 'test:xer', 'test:xer-sync', 'test:plf', 'test:plf-coverage', 'test:p6bp-3', 'test:xer-export', 'test:spider', 'test:xlsx', 'test:contract-core', 'test:new-schedule-core', 'test:progress', 'test:skedy-updates', 'test:projects', 'test:rationale', 'test:client-link', 'test:mpp', 'test:project-folders', 'test:nav-window', 'test:save-undo', 'test:editions', 'test:edition-gating', 'test:ref005', 'test:data-transfer', 'test:table-objects', 'test:arcl', 'test:airl-split', 'test:engine-guards', 'test:engine-rs', 'test:engine-wasm', 'test:desktop-config', 'test:desktop-server', 'test:desktop-update', 'test:storage-dlg', 'test:sprj-login',
  'test:cpm-float-calendars', 'test:p6-parity-gaps', 'test:spider-minute-cpm', 'test:spider-golden', 'test:spider-p6-import', 'test:spider-import-tables', 'test:msp-fields', 'test:spider-tsv-export', 'test:spider-import-portfolio', 'test:spider-floats', 'test:fuse', 'test:fuse-golden', 'test:spider-rsc', 'test:spider-best', 'test:probe-rscA', 'test:spider-avail', 'test:res-skills', 'test:spider-matfund', 'test:prev-version',
  'test:spider-app', 'test:spider-server', 'test:sprj', 'test:agent-spider', 'test:p6-wiring', 'test:generative', 'test:gen', 'test:network',
  'test:roles', 'test:plan-api', 'test:remote-store', 'test:server-releases', 'test:ws-planlab', 'test:benchmark', 'test:deploy-wasm-csp', 'test:mode-tab', 'test:nav-ia', 'test:p6mode', 'test:spidermode', 'test:spidermode-scnf', 'test:spidermode-keys', 'test:audit2-rows', 'test:help-e3-books', 'test:focus-filters',
  // Spider parity run (waves 1-3): every new deterministic suite of the run; the wall-clock gates (nfr-gates, nfr-capacity, nfr-journal, cpm-incremental, perf-subrows) and the env harness (probe-parity) run in CI only
  'test:compare-objects', 'test:portfolio-shared', 'test:portfolio-activity', 'test:spider-noleak', 'test:spider-progress', 'test:aud2-progress', 'test:sch002', 'test:sch003', 'test:dgrid', 'test:ui-l', 'test:sch005-013-007', 'test:spider-varload',
  'test:hammock-min', 'test:teams-level', 'test:spider-interrupt', 'test:satellite', 'test:probe-realexp', 'test:probe-cpmA', 'test:probe-cpmB', 'test:probe-rscB', 'test:probe-mode',
  'test:probe-matcost', 'test:probe-v26', 'test:rcs-relprio', 'test:npv-irr', 'test:funding-cashflow', 'test:adjust-mostlikely', 'test:table-generic', 'test:parity-structs', 'test:parity-structs-props',
  'test:cost-tables', 'test:res-periods', 'test:lob-balance', 'test:gantt-lowerpanes', 'test:audit1-gaps', 'test:window-commands', 'test:script-cmds', 'test:cmd-rega', 'test:cmd-regb', 'test:rpt-parity', 'test:risk-parity', 'test:finmile', 'test:parity-robust',
  'test:p2-scenarios', 'test:export-raster', 'test:cpm-incr-prop',
  'test:gantt-views',
  'test:xlg-reports',
  'test:imex', 'test:storage-targets', 'test:web-viewer', 'test:local-request', 'test:egress', 'test:phone-shell', 'test:feedback-capture', 'test:feedback-server', 'test:fid-lock',
  'test:jsx-literals', 'test:i18n-parity-rows', 'test:analysis-i18n', 'test:help-i18n', 'test:uia', 'test:header-sync', 'test:cli-menu', 'test:ws-deck', 'test:simple-mode', 'test:simple-real', 'test:people-access', 'test:shared-access', 'test:skill-groups', 'test:skills-server', 'test:cli-models', 'test:page-agent', 'test:chat-mentions', 'test:css-raw-ratchet', 'test:ts-ratchet', 'test:ws-pipeline',
  'test:ci-suites', 'test:dead', 'test:rules', 'test:cpm-props', 'test:parse-gate', 'test:product-names', 'test:licences', 'test:ids', 'test:safe',
  'test:design-ui', 'test:b1-atoms',
  'test:fin-lev',
  'test:fin-fin',
  'test:ifc3d',
  'test:transport-client',
  'test:demo-project',
  'test:demo-files',
  'test:demo-feature-coverage',
  'test:fpso-lifecycle-skedy',
  'test:gantt-asgtree',
  'test:gantt-selfields',
  'test:spider-fields-golden',
  'test:risk-fields',
  'test:xlg',
  'test:acumen-risk', 'test:acumen-risk-golden',
  'test:no-client-codes',
  'test:fld-attrs',
  'test:spider-fld-assign',
  'test:schedgen', // T-GEN-01 SchedGen generative scheduling model (generation, learning, enrichment, bridge solv.gen.*)
  'test:whatsnew',
  'test:official-showcases', 'test:value-function', 'test:whatif-value-studio',
  'test:rcpsp-rl', 'test:solve-auto', 'test:app-dialog',
  'test:p6bp',
  'test:p6bp-2',
  'test:p6-alias',
  'test:p6bp-4',
  'test:p6bp-5',
  'test:p6bp-6',
  'test:p6bp-7',
  'test:blank-gantt',
  'test:p6bp-13a',
  'test:p6bp-13b',
  'test:p6bp-dock2',
  'test:p6bp-10',
  'test:p6bp-11',
  'test:p6bp-230',
  'test:p6bp-232',
  'test:p6bp-235',
  'test:p6bp-162',
  'test:p6bp-fix2',
  'test:cpa',
  'test:plg-ext-edits',
  'test:dashboard',
  'test:dashboard-templates',
  'test:dash-gen',
  'test:dash-gen-ai', 'test:dash-auto', 'test:dash-recreate', 'test:dash-stress',
  'test:dashboard-board',
  'test:dashboard-panes',
  'test:dashboard-agent',
  'test:dashboard-addins',
  'test:dashboard-doors',
  'test:dash-styles',
  'test:dash-format',
  'test:dash-forms',
  'test:dash-fixture',
  'test:dash-data',
  'test:dash-interact',
  'test:dash-chart',
  'test:spider-modes',
  'test:release-notes',
  'test:motion',
  'test:aud2-nav',
  'test:benchmark-table',
  'test:aud2-forensic',
  'test:props-windows',
  'test:help-e1-centreqty',
  'test:help-e1-teamengine',
  'test:help-e1-otcost',
  'test:help-e1-teamlag',
  'test:help-e1-mcvalues',
  'test:help-e1-teamfixed',
  'test:help-e1-prodperiods',
  'test:help-e1-centres',
  'test:help-e1-costperiods',
  'test:help-e1-respcost',
  'test:help-e1-eva',
  'test:help-e1-overtime',
  'test:help-e1-cost',
  'test:back',
  'test:spider-eva-bcws',
  'test:rust-check',
  'test:hwd-step7',
  'test:web-landing',
  'test:access-rules',
  'test:portfolio-group',
  'test:portfolio-props',
  'test:print-setup',
  'test:script-hooks',
  // help wave E4 (reports, export, print, workspace options, web, access, transports)
  'test:help-e4-options', 'test:help-e4-reports', 'test:help-e4-export', 'test:help-e4-print',
  'test:help-e4-access',
  'test:help-e4-web',
  'test:help-e4-transport',
  'test:help-e4-params',
  'test:help-e4-storage',
  'test:help-e4-userlist',
  'test:help-e4-tplfile',
  // help wave E4 end
  // help wave C (overloads bar, markers, Spider risk, composable Dashboard)
  'test:wc-overload-bar', 'test:wc-markers', 'test:wc-risk-spider', 'test:wc-model2d', 'test:wc-formula', 'test:wc-dashboard-compose',
  // help wave E2 (plan views)
  'test:e2-links',
  'test:e2-filter-direct',
  'test:e2-paste-recode',
  'test:e2-obs',
  'test:e2-asg-menu',
  'test:e2-gantt-cols',
  'test:e2-formula-table',
  'test:e2-network',
  'test:e2-find',
  'test:e2-formula',
  // docs registry (help-docs block)
  'test:registry',
  'test:prd-record',
  'test:xlg-tracks', // XLG-8 vessel tracks core
  'test:xlg-book', // XLG-233 sync and workbook pane cores
  'test:xlg-vessels', // XLG-234 weather, utilisation, SIMOPS, transit cores + scenario glue
  'test:xlg-cd', // XLG-171..173 CD rule engine
  'test:xlhost', // XLG-231 Solvarium for Excel add-in host: ribbon registry, strings, host logic
  'test:gridcraft', // GridCraft mount: palette keyword, build pin, bridge logic
  'test:cadcraft-pin', // IFC / BIM 3D step 1: CadCraft engine pin, output allow-list, no copyleft, gitignored (real output checks skip without it)
  'test:ocr-text', // OCR-01: a scanned PDF read in the Home chat (stand-in engine), self-hosted engine pin, OCR worker content policy
  'test:ocr-watch', // OCR-02: the OCR update job's pure parts (character error rate, version order, plan, judge)
  'test:pdfcraft', // PDF-01: PdfCraft window F199: release pin and checksum, archive entries, host bridge, kept versions, frame policy
  'test:tutorials-gallery', // F201 Tutorials gallery: tiers by rank, search, cluster groups, video path, every manifest entry drawable by its stage
  'test:review-workflow', // REV-01: review and sign-off rules (signed steps in order, author cannot approve, return with reason, locked approval, checksum binding, revisions, audit)
  'test:bim-panes', // IFC / BIM 3D step 4: Settings cleaning, units (metric / imperial, file units), Project Information statistics, zoom to and locked picks
  'test:site-canvas', // G36 site canvas: block model, snap, ties, sequence, image lock, upload check (type by content, size, pages)
  'test:bim-explorer', // IFC / BIM 3D step 4: Building Explorer trees (four tabs, counts, dots, filter, 100 000 rows) and 3D hide
  'test:bim-scene', // IFC / BIM 3D step 3a: three.js scene of an opened model (bounds, fit, views, render mode, opacity, selection, pick)
  'test:bim-ribbon', // IFC / BIM 3D step 3: F187 ribbon list (ten reference tabs, 96 commands, own icons, matrix rows, stages) and layout cleaning
  'test:bim-engine', // IFC / BIM 3D step 2: src/bim/engine.js on synthetic IFC2X3 / IFC4 / IFC4X3 (tree, psets, qsets, meshes, schema gate; skips without the engine output)
  'test:tracker', // feature tracker: data checks, digest, seed swap
  'test:focus-mode', // Focus mode: header groups shown on/off, panels setting default OFF
  'test:signin-ticket', // GridCraft steps 6 + 7: one-time sign-in ticket for the Milestone hand-off (issue needs project access, expiry, single use, audience, tamper)
  'test:xlg-reportpanes', // XLG-235 F116 by ribbon command, F159 Export center, F160 Activity log
  'test:xlg-demos', // XLG-238 add-in demo projects: build, save, open, solve, the windows' cores read them
  'test:xlg-hostview', // XLG-231 / XLG-237 Field and Contract windows open on the view the ribbon command names (props.cmd)
  'test:xlg-dsv-write', // XLG-33 / 39 / 44 / 49 / 57 / 58 writes into the DSV book (io/xlsxPatch.js), read back by the import reader
  'test:xlg-cdregister', // XLG-167..170 CD register, NTP register, scope, bases, history
  'test:xlg-cdmonitor', // XLG-175..178 time to CD per source, driving path, interfaces
  'test:xlg-cdrisk', // XLG-179..182 risk to CD, LD exposure, disputes, EoT time bars, payments
  'test:xlg-excchecks', // XLG-183..186 Exhibit C checks, submissions, look-ahead
  'test:xlg-rates', // XLG-207..230 vessel profiles and production rates
  'test:xlg-field', // XLG-100..139 field reports and daily monitoring cores
  'test:xlg-dsvgantt', // XLG-20..23 DSV hourly Gantt core
  'test:xlg-dsvrevisions', // XLG-24..31 DSV cut-offs and revision diff
  'test:xlg-dsvlog', // XLG-32..39 DSV logbook and charter
  'test:xlg-dsvregisters', // DSV spool register, tie-ins, punch, fragnet (XLG-50..57)
  'test:xlg-dsvdash', // DSV dashboard, stale check, S-curve (XLG-40..49)
  'test:xlg-rules', // XLG-187..195, 204, 205 standards as Rules: library, merge, editor, tests, packs
  'test:xlg-rules-apply', // XLG-196..203, 206 standards as Rules: bindings, apply preview, unapply, risk, LD, run many, release gates
  'test:xlg-std', // XLG-140..159 report standard cores
  'test:xlg-hlv', // XLG-60..79, 165, 166 HLV book cores
  'test:xlg-plv', // XLG-80..99 PLV book cores
  'test:xlg-bookhealth', // DSV template reader and workbook health check (XLG-58..59)
  'test:xlg-dsvbook-xlsx', // DSV book read from a real xlsx package (XLG-20..59 reader)
  'test:plg-manifest', // PLG-001 extension manifest validator, .solx read / write, local registry
  'test:plg-runtime', // PLG-003 runtime x: descriptors in the palette, Project Window and hotkey sheet; uninstall removes them
  'test:plg-engine', // PLG-030..032 engine-rule host (shim, seeded RNG, budget, output check, fallback) and the ten engine points, hand-computed
  'test:plg-engine-app', // PLG-031 / PLG-033 engine rules in the app: Level menu, Compare rules, Validation group, field column, calc stamp on CSV / XER / report
  'test:plg-handcalc', // engine assurance: PLG-031 replay / Compare, PLG-032 six points, PLG-033 stamp, COM-010 board against a network worked on paper
  'test:plg-packs', // PLG-013 first-party packs: committed .solx = fresh build; each installs on the road demo and changes what it says
  'test:plg-install', // PLG-012 Installed list: consent model, install = one commit, uninstall byte-identical, viewer refused
  'test:plg-commands', // PLG-011 Spider-script commands: palette, ribbon group, row menu; dry run, proposal, Accept = one undo step
  'test:plg-assets', // PLG-010 asset installers tagged by key; install then uninstall leaves every store byte-identical
  'test:plg-schema', // PLG-002 one schema of sol.*: host methods = rows, backings exist, sol.d.ts / AI guide / MCP list, host on a stub app
  'test:server-community', // COM-001 / COM-005 / COM-007 community service: tenant isolation, staff-only channel, status audit, sanitiser, limits, sync, moderation
  'test:community-repro', // COM-003 repro pack: no original name, sandbox CPM equals the source, stable hashes, scopes and options
  'test:community-status', // COM-005 status from the board card, What's new and the switch; Closed never reopened; Release notes posts
  'test:plg-bridge', // PLG-020 frame bridge: handshake checks, requests over MessageChannel, events 20/s, pending rejected on close, crash containment, sol.js < 6 KB
  'test:plg-jscmd', // PLG-021 JS commands in the skill worker with the sol SDK: propose, commit with schedule:write, network / storage / eval refused, budget, palette action
  'test:plg-testkit', // PLG-024 extension test kit: mocked bridge, fixture projects, two runs hashed; the deterministic sample passes, Math.random / clock samples fail
  'test:plg-guard', // PLG-022 scope guard: SCOPE_DENIED, ROLE_DENIED, VIEWER, READ_ONLY_PROJECT, RATE_LIMITED, VALIDATION reached; audit rows x:key@version
  'test:server-ext', // PLG-040 org extension store: versions, deploy, rollback, fork licence, update notices, retention, stranger 404
  'test:plg-public-store', // PLG-060 public store: author profile, submission checks, admin review queue, verified authors, org install, ratings, updates
  'test:plg-store-public', // PLG-060 / PLG-063 screens: storePublic.js clients on the real server, public source in the Store model
  'test:ext-bridge', // solv.ext.* / solv.store.* / solv.book.* bridge tools (server/bridge/extensions.mjs) on the real server
  'test:plg-connectors', // PLG-063 connectors: owner-held sealed secrets, server runs on routine.cadence in the sandbox, connector is the only network, audit per call, kill list
  'test:com-challenge', // COM-010 solver challenge F178: rules in the engine-rule host, orders replayed through plain airl, 400 / 422 refusals, reproducible board
  'test:plg-wasm-rule', // PLG-062 WebAssembly priority.rule: the Rust rule equals its JS twin on j30, imports refused, fuel metering, worker, scan
  'test:plg-shared-runtime', // PLG-061 shared runtime: one .solx in two apps (Solvarium and the Milestone reference adapter), scope checks, an app-neutral core
  'test:plg-policy', // PLG-041 F172 policy: each switch refuses or hides what it says, static scan, boot honours policy and kill list
  'test:plg-hooks', // PLG-042 extension hooks and routines: once per event, no re-entry, stop at T1 with a card, warn only, cadence from triggers
  'test:plg-devtools', // PLG-023 Dev Tools: working copies, tree, editor modes / completion / lint, frame inlining, test kit on the sandbox, Create version, AI context
  'test:plg-buildai', // PLG-050 Build with AI: scripted provider, Jev decision first, candidate checked + scanned + test kit, one repair round, unsafe answers refused
  'test:plg-store', // F171 Store: listings from catalogue + company store + installed, navs, 13 categories, search, works-with, sorts, updates, window wiring, en + id
  'test:mcp-confirm', 'test:mcp-readonly', // CLP-MCP bridge: unknown tool is a protocol error, destructive tools need a one-time confirm, read-only tools change nothing
  'test:mcp', // PLG-051 / PLG-052 MCP: tools from the schema, no write tool, read-only T0, relay tokens + revoke + tab, headless org MCP with audit, extension agent tools
  'test:gds', // GDS Google Drive and Sheets: config gate, Drive / Sheets request shapes on a fake fetch, Sheet diff and apply
  'test:community-model', // COM-002/004/006 community model, client against server/community.mjs on SQLite, offline copy, drafts, repro pack cards, Ask drafts, installable posts
  'test:contract-exhibits', // CT-07 Exhibit A scope view and Exhibit C live checks
  'test:contract-agreement', // CT-07 Agreement + Milestones: sample agreement seed, every UI string key present
  'test:contract-exposure', // CT-07 Exposure + Notices: per-period/milestone exposure, summary, notice periods, malformed contract warning
  'test:contract-data', // CT-04 Contract tab data: forms numbers, Exhibit C defaults pack, Exhibit A per industry pack
  'test:contract-dev', // CT-08 Development folder projects carry a synthetic agreement
  'test:logic-review', // G37 contained / uncontained links, soft flag, driving path
  'test:diff-report', // G40 schedule difference report: deterministic text from the forensic diff
  'test:optimize-screen', // G32 Optimize screen cores: axes, clustering, filter, favourite, table + CSV, compare, metrics, several plans
  'test:server-rs-data',
  'test:server-rs', // RS-SVC.2 Rust API vs the Node API side by side: pipeline answers, route table, shared migrations (SKIP without cargo)
  'test:bridge-rs', // RS-SVC.14 / RS-WASM.6 Rust solvarium-bridge + solvarium-bridge-cli vs Node bridge 1.8.0 (160 tools incl. solv.schedule.solve_auto; SKIP without cargo)
];

const ANALYSIS = 'runs inside test:analysis (scripts/test-analysis.mjs globs test-analysis-*.mjs) in the e2e job';
const RUNNER = 'group alias of scripts/run-tests.mjs (CODE-15); every suite of the group is a CI step or listed here';
const UI = 'browser smoke against a dev server on UI_URL; run locally (CLAUDE.md UI smoke list)';
export const NOT_IN_CI = {
  'test:parity-risk-montecarlo': 'shipped on main (PR #215 era) without a test.yml step; run locally via node scripts/test-parity-risk-montecarlo.mjs',
  'test:parity-risk-montecarlo-ui': 'browser suite for risk Monte Carlo; needs a built app; run locally, not a CI step',
  'test:clean-room-demos': 'runs inside test:demo-files in CI and FAST',
  'test:ui-props:long': 'the 5 minute Bombadil run. .github/workflows/poteto-gate.yml runs the 45 second seeded run. This one is manual or nightly (workflow_dispatch on that workflow with a long job).',
  'test:aside-write-ui': 'browser suite (Playwright): needs npm run build, starts the built app and the API on a throwaway database; run locally',
  'test:design-points-130': 'lane 130 design-points unit suite; run locally and in PR verification before CI workflow update',
  'test:design-points-130-ui': 'lane 130 design-points browser suite (Playwright), starts its own vite and Chromium; run locally',
  'test:chat-billing-ui': 'browser suite, starts its own vite (port 33152) and Chromium; run locally',
  'test:home-chat-ui': UI,
  'test:f194-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:settings-ui': UI + '; start vite with SOLV_API_URL pointing nowhere so no sign-in page shows',
  'test:contract-exposure-ui': 'CT-07 browser smoke (Playwright), needs a dev server (UI_URL); skips without one',
  'test:contract-agreement-ui': UI,
  'test:new-schedule-ui': 'F190 browser smoke (Playwright) on a dev server (UI_URL); skips without one; run locally',
  'test:cpa-ui': 'needs a dev server (UI_URL)',
  'test:f185-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:model-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:f186-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:f187-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:f192-f193-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:dashboard-ui': 'needs a dev server (UI_URL)',
  'test:dashboard-agent-ui': 'needs a dev server (UI_URL)',
  'test:dash-gallery-ui': 'needs a dev server (UI_URL)',
  'test:dash-recreate-ui': 'needs a dev server (UI_URL) and a browser',
  'test:dashboard-addins-ui': 'needs a dev server (UI_URL)',
  'test:dash-styles-ui': 'needs a dev server (UI_URL)',
  'test:dash-forms-ui': 'browser suite, starts its own vite (port 33097) and Chromium',
  'test:dash-format-ui': 'needs a dev server (UI_URL)',
  'test:favs-ui': 'browser suite, needs a dev server (UI_URL)',
  'test:home-tab-ui': UI,
  'test:aside-defects-ui': UI,
  'test:home-od-ui': UI,
  'test:phone-shell-ui': UI,
  'test:cli-menu-ui': UI,
  'test:ws-deck-ui': UI,
  'test:simple-mode-ui': UI,
  'test:simple-mode-e': UI,
  'test:simple-real-ui': UI + '; opens the first P6 file of the local Project folders library (gitignored), SKIP without one',
  'test:phone-cards-ui': UI,
  'test:people-access-ui': UI,
  'test:skills-ui': UI,
  'test:cli-models-ui': UI,
  'test:page-agent-ui': UI,
  'test:chat-mentions-ui': UI,
  'test:home-pane-ui': UI,
  'test:home-thread-ui': UI,
  'test:pane-fit-ui': UI,
  'test:session-rail-ui': UI,
  'test:solvamods-ui': UI,
  'test:montecarlo': ANALYSIS, 'test:mc-benchmark': ANALYSIS, 'test:submittal': ANALYSIS, 'test:risk-correlation': ANALYSIS,
  'test:risks': ANALYSIS, 'test:costrisk': ANALYSIS, 'test:scenarios': ANALYSIS, 'test:analysis-ui': ANALYSIS,
  'test:p6-toolbars-ui': UI,
  'test:e2e': 'alias of the four test-e2e-*.mjs flows, each its own step in the e2e job',
  'test:desktop-e2e': 'needs the built Windows installer; .github/workflows/desktop.yml runs it after cargo tauri build',
  'test:paddle-sandbox': 'optional live Paddle sandbox ping (PADDLE_API_KEY); SKIPs without keys. Offline signing/verify covered by test:billing-providers',
  'test:models-ui': UI + '; needs a connected model provider',
  'test:save-undo-ui': UI, 'test:uiwire-ui': UI, 'test:first-run-ui': UI,
  'test:ui-parity': UI + '; also needs a Spider 1km_road_*.json in the Project folders shelf (SKIPs without) and docs/prds/four-panel-layout-mock.html',
  'test:ws-c01-ui': UI, 'test:table-generic-ui': UI, 'test:ws-c02-ui': UI, 'test:ws-c03-ui': UI, 'test:ws-c04-ui': UI, 'test:dgrid-ui': UI, 'test:e2-ui': UI, 'test:ui-l-ui': UI, 'test:ws-c05-ui': UI,
  'test:ws-c06-ui': UI, 'test:ws-finui-ui': UI, 'test:ws-c07-ui': UI, 'test:ws-s-console-ui': UI, 'test:ws-c08-ui': UI, 'test:ws-c09-ui': UI, 'test:edition-gating-ui': UI, 'test:pbs-ui': UI, 'test:login-ui': UI, 'test:dist-ui': UI, 'test:navtree-ui': UI, 'test:access-import-ui': UI, 'test:ws-c10-ui': UI,
  'test:table-sets-ui': UI, 'test:table-analysis-ui': UI, 'test:table-cells-ui': UI, 'test:table-views-ui': UI, 'test:table-raw-ui': UI, 'test:f01-data-ui': UI, 'test:f01-pages-ui': UI, 'test:f01-res-ui': UI, 'test:f23-additional-ui': UI,
  'test:ws-c06-ui': UI, 'test:ws-finui-ui': UI, 'test:ws-c07-ui': UI, 'test:ws-s-console-ui': UI, 'test:ws-c08-ui': UI, 'test:ws-c09-ui': UI, 'test:edition-gating-ui': UI, 'test:pbs-ui': UI, 'test:login-ui': UI, 'test:dist-ui': UI, 'test:navtree-ui': UI, 'test:access-import-ui': UI, 'test:ws-c10-ui': UI, 'test:acc-ui': UI, 'test:proj-format-ui': UI,
  'test:table-sets-ui': UI, 'test:table-analysis-ui': UI, 'test:table-cells-ui': UI, 'test:table-views-ui': UI, 'test:f01-data-ui': UI, 'test:f01-pages-ui': UI, 'test:f01-res-ui': UI, 'test:f23-additional-ui': UI,
  'test:agent-dock-ui': UI, 'test:ws-c11-ui': UI, 'test:ws-c12-ui': UI, 'test:uia-ui': UI, 'test:ws-pls-ui': UI, 'test:ws-w1-ui': UI, 'test:ws-w2-ui': UI, 'test:nav-ia-ui': UI, 'test:p6bp-ui': 'needs a dev server', 'test:ws-w3-ui': UI,
  'test:gantt-views-ui': UI,
  'test:xlg-ui': UI,
  'test:xlg-book-ui': UI,
  'test:xlg-contract-ui': UI,
  'test:xlg-dsv-ui': UI,
  'test:xlg-rules-ui': UI,
  'test:fin-lev-ui': UI,
  'test:fin-rep-ui': UI,
  'test:varload-ui': UI + '; Playwright smoke, needs a served app (UI_URL)',
  'test:imex-ui': UI + '; I-05 / I-06 need the dev server started with SCHEDMATE_TARGETS_FILE and SCHEDMATE_WEB_FILE set to scratch files (they fail without)',
  'test:planlab-tab-ui': UI + '; Spider 1km_road_*.json from the Project folders shelf (SKIPs without)',
  'test:gantt-assign-ui': UI + '; Playwright smoke on a synthetic Spider file and the 1km_road_5 demo (needs a served app, UI_URL)',
  'test:wc-ui': UI + '; Playwright smoke of help wave C on the 1km_road_5 demo (overload bar, marker, Spider risk tab, Dashboard element; needs a served app, UI_URL)',
  'test:help-e1-ui': UI + '; Playwright smoke of help wave E1 on the 1km_road_5 demo (overtime and a resource cost period change the cost roll-up; needs a served app, UI_URL)',
  // the benchmarks and real-file gates of the 5 Oct merge: they read the owner's datasets (OneDrive P6 / Spider folders), minutes each
  'test:bench-psplib': 'benchmark on the owner\'s planlabai_dataset (AIRL_PSPLIB_DIR); bench.yml / owner machine',
  'test:bench-psplib-search': 'benchmark (seeded search) on the owner\'s planlabai_dataset; owner machine',
  'test:bench-spider': 'benchmark on the owner\'s Spider exports (AIRL_SPIDER_BENCH_DIR); owner machine',
  'test:spider-parity': 'nightly Spider parity (golden + rsc on the owner\'s exports, AIRL_SPIDER_DIR + AIRL_SPIDER_MAP; SKIP without); scripts/nightly-local.mjs on the owner machine',
  'test:spider-parity24': 'Spider parity on the 24 road/CS samples (levelled rows vs Spider\'s own exports; needs the owner\'s Spider pack, AIRL_SPIDER_PACK; SKIP without)',
  // CODE-15 / T-08-14: shortcuts over the suites above (scripts/run-tests.mjs runs them in parallel); every suite they run is its own CI step
  'test:fast': RUNNER, 'test:fast-serial': 'alias of npm test (scripts/run-suites.mjs, the FAST gate one by one); its suites are CI steps',
  'test:g:engine': RUNNER, 'test:g:agent': RUNNER, 'test:g:io': RUNNER, 'test:g:workspace': RUNNER, 'test:g:server': RUNNER, 'test:g:analysis': RUNNER, 'test:g:ui-browser': RUNNER, 'test:g:perf': RUNNER,
  'test:ifc3d-ui': UI + '; I-09 3D IFC viewer on a synthetic IFC',
  'test:scenarios-all-files': 'the real-file what-if gate (P1 / P2 XER, Spider JSON, PSPLIB); reads the owner\'s OneDrive files, minutes per file',
  'test:fin-fin-ui': UI,
  'test:a11y-audit-ui': UI + '; axe-like rules + keyboard walk over all 102 windows on synthetic data',
  'test:motion-ui': UI + '; exit copies and the sliding tab underline of util/motion.js on synthetic elements',
  'test:xfer-ui': UI + '; I-05 / E-06 upload through the server (fake FTP and ssh2, organisation API stubbed with page.route); needs SCHEDMATE_TARGETS_FILE on the dev server',
  'test:tree-window-ui': UI + '; W7 project tree on the shipped 1km_road_5 demo',
  'test:demo-ui': UI + '; clean profile: landing / Projects demo shelf / tutorial / Benchmark lead to 1km road #5 (9 MB file, timed)',
  'test:resmat-gantt-ui': UI + '; expandable Resource / Material Gantt on the built-in Spider demo 1km road #5 (catalog SP-ROAD-5)',
  'test:demoinputs-ui': UI + '; clean profile: Risk / Time-cost / Reports with no project open 1km road #5, the Riverside demo switch keeps the sample',
  'test:aud2-nav-ui': UI + '; audit v2 T-A1 / T-A2 / T-A3: no tab switches the project, a project link survives a fresh browser and a reload, one 404 screen',
  'test:main-bugs-ui': UI + '; the composer wraps, the score matches, a crashing screen stays in its screen',
  'test:whatsnew-ui': UI + '; what is new tour: start on the 1km road #5 demo, walk five updates, Esc closes, the unseen counter drops',
  'test:props-windows-ui': UI + '; wave B: resource properties and a department on the Resource Gantt in the 1km road demo, the edit sticks and Undo reverts it',
  'test:back-ui': UI + '; W7 Back / Forward on Spider Demo 1km road #5 (Projects demos shelf)',
  'test:gantt-diagrams-ui': UI + '; W7 diagram strip under the Gantt (Diagrams menu, Spider default panes) on the 1km road #5 demo and DEMO-J30',
  'test:esc-window-ui': UI + '; W8 Esc closes the topmost floating window (focus anywhere, text fields and menus keep their Esc) on the 1km road #5 demo',
  'test:login-req-ui': UI + '; W8 login prompt only where a requirement is declared: 1km road #5 opens straight, synthetic organisation with and without requirement / grant',
  'test:benchmark-ui': UI + '; Playwright end-to-end verification of dedicated Benchmark tab (#tab=benchmark) and floating F212 window',
  'test:unit': RUNNER,
  'test:browser': UI + '; alias for test:benchmark-ui lane browser gate',
  'test:rust-analysis-parity': 'Item #140 Rust analysis crate parity & warm speed gate; needs release solvarium CLI + WASM bundle (run locally / dedicated Rust gate)',
  'test:rust-io-schedgen-parity': 'Item #140 Rust io + schedgen crates parity & warm speed gate; needs release solvarium CLI + WASM bundle (run locally / dedicated Rust gate)',
  'test:rust-bridge-parity': 'Item #140 Wave 2C Rust solvarium-bridge crate parity & warm speed gate; needs release solvarium-bridge binary (run locally / dedicated Rust gate)',
  'test:solver-plugins': 'needs compiled Rust solvarium-server binary + python3 runtime; run via npm run test:solver-plugins (Wave 2D E2E)',
  'test:app-dialog-ui': UI + '; Item 179 Playwright E2E verification of app-owned Cancel/Delete & Prompt dialogs',
  'test:pred-text': 'Track 8 predecessor text unit suite; run locally and in PR verification before CI workflow update',
  'test:planner-journeys-e2e-ui': 'Track 8 Aside Playwright planner journeys (five flows, 1440x900 + 390x844); starts its own vite preview; run locally',
  'test:parity-risk-montecarlo': 'Track 5 Monte Carlo / tornado unit suite; run locally and in PR verification before CI workflow update',
  'test:parity-risk-montecarlo-ui': 'Track 5 Aside Playwright risk Monte Carlo UI; starts its own vite preview; run locally',
};
