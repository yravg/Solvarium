//! Lossless Primavera P6 XER parser, serializer, and round-trip preservation engine.
//!
//! Preserves exact `ERMHDR` line, `%T` table order, `%F` column order, `%R` row order,
//! empty trailing fields, and unknown tables/columns verbatim on round-trip.

use std::collections::{HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};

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
}
