# Architecture: `.slv` (`SLV1`) Universal Spider-Superset Engine & Global OpenXER Parity

- **Status:** Spekin Stage 1 — Canonical Architecture, Domain Model & Glossary
- **Date:** 2026-12-17
- **Plan:** [../plans/slv-universal-parity.plan.md](../plans/slv-universal-parity.plan.md)
- **Roadmap:** [../roadmap/slv-universal-parity.md](../roadmap/slv-universal-parity.md)
- **PRD:** [../requirements/slv-universal-parity.prd.md](../requirements/slv-universal-parity.prd.md) (`SLV-01`..`SLV-48`)
- **Design Canvas:** [../design/slv-universal-parity-canvas/project/Main.dc.html](../design/slv-universal-parity-canvas/project/Main.dc.html)
- **Prior Baseline:** [../requirements/openxer-p6-parity.prd.md](../requirements/openxer-p6-parity.prd.md) (`PXO-01`..`PXO-68`, PRs `#46`–`#52`)

> **Knowledge Separation Rule (Spekin / `mattpo`):** This document strictly separates **1. Glossary**, **2. Domain Model**, **3. `.slv` (`SLV1`) Canonical Container Specification**, **4. Strict In-Place Rust Architecture**, and **5. Repo Standards & Invariants** into distinct sections so terms, invariants, wire formats, and coding standards never conflate.

---

## 1. Glossary

| Term | Canonical Meaning in Solvarium |
|---|---|
| **`.slv` (`SLV1`)** | Solvarium's canonical, lossless project container format (version 1). Designed as a strict **Spider Project `.sprj` superset** that natively carries full Spider Project, Primavera P6 / OpenXER, MS Project (MSPDI XML / `.mpp` probe), Solvarium JSON, and multi-sheet XLSX semantics plus a Lossless Source Preservation Envelope. |
| **Lossless Source Preservation Envelope (`source_envelope`)** | The untouched binary or structured payload from an imported foreign file (`solvarium-sprj` raw tag stream, `solvarium-xer` raw `%T` tables, raw XML DOM for P6 XML / MSPDI XML, raw JSON extension map) embedded inside `.slv` so round-trip export never drops unknown tables, tags, columns, or unmapped rows. |
| **Canonical IR (`SlvProject`)** | The single Rust intermediate representation inside `engine-rs/crates/solvarium-core` to which every importer decodes and from which every exporter encodes. Eliminates day-grid rounding loss and prevents parallel format-specific engines. |
| **Shared Workspace Dictionaries (`schema 3` equivalent)** | Enterprise-level dictionaries (calendars, resources, roles, 5-tier rates, codes, UDFs, cost accounts, step templates, resource curves) stored at workspace scope in `.slv` / server store with cross-project usage tracking (`where_used`) and safe-delete guards (`PXO-08` / `SLV-20`..`SLV-21`). |
| **EPS (Enterprise Project Structure)** | Hierarchical organizational tree of portfolios/nodes owning zero or more projects, editable in permanent screen `F214` with multi-project side-by-side Activities editing (`PXO-59` / `SLV-22`..`SLV-25`). |
| **Import Conflict Policy** | Explicit import mode (`Create New`, `Replace Existing`, `Merge/Update`) paired with per-dictionary resolution rules (`keep` existing, `update` existing in-place, `copy` as suffixed duplicate) applied uniformly across all formats (`PXO-03` / `SLV-07`). |
| **Transactional Rollback Snapshot** | Pre-import copy of the active project + touched workspace dictionaries captured before any import commit so `File > Undo Last Import` restores the exact pre-import state in one atomic operation (`PXO-04` / `SLV-08`). |
| **Universal Minute-Level CPM** | The single Rust scheduling kernel in `solvarium-p6-cpm` executing O(1) minute-level `WorkCalendar` arithmetic for both P6 (`CAL-1..10`, `REL-8..9`, `EXP-1..2`, `FEAT-2`, `TT_LOE`/`TT_WBS`/`TT_Rsrc`) and Spider (`Duration`/`Productivity`/`Milestone`/`Hammock`/`Switch`/`Trigger`, volume lags, ALAP, splits). |
| **5-Tier Effective-Dated Rate (`RSRCRATE`)** | Time-phased resource pricing table supporting up to 5 rate tiers (Price/Unit 1..5 / MSPDI Rate Tables A..E) with effective start dates, overtime factors, and multi-component Spider cost centres (`PXO-31` / `SLV-16`). |
| **Oracle Fallback (`?engine=js`)** | Query-flag escape hatch in `app/src/engine/engineApi.js` that routes scheduling to the reference JS engine (`app/src/engine/engine.js` / `timeCpm.js`) for differential verification and emergency fallback without breaking the Rust-first default. |

---

## 2. Domain Model

### 2.1 Core Aggregates & Ownership

```text
WorkspaceStore (.slv-ws / server DB)
├── EpsTree (F214)
│   └── EpsNode { id, code, name, parent_id, manager, sort_order, project_ids[] }
├── SharedDictionaries (F213 — schema 3 equivalent)
│   ├── Calendars (minute-level shifts, overnight spans, dated exceptions, week patterns)
│   ├── Resources & Roles (capacity, pools/crews/skills, shift calendars, 5-tier effective-dated rates)
│   ├── CostAccounts (hierarchical ACCOUNT / Spider Cost Centre tree)
│   ├── StepTemplates (reusable weighted activity step sets)
│   ├── ResourceCurves (21-point RSRCCURVDATA presets & custom curves)
│   ├── FinancialPeriodCalendars (immutable period boundaries)
│   ├── CodeTypes & CodeValues (Activity / Resource / Project / Role codes)
│   ├── UdfDefinitions (typed custom fields & formulas)
│   └── UsageIndex (dict_kind, dict_id -> [{ project_id, entity_count }])
└── Projects[] (each portable as a standalone `.slv` SLV1 container)
    ├── ProjectHeader (id, code, name, eps_node_id, data_date, must_finish_by, currency, sched_options, access_meta)
    ├── WbsStructures[] (primary WBS + Spider multi-WBS hierarchies)
    ├── Activities[] (Spider types + P6 types, volumes/productivity, constraints, progress, suspend/resume, expected finish, steps, notebooks, UDFs, 3-point/MC)
    ├── Relationships[] (FS/SS/FF/SF, Time & Volume lags, link calendar, driving flag, rel free float, external cross-project links)
    ├── Assignments[] (resource/role/crew/material, units, lag, rate_source, overtime, curve_id, manual period units, actuals)
    ├── Expenses[] (activity_id, cost_account_id, accrual_type, budgeted/actual/remaining cost, auto_compute)
    ├── FinancialPeriods (TASKFIN / TRSRCFIN immutable period actuals)
    ├── Baselines { slots: { project, primary, secondary, tertiary }, items[] }
    ├── GlobalChangeRules[] (If All/Any -> Then/Else AST + saved logs)
    ├── ProjectRegisters { issues[], risks[], thresholds[], funding[], wp_docs[], feedback[] }
    ├── ProvenanceLog[] (solvarium-changes/1 batch history + import rollback pointer)
    └── SourceEnvelope (lossless raw payload for zero-loss foreign format export)
```

### 2.2 Domain Invariants

1. **Single Truth, Multi-View:** Editing an activity, assignment, dictionary, or baseline from Gantt, `P6BP`, `F209`–`F214`, a 2nd editable Activities view, or `solv.*` MCP/CLI mutates the same canonical `SlvProject` record.
2. **Minute-Level Determinism:** All durations, lags, shifts, and timestamps in `SlvProject` are stored in integer minutes (or exact IEEE-754 volumes/rates with deterministic rounding rules). Day-grid projections (`engine.js` compatibility) derive deterministically from calendar `hours_per_day`, never mutating canonical minute fields.
3. **Zero Silent Data Loss:** Importing any supported format into `.slv` populates `SourceEnvelope`. Unrecognized foreign tables, tags, attributes, or columns are preserved byte-for-byte or row-for-row and re-emitted on foreign export unless explicitly deleted by the user.
4. **Atomic Transactions:** Every import (`SLV-07`/`SLV-08`), Global Change commit (`F211`), and `solv.changes.apply` batch (`SLV-39`) validates the entire mutation against `SlvProject` invariants before persisting; any error rolls back 100%.
5. **Independent Baseline Slots:** Project Baseline and User Baselines (Primary, Secondary, Tertiary) are immutable snapshots unless explicitly modified via `Update Baseline` (`F209`) or `solv.baseline.update`.
6. **Safe Shared-Dictionary Deletion:** A shared workspace dictionary entry referenced by one or more projects (`usage_count > 0`) cannot be hard-deleted without explicit reassignment or detach-to-local migration (`SLV-21`).
7. **Permanent Screen Registry Integrity:** Screen IDs `F209`–`F211` remain fixed; `F212` is reserved for PR `#73` (`Engine Benchmark`); new permanent screens introduced by this initiative start at **`F213`** (`Enterprise Dictionaries`) and **`F214`** (`EPS & Multi-Project Workspace`).

---

## 3. `.slv` (`SLV1`) Canonical Container Specification

### 3.1 Physical Container Layout

A `.slv` file is a deterministic, standard ZIP container (deflate-compressed, UTF-8 paths, zero proprietary binary lock-in) identified by magic manifest header `format: "SLV1"`:

```text
project.slv (ZIP container, store/deflate)
├── manifest.json            # { format: "SLV1", schema_version: 1, created_by, origin_format, sha256_ir, has_source_envelope }
├── ir/
│   ├── project.json         # ProjectHeader, sched_options, access_meta, funding, registers
│   ├── wbs.json             # Primary + multi-WBS structures
│   ├── calendars.json       # Minute-level shifts, overnight spans, exceptions, week patterns
│   ├── dictionaries.json    # Resources, roles, 5-tier rates, cost accounts, step templates, curves, codes, UDFs, financial periods
│   ├── activities.json      # Activities (Spider + P6 + MSPDI fields), steps, notebooks, 3-point/MC
│   ├── relationships.json   # Internal + cross-project links (time & volume lags, link calendars, driving flags)
│   ├── assignments.json     # Resource/role/crew/material assignments, curves, manual period units, TASKFIN/TRSRCFIN
│   ├── baselines.json       # Project + Primary/Secondary/Tertiary baseline snapshots
│   └── rules.json           # Global Change ASTs, filters, layouts (.plf), provenance log
├── envelope/                # Lossless Source Preservation Envelope (present when imported from foreign format)
│   ├── meta.json            # { source_format: "sprj"|"xer"|"p6xml"|"mspdi"|"json"|"xlsx", encoding, origin_version }
│   ├── sprj_tags.bin        # Optional: solvarium-sprj raw tag stream & unknown binary sections
│   ├── xer_tables.json      # Optional: solvarium-xer raw %T/%F/%R table store + column order
│   ├── xml_passthrough.xml  # Optional: raw P6 APIBusinessObjects or MSPDI XML preservation tree
│   └── json_ext.json        # Optional: unmapped Spider/Solvarium JSON tables (~148 Spider tables)
└── checksums.sha256         # Integrity manifest for ir/* and envelope/*
```

### 3.2 Format Semantic Superset Matrix

| Semantic Domain | Spider Project (`.sprj` / JSON) | Primavera P6 / OpenXER (`.xer` / P6 XML) | MS Project (MSPDI XML / `.mpp` probe) | Multi-Sheet XLSX | Canonical `.slv` (`SLV1`) Representation |
|---|---|---|---|---|---|
| **Activity Types** | `Duration`, `Productivity`, `Milestone`, `Hammock`, `Switch`, `Trigger` | `TT_Task`, `TT_Mile`, `TT_FinMile`, `TT_LOE`, `TT_WBS`, `TT_Rsrc` | Fixed Units / Duration / Work, Summary, Milestone | `TASK` sheet + `SLV`/`SPRJ` tab | Unified `ActivityKind` enum + `duration_type` + `pct_type` |
| **Work & Volume** | `VolPlan`, `VolFact`, `Unit`, `Prod`, `DurPlan` (h) | `target_drtn_hr_cnt`, `remain_drtn_hr_cnt`, `target_work_qty` | `Duration`, `Work`, `RemainingWork` | Numeric columns + unit column | Integer `dur_min` / `rem_min` + optional `volume { plan, fact, unit, prod_per_hr }` |
| **Calendars** | `calendars`, `weeks`, `days` shifts, `excepts` (recurring/dated) | `CALENDAR` `clndr_data` (`CAL-1..10`), overnight `22:00–06:00` | `<Calendars>` `<WeekDays>` `<Exceptions>` | `CALENDAR` sheet (optional) | Unified `WorkCalendar` (minute bitsets, overnight splits, dated/recurring exceptions) |
| **Relationships** | `FS/SS/FF/SF`, `LagType: Time\|Volume`, `%` or `Unit` of volume, link `Calen`, `f_UseInSched` | `PR_FS/SS/FF/SF`, `lag_hr_cnt`, lag calendar rule, `driving`, rel free float | `<PredecessorLink>` + `<LinkLag>` | `TASKPRED` sheet | `Relationship` with `lag_kind: TimeMin\|VolPct\|VolUnit`, `link_cal`, `use_in_sched`, `external` |
| **Scheduling Rules** | `ASAP`/`ALAP`, `StartDir`, Splits, `Prior`, RSC/AIRL/RCPSP, 3-point/MC | 9 primary + secondary constraints, `Must Finish By`, Retained Logic / Progress Override / Actual Dates, `EXP-1..2`, Suspend/Resume, `FEAT-2` Multiple Float Paths | ConstraintType 0–7, Splits, LevelingDelay | Preserved in `SLV` meta sheet | Unified `SchedOptions` + `ConstraintPair` + `Uncertainty3Pt` + `SplitSegment[]` |
| **Resources & Costs** | Multi-resource crews/skills/pools, multi-component `resourcesCosts`, materials, funding/cashflow | `RSRC`, `ROLES`, 5-tier `RSRCRATE`, 21-pt `RSRCCURVDATA`, `ACCOUNT`, `PROJCOST`, `TASKFIN`/`TRSRCFIN` | Rate tables A–E, Contours, Cost/Material resources | `TASKRSRC` + `RSRC` sheets | `Resource`, `Role`, `RateTier[5]` (effective-dated), `CostComponent[]`, `Curve21`, `CostAccountTree` |
| **Hierarchies & Meta** | Multiple WBS structures (`wbsCont`/`wbsObjects`), Formulas, UDFs, Access metadata | `PROJWBS`, `EPS`, Activity/Resource/Project/Role Codes, `TASKMEMO`, `TASKPROC` steps, Global Change | Outline Codes, Notes, Custom Fields | WBS path column + `WBS` sheet | `WbsStructure[]`, `EpsRef`, `CodeAssignment[]`, `Step[]`, `Notebook[]`, `Formula[]`, `AccessMeta` |
| **Baselines** | Version snapshots / comparison baselines | Project Baseline + 3 User Baselines (Primary/Secondary/Tertiary) | Baseline 0..10 | Baseline columns / sheet | `Baselines { slots[4], items[] }` + arbitrary named snapshots |

### 3.3 Full-Solvarium Domain Modules & Engine Adapters

To guarantee that saving and loading a `.slv` (`SLV1`) container never drops any Solvarium feature, engine configuration, or future screen state, `solvarium-core::slv_domains` defines 10 typed JSON domain modules inside `ir/` plus deterministic Rust engine projection adapters (`solvarium-core::slv_adapters`):

| `.slv` Entry (`ir/*.json`) | Rust Struct (`solvarium-core`) | Covered Solvarium Capabilities |
|---|---|---|
| `ir/project.json` | `SlvProject` | Spider-superset + P6/OpenXER + MSPDI scheduling model (activities, volumes/productivity, linear location/BIM refs, 3-point uncertainty, crash modes, multi-WBS, overnight calendars, time/volume lags, 9 constraints, Expected Finish, Suspend/Resume, 5-tier rates, cost components, curves, financial periods, step templates, cost accounts, codes, UDFs, formulas). |
| `ir/baselines.json` | `SlvBaselinesDomain` | Project + Primary/Secondary/Tertiary baseline slots, arbitrary Spider/Solvarium version snapshots, and multi-baseline EVM configurations. |
| `ir/risk.json` | `SlvRiskDomain` | Risk Analysis & Monte Carlo (`analysis/risk/`, Acumen Risk): 3-point distributions, threat/opportunity risk register, correlation groups, offshore weather windows, Monte Carlo run settings & cached percentile/tornado outputs. |
| `ir/optimization.json` | `SlvOptimizationDomain` | AIRL (`solvarium-airl`), RCPSP/MRCPSP (`solvarium-rcpsp`), NSGA-II Pareto optimization (`solvarium-opt`), time-cost crashing curves, priority rules (`solvarium-rule-priority`), leveling configs & saved Pareto frontier scenarios. |
| `ir/forensics.json` | `SlvForensicsDomain` | Forensic Delay & Claims (`analysis/forensics/`, `analysis/contract/`): delay events, fragnets, TIA windows, As-Planned/As-Built/Collapsed/Measured-Mile analyses, EoT claims, Exhibit A/C terms, LD milestones, notices & claim packs. |
| `ir/generative.json` | `SlvGenerativeDomain` | Generative / 4D–5D / Linear Planning: ALICE/BIM IFC refs, spatial zones, construction recipes, BOQ quantities, crew/material catalogs, Skedy runs, Time-Location stationing & buffers, and XLG graph data (`solvarium-xlg`). |
| `ir/quality_and_field.json` | `SlvQualityAndFieldDomain` | DCMA-14 / Schedule Fuse (`solvarium-fuse`) thresholds & snapshots, Global Change rules, saved nested filters, custom reports, field logs & daily site records (`solvarium-field`), review drafts, and `solvarium-changes/1` provenance log. |
| `ir/views.json` | `SlvViewsDomain` | Saved layouts (`.plf` + Solvarium layouts), Gantt overlays (curtains, sight lines, progress spotlight/line), and workspace tab/pane states. |
| `ir/extensions.json` | `SlvExtensionsDomain` | Future-proof `ext` bag preserving every `project.ext.F<n>` namespace (`F01`..`F214` and any future screen/plugin) verbatim with `schema_version` tags. |
| `ir/dictionaries.json` | `SharedDictionaries` | Shared workspace enterprise dictionaries (`schema_version: 3`), cross-project `where_used` usage index, safe-delete guards, and project-to-shared migration. |

**In-Place Engine Projection Adapters (`slv_adapters.rs` & `solvarium-p6-cpm`):**
- `solvarium-p6-cpm`: `slv_to_p6_input` / `solve_slv_cpm` / `level_slv_project` / `compute_slv_cost_rollup` / `ScaleArena::from_slv`
- `solvarium-cpm` / `solvarium-airl` / `solvarium-opt`: `project_to_day_grid_json`
- `solvarium-rcpsp`: `project_to_rcpsp_json`
- `solvarium-fuse`: `document_to_fuse_json`
- `solvarium-fields` / `solvarium-rule-priority`: `project_to_fields_and_rules_json`
- Exposed uniformly via `solvarium-wasm::slv_run_adapter(doc_json, engine)` and `engineApi.slvRunAdapter(doc, engine)`.

---

## 4. Strict In-Place Rust Architecture (Zero Parallel Parsers)

Per the Owner Architecture Rule, **all canonical `.slv` and multi-format engine work extends existing crates in `engine-rs/crates/`** — no parallel/duplicate parsers or engines may be introduced.

| Existing Crate | Current Modules | New / Extended Modules (Wave A) | Responsibility |
|---|---|---|---|
| **`solvarium-core`** | `lib.rs`, `calendar.rs`, `rng.rs` | `slv_ir.rs`, `slv_codec.rs`, `source_envelope.rs`, `shared_dicts.rs` | Canonical `SlvProject` IR, deterministic `SLV1` ZIP/JSON codec + SHA-256 verification, Lossless Source Preservation Envelope types, Shared Workspace Dictionary store (`schema 3` equivalent) & `where_used` index. |
| **`solvarium-sprj`** | `lib.rs`, `tags.rs`, `document.rs`, `access.rs` | `to_slv.rs`, `from_slv.rs` | Lossless `.sprj` ↔ `SlvProject` bridge. Decodes all Spider tables/tags into `SlvProject` + `envelope/sprj_tags.bin`; encodes `SlvProject` back to `.sprj` preserving untouched binary tags and access metadata. |
| **`solvarium-xer`** | `lib.rs`, `interchange.rs` | `to_slv.rs`, `from_slv.rs`, `p6xml.rs`, `mspdi.rs`, `mpp_probe.rs`, `xlsx_multi.rs`, `merge_policy.rs`, `multi_baseline.rs` | Lossless `.xer`, P6 `.xml` (`APIBusinessObjects`), MSPDI `.xml`, `.mpp` metadata probe, and multi-sheet `.xlsx` (`TASK`/`TASKPRED`/`TASKRSRC`/`SLV`) ↔ `SlvProject` bridges; `Create New`/`Replace`/`Merge` with per-dictionary `keep`/`update`/`copy`; multi-baseline `PROJECT` row export. |
| **`solvarium-p6-cpm`** | `lib.rs`, `model.rs`, `calendar.rs`, `cpm.rs`, `float_paths.rs`, `level.rs`, `analysis.rs` | `spider_rules.rs`, `global_change.rs`, `baseline_diff.rs`, `cost_rates.rs`, `scale_arena.rs` | Universal minute-level CPM (unifying P6 rules + Spider `Productivity`/`Hammock`/`Switch`/`Trigger`/volume lags/ALAP/splits), unified P6/RSC/AIRL leveling, 21-point curves, 5-tier effective-dated cost rollups, Global Change AST evaluator, baseline diff/update, and flat-array `scale_arena` for 10k/35k performance. |
| **`solvarium-wasm`** | `lib.rs` | Exports `slv_decode`, `slv_encode`, `slv_import_foreign`, `slv_export_foreign`, `slv_solve_cpm`, `slv_level`, `slv_merge_preview`, `slv_bench_scale` | Single WASM boundary consumed by `app/src/engine/engineApi.js`. Preserves `?engine=js` oracle fallback and deterministic checksum parity checks. |

### 4.1 10k / 35k Activity Scale Performance Architecture (`scale_arena.rs`)

To sustain interactive scheduling on 10,000-activity and 35,000-activity enterprise schedules:
- **Structure-of-Arrays (SoA) Flat Indices:** Map `ActivityId -> u32` dense index once on load; store `preds`/`succs` in Compressed Sparse Row (CSR) adjacency arrays (`offsets: Vec<u32>`, `edges: Vec<Edge>`), eliminating per-node `HashMap` lookups in forward/backward passes.
- **Precomputed Calendar Prefix Sums:** `WorkCalendar` caches weekly working-minute prefix tables and sorted exception deltas so `add_work_minutes(t, delta)` runs in $O(\log E)$ with zero heap allocations inside the inner CPM loop.
- **Zero-Copy WASM Transfer:** Exchange bulk schedule results (`es_min`, `ef_min`, `ls_min`, `lf_min`, `tf_min`, `ff_min`, `float_path`, `driving_edge_bits`) via typed `Int32Array` / `Float64Array` buffers across `solvarium-wasm` instead of large JSON object graphs.
- **Performance Budgets (`npm run bench:engine:gate`):**
  - 10k activities CPM: `< 60 ms` native Rust release, `< 150 ms` Rust WASM.
  - 35k activities CPM: `< 250 ms` native Rust release, `< 600 ms` Rust WASM.
  - `.slv` encode/decode round-trip (35k): `< 800 ms` native Rust release.

---

## 5. Repo Standards & Invariants (Separated Reference)

1. **Rust Lints (`engine-rs/Cargo.toml`):** `unsafe_code = "forbid"`, `unwrap_used = "deny"`, `expect_used = "deny"`, `panic = "deny"`, `dbg_macro = "deny"`, `todo = "deny"`. Rust toolchain pinned at `1.99.1`, edition `2024`.
2. **Node & CI Contract:** Node `24` (`.nvmrc`); every new `test:*` script in `app/package.json` must be wired into `.github/workflows/test.yml` or listed with reason in `app/scripts/ci-suites.mjs` (`npm run test:ci-suites`).
3. **Design Tokens & Workspace Contract:** CSS tokens only (`app/src/design/b1.css`, guarded by `npm run test:design-tokens`). Every new permanent screen (`F213`, `F214`) must register in `app/src/workspace/catalog.js` and `app/scripts/fid-lock.json` (`npm run test:registry`), support floating windows, favourite star, and `r=<F-id>` URL restoration.
4. **Comment Ratchet & Clean-Room Law:** Comment lines may not grow (`npm run test:rules` / `docs/rules/RULES.md`). Zero competitor source copied; all Rust/JS implementations and `F206` skills are 100% clean-room. Zero client codes/names in tracked files or commit messages (`test:no-client-codes`).
5. **Commit Hygiene:** Every commit includes an `Evidence:` line and `PRD: SLV-xx` footer; file claims coordinated via `node tools/coord.mjs`.
