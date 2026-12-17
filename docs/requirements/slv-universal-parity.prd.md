# PRD: `.slv` Universal Spider-Superset Engine & Global OpenXER Parity (`SLV-01`..`SLV-48`)

- **Owner:** Enrico
- **Date:** 2026-12-17
- **Architecture:** [../architecture/slv-universal-engine.md](../architecture/slv-universal-engine.md)
- **Plan:** [../plans/slv-universal-parity.plan.md](../plans/slv-universal-parity.plan.md)
- **Roadmap:** [../roadmap/slv-universal-parity.md](../roadmap/slv-universal-parity.md)
- **Design Canvas:** [../design/slv-universal-parity-canvas/project/Main.dc.html](../design/slv-universal-parity-canvas/project/Main.dc.html)
- **Prior Baseline:** [openxer-p6-parity.prd.md](./openxer-p6-parity.prd.md) (`PXO-01`..`PXO-68`)

> **Feature ID Convention:** Every requirement row uses stable IDs `SLV-01`..`SLV-48` (matching `tools/prd.mjs` and `scripts/prd_status.mjs`). On `/spec-to-canvas` boards, the same IDs appear in compact form `SLV01`..`SLV48` inside `.sid`, `data-feature`, and `.newtag`/`.parttag` badges to satisfy `lint_boards.mjs` (`^[A-Z]{1,4}\d{2,4}$`).
> **Permanent Screen ID Allocation:** `F209`–`F211` exist on `main`; **`F212`** (`Engine Benchmark`, PR `#73` / `#79`), **`F213`** (`Enterprise Dictionaries`, PR `#80`), and **`F214`** (`EPS & Multi-Project Workspace`, PR `#81`) are all registered in `app/src/workspace/catalog.js` and `app/scripts/fid-lock.json` and pass `npm run test:registry`.
> **Totals (Waves A–D Complete, PRs `#76`–`#81`):** **48 requirements** — **48 `done`**, **0 `planned`**, **0 `partial`**, **0 `missing`** across 4 build waves (Wave A: 15, Wave B: 16, Wave C: 7, Wave D: 10), closing all 8 previously-`partial` and 2 previously-`deferred` `PXO` rows (`68/68` `PXO` `done`) globally across all primary project formats.

---

## Merged PRs & Permanent Screens (`#76`–`#81`)

| PR | Commit SHA | Wave / Scope | Permanent Screens Built |
|---|---|---|---|
| `#76` | `c2c85b28d` | Stage 1: `.slv` (`SLV1`) architecture, plan, roadmap, PRD (`SLV-01`..`SLV-48`), 5 `/spec-to-canvas` boards (13 states) | — |
| `#77` | `786387325` | Wave D Part 1: Format-universal `solv.changes.apply`, 71 new `solv.*` tools (`156` total, `18/18` OpenXER domains), 3 universal playbooks (`14` total), 5 clean-room `F206` multi-format skills | `F173`, `F206` (extended) |
| `#78` | `4a8a524d3` | Wave A: Rust `SLV1` Full-Solvarium engine (10 typed domains + `SourceEnvelope` + 7 Rust adapters), in-place `solvarium-sprj`/`solvarium-xer`/`solvarium-p6-cpm`/`solvarium-wasm`, `test-p6-golden.mjs` on Rust WASM, `slvBench.js` (`1k`/`10k`/`35k`) | `engine-rs/` |
| `#79` | `29f2e1e06` | Wave A-Bench: Wire `1k`/`10k`/`35k` Rust `ScaleArena` & 6-format `.slv` benchmarks into live `F212` Benchmark tab & `npm run bench` | **`F212`** (extended) |
| `#80` | `70b2ba98e` | Wave B: `.slv` interchange (`File`/`F12`/`F16`), Conflict Policy modal (`PXO-03`), `Undo Last Import` (`PXO-04`), Multi-sheet Universal XLSX + diff (`PXO-06`), Multi-baseline export (`PXO-09`), `F213` Enterprise Dictionaries (`PXO-27`/`31`/`34`), 2nd editable Activities view + `P6BP` Table/Gantt (`PXO-52`), 4 P6 menubar fixes | **`F213`**, `F12`, `F16`, `F17`, `F209`, `P6BP`, Gantt |
| `#81` | `9589109c0` | Wave C: `PXO-08` Shared Workspace Dictionaries (`store.js`, `F213` Shared tab, Rust `solvarium-server` persistence), `PXO-59` `F214` EPS Hierarchy / Multi-Project side-by-side editable Activities & Gantt + External Links, `solvarium-server` clippy fix (`0` warnings) | **`F214`**, `F213` (Shared tab), `solvarium-server` |

---

## Screen & Board Mapping

| Board | Screen ID | Solvarium Surface | Wave(s) | PRD Rows |
|---|---|---|---|---|
| `SLV-01` | `F12` / `F16` | Universal `.slv` (`SLV1`) Format, Multi-Format Import/Export, Conflict Policy (`keep`/`update`/`copy`), Undo Last Import & Multi-Sheet XLSX Diff | Wave A, Wave B | `SLV-01`..`SLV-12` (12 rows) |
| `SLV-02` | `F213` | Enterprise Dictionaries (`F213`: Step Templates, 5-Tier Effective-Dated Rates, Hierarchical Cost Accounts, Project Expenses & Shared Workspace Dictionaries) | Wave B, Wave C | `SLV-13`..`SLV-21` (9 rows) |
| `SLV-03` | `F214` / `P6BP` / Gantt | EPS Hierarchy, Multi-Project Side-by-Side Activities & 2nd Editable Activities View / Bottom Table & Gantt | Wave B, Wave C | `SLV-22`..`SLV-29` (8 rows) |
| `SLV-04` | `F212` | Universal Engine Benchmark (`F212` 10k/35k Scale & Multi-Format Rust Corpus Parity) | Wave A | `SLV-30`..`SLV-38` (9 rows) |
| `SLV-05` | `F173` / `F206` | Format-Universal CLI/MCP Full CRUD Parity, `.slv` Changeset Bridge & Multi-Format Skills | Wave D | `SLV-39`..`SLV-48` (10 rows) |

---

## Requirements

### Domain 1 — `.slv` (`SLV1`) Canonical Format & Multi-Format Interchange (`SLV-01`..`SLV-12`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SLV-01 | Wave A | F12 / F16 | SLV-01 | Canonical `.slv` (`SLV1`) ZIP+JSON container and unified Spider-superset `SlvProject` IR in `solvarium-core` covering full Spider, P6/OpenXER, MSPDI, JSON, and XLSX semantics. | done | `solvarium-core` encodes/decodes a full-featured `SlvProject` to deterministic `SLV1` bytes with verified SHA-256 checksums and 0 field loss in `cargo test --release`. |
| SLV-02 | Wave A | F12 / F16 | SLV-01 | Lossless Source Preservation Envelope (`envelope/`) inside `.slv` embedding untouched `.sprj` tag streams, `.xer` `%T` tables, P6/MSPDI XML trees, and JSON extension tables. | done | Round-tripping any foreign fixture through `.slv` retains 100% of unknown tables, tags, attributes, and unmapped rows on foreign export. |
| SLV-03 | Wave A | F12 / F16 | SLV-01 | In-place `solvarium-sprj` lossless `.sprj` ↔ `.slv` parser, writer, and round-trip bridge (zero parallel parsers). | done | `solvarium-sprj` converts `.sprj` → `SlvProject` → `.sprj` preserving all Spider activities, volumes, crews, cost centres, multi-WBS, access metadata, and unknown tags. |
| SLV-04 | Wave A | F12 / F16 | SLV-01 | In-place `solvarium-xer` lossless `.xer`, P6 `.xml` (`APIBusinessObjects`), MSPDI `.xml`, `.mpp` probe, and multi-sheet `.xlsx` ↔ `.slv` bridges. | done | All 5 foreign formats decode to `SlvProject` and export back cleanly via `solvarium-xer` without parallel JS/Rust parser duplication. |
| SLV-05 | Wave A | F12 / F16 | SLV-01 | Expose universal `.slv` codec, foreign import/export, and scheduling doors via `solvarium-wasm` and `app/src/engine/engineApi.js` while preserving `?engine=js` oracle fallback. | done | `engineApi` runs Rust WASM by default for all `.slv` operations and switches cleanly to JS oracle when `?engine=js` is set. |
| SLV-06 | Wave B | F12 / F16 | SLV-01 | Wire `.slv` Open, Save, Import, and Export into File menu, `F12` Export, and `F16` Import dialogs alongside `.sprj`, `.xer`, XML, JSON, and XLSX. | done | Opening, editing, saving, and re-opening a `.slv` file from File menu, `F12`, and `F16` preserves all schedule, baseline, and dictionary state with 0 pageerrors. |
| SLV-07 | Wave B | F16 | SLV-01 | Explicit import modes (`Create New`, `Replace Existing`, `Merge/Update`) with per-dictionary conflict policy modal (`keep` / `update` / `copy`) across all formats (closes `PXO-03`). | done | Selecting `Merge/Update` on any format displays colliding calendars, resources, codes, and UDFs with per-dictionary `keep`/`update`/`copy` actions and applies them accurately. |
| SLV-08 | Wave B | F05 / F16 | SLV-01 | Dedicated transactional `File > Undo Last Import` menu command restoring pre-import project and workspace dictionary rollback snapshot in one click (closes `PXO-04`). | done | Clicking `File > Undo Last Import` after any format import restores exact pre-import project and dictionary state atomically. |
| SLV-09 | Wave B | F12 / F16 | SLV-01 | Multi-sheet universal / P6 XLSX (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`/`SPRJ` tabs) round-trip workbook with field-by-field diff preview before commit (closes `PXO-06`). | done | Exporting and re-importing a modified multi-sheet XLSX shows exact per-row added/modified/deleted field diffs and commits cleanly with single Undo. |
| SLV-10 | Wave B | F12 / F209 | SLV-01 | Multi-baseline export: native Project + Primary/Secondary/Tertiary baselines in `.slv` and multi-baseline `PROJECT` rows in XER, P6 XML, and JSON (closes `PXO-09`). | done | Exported `.slv`, `.xer`, P6 XML, and JSON carry Project + User Baselines and re-import all assigned baseline slots intact. |
| SLV-11 | Wave B | P6 Menu | SLV-01 | Wire remaining P6 menubar loose ends: `View > Progress Line` (`dxBarButtonProgressLine`), `View > Lock the Toolbars`, `File > Refresh Data`, and `Tools > Summarize`. | done | All 4 P6 menubar items execute live actions (no greyed/no-op stubs) and pass `npm run test:p6mode`. |
| SLV-12 | Wave A | F16 | SLV-01 | Universal format auto-detection and encoding sniff (UTF-8, Windows-1252, Windows-1251, GB18030) across all 7 formats inside `solvarium-core`/`solvarium-xer`. | done | Feeding UTF-8, Cyrillic ERMHDR, Western European, or GB18030 fixtures auto-detects format and encoding with 0 mojibake. |

### Domain 2 — Enterprise Dictionaries (`F213`) & Shared Workspace Store (`SLV-13`..`SLV-21`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SLV-13 | Wave B | F213 | SLV-02 | Register permanent screen `F213` (`Enterprise Dictionaries`) in `app/src/workspace/catalog.js` and `fid-lock.json` with floating window, favourite star, and `r=F213` URL restore. | done | Opening `F213` from Enterprise menu or `?r=F213` mounts the floating/dockable window, toggles favourite star, and passes `npm run test:registry`. |
| SLV-14 | Wave B | F213 | SLV-02 | Enterprise Step Templates dictionary tab in `F213` (create, edit, duplicate, delete weighted step templates) persisted in `.slv` (closes `PXO-27`). | done | Creating/editing weighted step templates in `F213` persists across reload and `.slv`/`.xer` round-trip. |
| SLV-15 | Wave B | F213 / P6BP | SLV-02 | Bulk `Assign > Steps` command applying a Step Template across multiple selected activities in one atomic Undo step (closes `PXO-27`). | done | Selecting N activities and running `Assign > Steps` attaches template steps to all N activities and rolls back all N in one Undo. |
| SLV-16 | Wave B | F213 / F17 | SLV-02 | 5-tier effective-dated `RSRCRATE` & Spider multi-component cost-rate editor (Price/Unit 1..5 / Rate Tables A–E, effective dates, overtime factor) (closes `PXO-31`). | done | Editing multi-tier effective-dated rates in `F213`/`F17` updates assignment cost rollups per effective date window and round-trips through `.slv`/`.xer`/MSPDI. |
| SLV-17 | Wave B | F213 / F17 | SLV-02 | Role dictionary & per-resource shift calendar editor integrated with `TT_Rsrc` resource-dependent scheduling and `rate_source` (`resource`/`role`/`override`) (closes `PXO-31`). | done | Assigning a role or shift calendar in `F213`/`F17` drives `TT_Rsrc` dates and rate lookup accurately on F9. |
| SLV-18 | Wave B | F213 | SLV-02 | Hierarchical Cost Accounts (`ACCOUNT` / Spider Cost Centres) tree editor with parent/child indent/outdent, codes, and budget rollups (closes `PXO-34`). | done | Creating nested Cost Accounts in `F213` updates parent/child hierarchy, assigns to expenses/activities, and round-trips through `.slv`/`.xer`. |
| SLV-19 | Wave B | F213 / F32 | SLV-02 | Project-wide Expenses register tab in `F213` aggregating all activity expenses by Cost Account, accrual type, and budgeted/actual/remaining cost with inline & bulk edits (closes `PXO-34`). | done | Filtering and editing expenses in `F213` updates activity expense rows and project cost totals immediately with Undo. |
| SLV-20 | Wave C | F213 | SLV-02 | Shared Workspace Enterprise Dictionaries (`schema 3` equivalent in `.slv` workspace store: calendars, resources, roles, codes, UDFs, cost accounts, step templates, curves) (closes `PXO-08`). | done | Modifying a shared dictionary entry in Workspace scope reflects across all linked projects in the workspace store without duplicating definitions. |
| SLV-21 | Wave C | F213 | SLV-02 | Cross-project dictionary usage tracking ("Where Used" counts, safe-delete guards) and per-project-to-shared workspace migration tool (closes `PXO-08`). | done | Attempting to delete a referenced shared dictionary entry is blocked with exact project/activity usage list until reassigned or detached. |

### Domain 3 — EPS Hierarchy (`F214`), Multi-Project Editing & Dual Activities Views (`SLV-22`..`SLV-29`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SLV-22 | Wave C | F214 | SLV-03 | Register permanent screen `F214` (`EPS & Multi-Project Workspace`) in `app/src/workspace/catalog.js` and `fid-lock.json` with floating window, favourite star, and `r=F214` URL restore (closes `PXO-59`). | done | Opening `F214` from Enterprise/Projects menu or `?r=F214` mounts the window cleanly and passes `npm run test:registry`. |
| SLV-23 | Wave C | F214 | SLV-03 | EPS hierarchy tree editor (create, rename, reorder, indent/outdent EPS nodes; assign responsible manager & project defaults; move projects across EPS nodes) (closes `PXO-59`). | done | Reorganizing EPS nodes and moving projects persists in workspace store and survives reload with 0 orphaned projects. |
| SLV-24 | Wave C | F214 | SLV-03 | Open and edit multiple projects side-by-side in one unified Activities workspace across heterogeneous formats (`.slv`, `.sprj`, `.xer`, P6 XML, MSPDI XML, JSON) (closes `PXO-59`). | done | Opening 2+ projects simultaneously allows inline activity edits per project with isolated dirty flags and clean multi-project save. |
| SLV-25 | Wave C | F214 | SLV-03 | Portfolio-level rollups in EPS tree (summarized start/finish, makespan, total float, BAC/BCWS/BCWP/ACWP, DCMA health score) and multi-project F9 schedule run (closes `PXO-59`). | done | Running multi-project F9 recalculates all open projects in Rust and refreshes EPS node summary KPIs accurately. |
| SLV-26 | Wave B | U02 / Gantt | SLV-03 | Independent-layout 2nd editable Activities view with separate column set, filter, group/sort, and zoom synchronized live to the active project model (closes `PXO-52`). | done | Editing an activity in View 2 updates View 1 live while each view preserves its own independent filter, columns, and sort order. |
| SLV-27 | Wave B | U02 / Gantt | SLV-03 | Split window horizontal/vertical tab groups allowing side-by-side or stacked editable Activities views without leaving the main workspace (closes `PXO-52`). | done | Splitting horizontally or vertically renders both editable views with 0 horizontal overflow and independent scroll containers. |
| SLV-28 | Wave B | P6BP | SLV-03 | Bottom-dock `Activity Table` and `Gantt Chart` panes inside the `P6BP` switcher alongside Activity Details, Trace Logic, Usage Profile, and Usage Spreadsheets (closes `PXO-52`). | done | Switching `P6BP` to `Activity Table` or `Gantt Chart` docks an editable secondary view synchronized to current selection. |
| SLV-29 | Wave C | F214 / Gantt | SLV-03 | Cross-project external relationship editor & visual external-link badge showing inter-project predecessors/successors across open EPS projects. | done | Adding or inspecting an inter-project FS/SS/FF/SF link updates both projects' early/late dates on multi-project F9 and round-trips to `.slv`/`.xer`. |

### Domain 4 — Universal Rust CPM/Leveling Engine, Corpus Parity & 10k/35k Benchmarks (`SLV-30`..`SLV-38`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SLV-30 | Wave A | F212 | SLV-04 | Universal minute-level CPM kernel in `solvarium-p6-cpm` unifying P6 rules (`CAL-1..10`, 9 constraints, `Actual Dates`, `EXP-1..2`, `FEAT-2`, `TT_LOE`/`TT_WBS`/`TT_Rsrc`) with Spider rules (`Duration`, `Productivity`, `Milestone`, `Hammock`, `Switch`, `Trigger`, volume lags, ALAP, splits). | done | `cargo test --release` passes all P6 and Spider scheduling rule suites in one unified `solvarium-p6-cpm` kernel with 0 JS fallback. |
| SLV-31 | Wave A | F212 | SLV-04 | Universal resource leveling & scheduling kernel unifying P6 minute-level leveling (`LVL-1..6`) with Spider RSC / AIRL / RCPSP leveling, multi-resource crews/skills/pools, and 21-point curves. | done | Leveled schedules match P6 priority/within-float rules and Spider RSC/AIRL invariants (`j30=43`, `j12051_2=227d`) in Rust tests. |
| SLV-32 | Wave A | F212 | SLV-04 | Rust Global Change AST evaluator, multi-baseline diff/update core, and 5-tier effective-dated cost/EVM rollup engine inside `solvarium-p6-cpm`. | done | Rust Global Change, baseline diff, and 5-tier EVM match JS reference outputs bit-for-bit across unit and golden fixtures. |
| SLV-33 | Wave A | F212 | SLV-04 | Wire `app/scripts/test-p6-golden.mjs` onto the Rust `solvarium-p6-cpm` engine so real P6 corpus parity runs against Rust without JS fallback. | done | `npm run test:p6-golden` executes via Rust WASM/native engine with 0 uncertified misses when `AIRL_P6_DIR` is present (and passes synthetic corpus in CI). |
| SLV-34 | Wave A | F212 | SLV-04 | Multi-format Rust corpus parity suite verifying lossless round-trip and CPM/leveled-XER replay across `.slv`, `.sprj`, `.xer`, P6 `.xml`, MSPDI `.xml`, `.json`, and `.xlsx`. | done | Every format passes decode → CPM/level → encode → re-decode with 0 date/logic/unknown-table regressions. |
| SLV-35 | Wave A | F212 | SLV-04 | Deterministic 10,000-activity (`10k`) multi-calendar/multi-resource scale fixture added to `F212` Engine Benchmark and `npm run bench`. | done | 10k fixture executes in `< 60 ms` native Rust release and `< 150 ms` Rust WASM with exact JS-oracle checksum match. |
| SLV-36 | Wave A | F212 | SLV-04 | Deterministic 35,000-activity (`35k`) enterprise scale fixture added to `F212` Engine Benchmark and `npm run bench:engine:gate` backed by `scale_arena.rs` CSR arrays. | done | 35k fixture executes in `< 250 ms` native Rust release and `< 600 ms` Rust WASM with zero OOM and exact checksum match. |
| SLV-37 | Wave A | F212 | SLV-04 | Benchmark comparison cards inside `F212` (extending PR `#73` `F212` surface) showing Rust WASM vs JS oracle latency, memory peak, exact-match checksum, and 7-format corpus pass badges. | done | Running 10k/35k/corpus benchmarks in `F212` populates live measured timings, speedup factor, and checksum parity with 0 pageerrors. |
| SLV-38 | Wave A | CI | SLV-04 | Automated regression gate in `npm run bench:engine:gate` failing CI if 10k/35k Rust CPM or `.slv` round-trip latency regresses beyond threshold or diverges from JS oracle. | done | `npm run bench:engine:gate` runs cleanly in CI and fails deterministically when an artificial slowdown or date drift is injected. |

### Domain 5 — Format-Universal CLI/MCP Full CRUD Parity & Multi-Format Skills (`SLV-39`..`SLV-48`)

| ID | Wave | Screen | Board | Requirement | Status | Acceptance |
|---|---|---|---|---|---|---|
| SLV-39 | Wave D | F173 | SLV-05 | Format-universal `solv.changes.apply` (`solvarium-changes/1`) accepting `.slv`, `.sprj`, `.xer`, P6 XML, MSPDI XML, and JSON with atomic commit/rollback, `--dry-run`, `meta` provenance, and `--recalculate false`. | done | Submitting a multi-op `solvarium-changes/1` batch against any supported format commits atomically or rolls back 100% on error, preserving `SourceEnvelope`. |
| SLV-40 | Wave D | F173 | SLV-05 | Relationship, Activity/Resource/Project/Role Code, Notebook (`TASKMEMO`), UDF, and Feedback CRUD MCP/CLI tools (`solv.relationship.*`, `solv.code.*`, `solv.notebook.*`, `solv.udf.*`, `solv.feedback.*`). | done | Every tool validates schemas, supports `--dry-run` in `changes.apply`, and passes `test:bridge` and `test:mcp`. |
| SLV-41 | Wave D | F173 | SLV-05 | Expense, Risk, Work Products & Documents, and WBS CRUD/EV/Notebook MCP/CLI tools (`solv.expense.*`, `solv.risk.*`, `solv.wpdoc.*`, `solv.wbs.*`). | done | All expense, risk, WP/doc, and WBS operations execute cleanly via CLI and MCP stdio/HTTP across `.slv` and foreign formats. |
| SLV-42 | Wave D | F173 | SLV-05 | Project Register MCP/CLI tools: Issues, Thresholds, `monitor_thresholds`, Funding Sources, and `set_project` (`solv.issue.*`, `solv.threshold.*`, `solv.funding.*`, `solv.project.set`). | done | `solv.threshold.monitor` flags threshold breaches accurately and all register CRUD tools persist cleanly to `.slv`. |
| SLV-43 | Wave D | F173 | SLV-05 | Full Baseline Lifecycle MCP/CLI tools (`solv.baseline.add`, `convert`, `copy`, `delete`, `restore`, `revert`, `assign`, `update`, `list`). | done | Full baseline lifecycle round-trips via CLI/MCP and stays 100% synchronized with `F209` Baselines Manager. |
| SLV-44 | Wave D | F173 | SLV-05 | Calendar, Resource, Role, 5-Tier Rate, Cost Account, Step Template, and Curve dictionary CRUD MCP/CLI tools (`solv.calendar.*`, `solv.resource.*`, `solv.account.*`, `solv.steptemplate.*`, `solv.curve.*`). | done | All dictionary CRUD operations operate on both project-local and shared workspace dictionaries (`F213`) with safe-delete enforcement. |
| SLV-45 | Wave D | F173 | SLV-05 | Cost, Estimation, Float Paths & Lookahead MCP/CLI tools (`solv.cost.recalculate`, `solv.estimate.topdown`, `solv.schedule.paths`, `solv.schedule.lookahead`). | done | Tools execute against Rust `solvarium-p6-cpm` and return structured JSON matching `F34`/`F210`/`F110`/`F47` outputs. |
| SLV-46 | Wave D | F173 | SLV-05 | Format-universal export/import MCP/CLI tools (`solv.export.scurve`, `solv.export.earnedhours`, `solv.export.xlsx`, `solv.import.xlsx`, `solv.export.pdf`, `solv.export.slv`). | done | Every export/import tool produces valid files verified by parser round-trip and non-empty binary/table assertions. |
| SLV-47 | Wave D | F206 | SLV-05 | Clean-room multi-format scheduling skills pack added to `F206` covering `.slv`/`.sprj`/`.xer`/XML/MSPDI/XLSX round-trip, multi-baseline EVM, enterprise dictionaries, EPS portfolio workflows, and transactional batch recipes. | done | All new skills pass `F206` health checks, Auto-pick accurately, and pass `npm run test:licences` (100% clean-room). |
| SLV-48 | Wave D | F173 / CI | SLV-05 | Expanded App-to-CLI/MCP coverage gate (`test:bridge-catalog`) asserting 100% OpenXER `COVERAGE.md` parity across all formats, Spekin dual review (Spec + Standards), and live Tailscale desk Aside verification (`https://solvarium.tail314bf8.ts.net`). | done | `npm run test:bridge-catalog` passes 100% coverage, dual reviews report 0 blockers, and Aside live E2E verifies all new screens (`F212`–`F214`) on Tailscale desk. |
