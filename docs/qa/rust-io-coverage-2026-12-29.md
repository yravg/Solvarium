# Rust IO Coverage Audit & Parity Matrix (2026-12-29)

**Branches:** `yravg/parity-rust-io-complete` (Wave 1, PR #253) + `yravg/parity-rust-io-wave2` (Wave 2, PR #257) + `yravg/parity-rust-io-wave3` (Wave 3, PR #260) + `yravg/parity-rust-io-wave4-final` (Wave 4 FINAL, Parity Swarm #42)  
**Scope:** Complete read-only audit of all 101 files (97 code files + 4 docs, 1,347,526 bytes) in `app/src/io/`, porting 10 self-contained pure-IO modules in Wave 1 (+55,709 B), 14 pure-IO modules in Wave 2 (+198,790 B), 14 pure-IO modules in Wave 3 (+239,338 B), and the final 10 pure-IO modules in Wave 4 (+277,757 B) across `solvarium-core`, `solvarium-io`, `solvarium-xer`, and `solvarium-sprj`, bringing `JS_ONLY_COMPUTE_IO` to **0 files / 0 B (100.0% pure-IO in Rust — 68/68 pure-IO compute files)**, locking canonical behavior in `golden_io_lock.rs` (`29/29` suites), and verifying 100% cross-language parity via `app/scripts/test-parity-rust-io-complete.mjs` (`57/57` checks).

## 1. Summary by Category

| Category | Files | % of Code Files | Bytes | % of Code Bytes | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| `PORTED_RUST` | 68 | 70.1% | 1,236,052 | 93.8% | Includes Wave 1 (+55,709 B), Wave 2 (+198,790 B), Wave 3 (+239,338 B), and Wave 4 (+277,757 B); **100.0% (68/68)** of all pure-IO compute files |
| `JS_ONLY_COMPUTE_IO` | 0 | 0.0% | 0 | 0.0% | **0 files remaining — 100% pure-IO compute ported to Rust** |
| `UI_BROWSER_ADAPTER` | 13 | 13.4% | 66,094 | 5.0% | Stays in TS UI (DOM, fetch, OAuth, localStorage, PDF.js, SVG/HTML) |
| `THIN_BRIDGE` | 16 | 16.5% | 15,156 | 1.2% | 13 ESM `.js` shims + 3 thin worker/dispatch facades |
| `DOCS` | 4 | — | 30,224 | — | Markdown reference docs in `app/src/io/` |
| **Total (`app/src/io/`)** | **101** | **100.0%** (97 code) | **1,347,526** | **100.0%** (1,317,302 B code) | Zero files deleted in Waves 1–4 (read-only JS references kept until WASM wiring) |

## 2. Newly Ported Pure-IO Modules

### Wave 4 FINAL (Parity Swarm #42 — 10 Modules, 277,757 B, zero `Cargo.lock` changes)

| JS/TS Source | Bytes | Rust Crate & Module | Public Symbols |
| --- | ---: | --- | --- |
| `app/src/io/xlsxGantt.js` | 82,024 | `solvarium-io::xlsx_gantt` | `unxml`, `xml_escape`, `col_to_idx`, `idx_to_col`, `serial_to_iso`, `iso_to_serial`, `add_days`, `days_between`, `gantt_parse_text_date`, `gantt_slug`, `apply_tint`, `parse_theme`, `parse_shared_strings`, `list_sheets`, `list_workbook_sheets`, `is_date_1904`, `sheet_candidates`, `pick_sheet`, `parse_sheet`, `write_simple_xlsx`, `csv_to_workbook`, `find_date_header`, `uncertainty_to_workbook` |
| `app/src/io/spider.js` | 67,804 | `solvarium-sprj::spider_json` | `SPIDER_REF_COLS`, `SPIDER_VIRTUAL`, `KEEP_WHOLE`, `parse_spider_json`, `parse_spider_date`, `format_spider_date`, `add_spider_period`, `intersect_shifts`, `read_spider_calendar_model`, `reduce_spider_source`, `spider_fingerprint`, `spider_resource_fingerprint`, `spider_load`, `spider_var_min`, `spider_variable_load`, `spider_stale_export`, `fix_cyrillic_str`, `repair_spider_text`, `project_to_spider_tab_text`, `diff_projects` |
| `app/src/io/parityInterchangeAudit.ts` | 28,408 | `solvarium-xer::parity_interchange_audit` | `AUDIT_START_ISO`, `AUDIT_HORIZON`, `build_rich_interchange_fixture`, `build_csv_from_project`, `fixture_summary`, `run_interchange_parity_audit` |
| `app/src/io/importTemplates.ts` | 28,095 | `solvarium-io::import_templates` | `EOT_HEAD`, `BENCH_METRICS`, `SECTORS`, `CONTRACTORS`, `grids`, `eot_to_workbook`, `eot_from_workbook`, `benchmark_to_workbook`, `benchmark_from_workbook`, `build_import_template` |
| `app/src/io/scenarioDelivery/pages.ts` | 27,781 | `solvarium-io::scenario_delivery` | `format_review_day`, `format_shift`, `format_signed`, `clean_text`, `measure_text`, `fit_text`, `brief_for` |
| `app/src/io/xerExport.ts` | 15,606 | `solvarium-xer::xer_export` | `TASK0`, `slug`, `export_filename`, `provenance`, `change_note`, `stable_ids`, `xer_to_p6xml`, `round_trip_check_plan`, `round_trip_check_projects`, `format_msp_warning` |
| `app/src/io/scenarioDelivery/model.ts` | 14,344 | `solvarium-io::scenario_delivery` | `SCENARIO_VERSION`, `stable_json`, `is_valid_iso_date`, `validate_project_limits`, `compare_grid` |
| `app/src/io/scenarioDelivery/pack.ts` | 8,511 | `solvarium-io::scenario_delivery` | `MAX_PACK_BYTES`, `digest_sha256_hex`, `hash_pack_files`, `verify_saved_case_bytes`, `build_register_xlsx` |
| `app/src/io/scenarioDelivery/risk.ts` | 2,672 | `solvarium-io::scenario_delivery` | `verify_risk_curves` |
| `app/src/io/scenarioDelivery/cost.ts` | 2,512 | `solvarium-io::scenario_delivery` | `validate_crash_ops`, `verify_crash_replay` |

### Wave 3 (Parity Swarm #40 — 14 Modules, 239,338 B, zero `Cargo.lock` changes)

| JS/TS Source | Bytes | Rust Crate & Module | Public Symbols |
| --- | ---: | --- | --- |
| `app/src/io/xlsxPatch.ts` | 34,822 | `solvarium-io::xlsx_patch` | `serial_of`, `patch_xlsx`, `book_to_xlsx`, `log_rows_op` |
| `app/src/io/spiderModel.ts` | 30,220 | `solvarium-sprj::spider_model` | `MODEL_EXT_MAX_CHARS`, `spider_import_map`, `extra_keys`, `spider_model_ext` |
| `app/src/io/xlsxNtp.ts` | 27,740 | `solvarium-io::xlsx_ntp` | `eval_ntp`, `trace_ntp`, `ntp_dependents`, `ntp_sheet_cells`, `shift_ntp_formula`, `write_cached_values` |
| `app/src/io/xerPlan.ts` | 25,963 | `solvarium-xer::xer_plan` | `short_name`, `p6_stamp`, `parse_p6_ms`, `day_plan`, `apply_plan`, `plan_diffs` |
| `app/src/io/fieldPdf.ts` | 21,608 | `solvarium-io::field_pdf` | `BLANK_INK`, `SIG_INK`, `OCR_LOW`, `probe_layer`, `read_signatures`, `anchor_map`, `cross_check`, `grade`, `ocr_plan`, `ink_of`, `rect_of`, `despeckle` |
| `app/src/io/spiderEdit.ts` | 17,504 | `solvarium-sprj::spider_edit` | `EDIT_KINDS_COVERED`, `EDIT_KINDS_UNCOVERED`, `format_spider_dir_date`, `sync_spider_source_with_base` |
| `app/src/io/whatIfTemplate.ts` | 15,289 | `solvarium-io::what_if_template` | `rewrite_whatif_template` |
| `app/src/io/fieldXlsx.ts` | 14,029 | `solvarium-io::field_xlsx` | `ROSTER_COLS`, `is_personal_sheet`, `open_workbook`, `read_pob_sheets`, `write_roster_xlsx`, `profile_for`, `map_template`, `running_totals`, `norm_units` |
| `app/src/io/xlsxDsvBook.ts` | 11,302 | `solvarium-io::xlsx_dsv_book` | `shift_formula`, `read_dsv_book` |
| `app/src/io/xlsxCdBook.ts` | 9,765 | `solvarium-io::xlsx_cd_book` | `default_cd_catalogue`, `read_cd_book` |
| `app/src/io/fieldDocx.ts` | 9,620 | `solvarium-io::field_docx` | `STANDARD_ITEM_NAMES`, `is_identity_header`, `parse_clock`, `parse_text_date_field`, `read_docx`, `mom_from_docx`, `diff_items` |
| `app/src/io/acumenImport.ts` | 9,082 | `solvarium-io::acumen_import` | `ACUMEN_MAX_BYTES`, `quantile`, `import_acumen` (+ `solvarium-core::safe_zip::{gunzip_limited, sha256_bytes}`) |
| `app/src/io/scurveXlsx.ts` | 7,512 | `solvarium-io::scurve_xlsx` | `build_scurve_series`, `export_scurve_xlsx`, `export_earned_hours_xlsx` |
| `app/src/io/spiderOrg.ts` | 4,882 | `solvarium-sprj::spider_org` | `spider_org`, `spider_programme` |

### Wave 2 (Parity Swarm #37 — 14 Modules, 198,790 B, zero `Cargo.lock` changes)

| JS/TS Source | Bytes | Rust Crate & Module | Public Symbols |
| --- | ---: | --- | --- |
| `app/src/io/safeZip.ts` | 2,257 | `solvarium-core::safe_zip` (re-exported in `solvarium-io::safe_zip`) | `MAX_UNZIP_MB`, `MAX_ENTRY_MB`, `MAX_RATIO`, `zip_entries`, `zip_names`, `safe_unzip`, `safe_unzip_filtered`, `zip_write` |
| `app/src/io/plfLayout.ts` | 43,311 | `solvarium-io::plf_layout` | `layout_from_plf`, `bar_settings_from_plf`, `timescale_settings_from_plf`, `layout_patch_from_plf`, `plf_from_layout`, `apply_activity_details` |
| `app/src/io/afw.ts` | 28,876 | `solvarium-io::afw` | `afw_op`, `read_afw_metrics`, `read_risk_outputs` |
| `app/src/io/progressSheetXlsx.ts` | 26,174 | `solvarium-io::progress_sheet_xlsx` | `PROGRESS_XLSX_MIME`, `PROGRESS_SHEET_HEADERS`, `export_site_progress_sheet_xlsx`, `parse_site_progress_sheet_xlsx`, `apply_site_progress_diff` |
| `app/src/io/importSummary.ts` | 24,075 | `solvarium-io::import_summary` | `suggest_fix_for_warning`, `normalize_warnings`, `build_skipped_and_changed`, `build_import_log_text`, `build_import_error_summary` |
| `app/src/io/acumenRisk.ts` | 15,400 | `solvarium-io::acumen_risk` | `shape_of`, `default_thresholds`, `parse_uncertainty_template`, `parse_event_template`, `score_color`, `impact_range`, `prob_range`, `risk_score`, `dur_text`, `sniff_acumen` |
| `app/src/io/sprjKnowledge.ts` | 14,934 | `solvarium-sprj::knowledge` | `SPRJ_KNOWLEDGE_JSON`, `SprjKnowledge`, `sprj_knowledge` |
| `app/src/io/pptxWrite.ts` | 13,948 | `solvarium-io::pptx_write` | `PPTX_MIME`, `pptx_parts`, `to_pptx` |
| `app/src/io/xlsxTemplates.ts` | 7,846 | `solvarium-io::xlsx_templates` | `norm_header`, `builtin_templates`, `parse_text_date`, `cell_serial`, `header_fingerprint` |
| `app/src/io/spiderCarry.ts` | 6,832 | `solvarium-sprj::spider_carry` | `CARRY_MAX_CHARS`, `build_spider_carry`, `spider_from_source`, `carried_attributes` |
| `app/src/io/xerUdf.ts` | 4,783 | `solvarium-xer::udf` | `add_user_fields` |
| `app/src/io/p6Memo.ts` | 4,205 | `solvarium-xer::p6_memo` | `memo_text`, `safe_memo`, `p6bp_ext`, `apply_w4_import`, `apply_w4_import_text` |
| `app/src/io/p6Alias.ts` | 4,169 | `solvarium-xer::p6_alias` | `apply_p6_aliases` |
| `app/src/io/xerArchive.ts` | 1,980 | `solvarium-xer::archive` | `MAX_XER_ARCHIVE_ENTRIES`, `read_xer_archive` |

### Wave 1 (Parity Swarm #35 — 10 Modules, 55,709 B)

| JS/TS Source | Bytes | Rust Crate & Module | Public Symbols |
| --- | ---: | --- | --- |
| `app/src/io/plf.ts` | 10,909 | `solvarium-io::plf` | `parse_plf`, `parse_plf_bytes`, `write_plf`, `write_plf_bytes`, `find_node`, `get_pair`, `set_pair` |
| `app/src/io/rptImport.ts` | 4,138 | `solvarium-io::rpt` | `parse_rpt_text` |
| `app/src/io/scnf.ts` | 6,317 | `solvarium-io::scnf` | `decode_scnf`, `read_scnf`, `write_scnf` |
| `app/src/io/spiderModes.ts` | 12,973 | `solvarium-io::scnf` | `import_spider_modes` |
| `app/src/io/exifDate.ts` | 2,888 | `solvarium-io::exif` | `exif_date` |
| `app/src/io/acumenMetricsXml.ts` | 9,307 | `solvarium-io::acumen_metrics` | `read_metric_xml` |
| `app/src/io/pdfGantt.ts` | 4,483 | `solvarium-io::pdf_gantt` | `gantt_rows`, `date_check`, `gantt_csv` |
| `app/src/io/xlsxNames.ts` | 4,719 | `solvarium-io::xlsx_names` | `remap_names`, `parse_defined_names`, `patch_workbook_xml` |
| `app/src/io/schedOptions.ts` | 7,349 | `solvarium-xer::sched_options` | `project_selection`, `pick_project`, `read_sched_options`, `xer_version_info` |
| `app/src/io/p6TaskFields.ts` + `assignments.ts` | 6,591 | `solvarium-xer::p6_task_fields` | `dur_code`, `pct_code`, `dur_xml`, `pct_xml`, `fields_from_row`, `task_patch`, `derive_demand` |
| `app/src/io/xerCheck.ts` | 3,659 | `solvarium-xer::export_check` | `check_export` |

*(11 JS/TS source files mapped into 10 focused Rust modules; all zero-panic on malformed, truncated, or invalid-UTF-8 inputs.)*

## 3. Verification & Parity Results

- **Golden Lock Suite (`engine-rs/crates/solvarium-io/tests/golden_io_lock.rs`):** `29/29` PASS covering all Wave 1, Wave 2, Wave 3, and Wave 4 formats/modules (`xlsx_gantt`, `import_templates`, `spider_json`, `xer_export`, `parity_interchange_audit`, `scenario_delivery`) plus malformed-input zero-panic sweeps across all 48 newly ported modules (68/68 total pure-IO modules in Rust).
- **Cross-Language Parity (`node app/scripts/test-parity-rust-io-complete.mjs`):** `57/57` exact structural & byte matches against read-only JS/TS references (JS ref: `25.47 ms`; Rust `io_parity_cli` warm batch including process spawn + JSON IPC: `6.47 ms`, **3.94x faster**).
- **Clippy & Workspace Tests:** Verified via `cargo test --release` and `cargo clippy --release --all-targets -- -D warnings`.

## 4. Stage 2 Wave 1: WASM Wiring (`yravg/parity-rust-io-wasm-wire`) & Duplicate-JS Retirement Preconditions

`JS_ONLY_COMPUTE_IO` is **0 files / 0 B (100% pure-IO in Rust)**, and **Stage 2 Wave 1** (`yravg/parity-rust-io-wasm-wire`, Parity Swarm #51) has now wired all Wave 1–4 Rust IO modules into `solvarium-wasm` and `app/src/engine/ioWasmBridge.ts`:

### 4.1 WASM Exports (`engine-rs/crates/solvarium-wasm/src/io.rs` — **115 `#[wasm_bindgen]` entrypoints**)

- **Wave 1 (21 exports):** `io_plf_parse`, `io_plf_parse_bytes`, `io_plf_write`, `io_plf_write_bytes`, `io_rpt_parse`, `io_scnf_decode`, `io_scnf_read`, `io_scnf_write`, `io_spider_modes_import`, `io_exif_date`, `io_acumen_metrics_xml_read`, `io_pdf_gantt_extract`, `io_pdf_gantt_date_check`, `io_pdf_gantt_csv`, `io_xlsx_names_remap`, `io_xlsx_names_parse`, `io_xlsx_names_patch`, `io_xer_sched_options`, `io_p6_task_fields`, `io_derive_demand`, `io_xer_check_export`.
- **Wave 2 (34 exports):** `io_safe_zip_names`, `io_safe_zip_entries`, `io_safe_unzip`, `io_safe_zip_write`, `io_gunzip_limited`, `io_sha256_hex`, `io_xer_archive_read`, `io_plf_layout_all`, `io_plf_layout_from_doc`, `io_afw_read_metrics`, `io_afw_read_risk_outputs`, `io_import_suggest_fix`, `io_import_normalize_warnings`, `io_import_skipped_and_changed`, `io_import_log_text`, `io_import_error_summary`, `io_pptx_parts`, `io_pptx_to_bytes`, `io_progress_sheet_export`, `io_progress_sheet_parse`, `io_progress_sheet_apply`, `io_xlsx_templates_norm_header`, `io_xlsx_templates_cell_serial`, `io_xlsx_templates_fingerprint`, `io_acumen_risk_parse_uncertainty`, `io_acumen_risk_parse_event`, `io_acumen_risk_sniff`, `io_acumen_risk_eval`, `io_sprj_knowledge`, `io_spider_carry_roundtrip`, `io_xer_add_user_fields`, `io_p6_safe_memo`, `io_p6_apply_w4_import`, `io_p6_apply_aliases`.
- **Wave 3 (32 exports):** `io_acumen_quantile`, `io_acumen_import`, `io_field_docx_read`, `io_field_docx_mom`, `io_field_docx_diff`, `io_field_pdf_probe`, `io_field_pdf_anchor_map`, `io_field_pdf_cross_check`, `io_field_pdf_helpers`, `io_field_pdf_despeckle`, `io_field_xlsx_read_pob`, `io_field_xlsx_map_template`, `io_field_xlsx_write_roster`, `io_field_xlsx_helpers`, `io_scurve_build_series`, `io_scurve_export_xlsx`, `io_earned_hours_export_xlsx`, `io_xlsx_ntp_eval`, `io_xlsx_ntp_sheet_cells`, `io_xlsx_ntp_write_cached`, `io_xlsx_cd_book_read`, `io_xlsx_dsv_shift_formula`, `io_xlsx_dsv_book_read`, `io_xlsx_patch_serial_of`, `io_xlsx_book_to_bytes`, `io_xlsx_patch`, `io_xlsx_log_rows_op`, `io_whatif_template_rewrite`, `io_spider_org_programme`, `io_spider_model_ext`, `io_spider_edit_sync`, `io_xer_plan_apply`.
- **Wave 4 (28 exports):** `io_xlsx_gantt_csv_to_workbook`, `io_xlsx_gantt_list_sheets`, `io_xlsx_gantt_uncertainty_to_workbook`, `io_xlsx_gantt_helpers`, `io_import_templates_grids`, `io_import_templates_eot_to_workbook`, `io_import_templates_eot_from_workbook`, `io_import_templates_benchmark_to_workbook`, `io_import_templates_benchmark_from_workbook`, `io_import_templates_build`, `io_spider_json_parse`, `io_spider_json_repair_text`, `io_spider_json_reduce`, `io_spider_json_helpers`, `io_spider_fingerprint`, `io_spider_resource_fingerprint`, `io_spider_project_to_tab_text`, `io_spider_diff_projects`, `io_xer_export_bundle`, `io_xer_to_p6xml`, `io_xer_export_filename`, `io_xer_format_msp_warning`, `io_xer_round_trip_check`, `io_parity_interchange_fixture`, `io_parity_interchange_audit`, `io_scenario_stable_json`, `io_scenario_verify_saved_case`, `io_scenario_delivery_eval`.

### 4.2 Wired `app/src/io/*` Callers & Measured WASM Parity / Speed

- **Bridge:** `app/src/engine/ioWasmBridge.ts` (strict TS, 0 `@ts-ignore`, direct `Uint8Array` transfers, respects `?engine=js` opt-out via `engineApi.enabled()`, returns `null` when WASM is not yet loaded so JS fallbacks remain 100% functional).
- **Wired `app/src/io/*` callers (25 modules):** `plf.ts`, `rptImport.ts`, `scnf.ts`, `exifDate.ts`, `acumenMetricsXml.ts`, `pdfGantt.ts`, `xlsxNames.ts`, `xerCheck.ts`, `safeZip.ts`, `xerArchive.ts`, `afw.ts`, `importSummary.ts`, `pptxWrite.ts`, `progressSheetXlsx.ts`, `xerUdf.ts`, `p6Memo.ts`, `fieldDocx.ts`, `fieldPdf.ts`, `scurveXlsx.ts`, `xlsxDsvBook.ts`, `spiderOrg.ts`, `importTemplates.ts`, `xlsxGantt.js`, `spider.js`, `xerExport.ts`, `scenarioDelivery/pack.ts` *(26 files including `pack.ts`)*.
- **WASM Parity & Speed (`node app/scripts/test-parity-rust-io-wasm.mjs`):** **`29/29` PASS** (100% exact structural & byte parity across Wave 1–4 wired callers + direct WASM bridges + malformed-input zero-panic checks); batch benchmark (5 iters of 150-act progress XLSX export/parse + 8-slide PPTX + 200-row CSV->XLSX + 200×100 RGBA despeckle + EoT/Benchmark XLSX round-trip): **JS `25.63 ms` vs WASM `23.31 ms` (`1.10x` speedup, WASM faster than JS)**.
- **IO Suite (`cd app && npm run test:g:io` with built `wasm/pkg`):** **`49/49` PASS** (including `parity-interchange` and `parity-slv-rust-io`, 3 s wall).
- **Aside.app E2E (`vite preview`, `1440×900` & `390×844`):** `.wasm` HTTP `200`, real `.xer` import executed, **`0` page errors**, **`0` console errors**, **`0` overlaps**, **`0` horizontal overflow** (`1440<=1440`, `390<=390`).

### 4.3 CI/Build Preconditions for Safely Retiring Duplicate JS IO Bodies (Follow-Up Wave)

Read-only audit of `.github/workflows/{test,release-web,desktop,image,record-windows-gif}.yml` confirms:
- `release-web.yml`, `desktop.yml`, `record-windows-gif.yml`, and `deploy/Dockerfile` (`image.yml`) already build `app/src/engine/wasm/pkg` via `node scripts/build-engine-wasm.mjs` before `vite build`.
- In `.github/workflows/test.yml`, `build-engine-wasm.mjs` currently runs only in `test:engine-wasm` (line 148–149) and the two production-build jobs (lines 789, 921–922); pure Node unit test jobs (`test:fast`, `test:g:io`) run **without** building or auto-loading `app/src/engine/wasm/pkg` in Node.

Before deleting duplicate JS compute bodies in the follow-up retirement PR:
1. **CI WASM pre-build:** Ensure `node scripts/build-engine-wasm.mjs` runs (or restores a cached `app/src/engine/wasm/pkg` artifact keyed on `engine-rs/` hash) before `test:fast` / `test:g:io` in `.github/workflows/test.yml`.
2. **Synchronous Node WASM bootstrap:** Add a Node-only sync loader in `app/src/engine/engineApi.js` (or `ioWasmBridge.ts`) when `app/src/engine/wasm/pkg/solvarium_wasm_bg.wasm` exists on disk so pure Node scripts do not fall back to JS unless `?engine=js` / `SOLV_ENGINE=js` is explicitly set.
3. **Browser preload guarantee:** Ensure browser entrypoints await `engineApi.load()` before any first-paint IO call that drops its JS fallback, or keep minimal JS shims for synchronous pre-boot helpers (`importCheck`, `exifDate`) until WASM init resolves.
4. **Keep `golden_io_lock.rs` + `test-parity-rust-io-wasm.mjs`** as permanent regression gates after retiring duplicate JS bodies.

### 4.4 Stage 2 Wave 2: Sync Node WASM Auto-Load, CI Pre-Build & Duplicate JS Compute Retirement (`yravg/parity-retire-js-io-bodies`, Parity Swarm #53)

All four preconditions above are now completed:
- **Sync Node WASM Auto-Load (`app/src/engine/engineApi.js`, `app/src/engine/ioWasmBridge.ts`):** Added `SOLV_ENGINE` env var support in `flagOn()` (`SOLV_ENGINE=js` / `?engine=js` opt-out preserved) and lazy synchronous Node bootstrap (`trySyncNodeIoWasm()` via `process.getBuiltinModule`, zero static Node imports so Vite browser builds stay warning-free, with `cwd` fallbacks for esbuild-bundled test scripts). Isolated `nodeIoWasm` from `engineApi`'s CPM `wasm` handle so `test-engine-wasm.mjs` pre-load assertions and `test-spider-matfund.mjs` stay 100% green. Added `preloadIoWasm()` browser helper and `requireIoWasm()` guard.
- **CI WASM Pre-Build (`.github/workflows/test.yml`):** Moved Rust 1.99.1 + `wasm32-unknown-unknown` setup and `actions/cache@v4`-cached `node scripts/build-engine-wasm.mjs` (`app/src/engine/wasm/pkg` keyed on `engine-rs/` + `build-engine-wasm.mjs` hash) ahead of all Node unit test suites (`test:engine`, `test:xer`, `test:plf`, `test:spider`, `test:xlsx`, `test:scenario-delivery`, etc.). Validated YAML syntax cleanly.
- **Duplicate JS Compute Retired (`app/src/io/*` — 26 modules):** Retired **2,451 lines / 145,728 bytes** (`6,519 L -> 4,068 L`; `419,144 B -> 273,416 B`, **-34.8%**) across the 26 Rust-wired IO modules into thin facades delegating directly to `ioWasmBridge.ts`, reducing total `app/src/io/` code bytes from `1,317,302 B` to `1,171,574 B` (while keeping all 13 `UI_BROWSER_ADAPTER` files untouched in TypeScript and a browser first-paint pre-boot guard in `spider.js` for `spiderFingerprint`/`spiderResourceFingerprint` before async `.wasm` init completes):
  - Largest retirements: `progressSheetXlsx.ts` (-597 L / -23,531 B), `importSummary.ts` (-379 L / -22,468 B), `pptxWrite.ts` (-124 L / -13,249 B), `xlsxDsvBook.ts` (-127 L / -9,854 B), `plf.ts` (-226 L / -8,652 B), `importTemplates.ts` (-68 L / -7,978 B), `acumenMetricsXml.ts` (-159 L / -7,902 B), `scurveXlsx.ts` (-132 L / -5,334 B), `xerUdf.ts` (-47 L / -4,680 B), `afw.ts` (-61 L / -4,471 B), `scnf.ts` (-45 L / -4,288 B), `spiderOrg.ts` (-37 L / -4,055 B), `pdfGantt.ts` (-50 L / -3,980 B), `xlsxNames.ts` (-55 L / -3,840 B), `rptImport.ts` (-91 L / -3,649 B), `fieldPdf.ts` (-53 L / -3,584 B), `xerCheck.ts` (-39 L / -3,200 B), `fieldDocx.ts` (-39 L / -2,654 B), `exifDate.ts` (-34 L / -2,581 B), `spider.js` (-24 L / -1,872 B), `xerArchive.ts` (-33 L / -1,795 B), `xlsxGantt.js` (-15 L / -967 B), `safeZip.ts` (-1 L / -411 B), `p6Memo.ts` (-9 L / -357 B), `scenarioDelivery/pack.ts` (-5 L / -250 B), `xerExport.ts` (-1 L / -126 B).
  - **Remaining non-retired items (follow-up):** `xerExport.ts:xerToP6XML` and `safeZip.ts:safeUnzip` `opts.filter` are now **RESOLVED** in Wave 7 below; higher-level browser/orchestration functions inside `xlsxGantt.js`, `spider.js`, `afw.ts`, `fieldPdf.ts`, `fieldDocx.ts`, `p6Memo.ts`, `scurveXlsx.ts`, `importTemplates.ts`, `xerExport.ts`, and `scenarioDelivery/pack.ts` remain until their remaining helpers are wired.
- **Parity & Throughput Gates:** `node app/scripts/test-parity-rust-io-wasm.mjs` **`30/30` PASS** (sync Node auto-load, `flag=false` opt-out guard, golden checks, WASM <-> native Rust `io_parity_cli` exact match, malformed-input zero-panic, WASM batch `30.87 ms`); `node app/scripts/test-parity-rust-io-complete.mjs` **`58/58` PASS** (including `io_wasm_sync_autoload`).

### 4.5 Stage 2 Wave 7: Surfaced Rust IO Defect Fixes & Remaining JS Fallback Retirement (`yravg/parity-rust-defect-fixes-w7`, Parity Swarm #58)

- **Defect #3 RESOLVED (`solvarium-xer::xer_export::xer_to_p6xml`):** Replaced the lossy `xer_to_slv -> slv_to_p6xml` round-trip with a direct canonical `write_p6xml(&XerDocument)` serializer matching `app/src/io/p6xmlWrite.ts` (emitting `<EarlyStartDate>`, `<EarlyFinishDate>`, `<PrimaryConstraintType>`, `<PrimaryConstraintDate>`, and single-line `<Activity>...</Activity>` elements), locked in `golden_io_lock.rs::golden_w4_xer_to_p6xml_canonical_activity_format_lock`, and retired the duplicate JS `writeP6XML(parseXER(xerText))` body in `app/src/io/xerExport.ts` (`+3 L / -193 B`).
- **Defect #4 RESOLVED (`safeZip.ts` `opts.filter` via Rust/WASM):** Added optional `includeNames` entry filtering to `solvarium-wasm::io::io_safe_unzip` delegating to `solvarium_core::safe_zip::safe_unzip_filtered`, routed `safeUnzip(..., { filter })` in `app/src/io/safeZip.ts` through `wasmSafeZipEntries` + `wasmSafeUnzip`, and removed the `fflate::unzipSync` JS fallback completely (`-2 L / -162 B`).
- **Net additional IO JS retired:** `+1 L / -355 B` (zero `fflate` unzip compute remaining in `safeZip.ts`, zero duplicate P6 XML writer call in `xerExport.ts`).
- **Verification:** `cargo test --release` (full workspace, incl. `golden_io_lock` `30/30`), `cargo clippy --release --all-targets -- -D warnings` (`0` warnings), `node app/scripts/test-parity-rust-io-wasm.mjs` (**`32/32` PASS**, WASM `31.45 ms`), `node app/scripts/test-xer-export.mjs` (**100% PASS** incl. G44 P6 XML assertions), and Aside.app E2E (`1440×900` & `390×844`: `.wasm` HTTP `200`, `0` errors, `0` overlaps, `0` overflow).

## 5. Complete Per-File Audit Matrix (101 Files)

| File | Bytes | Category | Rust Symbol / Exported JS Functions / Notes |
| --- | ---: | --- | --- |
| `app/src/io/CLAUDE.md` | 1,664 | `DOCS` | Module guide for app/src/io/ |
| `app/src/io/README-spider.md` | 5,458 | `DOCS` | Spider JSON/.sprj interchange notes |
| `app/src/io/README-xer.md` | 13,773 | `DOCS` | Primavera P6 XER interchange notes |
| `app/src/io/README-xlsx.md` | 9,329 | `DOCS` | Excel Gantt/.xlsx interchange notes |
| `app/src/io/activityList.ts` | 18,945 | `PORTED_RUST` | `solvarium_io::tabular::{map_list_header, read_activity_list, read_csv_activity_list}` |
| `app/src/io/acumenClient.js` | 129 | `THIN_BRIDGE` | ESM .js re-export shim for `acumenClient.ts` |
| `app/src/io/acumenClient.ts` | 785 | `THIN_BRIDGE` | WebWorker launcher for `acumenWorker.ts` (`openAcumen`) |
| `app/src/io/acumenImport.ts` | 9,082 | `PORTED_RUST` | `solvarium_io::acumen_import::{quantile, import_acumen}` *(ported in Swarm #40)* |
| `app/src/io/acumenMetricsXml.ts` | 9,307 | `PORTED_RUST` | `solvarium_io::acumen_metrics::read_metric_xml` *(ported in Swarm #35)* |
| `app/src/io/acumenRisk.js` | 127 | `THIN_BRIDGE` | ESM .js re-export shim for `acumenRisk.ts` |
| `app/src/io/acumenRisk.ts` | 15,400 | `PORTED_RUST` | `solvarium_io::acumen_risk::{shape_of, parse_uncertainty_template, parse_event_template, default_thresholds, score_color, impact_range, prob_range, risk_score, dur_text, sniff_acumen}` *(ported in Swarm #37)* |
| `app/src/io/acumenWorker.ts` | 464 | `THIN_BRIDGE` | WebWorker message bridge wrapping `importAcumen` |
| `app/src/io/afw.ts` | 28,876 | `PORTED_RUST` | `solvarium_io::afw::{afw_op, read_afw_metrics, read_risk_outputs}` *(ported in Swarm #37)* |
| `app/src/io/assignments.ts` | 1,494 | `PORTED_RUST` | `solvarium_xer::p6_task_fields::derive_demand` *(ported in Swarm #35)* |
| `app/src/io/exifDate.ts` | 2,888 | `PORTED_RUST` | `solvarium_io::exif::exif_date` *(ported in Swarm #35)* |
| `app/src/io/fieldDocx.ts` | 9,620 | `PORTED_RUST` | `solvarium_io::field_docx::{read_docx, STANDARD_ITEM_NAMES, mom_from_docx, diff_items}` *(ported in Swarm #40)* |
| `app/src/io/fieldPdf.ts` | 21,608 | `PORTED_RUST` | `solvarium_io::field_pdf::{probe_layer, read_signatures, anchor_map, cross_check, grade, ocr_plan, ink_of, rect_of, despeckle}` *(ported in Swarm #40)* |
| `app/src/io/fieldXlsx.js` | 126 | `THIN_BRIDGE` | ESM .js re-export shim for `fieldXlsx.ts` |
| `app/src/io/fieldXlsx.ts` | 14,029 | `PORTED_RUST` | `solvarium_io::field_xlsx::{open_workbook, read_pob_sheets, write_roster_xlsx, profile_for, map_template, running_totals, norm_units}` *(ported in Swarm #40)* |
| `app/src/io/google/drive.js` | 122 | `THIN_BRIDGE` | ESM .js re-export shim for `google/drive.ts` |
| `app/src/io/google/drive.ts` | 8,016 | `UI_BROWSER_ADAPTER` | Browser Google Drive/Sheets OAuth, Picker & fetch adapter |
| `app/src/io/ifc43Adapter.ts` | 20,194 | `PORTED_RUST` | `solvarium_io::ifc43::{parse_ifc43_schedule, write_ifc43_schedule}` |
| `app/src/io/importCheck.ts` | 1,940 | `PORTED_RUST` | `solvarium_io::import_check::{detect_format, precheck, xml_problem, no_activities}` |
| `app/src/io/importError.ts` | 1,239 | `UI_BROWSER_ADAPTER` | Typed UI `ImportError` class & `IMPORT_CODES` |
| `app/src/io/importPrefs.ts` | 694 | `UI_BROWSER_ADAPTER` | `localStorage` `askSheet` preference helper |
| `app/src/io/importSummary.ts` | 24,075 | `PORTED_RUST` | `solvarium_io::import_summary::{suggest_fix_for_warning, normalize_warnings, build_skipped_and_changed, build_import_log_text, build_import_error_summary}` *(ported in Swarm #37)* |
| `app/src/io/importTemplates.ts` | 28,095 | `PORTED_RUST` | `solvarium_io::import_templates::{EOT_HEAD, BENCH_METRICS, grids, eot_to_workbook, eot_from_workbook, benchmark_to_workbook, benchmark_from_workbook, build_import_template}` *(ported in Swarm #42)* |
| `app/src/io/mpp.ts` | 8,801 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress`, `solvarium_xer::interchange::inspect_mpp_bytes` |
| `app/src/io/mppProgress.ts` | 3,204 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress` |
| `app/src/io/mspxml.ts` | 40,752 | `PORTED_RUST` | `solvarium_io::mspxml::{is_mspxml, parse_mspxml_tables, write_mspxml}`, `solvarium_xer::slv_bridge::{mspdi_to_slv, slv_to_mspdi}` |
| `app/src/io/offlineHtml.ts` | 3,923 | `UI_BROWSER_ADAPTER` | Browser offline ZIP `index.html` bundler |
| `app/src/io/p6Alias.ts` | 4,169 | `PORTED_RUST` | `solvarium_xer::p6_alias::apply_p6_aliases` *(ported in Swarm #37)* |
| `app/src/io/p6Memo.ts` | 4,205 | `PORTED_RUST` | `solvarium_xer::p6_memo::{memo_text, safe_memo, p6bp_ext, apply_w4_import}` *(ported in Swarm #37)* |
| `app/src/io/p6TaskFields.ts` | 5,097 | `PORTED_RUST` | `solvarium_xer::p6_task_fields::{dur_code, pct_code, dur_xml, pct_xml, fields_from_row, task_patch}` *(ported in Swarm #35)* |
| `app/src/io/p6xml.ts` | 22,981 | `PORTED_RUST` | `solvarium_xer::interchange::{parse_xml, validate_xml, preserve_xml_roundtrip}`, `solvarium_xer::slv_bridge::p6xml_to_slv` |
| `app/src/io/p6xmlWrite.ts` | 13,836 | `PORTED_RUST` | `solvarium_xer::slv_bridge::slv_to_p6xml`, `solvarium_xer::interchange::write_xml_node` |
| `app/src/io/parityInterchangeAudit.ts` | 28,408 | `PORTED_RUST` | `solvarium_xer::parity_interchange_audit::{build_rich_interchange_fixture, build_csv_from_project, fixture_summary, run_interchange_parity_audit}` *(ported in Swarm #42)* |
| `app/src/io/pdfGantt.ts` | 4,483 | `PORTED_RUST` | `solvarium_io::pdf_gantt::{gantt_rows, date_check, gantt_csv}` *(ported in Swarm #35)* |
| `app/src/io/pdfText.js` | 124 | `THIN_BRIDGE` | ESM .js re-export shim for `pdfText.ts` |
| `app/src/io/pdfText.ts` | 2,929 | `UI_BROWSER_ADAPTER` | Browser `pdfjs-dist` text-layer extractor (`pdfToText`) |
| `app/src/io/plf.ts` | 10,909 | `PORTED_RUST` | `solvarium_io::plf::{parse_plf, parse_plf_bytes, write_plf, write_plf_bytes, find_node, get_pair, set_pair}` *(ported in Swarm #35)* |
| `app/src/io/plfLayout.ts` | 43,311 | `PORTED_RUST` | `solvarium_io::plf_layout::{layout_from_plf, bar_settings_from_plf, timescale_settings_from_plf, layout_patch_from_plf, plf_from_layout, apply_activity_details}` *(ported in Swarm #37)* |
| `app/src/io/pptxWrite.ts` | 13,948 | `PORTED_RUST` | `solvarium_io::pptx_write::{PPTX_MIME, pptx_parts, to_pptx}` *(ported in Swarm #37)* |
| `app/src/io/progressSheetXlsx.ts` | 26,174 | `PORTED_RUST` | `solvarium_io::progress_sheet_xlsx::{PROGRESS_XLSX_MIME, PROGRESS_SHEET_HEADERS, export_site_progress_sheet_xlsx, parse_site_progress_sheet_xlsx, apply_site_progress_diff}` *(ported in Swarm #37)* |
| `app/src/io/readSchedule.js` | 12,262 | `THIN_BRIDGE` | Unified format dispatch facade (`readSchedule`, `detectFormat`) |
| `app/src/io/rptImport.ts` | 4,138 | `PORTED_RUST` | `solvarium_io::rpt::parse_rpt_text` *(ported in Swarm #35)* |
| `app/src/io/safeZip.js` | 124 | `THIN_BRIDGE` | ESM .js re-export shim for `safeZip.ts` |
| `app/src/io/safeZip.ts` | 2,257 | `PORTED_RUST` | `solvarium_core::safe_zip::{MAX_UNZIP_MB, MAX_ENTRY_MB, MAX_RATIO, zip_names, safe_unzip, zip_write}` *(ported in Swarm #37)* |
| `app/src/io/scenarioDelivery/cost.ts` | 2,512 | `PORTED_RUST` | `solvarium_io::scenario_delivery::{validate_crash_ops, verify_crash_replay}` *(ported in Swarm #42)* |
| `app/src/io/scenarioDelivery/model.ts` | 14,344 | `PORTED_RUST` | `solvarium_io::scenario_delivery::{SCENARIO_VERSION, stable_json, is_valid_iso_date, validate_project_limits, compare_grid}` *(ported in Swarm #42)* |
| `app/src/io/scenarioDelivery/pack.js` | 121 | `THIN_BRIDGE` | ESM .js re-export shim for `scenarioDelivery/pack.ts` |
| `app/src/io/scenarioDelivery/pack.ts` | 8,511 | `PORTED_RUST` | `solvarium_io::scenario_delivery::{MAX_PACK_BYTES, digest_sha256_hex, hash_pack_files, verify_saved_case_bytes, build_register_xlsx}` *(ported in Swarm #42)* |
| `app/src/io/scenarioDelivery/pages.ts` | 27,781 | `PORTED_RUST` | `solvarium_io::scenario_delivery::{format_review_day, format_shift, format_signed, clean_text, measure_text, fit_text, brief_for}` *(ported in Swarm #42)* |
| `app/src/io/scenarioDelivery/pdf.ts` | 5,476 | `UI_BROWSER_ADAPTER` | Browser PDF page assembler using `fflate` `zlibSync` |
| `app/src/io/scenarioDelivery/plannerChart.ts` | 11,156 | `UI_BROWSER_ADAPTER` | HTML/SVG Gantt chart report renderer for scenario review |
| `app/src/io/scenarioDelivery/presentation.ts` | 12,609 | `UI_BROWSER_ADAPTER` | SVG/HTML review theme presentation layout renderer |
| `app/src/io/scenarioDelivery/risk.ts` | 2,672 | `PORTED_RUST` | `solvarium_io::scenario_delivery::verify_risk_curves` *(ported in Swarm #42)* |
| `app/src/io/schedOptions.js` | 129 | `THIN_BRIDGE` | ESM .js re-export shim for `schedOptions.ts` |
| `app/src/io/schedOptions.ts` | 7,349 | `PORTED_RUST` | `solvarium_xer::sched_options::{project_selection, pick_project, read_sched_options, xer_version_info}` *(ported in Swarm #35)* |
| `app/src/io/scnf.ts` | 6,317 | `PORTED_RUST` | `solvarium_io::scnf::{decode_scnf, read_scnf, write_scnf}` *(ported in Swarm #35)* |
| `app/src/io/scurveXlsx.js` | 127 | `THIN_BRIDGE` | ESM .js re-export shim for `scurveXlsx.ts` |
| `app/src/io/scurveXlsx.ts` | 7,512 | `PORTED_RUST` | `solvarium_io::scurve_xlsx::{build_scurve_series, export_scurve_xlsx, export_earned_hours_xlsx}` *(ported in Swarm #40)* |
| `app/src/io/shippedTemplates.ts` | 354 | `UI_BROWSER_ADAPTER` | Vite build-time glob registry for bundled import templates |
| `app/src/io/slvConflictPolicy.ts` | 11,202 | `PORTED_RUST` | `solvarium_xer::merge_policy::{preview_import_merge, apply_import_merge}` |
| `app/src/io/slvDictionaries.ts` | 17,745 | `PORTED_RUST` | `solvarium_core::shared_dicts::SharedDictionaries` |
| `app/src/io/slvFormat.js` | 9,851 | `PORTED_RUST` | `solvarium_core::slv_codec::{encode_slv, decode_slv, validate_slv}` |
| `app/src/io/slvMultiBaseline.ts` | 10,190 | `PORTED_RUST` | `solvarium_xer::multi_baseline::{slv_to_multi_baseline_xer, slv_to_multi_baseline_p6xml, slv_to_multi_baseline_json}` |
| `app/src/io/slvUndoImport.js` | 130 | `THIN_BRIDGE` | ESM .js re-export shim for `slvUndoImport.ts` |
| `app/src/io/slvUndoImport.ts` | 2,538 | `UI_BROWSER_ADAPTER` | Browser-local import rollback store & listener helper |
| `app/src/io/spider.js` | 67,804 | `PORTED_RUST` | `solvarium_sprj::spider_json::{SPIDER_REF_COLS, parse_spider_json, parse_spider_date, format_spider_date, SPIDER_VIRTUAL, read_spider_calendar_model, add_spider_period, intersect_shifts, reduce_spider_source, spider_fingerprint, spider_resource_fingerprint, spider_load, spider_var_min, spider_variable_load, spider_stale_export, repair_spider_text, project_to_spider_tab_text, diff_projects}` *(ported in Swarm #42)* |
| `app/src/io/spiderCarry.ts` | 6,832 | `PORTED_RUST` | `solvarium_sprj::spider_carry::{CARRY_MAX_CHARS, build_spider_carry, spider_from_source, carried_attributes}` *(ported in Swarm #37)* |
| `app/src/io/spiderEdit.ts` | 17,504 | `PORTED_RUST` | `solvarium_sprj::spider_edit::{EDIT_KINDS_COVERED, EDIT_KINDS_UNCOVERED, sync_spider_source_with_base}` *(ported in Swarm #40)* |
| `app/src/io/spiderModel.ts` | 30,220 | `PORTED_RUST` | `solvarium_sprj::spider_model::{MODEL_EXT_MAX_CHARS, spider_import_map, extra_keys, spider_model_ext}` *(ported in Swarm #40)* |
| `app/src/io/spiderModes.ts` | 12,973 | `PORTED_RUST` | `solvarium_io::scnf::import_spider_modes` *(ported in Swarm #35)* |
| `app/src/io/spiderOrg.ts` | 4,882 | `PORTED_RUST` | `solvarium_sprj::spider_org::{spider_org, spider_programme}` *(ported in Swarm #40)* |
| `app/src/io/sprj.js` | 41,411 | `PORTED_RUST` | `solvarium_sprj::{parse_sprj_layout, validate_sprj, read_access, sprj_bytes_to_slv}` |
| `app/src/io/sprjKnowledge.ts` | 14,934 | `PORTED_RUST` | `solvarium_sprj::knowledge::{SPRJ_KNOWLEDGE_JSON, sprj_knowledge}` *(ported in Swarm #37)* |
| `app/src/io/sprjWrite.ts` | 31,389 | `PORTED_RUST` | `solvarium_sprj::{preserve_sprj_roundtrip, serialize_record, slv_to_sprj_bytes}` |
| `app/src/io/tabularImport.ts` | 33,587 | `PORTED_RUST` | `solvarium_io::tabular::{parse_csv_rows, auto_map_tabular_header, analyze_tabular_grid}` |
| `app/src/io/transportClient.js` | 132 | `THIN_BRIDGE` | ESM .js re-export shim for `transportClient.ts` |
| `app/src/io/transportClient.ts` | 8,037 | `UI_BROWSER_ADAPTER` | Browser HTTP fetch/base64/fingerprint transport client |
| `app/src/io/uploadGuard.js` | 128 | `THIN_BRIDGE` | ESM .js re-export shim for `uploadGuard.ts` |
| `app/src/io/uploadGuard.ts` | 3,166 | `UI_BROWSER_ADAPTER` | Browser upload size/extension/i18n guard |
| `app/src/io/whatIfTemplate.ts` | 15,289 | `PORTED_RUST` | `solvarium_io::what_if_template::rewrite_whatif_template` *(ported in Swarm #40)* |
| `app/src/io/xer.js` | 111,586 | `PORTED_RUST` | `solvarium_xer::{parse_xer, write_xer, validate_xer, xer_to_slv, slv_to_xer}` |
| `app/src/io/xerArchive.ts` | 1,980 | `PORTED_RUST` | `solvarium_xer::archive::read_xer_archive` *(ported in Swarm #37)* |
| `app/src/io/xerCheck.ts` | 3,659 | `PORTED_RUST` | `solvarium_xer::export_check::check_export` *(ported in Swarm #35)* |
| `app/src/io/xerExport.ts` | 15,606 | `PORTED_RUST` | `solvarium_xer::xer_export::{provenance, change_note, stable_ids, xer_to_p6xml, round_trip_check_plan, round_trip_check_projects, export_filename, format_msp_warning}` *(ported in Swarm #42)* |
| `app/src/io/xerPlan.ts` | 25,963 | `PORTED_RUST` | `solvarium_xer::xer_plan::{short_name, day_plan, apply_plan, plan_diffs}` *(ported in Swarm #40)* |
| `app/src/io/xerUdf.ts` | 4,783 | `PORTED_RUST` | `solvarium_xer::udf::add_user_fields` *(ported in Swarm #37)* |
| `app/src/io/xlsxAiMap.js` | 126 | `THIN_BRIDGE` | ESM .js re-export shim for `xlsxAiMap.ts` |
| `app/src/io/xlsxAiMap.ts` | 5,957 | `UI_BROWSER_ADAPTER` | Browser AI column-mapper fetch & `localStorage` learned-template store |
| `app/src/io/xlsxCdBook.ts` | 9,765 | `PORTED_RUST` | `solvarium_io::xlsx_cd_book::{default_cd_catalogue, read_cd_book}` *(ported in Swarm #40)* |
| `app/src/io/xlsxDsvBook.ts` | 11,302 | `PORTED_RUST` | `solvarium_io::xlsx_dsv_book::{shift_formula, read_dsv_book}` *(ported in Swarm #40)* |
| `app/src/io/xlsxGantt.js` | 82,024 | `PORTED_RUST` | `solvarium_io::xlsx_gantt::{unxml, xml_escape, col_to_idx, idx_to_col, serial_to_iso, iso_to_serial, add_days, days_between, gantt_parse_text_date, gantt_slug, apply_tint, parse_theme, parse_shared_strings, list_sheets, list_workbook_sheets, parse_sheet, csv_to_workbook, find_date_header, uncertainty_to_workbook}` *(ported in Swarm #42)* |
| `app/src/io/xlsxNames.ts` | 4,719 | `PORTED_RUST` | `solvarium_io::xlsx_names::{remap_names, parse_defined_names, patch_workbook_xml}` *(ported in Swarm #35)* |
| `app/src/io/xlsxNtp.ts` | 27,740 | `PORTED_RUST` | `solvarium_io::xlsx_ntp::{eval_ntp, trace_ntp, ntp_dependents, ntp_sheet_cells, write_cached_values}` *(ported in Swarm #40)* |
| `app/src/io/xlsxPatch.ts` | 34,822 | `PORTED_RUST` | `solvarium_io::xlsx_patch::{serial_of, patch_xlsx, book_to_xlsx, log_rows_op}` *(ported in Swarm #40)* |
| `app/src/io/xlsxTemplates.ts` | 7,846 | `PORTED_RUST` | `solvarium_io::xlsx_templates::{norm_header, builtin_templates, parse_text_date, cell_serial, header_fingerprint}` *(ported in Swarm #37)* |
| `app/src/io/xlsxUniversal.js` | 20,100 | `PORTED_RUST` | `solvarium_io::tabular::normalize_universal_sheets`, `solvarium_xer::slv_bridge::{slv_to_xlsx_workbook, xlsx_workbook_to_slv, diff_xlsx_workbooks}` |
| `app/src/io/yrmFormat.ts` | 29,120 | `PORTED_RUST` | `solvarium_io::yrm::{yrm_to_project, project_to_yrm}` |
