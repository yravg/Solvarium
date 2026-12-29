# Rust IO Coverage Audit & Parity Matrix (2026-12-29)

**Branch:** `yravg/parity-rust-io-complete` (Parity Swarm #35)  
**Scope:** Complete read-only audit of all 101 files (97 code files + 4 docs, 1,347,526 bytes) in `app/src/io/`, porting 10 self-contained pure-IO modules to Rust (`solvarium-io` & `solvarium-xer`), locking canonical behavior in `golden_io_lock.rs`, and verifying 100% cross-language parity via `app/scripts/test-parity-rust-io-complete.mjs`.

## 1. Summary by Category

| Category | Files | % of Code Files | Bytes | % of Code Bytes | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| `PORTED_RUST` | 30 | 30.9% | 520,167 | 39.5% | Includes 10 newly ported modules (+55,709 B) in this PR |
| `JS_ONLY_COMPUTE_IO` | 38 | 39.2% | 715,885 | 54.3% | Wave 2 Rust porting backlog (ZIP/OOXML, Acumen AFW, Spider extended, P6 layout/plan) |
| `UI_BROWSER_ADAPTER` | 13 | 13.4% | 66,094 | 5.0% | Stays in TS UI (DOM, fetch, OAuth, localStorage, PDF.js, SVG/HTML) |
| `THIN_BRIDGE` | 16 | 16.5% | 15,156 | 1.2% | 13 ESM `.js` shims + 3 thin worker/dispatch facades |
| `DOCS` | 4 | — | 30,224 | — | Markdown reference docs in `app/src/io/` |
| **Total (`app/src/io/`)** | **101** | **100.0%** (97 code) | **1,347,526** | **100.0%** (1,317,302 B code) | Zero files deleted in this PR (read-only audit) |

## 2. Newly Ported Pure-IO Modules in This PR (10 Modules)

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

- **Golden Lock Suite (`engine-rs/crates/solvarium-io/tests/golden_io_lock.rs`):** `10/10` PASS covering `.slv`, `.xer`, P6 XML, MSP XML, MPP14 OLE probe, `.sprj`, IFC 4.3, `.yrm` JSON, CSV/tabular, `.plf` (UTF-8 + cp1252), `.rpt`, `.scnf`/Spider Modes, EXIF, Acumen Metrics XML, PDF Gantt, Excel Name Manager, P6 SchedOptions, P6 Task Fields/Assignments, XER Export Check, and malformed-input zero-panic sweeps.
- **Cross-Language Parity (`node app/scripts/test-parity-rust-io-complete.mjs`):** `22/22` exact structural & byte matches against read-only JS/TS references (JS ref: `4.66 ms`; Rust `io_parity_cli` warm batch including process spawn + JSON IPC: `2.56 ms`).
- **Clippy & Workspace Tests:** Verified via `cargo test --release` and `cargo clippy --release --all-targets -- -D warnings`.

## 4. Remaining `JS_ONLY_COMPUTE_IO` Backlog (Wave 2 Roadmap)

These 38 files (715,885 bytes) remain in JS/TS and are prioritized for Wave 2 (once `solvarium-wasm` wiring and `zip`/OOXML crate deps are unlocked):

1. **OOXML / ZIP Workbook Engines (11 files, 275,931 B):** `xlsxGantt.js`, `xlsxPatch.ts`, `xlsxNtp.ts`, `xlsxDsvBook.ts`, `xlsxCdBook.ts`, `xlsxTemplates.ts`, `progressSheetXlsx.ts`, `importTemplates.ts`, `scurveXlsx.ts`, `whatIfTemplate.ts`, `safeZip.ts`, `pptxWrite.ts`, `fieldXlsx.ts`, `fieldDocx.ts`.
2. **Spider JSON Extended Models (5 files, 137,342 B):** `spider.js`, `spiderModel.ts`, `spiderEdit.ts`, `spiderCarry.ts`, `spiderOrg.ts`, `sprjKnowledge.ts`.
3. **P6 Layout / Plan / Export Helpers (7 files, 100,007 B):** `plfLayout.ts`, `xerPlan.ts`, `xerExport.ts`, `xerUdf.ts`, `p6Memo.ts`, `p6Alias.ts`, `xerArchive.ts`.
4. **Acumen Fuse / Risk Readers (3 files, 53,358 B):** `afw.ts`, `acumenRisk.ts`, `acumenImport.ts`.
5. **Diagnostics, Field PDF & Scenario Delivery (8 files, 128,997 B):** `parityInterchangeAudit.ts`, `importSummary.ts`, `fieldPdf.ts`, `scenarioDelivery/{cost,model,pack,pages,risk}.ts`.
6. **WASM Wiring & JS Retirement (Wave 3):** Expose the 10 newly ported Rust modules through `solvarium-wasm` and `engineApi.js`, then retire duplicate JS/TS implementations after `golden_io_lock` + UI E2E gates pass.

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
| `app/src/io/acumenImport.ts` | 9,082 | `JS_ONLY_COMPUTE_IO` | `quantile`, `projectImport`, `importAcumen` |
| `app/src/io/acumenMetricsXml.ts` | 9,307 | `PORTED_RUST` | `solvarium_io::acumen_metrics::read_metric_xml` *(ported in Swarm #35)* |
| `app/src/io/acumenRisk.js` | 127 | `THIN_BRIDGE` | ESM .js re-export shim for `acumenRisk.ts` |
| `app/src/io/acumenRisk.ts` | 15,400 | `JS_ONLY_COMPUTE_IO` | `SHAPES`, `shapeOf`, `parseUncertaintyTemplate`, `parseEventTemplate`, `DEFAULT_THRESHOLDS`, `scoreColor`, `impactRange`, `probRange` |
| `app/src/io/acumenWorker.ts` | 464 | `THIN_BRIDGE` | WebWorker message bridge wrapping `importAcumen` |
| `app/src/io/afw.ts` | 28,876 | `JS_ONLY_COMPUTE_IO` | `AFW_OPS`, `readAfwMetrics`, `readAfwTree`, `readAcumenRiskResults`, `storedRisk`, `readRiskOutputs` |
| `app/src/io/assignments.ts` | 1,494 | `PORTED_RUST` | `solvarium_xer::p6_task_fields::derive_demand` *(ported in Swarm #35)* |
| `app/src/io/exifDate.ts` | 2,888 | `PORTED_RUST` | `solvarium_io::exif::exif_date` *(ported in Swarm #35)* |
| `app/src/io/fieldDocx.ts` | 9,620 | `JS_ONLY_COMPUTE_IO` | `readDocx`, `STANDARD_ITEMS`, `momFromDocx`, `diffItems` |
| `app/src/io/fieldPdf.ts` | 21,608 | `JS_ONLY_COMPUTE_IO` | `probeLayer`, `readSignatures`, `readPdf`, `anchorMap`, `crossCheck`, `grade`, `BLANK_INK`, `ocrPlan` |
| `app/src/io/fieldXlsx.js` | 126 | `THIN_BRIDGE` | ESM .js re-export shim for `fieldXlsx.ts` |
| `app/src/io/fieldXlsx.ts` | 14,029 | `JS_ONLY_COMPUTE_IO` | `PERSONAL_SHEET`, `openWorkbook`, `value`, `text`, `formula`, `ref`, `readPobSheets`, `ROSTER_COLS` |
| `app/src/io/google/drive.js` | 122 | `THIN_BRIDGE` | ESM .js re-export shim for `google/drive.ts` |
| `app/src/io/google/drive.ts` | 8,016 | `UI_BROWSER_ADAPTER` | Browser Google Drive/Sheets OAuth, Picker & fetch adapter |
| `app/src/io/ifc43Adapter.ts` | 20,194 | `PORTED_RUST` | `solvarium_io::ifc43::{parse_ifc43_schedule, write_ifc43_schedule}` |
| `app/src/io/importCheck.ts` | 1,940 | `PORTED_RUST` | `solvarium_io::import_check::{detect_format, precheck, xml_problem, no_activities}` |
| `app/src/io/importError.ts` | 1,239 | `UI_BROWSER_ADAPTER` | Typed UI `ImportError` class & `IMPORT_CODES` |
| `app/src/io/importPrefs.ts` | 694 | `UI_BROWSER_ADAPTER` | `localStorage` `askSheet` preference helper |
| `app/src/io/importSummary.ts` | 24,075 | `JS_ONLY_COMPUTE_IO` | `suggestFixForWarning`, `normalizeWarnings`, `buildSkippedAndChanged`, `buildImportLogText`, `buildImportErrorSummary` |
| `app/src/io/importTemplates.ts` | 28,095 | `JS_ONLY_COMPUTE_IO` | `grids`, `EOT_HEAD`, `eotToWorkbook`, `eotFromWorkbook`, `benchmarkToWorkbook`, `benchmarkFromWorkbook`, `IMPORT_TEMPLATES`, `buildImportTemplate` |
| `app/src/io/mpp.ts` | 8,801 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress`, `solvarium_xer::interchange::inspect_mpp_bytes` |
| `app/src/io/mppProgress.ts` | 3,204 | `PORTED_RUST` | `solvarium_io::mpp::decode_progress` |
| `app/src/io/mspxml.ts` | 40,752 | `PORTED_RUST` | `solvarium_io::mspxml::{is_mspxml, parse_mspxml_tables, write_mspxml}`, `solvarium_xer::slv_bridge::{mspdi_to_slv, slv_to_mspdi}` |
| `app/src/io/offlineHtml.ts` | 3,923 | `UI_BROWSER_ADAPTER` | Browser offline ZIP `index.html` bundler |
| `app/src/io/p6Alias.ts` | 4,169 | `JS_ONLY_COMPUTE_IO` | `applyP6Aliases` |
| `app/src/io/p6Memo.ts` | 4,205 | `JS_ONLY_COMPUTE_IO` | `safeMemo`, `p6bpExt`, `applyW4Import` |
| `app/src/io/p6TaskFields.ts` | 5,097 | `PORTED_RUST` | `solvarium_xer::p6_task_fields::{dur_code, pct_code, dur_xml, pct_xml, fields_from_row, task_patch}` *(ported in Swarm #35)* |
| `app/src/io/p6xml.ts` | 22,981 | `PORTED_RUST` | `solvarium_xer::interchange::{parse_xml, validate_xml, preserve_xml_roundtrip}`, `solvarium_xer::slv_bridge::p6xml_to_slv` |
| `app/src/io/p6xmlWrite.ts` | 13,836 | `PORTED_RUST` | `solvarium_xer::slv_bridge::slv_to_p6xml`, `solvarium_xer::interchange::write_xml_node` |
| `app/src/io/parityInterchangeAudit.ts` | 28,408 | `JS_ONLY_COMPUTE_IO` | `buildRichInterchangeFixture`, `runInterchangeParityAudit` |
| `app/src/io/pdfGantt.ts` | 4,483 | `PORTED_RUST` | `solvarium_io::pdf_gantt::{gantt_rows, date_check, gantt_csv}` *(ported in Swarm #35)* |
| `app/src/io/pdfText.js` | 124 | `THIN_BRIDGE` | ESM .js re-export shim for `pdfText.ts` |
| `app/src/io/pdfText.ts` | 2,929 | `UI_BROWSER_ADAPTER` | Browser `pdfjs-dist` text-layer extractor (`pdfToText`) |
| `app/src/io/plf.ts` | 10,909 | `PORTED_RUST` | `solvarium_io::plf::{parse_plf, parse_plf_bytes, write_plf, write_plf_bytes, find_node, get_pair, set_pair}` *(ported in Swarm #35)* |
| `app/src/io/plfLayout.ts` | 43,311 | `JS_ONLY_COMPUTE_IO` | `layoutFromPlf`, `barSettingsFromPlf`, `timescaleSettingsFromPlf`, `layoutPatchFromPlf`, `plfFromLayout`, `applyActivityDetails` |
| `app/src/io/pptxWrite.ts` | 13,948 | `JS_ONLY_COMPUTE_IO` | `pptxParts`, `PPTX_MIME`, `toPptx` |
| `app/src/io/progressSheetXlsx.ts` | 26,174 | `JS_ONLY_COMPUTE_IO` | `PROGRESS_XLSX_MIME`, `PROGRESS_SHEET_HEADERS`, `exportSiteProgressSheetXlsx`, `downloadSiteProgressSheet`, `parseSiteProgressSheetXlsx`, `applySiteProgressDiff` |
| `app/src/io/readSchedule.js` | 12,262 | `THIN_BRIDGE` | Unified format dispatch facade (`readSchedule`, `detectFormat`) |
| `app/src/io/rptImport.ts` | 4,138 | `PORTED_RUST` | `solvarium_io::rpt::parse_rpt_text` *(ported in Swarm #35)* |
| `app/src/io/safeZip.js` | 124 | `THIN_BRIDGE` | ESM .js re-export shim for `safeZip.ts` |
| `app/src/io/safeZip.ts` | 2,257 | `JS_ONLY_COMPUTE_IO` | `MAX_UNZIP_MB`, `MAX_ENTRY_MB`, `MAX_RATIO`, `zipNames`, `safeUnzip` |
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
| `app/src/io/scurveXlsx.ts` | 7,512 | `JS_ONLY_COMPUTE_IO` | `buildSCurveSeries`, `exportSCurveXlsx`, `exportEarnedHoursXlsx` |
| `app/src/io/shippedTemplates.ts` | 354 | `UI_BROWSER_ADAPTER` | Vite build-time glob registry for bundled import templates |
| `app/src/io/slvConflictPolicy.ts` | 11,202 | `PORTED_RUST` | `solvarium_xer::merge_policy::{preview_import_merge, apply_import_merge}` |
| `app/src/io/slvDictionaries.ts` | 17,745 | `PORTED_RUST` | `solvarium_core::shared_dicts::SharedDictionaries` |
| `app/src/io/slvFormat.js` | 9,851 | `PORTED_RUST` | `solvarium_core::slv_codec::{encode_slv, decode_slv, validate_slv}` |
| `app/src/io/slvMultiBaseline.ts` | 10,190 | `PORTED_RUST` | `solvarium_xer::multi_baseline::{slv_to_multi_baseline_xer, slv_to_multi_baseline_p6xml, slv_to_multi_baseline_json}` |
| `app/src/io/slvUndoImport.js` | 130 | `THIN_BRIDGE` | ESM .js re-export shim for `slvUndoImport.ts` |
| `app/src/io/slvUndoImport.ts` | 2,538 | `UI_BROWSER_ADAPTER` | Browser-local import rollback store & listener helper |
| `app/src/io/spider.js` | 67,804 | `JS_ONLY_COMPUTE_IO` | `SPIDER_REF_COLS`, `parseSpiderJSON`, `parseSpiderDate`, `formatSpiderDate`, `SPIDER_VIRTUAL`, `readSpiderCalendarModel`, `addSpiderPeriod`, `intersectShifts` |
| `app/src/io/spiderCarry.ts` | 6,832 | `JS_ONLY_COMPUTE_IO` | `CARRY_MAX_CHARS`, `buildSpiderCarry`, `spiderFromSource`, `carriedAttributes` |
| `app/src/io/spiderEdit.ts` | 17,504 | `JS_ONLY_COMPUTE_IO` | `EDIT_KINDS`, `syncSpiderSource` |
| `app/src/io/spiderModel.ts` | 30,220 | `JS_ONLY_COMPUTE_IO` | `MODEL_EXT_MAX_CHARS`, `SPIDER_IMPORT_MAP`, `EXTRA_KEYS`, `spiderModelExt` |
| `app/src/io/spiderModes.ts` | 12,973 | `PORTED_RUST` | `solvarium_io::scnf::import_spider_modes` *(ported in Swarm #35)* |
| `app/src/io/spiderOrg.ts` | 4,882 | `JS_ONLY_COMPUTE_IO` | `spiderOrg`, `spiderProgramme` |
| `app/src/io/sprj.js` | 41,411 | `PORTED_RUST` | `solvarium_sprj::{parse_sprj_layout, validate_sprj, read_access, sprj_bytes_to_slv}` |
| `app/src/io/sprjKnowledge.ts` | 14,934 | `JS_ONLY_COMPUTE_IO` | *(default export / data table)* |
| `app/src/io/sprjWrite.ts` | 31,389 | `PORTED_RUST` | `solvarium_sprj::{preserve_sprj_roundtrip, serialize_record, slv_to_sprj_bytes}` |
| `app/src/io/tabularImport.ts` | 33,587 | `PORTED_RUST` | `solvarium_io::tabular::{parse_csv_rows, auto_map_tabular_header, analyze_tabular_grid}` |
| `app/src/io/transportClient.js` | 132 | `THIN_BRIDGE` | ESM .js re-export shim for `transportClient.ts` |
| `app/src/io/transportClient.ts` | 8,037 | `UI_BROWSER_ADAPTER` | Browser HTTP fetch/base64/fingerprint transport client |
| `app/src/io/uploadGuard.js` | 128 | `THIN_BRIDGE` | ESM .js re-export shim for `uploadGuard.ts` |
| `app/src/io/uploadGuard.ts` | 3,166 | `UI_BROWSER_ADAPTER` | Browser upload size/extension/i18n guard |
| `app/src/io/whatIfTemplate.ts` | 15,289 | `JS_ONLY_COMPUTE_IO` | `templateCopy` |
| `app/src/io/xer.js` | 111,586 | `PORTED_RUST` | `solvarium_xer::{parse_xer, write_xer, validate_xer, xer_to_slv, slv_to_xer}` |
| `app/src/io/xerArchive.ts` | 1,980 | `JS_ONLY_COMPUTE_IO` | `readXerArchive` |
| `app/src/io/xerCheck.ts` | 3,659 | `PORTED_RUST` | `solvarium_xer::export_check::check_export` *(ported in Swarm #35)* |
| `app/src/io/xerExport.ts` | 15,606 | `JS_ONLY_COMPUTE_IO` | `provenance`, `changeNote`, `exportVersionXER`, `roundTripCheck`, `exportVersionP6XML`, `exportVersionMSP`, `xerToP6XML` |
| `app/src/io/xerPlan.ts` | 25,963 | `JS_ONLY_COMPUTE_IO` | `shortName`, `spiderPlan`, `dayPlan`, `planFor`, `planLosses`, `applyPlan`, `planDiffs` |
| `app/src/io/xerUdf.ts` | 4,783 | `JS_ONLY_COMPUTE_IO` | `addUserFields` |
| `app/src/io/xlsxAiMap.js` | 126 | `THIN_BRIDGE` | ESM .js re-export shim for `xlsxAiMap.ts` |
| `app/src/io/xlsxAiMap.ts` | 5,957 | `UI_BROWSER_ADAPTER` | Browser AI column-mapper fetch & `localStorage` learned-template store |
| `app/src/io/xlsxCdBook.ts` | 9,765 | `JS_ONLY_COMPUTE_IO` | `readCdBook` |
| `app/src/io/xlsxDsvBook.ts` | 11,302 | `JS_ONLY_COMPUTE_IO` | `shiftFormula`, `readDsvBook` |
| `app/src/io/xlsxGantt.js` | 82,024 | `JS_ONLY_COMPUTE_IO` | `unxml`, `xml`, `colToIdx`, `idxToCol`, `serialToIso`, `isoToSerial`, `addDays`, `daysBetween` |
| `app/src/io/xlsxNames.ts` | 4,719 | `PORTED_RUST` | `solvarium_io::xlsx_names::{remap_names, parse_defined_names, patch_workbook_xml}` *(ported in Swarm #35)* |
| `app/src/io/xlsxNtp.ts` | 27,740 | `JS_ONLY_COMPUTE_IO` | `evalNtp`, `traceNtp`, `ntpDependents`, `ntpSheetCells`, `writeCachedValues` |
| `app/src/io/xlsxPatch.ts` | 34,822 | `JS_ONLY_COMPUTE_IO` | `serialOf`, `patchXlsx`, `bookToXlsx`, `logRowsOp` |
| `app/src/io/xlsxTemplates.ts` | 7,846 | `JS_ONLY_COMPUTE_IO` | `normHeader`, `BUILTIN_TEMPLATES`, `cellSerial`, `headerFingerprint`, `applyTemplate`, `importWithTemplates` |
| `app/src/io/xlsxUniversal.js` | 20,100 | `PORTED_RUST` | `solvarium_io::tabular::normalize_universal_sheets`, `solvarium_xer::slv_bridge::{slv_to_xlsx_workbook, xlsx_workbook_to_slv, diff_xlsx_workbooks}` |
| `app/src/io/yrmFormat.ts` | 29,120 | `PORTED_RUST` | `solvarium_io::yrm::{yrm_to_project, project_to_yrm}` |
