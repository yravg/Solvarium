//! Lossless Primavera P6 XER, P6 XML, and Microsoft Project XML/MSPDI interchange engine.
//!
//! Preserves exact `ERMHDR` line, `%T` table order, `%F` column order, `%R` row order,
//! empty trailing fields, and unknown tables/columns/elements verbatim on round-trip.

pub mod archive;
pub mod export_check;
pub mod interchange;
pub mod merge_policy;
pub mod multi_baseline;
pub mod p6_alias;
pub mod p6_memo;
pub mod p6_task_fields;
pub mod parity_interchange_audit;
pub mod sched_options;
pub mod slv_bridge;
pub mod udf;
pub mod xer_export;
pub mod xer_plan;

use std::collections::{HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};

pub use archive::{
    MAX_UPLOAD_MB as XER_ARCHIVE_MAX_UPLOAD_MB, MAX_XER_ARCHIVE_ENTRIES, XerArchiveEntry,
    XerArchiveError, read_xer_archive,
};
pub use export_check::{
    ExportCarries, ExportCheckActivity, ExportCheckPred, ExportCheckProject, ExportCheckResource,
    ExportCheckResult, ExportFinding, check_export,
};
pub use interchange::{
    InterchangeError, MppProbe, XmlNode, XmlValidation, inspect_mpp_bytes, parse_xml,
    preserve_xml_roundtrip, validate_xml, write_xml_node,
};
pub use merge_policy::{
    ConflictItem, DictConflictAction, ImportConflictPolicy, ImportMode, MergePreview, MergeResult,
    apply_import_merge, preview_import_merge,
};
pub use multi_baseline::{
    slv_to_multi_baseline_json, slv_to_multi_baseline_p6xml, slv_to_multi_baseline_xer,
};
pub use p6_alias::{
    P6AliasActivity, P6AliasConstraint, P6AliasPredecessor, P6AliasProject, P6AliasSchedOptions,
    apply_p6_aliases,
};
pub use p6_memo::{
    P6BpExt, P6MemoItem, W4ApplyOutput, apply_w4_import, apply_w4_import_text, memo_text, p6bp_ext,
    safe_memo,
};
pub use p6_task_fields::{
    ACTIVITY_TYPES, AssignmentRow, DUR_TYPES, DerivedDemand, P6ActivityTaskFields, P6TaskPatchValue,
    P6TaskRow, PCT_TYPES, derive_demand, dur_code, dur_xml, fields_from_row, pct_code, pct_xml,
    task_patch,
};
pub use parity_interchange_audit::{
    AUDIT_HORIZON, AUDIT_START_ISO, FixtureSummary, FormatParityRow, InterchangeAuditReport,
    MalformedCaseResult, build_csv_from_project, build_rich_interchange_fixture, fixture_summary,
    run_interchange_parity_audit,
};
pub use sched_options::{
    ProjectSelection, ReadSchedOptionsResult, SchedOptionRow, SchedOpts, XER_MAX, XER_MIN,
    XerRowMap, XerVersionInfo, pick_project, project_selection, read_sched_options,
    xer_version_info,
};
pub use slv_bridge::{
    XlsxFieldDiff, XlsxSheet, XlsxWorkbook, diff_xlsx_workbooks, mpp_probe_to_slv, mspdi_to_slv,
    p6xml_to_slv, slv_from_json_value, slv_to_mspdi, slv_to_p6xml, slv_to_xer,
    slv_to_xlsx_workbook, xer_to_slv, xlsx_workbook_to_slv,
};
pub use udf::{UdfActivityInput, UdfCodeTypeInput, UdfF16Ext, UdfProjectInput, add_user_fields};
pub use xer_export::{
    BridgedLink, DurationChange, ExportActivity, ExportCalendar, ExportPred, ExportProject,
    ProvenanceSummary, RoundTripResult, TASK0, XerExportError, XerToP6XmlResult, change_note,
    export_filename, format_msp_warning, provenance, round_trip_check_plan,
    round_trip_check_projects, slug, stable_ids, xer_to_p6xml,
};
pub use xer_plan::{
    PlanDiffRow, XerPlan, XerPlanRow, apply_plan, day_plan, p6_stamp, parse_p6_ms, plan_diffs,
    short_name,
};

/// Structured validation / repair diagnostic shared across XER, P6 XML, and MSPDI/MPP.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Diagnostic {
    pub severity: String,
    pub code: String,
    pub table: Option<String>,
    #[serde(rename = "rowIndex")]
    pub row_index: Option<usize>,
    pub message: String,
    pub repairable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suggestion: Option<String>,
}

/// Errors produced when parsing a malformed XER document.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum XerError {
    MissingHeader,
}

impl fmt::Display for XerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::MissingHeader => write!(f, "XER document is missing ERMHDR header line"),
        }
    }
}

impl std::error::Error for XerError {}

/// One `%T` table in an XER file, preserving exact column and row order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XerTable {
    pub name: String,
    pub fields: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

impl XerTable {
    /// Column index of `field`, if present.
    pub fn field_index(&self, field: &str) -> Option<usize> {
        self.fields.iter().position(|f| f == field)
    }

    /// Cell value at `(row_idx, field)`, or `None` if missing.
    pub fn get(&self, row_idx: usize, field: &str) -> Option<&str> {
        let fi = self.field_index(field)?;
        self.rows
            .get(row_idx)
            .and_then(|r| r.get(fi))
            .map(String::as_str)
    }
}

/// Complete lossless representation of an XER document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XerDocument {
    /// Verbatim `ERMHDR\t...` line (without line terminator).
    pub header: String,
    /// Ordered `%T` tables.
    pub tables: Vec<XerTable>,
    /// Line ending observed in the input (`"\r\n"` or `"\n"`).
    pub eol: String,
    /// Whether the document ended with `%E`.
    pub has_end_marker: bool,
}

impl XerDocument {
    /// Look up a table by name.
    pub fn table(&self, name: &str) -> Option<&XerTable> {
        self.tables.iter().find(|t| t.name == name)
    }

    /// Mutable lookup of a table by name.
    pub fn table_mut(&mut self, name: &str) -> Option<&mut XerTable> {
        self.tables.iter_mut().find(|t| t.name == name)
    }
}

/// Parse an XER string losslessly without dropping unknown tables, columns, or rows.
pub fn parse_xer(text: &str) -> Result<XerDocument, XerError> {
    let text = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" }.to_string();
    let mut header: Option<String> = None;
    let mut tables: Vec<XerTable> = Vec::new();
    let mut has_end_marker = false;

    for raw_line in text.split('\n') {
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        if line.is_empty() {
            continue;
        }
        if header.is_none() && line.starts_with("ERMHDR") {
            header = Some(line.to_string());
            continue;
        }
        if let Some(rest) = line.strip_prefix("%T\t") {
            tables.push(XerTable {
                name: rest.trim().to_string(),
                fields: Vec::new(),
                rows: Vec::new(),
            });
        } else if let Some(rest) = line.strip_prefix("%F\t") {
            if let Some(tbl) = tables.last_mut() {
                tbl.fields = rest.split('\t').map(String::from).collect();
            }
        } else if let Some(rest) = line.strip_prefix("%R\t") {
            if let Some(tbl) = tables.last_mut() {
                tbl.rows.push(rest.split('\t').map(String::from).collect());
            }
        } else if line == "%E" {
            has_end_marker = true;
            break;
        }
    }

    let Some(hdr) = header else {
        return Err(XerError::MissingHeader);
    };
    Ok(XerDocument {
        header: hdr,
        tables,
        eol,
        has_end_marker,
    })
}

/// Serialize a `XerDocument` back to `.xer` text verbatim.
pub fn write_xer(doc: &XerDocument) -> String {
    let eol = if doc.eol.is_empty() { "\r\n" } else { &doc.eol };
    let mut out = String::new();
    out.push_str(&doc.header);
    out.push_str(eol);
    for t in &doc.tables {
        out.push_str("%T\t");
        out.push_str(&t.name);
        out.push_str(eol);
        out.push_str("%F\t");
        out.push_str(&t.fields.join("\t"));
        out.push_str(eol);
        for r in &t.rows {
            out.push_str("%R\t");
            out.push_str(&r.join("\t"));
            out.push_str(eol);
        }
    }
    if doc.has_end_marker {
        out.push_str("%E");
        out.push_str(eol);
    }
    out
}

/// Key columns used to match rows when preserving unknown extra columns on known tables.
fn row_key_field(table_name: &str) -> Option<&'static str> {
    match table_name {
        "TASK" => Some("task_code"),
        "PROJECT" => Some("proj_short_name"),
        "RSRC" => Some("rsrc_short_name"),
        "CALENDAR" => Some("clndr_name"),
        "PROJWBS" => Some("wbs_short_name"),
        "CURRTYPE" => Some("curr_short_name"),
        _ => None,
    }
}

/// Merge an `exported` XER document with its `base` (source) XER document so that:
/// 1. Every unknown `%T` table from `base` not written in `exported` is preserved verbatim.
/// 2. Any extra columns present on a known table in `base` but absent in `exported` are
///    carried through onto matching rows (matched by natural key or row index).
/// 3. Original `base` table ordering is respected where possible, with new tables appended.
pub fn merge_preserved(base: &XerDocument, exported: &XerDocument) -> XerDocument {
    let mut exp_map: HashMap<&str, XerTable> = exported
        .tables
        .iter()
        .map(|t| (t.name.as_str(), t.clone()))
        .collect();
    let mut out_tables: Vec<XerTable> =
        Vec::with_capacity(base.tables.len().max(exported.tables.len()));
    let mut seen: HashSet<String> = HashSet::new();

    for bt in &base.tables {
        seen.insert(bt.name.clone());
        if let Some(mut et) = exp_map.remove(bt.name.as_str()) {
            // Preserve extra unknown columns from `base` on matching rows of `exported`.
            let exp_fields: HashSet<&str> = et.fields.iter().map(String::as_str).collect();
            let extra_cols: Vec<(usize, String)> = bt
                .fields
                .iter()
                .enumerate()
                .filter(|(_, f)| !exp_fields.contains(f.as_str()))
                .map(|(i, f)| (i, f.clone()))
                .collect();
            if !extra_cols.is_empty() {
                let key_f = row_key_field(&bt.name);
                let base_by_key: HashMap<&str, usize> = key_f
                    .and_then(|kf| bt.field_index(kf))
                    .map(|kfi| {
                        bt.rows
                            .iter()
                            .enumerate()
                            .filter_map(|(ri, r)| r.get(kfi).map(|v| (v.as_str(), ri)))
                            .collect()
                    })
                    .unwrap_or_default();
                let exp_kfi = key_f.and_then(|kf| et.field_index(kf));
                let base_len = et.fields.len();
                for (_, col_name) in &extra_cols {
                    et.fields.push(col_name.clone());
                }
                for (ri, row) in et.rows.iter_mut().enumerate() {
                    while row.len() < base_len {
                        row.push(String::new());
                    }
                    let matched_base = exp_kfi
                        .and_then(|kfi| row.get(kfi))
                        .and_then(|kv| base_by_key.get(kv.as_str()).copied())
                        .or((ri < bt.rows.len()).then_some(ri));
                    for &(src_ci, _) in &extra_cols {
                        let val = matched_base
                            .and_then(|bi| bt.rows.get(bi))
                            .and_then(|br| br.get(src_ci))
                            .cloned()
                            .unwrap_or_default();
                        row.push(val);
                    }
                }
            }
            out_tables.push(et);
        } else {
            // Unknown table in base: carry verbatim!
            out_tables.push(bt.clone());
        }
    }

    // Append any brand-new tables introduced by `exported`.
    for et in &exported.tables {
        if !seen.contains(&et.name) {
            out_tables.push(et.clone());
        }
    }

    XerDocument {
        header: if exported.header.is_empty() {
            base.header.clone()
        } else {
            exported.header.clone()
        },
        tables: out_tables,
        eol: base.eol.clone(),
        has_end_marker: exported.has_end_marker || base.has_end_marker,
    }
}

/// Convenience helper: parse `base_xer` and `exported_xer`, merge preserved tables/columns,
/// and serialize back to XER text.
pub fn preserve_xer_roundtrip(base_xer: &str, exported_xer: &str) -> Result<String, XerError> {
    let base = parse_xer(base_xer)?;
    let exp = parse_xer(exported_xer)?;
    Ok(write_xer(&merge_preserved(&base, &exp)))
}

const KNOWN_XER_TABLES: &[&str] = &[
    "CURRTYPE",
    "FINTMPL",
    "NONWORK",
    "OBS",
    "UDFTTYPE",
    "UDFTYPE",
    "ACCOUNT",
    "MEMOTYPE",
    "PROJWBS",
    "PROJECT",
    "CALENDAR",
    "SCHEDOPTIONS",
    "RSRC",
    "RSRCRATE",
    "RSRCCURVDATA",
    "ACTVTYPE",
    "ACTVCODE",
    "TASK",
    "TASKPRED",
    "TASKRSRC",
    "TASKACTV",
    "TASKMEMO",
    "TASKFIN",
    "TRSRCFIN",
    "PROJCOST",
    "WBSMEMO",
    "UDFVALUE",
    "FINDATES",
    "PHASE",
    "ROLE",
    "ROLERATE",
    "RSRCROLE",
];

fn known_columns_for_table(table: &str) -> Option<&'static [&'static str]> {
    match table {
        "PROJECT" => Some(&[
            "proj_id",
            "fy_start_month_num",
            "rsrc_self_add_flag",
            "allow_complete_flag",
            "rsrc_multi_assign_flag",
            "checkout_flag",
            "project_flag",
            "step_complete_flag",
            "cost_qty_recalc_flag",
            "batch_sum_flag",
            "name_sep_char",
            "def_complete_pct_type",
            "proj_short_name",
            "acct_id",
            "orig_proj_id",
            "source_proj_id",
            "base_type_id",
            "clndr_id",
            "sum_base_proj_id",
            "task_code_base",
            "task_code_step",
            "priority_num",
            "wbs_max_sum_level",
            "strgy_priority_num",
            "last_checksum",
            "critical_drtn_hr_cnt",
            "def_cost_per_qty",
            "last_recalc_date",
            "plan_start_date",
            "plan_end_date",
            "scd_end_date",
            "add_date",
            "last_tasksum_date",
            "fcst_start_date",
            "def_duration_type",
            "task_code_prefix",
            "guid",
            "def_qty_type",
            "add_by_name",
            "web_local_root_path",
            "proj_url",
            "def_rate_type",
            "add_act_remain_flag",
            "act_this_per_link_flag",
            "def_task_type",
            "act_pct_link_flag",
            "critical_path_type",
            "task_code_prefix_flag",
            "def_rollup_dates_flag",
            "use_project_baseline_flag",
            "rem_target_link_flag",
            "reset_planned_flag",
            "allow_neg_act_flag",
            "sum_assign_level",
            "last_fin_dates_id",
            "fintmpl_id",
            "last_baseline_update_date",
            "cr_external_key",
            "apply_actuals_date",
            "location_id",
            "loaded_scope_level",
            "export_flag",
            "new_fin_dates_id",
            "baselines_to_export",
            "baseline_names_to_export",
            "next_data_date",
            "close_period_flag",
            "sum_refresh_date",
            "trsrcsum_loaded",
            "sumtask_loaded",
        ]),
        "TASK" => Some(&[
            "task_id",
            "proj_id",
            "wbs_id",
            "clndr_id",
            "phys_complete_pct",
            "rev_fdbk_flag",
            "est_wt",
            "lock_plan_flag",
            "auto_compute_act_flag",
            "complete_pct_type",
            "task_type",
            "duration_type",
            "status_code",
            "task_code",
            "task_name",
            "rsrc_id",
            "total_float_hr_cnt",
            "free_float_hr_cnt",
            "remain_drtn_hr_cnt",
            "act_work_qty",
            "remain_work_qty",
            "target_work_qty",
            "target_drtn_hr_cnt",
            "target_equip_qty",
            "act_equip_qty",
            "remain_equip_qty",
            "cstr_date",
            "act_start_date",
            "act_end_date",
            "late_start_date",
            "late_end_date",
            "expect_end_date",
            "early_start_date",
            "early_end_date",
            "restart_date",
            "reend_date",
            "target_start_date",
            "target_end_date",
            "rem_late_start_date",
            "rem_late_end_date",
            "cstr_type",
            "priority_type",
            "suspend_date",
            "resume_date",
            "float_path",
            "float_path_order",
            "guid",
            "tmpl_guid",
            "cstr_date2",
            "cstr_type2",
            "driving_path_flag",
            "act_this_per_work_qty",
            "act_this_per_equip_qty",
            "external_early_start_date",
            "external_late_end_date",
            "create_date",
            "update_date",
            "create_user",
            "update_user",
            "location_id",
            "crt_path_num",
        ]),
        "CALENDAR" => Some(&[
            "clndr_id",
            "default_flag",
            "clndr_name",
            "proj_id",
            "base_clndr_id",
            "last_chng_date",
            "clndr_type",
            "day_hr_cnt",
            "week_hr_cnt",
            "month_hr_cnt",
            "year_hr_cnt",
            "rsrc_private",
            "clndr_data",
        ]),
        "TASKPRED" => Some(&[
            "task_pred_id",
            "task_id",
            "pred_task_id",
            "proj_id",
            "pred_proj_id",
            "pred_type",
            "lag_hr_cnt",
            "comments",
            "float_path",
            "aref",
            "arls",
        ]),
        "PROJWBS" => Some(&[
            "wbs_id",
            "proj_id",
            "obs_id",
            "seq_num",
            "est_wt",
            "proj_node_flag",
            "sum_data_flag",
            "status_code",
            "wbs_short_name",
            "wbs_name",
            "phase_id",
            "parent_wbs_id",
            "ev_user_pct",
            "ev_etc_user_value",
            "orig_cost",
            "indep_remain_total_cost",
            "ann_dscnt_rate_pct",
            "dscnt_period_type",
            "indep_remain_work_qty",
            "anticip_start_date",
            "anticip_end_date",
            "ev_compute_type",
            "ev_etc_compute_type",
            "guid",
            "tmpl_guid",
            "plan_open_state",
        ]),
        _ => None,
    }
}

/// Validate a parsed `XerDocument` and return structured validation & repair diagnostics.
pub fn validate_xer(doc: &XerDocument) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    if !doc.has_end_marker {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "XER_MISSING_END_MARKER".into(),
            table: None,
            row_index: None,
            message: "XER file is missing the trailing %E end marker (file may be truncated)."
                .into(),
            repairable: true,
            suggestion: Some(
                "Re-export the schedule from Primavera P6 (File -> Export -> Primavera PM XER) and confirm the export completes."
                    .into(),
            ),
        });
    }
    for req in ["PROJECT", "TASK"] {
        if doc.table(req).is_none() {
            diags.push(Diagnostic {
                severity: "warning".into(),
                code: format!("XER_MISSING_{req}"),
                table: Some(req.into()),
                row_index: None,
                message: format!("Required XER table %{req} is missing."),
                repairable: false,
                suggestion: Some(
                    "Confirm the exported XER includes project and activity tables, then re-export from P6."
                        .into(),
                ),
            });
        }
    }
    if doc.table("CALENDAR").is_none() {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "XER_MISSING_CALENDAR_TABLE".into(),
            table: Some("CALENDAR".into()),
            row_index: None,
            message: "XER file has no CALENDAR table; a default 5-day 8h/day calendar will be assumed."
                .into(),
            repairable: false,
            suggestion: Some(
                "Review and assign project calendars in Calendars (F05) after import, or re-export with calendars included."
                    .into(),
            ),
        });
    }
    for t in &doc.tables {
        if !KNOWN_XER_TABLES.contains(&t.name.as_str()) {
            diags.push(Diagnostic {
                severity: "info".into(),
                code: "XER_UNKNOWN_TABLE_PRESERVED".into(),
                table: Some(t.name.clone()),
                row_index: None,
                message: format!(
                    "Unknown table {} ({} row(s)) preserved verbatim.",
                    t.name,
                    t.rows.len()
                ),
                repairable: false,
                suggestion: Some(
                    "No action needed: unknown P6 tables are kept intact when you export back to XER."
                        .into(),
                ),
            });
        } else if let Some(known_cols) = known_columns_for_table(&t.name) {
            let unknown_cols: Vec<&str> = t
                .fields
                .iter()
                .map(String::as_str)
                .filter(|f| !f.is_empty() && !known_cols.contains(f))
                .collect();
            if !unknown_cols.is_empty() {
                let sample = unknown_cols
                    .iter()
                    .take(5)
                    .copied()
                    .collect::<Vec<_>>()
                    .join(", ");
                let suffix = if unknown_cols.len() > 5 {
                    format!(" (+{} more)", unknown_cols.len() - 5)
                } else {
                    String::new()
                };
                diags.push(Diagnostic {
                    severity: "info".into(),
                    code: "XER_UNKNOWN_COLUMN_PRESERVED".into(),
                    table: Some(t.name.clone()),
                    row_index: None,
                    message: format!(
                        "Table {} has {} unknown field(s) preserved verbatim: {sample}{suffix}.",
                        t.name,
                        unknown_cols.len()
                    ),
                    repairable: false,
                    suggestion: Some(
                        "Extra fields are kept on XER round-trip; map any custom data to User Fields (F49) if you need to edit or filter it."
                            .into(),
                    ),
                });
            }
        }
        if t.fields.len() > 1 {
            let mut short_count = 0usize;
            let mut first_short = None;
            for (idx, r) in t.rows.iter().enumerate() {
                if r.len() < t.fields.len() {
                    short_count += 1;
                    if first_short.is_none() {
                        first_short = Some(idx);
                    }
                }
            }
            if short_count > 0 {
                diags.push(Diagnostic {
                    severity: "warning".into(),
                    code: "XER_TRUNCATED_ROW".into(),
                    table: Some(t.name.clone()),
                    row_index: first_short,
                    message: format!(
                        "Table {} has {short_count} row(s) with fewer columns than its %F header (possible truncation).",
                        t.name
                    ),
                    repairable: true,
                    suggestion: Some(
                        "Missing trailing columns were read as blank; check the last activities in Gantt or re-export the XER."
                            .into(),
                    ),
                });
            }
        }
    }

    let mut cal_ids: HashSet<&str> = HashSet::new();
    if let Some(cals) = doc.table("CALENDAR")
        && let Some(ci) = cals.field_index("clndr_id")
    {
        for r in &cals.rows {
            let cid = r.get(ci).map_or("", String::as_str);
            if !cid.is_empty() {
                cal_ids.insert(cid);
            }
        }
    }

    let mut task_ids: HashSet<&str> = HashSet::new();
    let mut missing_cal_ids: Vec<String> = Vec::new();
    let mut missing_cal_seen: HashSet<&str> = HashSet::new();
    let mut missing_cal_tasks = 0usize;
    if let Some(tasks) = doc.table("TASK") {
        let ti = tasks.field_index("task_id");
        let ci = tasks.field_index("clndr_id");
        for (idx, r) in tasks.rows.iter().enumerate() {
            if let Some(ti) = ti {
                let tid = r.get(ti).map_or("", String::as_str);
                if !tid.is_empty() && !task_ids.insert(tid) {
                    diags.push(Diagnostic {
                        severity: "warning".into(),
                        code: "XER_DUPLICATE_TASK_ID".into(),
                        table: Some("TASK".into()),
                        row_index: Some(idx),
                        message: format!("Duplicate TASK.task_id \"{tid}\"."),
                        repairable: false,
                        suggestion: Some(
                            "Duplicate activity IDs are suffixed during import; check for duplicated rows in the source XER."
                                .into(),
                        ),
                    });
                }
            }
            if let Some(ci) = ci {
                let cid = r.get(ci).map_or("", String::as_str);
                if !cid.is_empty() && !cal_ids.contains(cid) {
                    missing_cal_tasks += 1;
                    if missing_cal_seen.insert(cid) {
                        missing_cal_ids.push(cid.to_string());
                    }
                }
            }
        }
    }
    if !missing_cal_ids.is_empty() && doc.table("CALENDAR").is_some() {
        let sample = missing_cal_ids
            .iter()
            .take(4)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ");
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "XER_MISSING_CALENDAR_REF".into(),
            table: Some("TASK".into()),
            row_index: None,
            message: format!(
                "{missing_cal_tasks} activity(ies) reference missing calendar ID(s) ({sample}) not found in CALENDAR; assumed 5x8."
            ),
            repairable: false,
            suggestion: Some(
                "Open Calendars (F05) or Activity Inspector to assign the intended working calendar to these activities."
                    .into(),
            ),
        });
    }
    if !task_ids.is_empty()
        && let Some(preds) = doc.table("TASKPRED")
        && let (Some(ti), Some(pi)) = (
            preds.field_index("task_id"),
            preds.field_index("pred_task_id"),
        )
    {
        for (idx, r) in preds.rows.iter().enumerate() {
            let tid = r.get(ti).map_or("", String::as_str);
            let pid = r.get(pi).map_or("", String::as_str);
            if (!tid.is_empty() && !task_ids.contains(tid))
                || (!pid.is_empty() && !task_ids.contains(pid))
            {
                diags.push(Diagnostic {
                    severity: "warning".into(),
                    code: "XER_ORPHAN_TASKPRED".into(),
                    table: Some("TASKPRED".into()),
                    row_index: Some(idx),
                    message: format!(
                        "TASKPRED row references missing task (task_id={tid}, pred_task_id={pid})."
                    ),
                    repairable: true,
                    suggestion: Some(
                        "Orphan relationships are skipped; run Logic Check (F21) to verify open ends."
                            .into(),
                    ),
                });
            }
        }
    }
    diags
}

/// Convert a parsed `XerDocument` into ordered table entries (`{ header, tables: [{ name, fields, rows }] }`)
/// preserving exact `%T` table insertion order.
pub fn xer_to_js_value(doc: &XerDocument) -> serde_json::Value {
    let h: Vec<&str> = doc.header.split('\t').collect();
    let hf = |i: usize| h.get(i).copied().unwrap_or("");
    let header = serde_json::json!({
        "raw": doc.header,
        "version": hf(1),
        "date": hf(2),
        "kind": hf(3),
        "user": hf(4),
        "db": hf(5),
        "dbName": hf(6),
        "product": hf(7),
        "currency": hf(8),
    });
    let mut order: Vec<String> = Vec::new();
    let mut by_name: HashMap<String, (Vec<String>, Vec<serde_json::Value>)> = HashMap::new();
    for t in &doc.tables {
        let fields: Vec<String> = t.fields.iter().map(|f| f.trim().to_owned()).collect();
        let entry = by_name.entry(t.name.clone()).or_insert_with(|| {
            order.push(t.name.clone());
            (Vec::new(), Vec::new())
        });
        entry.0 = fields.clone();
        for r in &t.rows {
            let mut row_obj = serde_json::Map::with_capacity(fields.len());
            for (k, fname) in fields.iter().enumerate() {
                let cell = r.get(k).map_or("", String::as_str);
                let unesc = if cell.contains("\"\"") {
                    cell.replace("\"\"", "\"")
                } else {
                    cell.to_owned()
                };
                row_obj.insert(fname.clone(), serde_json::Value::String(unesc));
            }
            entry.1.push(serde_json::Value::Object(row_obj));
        }
    }
    let tables_arr: Vec<serde_json::Value> = order
        .into_iter()
        .filter_map(|name| {
            let (fields, rows) = by_name.remove(&name)?;
            Some(serde_json::json!({ "name": name, "fields": fields, "rows": rows }))
        })
        .collect();
    serde_json::json!({
        "header": header,
        "tables": tables_arr,
    })
}

/// Serialize ordered `{ header: { raw }, tables: [{ name, fields, rows }] }` JSON back to
/// `.xer` text matching `app/src/io/xer.js` `writeXER()` with exact table order.
pub fn write_xer_from_js_value(v: &serde_json::Value) -> Result<String, String> {
    let raw_header = v
        .get("header")
        .and_then(|h| h.get("raw"))
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| "missing header.raw".to_owned())?;
    let tables = v
        .get("tables")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| "missing tables array".to_owned())?;
    let mut lines: Vec<String> = vec![raw_header.to_owned()];
    for tbl in tables {
        let name = tbl
            .get("name")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "table missing name".to_owned())?;
        let fields: Vec<&str> = tbl
            .get("fields")
            .and_then(serde_json::Value::as_array)
            .ok_or_else(|| format!("table {name} missing fields"))?
            .iter()
            .map(|f| f.as_str().unwrap_or(""))
            .collect();
        lines.push(format!("%T\t{name}"));
        lines.push(format!("%F\t{}", fields.join("\t")));
        if let Some(rows) = tbl.get("rows").and_then(serde_json::Value::as_array) {
            for r in rows {
                let mut cells = Vec::with_capacity(fields.len());
                for &f in &fields {
                    let s = match r.get(f) {
                        None | Some(serde_json::Value::Null) => String::new(),
                        Some(serde_json::Value::String(s)) => s.clone(),
                        Some(other) => other.to_string(),
                    };
                    let clean: String = s
                        .chars()
                        .map(|c| {
                            if c == '\t' || c == '\r' || c == '\n' {
                                ' '
                            } else {
                                c
                            }
                        })
                        .collect();
                    cells.push(clean.replace('"', "\"\""));
                }
                lines.push(format!("%R\t{}", cells.join("\t")));
            }
        }
    }
    lines.push("%E".to_owned());
    Ok(lines.join("\r\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_XER: &str = concat!(
        "ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdbxDatabaseNoName\tProject Management\tUSD\r\n",
        "%T\tPROJECT\r\n",
        "%F\tproj_id\tproj_short_name\tcustom_proj_flag\r\n",
        "%R\t100\tMRTI\tKEEP_ME\r\n",
        "%T\tTASK\r\n",
        "%F\ttask_id\ttask_code\ttask_name\tcustom_col\r\n",
        "%R\t1\tA1000\tMobilize\tTAG_1\r\n",
        "%R\t2\tA1010\tWeld\tTAG_2\r\n",
        "%T\tCUSTOM_UNKNOWN_TBL\r\n",
        "%F\tfk_id\talpha\tbeta\r\n",
        "%R\t999\tfoo\tbar\r\n",
        "%R\t1000\tbaz\t\r\n",
        "%E\r\n"
    );

    #[test]
    fn lossless_parse_and_write_is_byte_identical() {
        let doc = parse_xer(SAMPLE_XER).expect("parse");
        assert_eq!(doc.tables.len(), 3);
        assert_eq!(
            doc.table("CUSTOM_UNKNOWN_TBL").map(|t| t.rows.len()),
            Some(2)
        );
        let written = write_xer(&doc);
        assert_eq!(written, SAMPLE_XER);
    }

    #[test]
    fn merge_preserved_retains_unknown_tables_and_extra_columns() {
        let exported = concat!(
            "ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdbxDatabaseNoName\tProject Management\tUSD\r\n",
            "%T\tPROJECT\r\n",
            "%F\tproj_id\tproj_short_name\r\n",
            "%R\t200\tMRTI\r\n",
            "%T\tTASK\r\n",
            "%F\ttask_id\ttask_code\ttask_name\r\n",
            "%R\t10\tA1000\tMobilize Updated\r\n",
            "%R\t11\tA1010\tWeld\r\n",
            "%E\r\n"
        );
        let merged_text = preserve_xer_roundtrip(SAMPLE_XER, exported).expect("merge");
        let merged = parse_xer(&merged_text).expect("reparse");

        // Unknown table with fk_id preserved verbatim
        let unk = merged
            .table("CUSTOM_UNKNOWN_TBL")
            .expect("unknown table kept");
        assert_eq!(unk.rows.len(), 2);
        assert_eq!(unk.get(0, "fk_id"), Some("999"));
        assert_eq!(unk.get(1, "alpha"), Some("baz"));

        // Updated name from exported + custom_col preserved from base
        let task = merged.table("TASK").expect("TASK table");
        assert_eq!(task.get(0, "task_name"), Some("Mobilize Updated"));
        assert_eq!(task.get(0, "custom_col"), Some("TAG_1"));
        assert_eq!(task.get(1, "custom_col"), Some("TAG_2"));

        // Extra PROJECT column preserved
        let proj = merged.table("PROJECT").expect("PROJECT table");
        assert_eq!(proj.get(0, "custom_proj_flag"), Some("KEEP_ME"));
    }

    #[test]
    fn missing_header_returns_error() {
        assert_eq!(
            parse_xer("%T\tTASK\n%F\tid\n"),
            Err(XerError::MissingHeader)
        );
    }

    #[test]
    fn validate_xer_reports_truncation_missing_calendars_and_unknown_fields() {
        let broken = concat!(
            "ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdb\tPM\tUSD\n",
            "%T\tPROJECT\n",
            "%F\tproj_id\tproj_short_name\tcustom_proj_meta\n",
            "%R\t1\tDEMO\tV1\n",
            "%T\tCALENDAR\n",
            "%F\tclndr_id\tclndr_name\n",
            "%R\t10\tStd 5x8\n",
            "%T\tTASK\n",
            "%F\ttask_id\ttask_code\ttask_name\tclndr_id\tcustom_zone\n",
            "%R\t100\tA100\tMobilize\t999\tNORTH\n",
            "%R\t101\tA101\tCutOffRow\n"
        );
        let doc = parse_xer(broken).expect("parse broken xer");
        let diags = validate_xer(&doc);
        let codes: Vec<&str> = diags.iter().map(|d| d.code.as_str()).collect();
        assert!(codes.contains(&"XER_MISSING_END_MARKER"), "codes={codes:?}");
        assert!(
            codes.contains(&"XER_MISSING_CALENDAR_REF"),
            "codes={codes:?}"
        );
        assert!(
            codes.contains(&"XER_UNKNOWN_COLUMN_PRESERVED"),
            "codes={codes:?}"
        );
        assert!(codes.contains(&"XER_TRUNCATED_ROW"), "codes={codes:?}");
        assert!(diags.iter().all(|d| d.suggestion.is_some()));
    }

    #[test]
    fn validate_xer_reports_missing_calendar_table() {
        let no_cal = concat!(
            "ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdb\tPM\tUSD\n",
            "%T\tPROJECT\n",
            "%F\tproj_id\tproj_short_name\n",
            "%R\t1\tDEMO\n",
            "%T\tTASK\n",
            "%F\ttask_id\ttask_code\ttask_name\n",
            "%R\t100\tA100\tWork\n",
            "%E\n"
        );
        let doc = parse_xer(no_cal).expect("parse");
        let diags = validate_xer(&doc);
        assert!(
            diags.iter().any(|d| d.code == "XER_MISSING_CALENDAR_TABLE"),
            "diags={diags:?}"
        );
    }
}
