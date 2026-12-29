# Real-World File Interchange & Lossless Round-Trip Parity Matrix (Track 3)

## Rich Multi-WBS Benchmark Fixture

Every format below is audited end-to-end against `buildRichInterchangeFixture()` (`app/src/io/parityInterchangeAudit.ts`):

- **Project:** `Parity Interchange Showcase — Café` (`PARITY-2026`), start `2026-03-02`, Data Date day `8`, reference F9 CPM makespan **`42d`**
- **WBS:** 5 multi-level WBS nodes (`Phase 1 / Engineering`, `Phase 1 / Procurement`, `Phase 2 / Construction / Civil`, `Phase 2 / Construction / MEP`, `Phase 3 / Commissioning`)
- **Relationships (11 total):** all 4 types (`FS`, `SS`, `FF`, `SF`) including positive lags (`FS+2`, `SS+2`, `SS+1`, `SF+2`) and **negative lags / leads** (`FF-1`, `FS-2`)
- **Constraints (all 8 types):** `ASAP` (unconstrained), `ALAP`, `SNET`, `SNLT`, `FNET`, `FNLT`, `MSO`, `MFO`
- **Milestones:** Start milestone (`M01`, `TT_Mile`) and Finish milestone (`M99`, `TT_FinMile`)
- **Task Splits:** `A30` with `suspendDay=14` / `resumeDay=16` and 2-segment split array `[{10..14}, {16..22}]`
- **Calendars:** 3 calendars (`wd5` 5-day + holiday exception `2026-03-17`, `wd6` 6-day, `all7` 24/7)
- **Resources & Costs:** 4 resources across all 3 types (`RT_Labor`, `RT_Equip`, `RT_Mat`) with daily rates, activity assignments, and 2 `PROJCOST` activity expenses (`$4,500` + `$18,000`)
- **Baselines, Actuals, Codes, Notes & UTF-8:** Project baseline slot + activity baseline start/finish, Completed + In-Progress (`50%`) + Not-Started activities, 10 activity code assignments (`Discipline`, `Area`), 3 activity notes, and UTF-8 accented names (`Café`, `Équipe`)

## Format Parity Matrix (Export → Re-Import → F9 CPM)

| Format | Acts | Links & 4 Types | Neg Lags | Constraints | Milestones | Splits | Cals / Holidays | Resources & Rates | Expenses | Baselines | Actuals / % | Activity Codes | Notes | UTF-8 | F9 Makespan | Known Format Limitations (Reported Explicitly) |
|---|---:|---:|:---:|---:|---:|:---:|---:|:---:|:---:|---:|---:|---:|---:|:---:|---:|---|
| **Solvarium (`.slv`)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Yes | 3 / 1 | 4 / Yes | Yes | 10 + slot | 3/3 | 10/10 | 3/3 | Yes | **42d** (=42d) | None — 100% lossless canonical container |
| **Primavera P6 (`.xer`)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Yes (Suspend/Resume) | 3 / 1 | 4 / Yes | Yes | 10/10 | 3/3 | 10/10 | 3/3 | Yes | **42d** (=42d) | Multi-segment split arrays map to P6 Suspend/Resume dates |
| **Primavera P6 XML (`.xml`)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Yes (Suspend/Resume) | 3 / 1 | 4 / Yes | No | 10/10 | 3/3 | 10/10 | 3/3 | Yes | **42d** (=42d) | `PROJCOST` activity expenses are XER-only; P6 XML carries resource rates & assignment costs |
| **MS Project XML (MSPDI)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Warned | 3 / 1 | 4 / Yes | Opt-in | 10/10 (BL0) | 3/3 | 10/10 (OutlineCode) | 3/3 (`<Notes>`) | Yes | **42d** (=42d) | Split pauses warned as continuous durations; expenses require cost-centre export option |
| **IFC 4.3 (`.ifc` STEP)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Yes (`Pset`) | 3 / 1 | 0 / No (Warned) | No (Warned) | 10/10 (`Pset`) | 3/3 | 10/10 (`Pset`) | 3/3 (`Pset`) | Yes | **42d** (=42d) | Resources/assignments/expenses explicitly listed in F12 Export `Lost` section |
| **Excel Universal (`.xlsx`)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 7/7 (+ASAP) | 2/2 | Yes | 3 / 1 | 4 / Yes | No | 10/10 | 3/3 | 10/10 | 3/3 | Yes | **42d** (=42d) | Activity expenses live in dedicated cost workbook exports |
| **CSV (`.csv`)** | 10/10 | 11/11 (`FF,FS,SF,SS`) | Yes | 0 | 2/2 | No | 2 / 0 | 0 / No | No | 0 | 3/3 (`%`) | 0 | 0 | Yes | 31d (unconstrained) | Flat tabular format: carries ID, Name, WBS, Duration, Predecessors (4 types + signed lags), %, 5d/6d/7d calendar |
| **Spider Project (`.sprj`)** | Byte-exact | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Preserved | Yes | Byte-exact | Binary `SourceEnvelope.sprj_tags_bin` round-trip verified via Rust `solvarium-sprj` + WASM |

## Interchange Bugs Found & Fixed

1. **Rust `.slv` <-> JS `.slv` interoperability & format detection (`slv_ir.rs`, `slvFormat.js`)**:
   - Fixed `detect_format_and_encoding` in `engine-rs/crates/solvarium-core/src/slv_ir.rs` to detect both Rust `ir/project` and JS `domains/project` `.slv` archives as `SlvFormat::Slv`, and added `SlvFormat::Ifc` (`ISO-10303-21`) auto-detection.
   - Fixed `app/src/io/slvFormat.js` WASM property mismatches (`base64` vs `bytesBase64`, `document` vs `doc`) and added `ir/*.json` + `envelope/raw_json.json` decoding so Rust-written and JS-written `.slv` files open seamlessly in both runtimes.
2. **Rust `solvarium-xer` `slv_bridge.rs` silent field drops & P6 XML link-type corruption**:
   - Fixed `p6xml_to_slv` bug where P6 XML `<Type>Start to Start</Type>`, `Finish to Finish`, and `Start to Finish` were silently downgraded to `FS`; fixed `slv_to_p6xml` to emit standard P6 XML link/constraint/status/type strings instead of raw `SS`/`FF` codes.
   - Added full UTC civil-date timestamp conversion (zero timezone drift) and round-trip preservation for calendars (weekly shifts + holiday exceptions), WBS hierarchy, all 9 P6 constraints, actual dates, `% complete`, suspend/resume splits, resources + `RSRCRATE`, `TASKRSRC` costs, `PROJCOST`, `ACTVTYPE`/`ACTVCODE`/`TASKACTV`, and `MEMOTYPE`/`TASKMEMO` across `xer_to_slv`/`slv_to_xer`, `p6xml_to_slv`/`slv_to_p6xml`, `mspdi_to_slv`/`slv_to_mspdi`, `slv_from_json_value`, and `slv_to_xlsx_workbook`/`xlsx_workbook_to_slv`.
3. **Rust `solvarium-core` `slv_adapters.rs` `project_to_day_grid_json`**:
   - Stopped hardcoding a single dummy `cal_default` calendar; now preserves all calendars + exceptions, `startDate`, `dataDate`, `wbs`, `status`, `remain`, `pct`, actuals, constraints, splits, resource rates, `ext.F16.codes`, and canonical `ext.U04.notes`.
4. **Fresh XER export & import silent drops (`app/src/io/xer.js`)**:
   - Fixed `writeBackXER` dropping `a.pct` to `0` on active activities when no prior XER source existed.
   - Added `RSRCRATE` emission for resource daily rates, `ACTVTYPE`/`ACTVCODE`/`TASKACTV` emission from `ext.F16.codes` without requiring a prior source XER, `MEMOTYPE`/`TASKMEMO` emission from `ext.U04.notes`, and automatic `suspend_date`/`resume_date` derivation from `a.segments`.
   - Fixed `xerToProject` so direct `.xer`, P6 `.xml`, and MS Project `.xml` imports populate `project.ext.F16` (`codeTypes` + `codes`) directly instead of dropping activity codes outside the F16 wizard.
5. **P6 XML export & import drops (`app/src/io/p6xmlWrite.ts`, `app/src/io/p6xml.ts`)**:
   - Added `<ActivityCodeType>`, `<ActivityCode>`, `<ActivityCodeAssignment>`, `<UDFType>`, `<UDFValue>`, `<NotebookTopic>`, `<ActivityNote>`, `<DefaultPricePerUnit>`, and assignment `<ActualUnits>`/`<RemainingUnits>`/`<PlannedCost>`/`<ActualCost>`/`<RemainingCost>` on write and read.
6. **MS Project XML (MSPDI) Rust + TS parity upgrades (`engine-rs/crates/solvarium-io/src/mspxml.rs`, `app/src/io/mspxml.ts`)**:
   - Fixed Resource `<Type>` silently downgrading `RT_Equip` to `1` (`RT_Labor`) instead of `2`.
   - Added `<Notes>` <-> `TASKMEMO`/`MEMOTYPE` and `<StandardRate>` <-> `RSRCRATE` in lockstep across both Rust and TypeScript (`test:rust-io-schedgen-parity` 535/535 EXACT).
7. **IFC 4.3 (`IFC4X3_ADD2`) fidelity & explicit limitation reporting (`engine-rs/crates/solvarium-io/src/ifc43.rs`, `app/src/io/ifc43Adapter.ts`, `app/src/workspace/windows/F12Window.jsx`)**:
   - Added schema-valid `IFCPROPERTYSINGLEVALUE` + `IFCPROPERTYSET` (`Pset_SolvariumTaskMeta`) + `IFCRELDEFINESBYPROPERTIES` round-trip for constraints, baseline dates, suspend/resume splits, notes, and activity codes.
   - Wired `F12Window.jsx` to explicitly report IFC resource/assignment/expense limitations in `report.lost` (zero silent drops) and fixed `f12-rt-run` round-trip re-check for both `slv` and `ifc`.
8. **Universal Excel `.xlsx` calendar holiday & metadata drops (`app/src/io/xlsxUniversal.js`)**:
   - Fixed `Uint8Array` `isWork` check (previously `Array.isArray(c.isWork)` silently returned `false` and dropped every calendar holiday!) and added `RSRC`, `CALENDAR`, constraints, actuals, baselines, splits, codes, and notes sheets/columns.
9. **Malformed/empty file error guidance (`app/src/io/importSummary.ts`)**:
   - Added explicit, actionable error headlines and recovery steps for `.ifc` and `.slv` malformed/corrupt/empty files alongside `.xer`, P6 `.xml`, MSPDI `.xml`, `.sprj`, `.xlsx`, and `.csv`.
10. **Universal Excel sheet-picker silent downgrade (`app/src/state/io.js`)**:
   - Multi-sheet F12 Universal `.xlsx` used to open the sheet picker; picking `TASK` skipped `parseUniversalXlsxWorkbook` (`readWorkbook` only uses the universal path when `!opts.sheet`) and dropped preds/resources/calendars. Universal workbooks now skip the picker and import all six domain sheets as one schedule.
11. **F10 / recorded-date `Invalid time value` (`app/src/views/calcProfileTypes.ts`)**:
   - Guarded `msToIso` and `attachRecordedDates` so non-finite timestamps never call `Date.toISOString()` after P6/MSP/IFC re-import + F9.
