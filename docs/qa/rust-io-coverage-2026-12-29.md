# Rust IO Coverage Audit & Parity Matrix (2026-12-29)

**Branches:** `yravg/parity-rust-io-complete` (Wave 1, PR #253) + `yravg/parity-rust-io-wave2` (Wave 2, PR #257) + `yravg/parity-rust-io-wave3` (Wave 3, Parity Swarm #40)  
**Scope:** Complete read-only audit of all 101 files (97 code files + 4 docs, 1,347,526 bytes) in `app/src/io/`, porting 10 self-contained pure-IO modules in Wave 1 (+55,709 B), 14 pure-IO modules in Wave 2 (+198,790 B), and 14 additional pure-IO modules in Wave 3 (+239,338 B) across `solvarium-core`, `solvarium-io`, `solvarium-xer`, and `solvarium-sprj`, locking canonical behavior in `golden_io_lock.rs` (`24/24` suites), and verifying 100% cross-language parity via `app/scripts/test-parity-rust-io-complete.mjs` (`51/51` checks).

## 1. Summary by Category

| Category | Files | % of Code Files | Bytes | % of Code Bytes | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| `PORTED_RUST` | 58 | 59.8% | 958,295 | 72.7% | Includes Wave 1 (+55,709 B), Wave 2 (+198,790 B), and Wave 3 (+239,338 B); **85.3% (58/68)** of all pure-IO compute files |
| `JS_ONLY_COMPUTE_IO` | 10 | 10.3% | 277,757 | 21.1% | Final Wave 4 Rust porting backlog (`xlsxGantt.js`, `spider.js`, `parityInterchangeAudit.ts`, `importTemplates.ts`, `xerExport.ts`, `scenarioDelivery/*`) |
| `UI_BROWSER_ADAPTER` | 13 | 13.4% | 66,094 | 5.0% | Stays in TS UI (DOM, fetch, OAuth, localStorage, PDF.js, SVG/HTML) |
| `THIN_BRIDGE` | 16 | 16.5% | 15,156 | 1.2% | 13 ESM `.js` shims + 3 thin worker/dispatch facades |
| `DOCS` | 4 | — | 30,224 | — | Markdown reference docs in `app/src/io/` |
| **Total (`app/src/io/`)** | **101** | **100.0%** (97 code) | **1,347,526** | **100.0%** (1,317,302 B code) | Zero files deleted in Waves 1–3 (read-only JS references) |

## 2. Newly Ported Pure-IO Modules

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

- **Golden Lock Suite (`engine-rs/crates/solvarium-io/tests/golden_io_lock.rs`):** `24/24` PASS covering all Wave 1, Wave 2, and Wave 3 formats/modules (`acumen_import`, `field_docx`, `field_pdf`, `field_xlsx`, `scurve_xlsx`, `xlsx_ntp`, `xlsx_cd_book`, `xlsx_dsv_book`, `xlsx_patch`, `what_if_template`, `spider_org`, `spider_model`, `spider_edit`, `xer_plan`) plus malformed-input zero-panic sweeps across all 38 ported modules.
- **Cross-Language Parity (`node app/scripts/test-parity-rust-io-complete.mjs`):** `51/51` exact structural & byte matches against read-only JS/TS references (JS ref: `22.36 ms`; Rust `io_parity_cli` warm batch including process spawn + JSON IPC: `5.88 ms`, **3.80x faster**).
- **Clippy & Workspace Tests:** Verified via `cargo test --release` and `cargo clippy --release --all-targets -- -D warnings`.

## 4. Remaining `JS_ONLY_COMPUTE_IO` Backlog (Final Wave 4 Roadmap)

Only **10 files (277,757 bytes)** remain in JS/TS for the final 100% pure-IO completion wave:

1. **Daily-Grid Excel Gantt & Templates (2 files, 110,119 B):** `xlsxGantt.js` (82,024 B), `importTemplates.ts` (28,095 B).
2. **Spider JSON Core Parser/Converter (1 file, 67,804 B):** `spider.js` (67,804 B).
3. **Interchange Audit & XER Export Orchestrator (2 files, 44,014 B):** `parityInterchangeAudit.ts` (28,408 B), `xerExport.ts` (15,606 B).
4. **Scenario Delivery Pack & Page Builders (5 files, 55,820 B):** `scenarioDelivery/{cost,model,pack,pages,risk}.ts` (55,820 B).
5. **WASM Wiring & JS Retirement (Post-Wave 4):** Expose all Wave 1–4 Rust modules through `solvarium-wasm` and `engineApi.js`, then retire duplicate JS/TS implementations after `golden_io_lock` + UI E2E gates pass.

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
| `app/src/io/importTemplates.ts` | 28,095 | `JS_ONLY_COMPUTE_IO` | `grids`, `EOT_HEAD`, `eotToWorkbook`, `eotFromWorkbook`, `benchmarkToWorkbook`, `benchmarkFromWorkbook`, `IMPORT_TEMPLATES`, `buildImportTemplate` |
| `app/src/io/mpp.ts` | 8,801 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress`, `solvarium_xer::interchange::inspect_mpp_bytes` |
| `app/src/io/mppProgress.ts` | 3,204 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress` |
| `app/src/io/mspxml.ts` | 40,752 | `PORTED_RUST` | `solvarium_io::mspxml::{is_mspxml, parse_mspxml_tables, write_mspxml}`, `solvarium_xer::slv_bridge::{mspdi_to_slv, slv_to_mspdi}` |
| `app/src/io/offlineHtml.ts` | 3,923 | `UI_BROWSER_ADAPTER` | Browser offline ZIP `index.html` bundler |
| `app/src/io/p6Alias.ts` | 4,169 | `PORTED_RUST` | `solvarium_xer::p6_alias::apply_p6_aliases` *(ported in Swarm #37)* |
| `app/src/io/p6Memo.ts` | 4,205 | `PORTED_RUST` | `solvarium_xer::p6_memo::{memo_text, safe_memo, p6bp_ext, apply_w4_import}` *(ported in Swarm #37)* |
| `app/src/io/p6TaskFields.ts` | 5,097 | `PORTED_RUST` | `solvarium_xer::p6_task_fields::{dur_code, pct_code, dur_xml, pct_xml, fields_from_row, task_patch}` *(ported in Swarm #35)* |
| `app/src/io/p6xml.ts` | 22,981 | `PORTED_RUST` | `solvarium_xer::interchange::{parse_xml, validate_xml, preserve_xml_roundtrip}`, `solvarium_xer::slv_bridge::p6xml_to_slv` |
| `app/src/io/p6xmlWrite.ts` | 13,836 | `PORTED_RUST` | `solvarium_xer::slv_bridge::slv_to_p6xml`, `solvarium_xer::interchange::write_xml_node` |
| `app/src/io/parityInterchangeAudit.ts` | 28,408 | `JS_ONLY_COMPUTE_IO` | `buildRichInterchangeFixture`, `runInterchangeParityAudit` |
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
| `app/src/io/scenarioDelivery/cost.ts` | 2,512 | `JS_ONLY_COMPUTE_IO` | `repeatCuts`, `crashSpec` |
| `app/src/io/scenarioDelivery/model.ts` | 14,344 | `JS_ONLY_COMPUTE_IO` | `version`, `need`, `stable`, `record`, `solve`, `compareGrid`, `replay` |
| `app/src/io/scenarioDelivery/pack.js` | 121 | `THIN_BRIDGE` | ESM .js re-export shim for `scenarioDelivery/pack.ts` |
| `app/src/io/scenarioDelivery/pack.ts` | 8,511 | `JS_ONLY_COMPUTE_IO` | `maxBytes`, `digest`, `buildPack`, `restylePack`, `rebuildPack` |
| `app/src/io/scenarioDelivery/pages.ts` | 27,781 | `JS_ONLY_COMPUTE_IO` | `pagesFor`, `briefFor` |
| `app/src/io/scenarioDelivery/pdf.ts` | 5,476 | `UI_BROWSER_ADAPTER` | Browser PDF page assembler using `fflate` `zlibSync` |
| `app/src/io/scenarioDelivery/plannerChart.ts` | 11,156 | `UI_BROWSER_ADAPTER` | HTML/SVG Gantt chart report renderer for scenario review |
| `app/src/io/scenarioDelivery/presentation.ts` | 12,609 | `UI_BROWSER_ADAPTER` | SVG/HTML review theme presentation layout renderer |
| `app/src/io/scenarioDelivery/risk.ts` | 2,672 | `JS_ONLY_COMPUTE_IO` | `verifyRisk` |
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
| `app/src/io/spider.js` | 67,804 | `JS_ONLY_COMPUTE_IO` | `SPIDER_REF_COLS`, `parseSpiderJSON`, `parseSpiderDate`, `formatSpiderDate`, `SPIDER_VIRTUAL`, `readSpiderCalendarModel`, `addSpiderPeriod`, `intersectShifts` |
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
| `app/src/io/xerExport.ts` | 15,606 | `JS_ONLY_COMPUTE_IO` | `provenance`, `changeNote`, `exportVersionXER`, `roundTripCheck`, `exportVersionP6XML`, `exportVersionMSP`, `xerToP6XML` |
| `app/src/io/xerPlan.ts` | 25,963 | `PORTED_RUST` | `solvarium_xer::xer_plan::{short_name, day_plan, apply_plan, plan_diffs}` *(ported in Swarm #40)* |
| `app/src/io/xerUdf.ts` | 4,783 | `PORTED_RUST` | `solvarium_xer::udf::add_user_fields` *(ported in Swarm #37)* |
| `app/src/io/xlsxAiMap.js` | 126 | `THIN_BRIDGE` | ESM .js re-export shim for `xlsxAiMap.ts` |
| `app/src/io/xlsxAiMap.ts` | 5,957 | `UI_BROWSER_ADAPTER` | Browser AI column-mapper fetch & `localStorage` learned-template store |
| `app/src/io/xlsxCdBook.ts` | 9,765 | `PORTED_RUST` | `solvarium_io::xlsx_cd_book::{default_cd_catalogue, read_cd_book}` *(ported in Swarm #40)* |
| `app/src/io/xlsxDsvBook.ts` | 11,302 | `PORTED_RUST` | `solvarium_io::xlsx_dsv_book::{shift_formula, read_dsv_book}` *(ported in Swarm #40)* |
| `app/src/io/xlsxGantt.js` | 82,024 | `JS_ONLY_COMPUTE_IO` | `unxml`, `xml`, `colToIdx`, `idxToCol`, `serialToIso`, `isoToSerial`, `addDays`, `daysBetween` |
| `app/src/io/xlsxNames.ts` | 4,719 | `PORTED_RUST` | `solvarium_io::xlsx_names::{remap_names, parse_defined_names, patch_workbook_xml}` *(ported in Swarm #35)* |
| `app/src/io/xlsxNtp.ts` | 27,740 | `PORTED_RUST` | `solvarium_io::xlsx_ntp::{eval_ntp, trace_ntp, ntp_dependents, ntp_sheet_cells, write_cached_values}` *(ported in Swarm #40)* |
| `app/src/io/xlsxPatch.ts` | 34,822 | `PORTED_RUST` | `solvarium_io::xlsx_patch::{serial_of, patch_xlsx, book_to_xlsx, log_rows_op}` *(ported in Swarm #40)* |
| `app/src/io/xlsxTemplates.ts` | 7,846 | `PORTED_RUST` | `solvarium_io::xlsx_templates::{norm_header, builtin_templates, parse_text_date, cell_serial, header_fingerprint}` *(ported in Swarm #37)* |
| `app/src/io/xlsxUniversal.js` | 20,100 | `PORTED_RUST` | `solvarium_io::tabular::normalize_universal_sheets`, `solvarium_xer::slv_bridge::{slv_to_xlsx_workbook, xlsx_workbook_to_slv, diff_xlsx_workbooks}` |
| `app/src/io/yrmFormat.ts` | 29,120 | `PORTED_RUST` | `solvarium_io::yrm::{yrm_to_project, project_to_yrm}` |
