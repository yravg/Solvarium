//! Unified Acumen Fuse/Risk importer (port of `app/src/io/acumenImport.ts`).
//!
//! Composes `acumen_metrics`, `acumen_risk`, `afw`, and `safe_zip` (`gunzip_limited` +
//! `safe_unzip_filtered`) into a single deterministic, zero-panic entry point.

use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, gunzip_limited, safe_unzip_filtered};

use crate::acumen_metrics::read_metric_xml;
use crate::acumen_risk::{parse_event_template, parse_uncertainty_template, sniff_acumen};
use crate::afw::{read_afw_metrics, read_risk_outputs};

pub const ACUMEN_MAX_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AcumenImportError(pub String);

impl fmt::Display for AcumenImportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for AcumenImportError {}

/// Compute quantile from a histogram `[(value, count), ...]`, matching JS `quantile()`.
pub fn quantile(table: &[(f64, f64)], fraction: f64) -> Option<f64> {
    if table.is_empty() {
        return None;
    }
    let total: f64 = table.iter().map(|(_, c)| *c).sum();
    let mut rank = (total * fraction).ceil();
    let mut sorted = table.to_vec();
    sorted.sort_by(|a, b| a.0.total_cmp(&b.0));
    for (v, n) in sorted {
        rank -= n;
        if rank <= 0.0 {
            return Some(v);
        }
    }
    None
}

/// Summary of an imported Acumen `.riskoutputs` binary file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskOutputsImport {
    pub name: String,
    pub iterations: usize,
    pub activities: usize,
    pub critical: Vec<u32>,
    pub order: Vec<u32>,
    pub driving: Value,
}

fn decode_xml_bytes(b: &[u8]) -> Result<String, AcumenImportError> {
    if b.len() >= 2 && b[0] == 0xff && b[1] == 0xfe {
        let slice = &b[2..];
        if !slice.len().is_multiple_of(2) {
            return Err(AcumenImportError("Invalid UTF-16LE XML".to_string()));
        }
        let units: Vec<u16> = slice
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes(*c))
            .collect();
        String::from_utf16(&units).map_err(|_| AcumenImportError("Invalid UTF-16LE XML".to_string()))
    } else if b.len() >= 2 && b[0] == 0xfe && b[1] == 0xff {
        let slice = &b[2..];
        if !slice.len().is_multiple_of(2) {
            return Err(AcumenImportError("Invalid UTF-16BE XML".to_string()));
        }
        let units: Vec<u16> = slice
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_be_bytes(*c))
            .collect();
        String::from_utf16(&units).map_err(|_| AcumenImportError("Invalid UTF-16BE XML".to_string()))
    } else {
        let slice = b.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(b);
        std::str::from_utf8(slice)
            .map(ToString::to_string)
            .map_err(|_| AcumenImportError("Invalid UTF-8 XML".to_string()))
    }
}

fn has_ext(name: &str, exts: &[&str]) -> bool {
    let lower = name.to_ascii_lowercase();
    exts.iter().any(|e| lower.ends_with(e))
}

/// Unified Acumen file importer matching `importAcumen(name, bytes, mode)` in `acumenImport.ts`.
pub fn import_acumen(
    name: &str,
    bytes: &[u8],
    mode: &str,
) -> Result<Value, AcumenImportError> {
    if bytes.is_empty() || bytes.len() > ACUMEN_MAX_BYTES {
        return Err(AcumenImportError(
            "Choose a nonempty file of at most 256 MiB".to_string(),
        ));
    }

    if has_ext(name, &[".riskoutputs"]) {
        let out = read_risk_outputs(bytes, true)
            .map_err(|e| AcumenImportError(e.to_string()))?;
        let mut critical = vec![0u32; out.activities];
        if out.activities > 0 {
            for (i, flag) in out.critical.iter().enumerate() {
                critical[i % out.activities] = critical[i % out.activities].saturating_add(*flag as u32);
            }
        }
        let mut order: Vec<u32> = (0..out.activities as u32).collect();
        order.sort_by(|&a, &b| critical[b as usize].cmp(&critical[a as usize]));
        return Ok(json!({
            "name": name,
            "iterations": out.iterations,
            "activities": out.activities,
            "critical": critical,
            "order": order,
            "driving": out.records,
        }));
    }

    let b = gunzip_limited(bytes, ACUMEN_MAX_BYTES)
        .map_err(|_| AcumenImportError("Invalid, incomplete or oversized gzip stream".to_string()))?;

    if mode == "metrics"
        && b.first().copied() != Some(2)
        && has_ext(name, &[".xml", ".aft"])
        && b.len() <= 4_194_304
    {
        let text = decode_xml_bytes(&b)?;
        let lib = read_metric_xml(&text).map_err(|e| AcumenImportError(e.to_string()))?;
        let mut obj = match serde_json::to_value(&lib).unwrap_or(Value::Object(Map::new())) {
            Value::Object(m) => m,
            _ => Map::new(),
        };
        obj.insert("name".to_string(), Value::String(name.to_string()));
        return Ok(Value::Object(obj));
    }

    if has_ext(name, &[".afw", ".aft"]) || mode == "metrics" {
        if b.first().copied() != Some(2) || b.len() < 10 {
            return Err(AcumenImportError(
                "Unsupported workbook encoding".to_string(),
            ));
        }
        let parsed = read_afw_metrics(&b);
        let groups: Vec<_> = parsed
            .groups
            .into_iter()
            .filter(|g| g.name.as_deref().is_some_and(|s| !s.is_empty()) && !g.metrics.is_empty())
            .collect();
        if mode == "metrics" {
            if groups.is_empty() {
                return Err(AcumenImportError("No readable metric groups".to_string()));
            }
            return Ok(json!({ "name": name, "groups": groups }));
        }
        return Err(AcumenImportError("AFW: no projects".to_string()));
    }

    if has_ext(name, &[".zip"]) {
        let entries = safe_unzip_filtered(&b, SafeUnzipOpts::default(), |e| {
            let lower = e.name.to_ascii_lowercase();
            (lower.ends_with(".uncertaintytemplate") || lower.ends_with(".eventtemplate"))
                && !e.name.starts_with("__MACOSX/")
        })
        .map_err(|e| AcumenImportError(e.to_string()))?;
        if entries.is_empty() || entries.len() > 2 {
            return Err(AcumenImportError(
                "Expected one uncertainty or event template per type".to_string(),
            ));
        }
        let mut files = Map::new();
        for (p, content) in entries {
            let base = p.rsplit('/').next().unwrap_or(&p);
            let item = import_acumen(base, &content, "risk")?;
            if let Some(sub) = item.get("files").and_then(Value::as_object) {
                for (k, v) in sub {
                    if files.contains_key(k) {
                        return Err(AcumenImportError("Duplicate risk templates".to_string()));
                    }
                    files.insert(k.clone(), v.clone());
                }
            }
        }
        return Ok(json!({ "files": files }));
    }

    match sniff_acumen(&b) {
        Some("eventtemplate") => {
            let text = String::from_utf8_lossy(&b);
            let tpl = parse_event_template(&text)
                .map_err(|e| AcumenImportError(e.to_string()))?;
            if tpl.probs.is_empty() || tpl.impacts.is_empty() {
                return Err(AcumenImportError("Empty risk matrix".to_string()));
            }
            Ok(json!({ "files": { "matrix": { "name": name, "tpl": tpl } } }))
        }
        Some("uncertaintytemplate") => {
            let text = String::from_utf8_lossy(&b);
            let tpl = parse_uncertainty_template(&text)
                .map_err(|e| AcumenImportError(e.to_string()))?;
            if tpl.items.is_empty() {
                return Err(AcumenImportError(
                    "Empty uncertainty template".to_string(),
                ));
            }
            let mut m = match serde_json::to_value(&tpl).unwrap_or(Value::Object(Map::new())) {
                Value::Object(o) => o,
                _ => Map::new(),
            };
            m.insert("name".to_string(), Value::String(name.to_string()));
            Ok(json!({ "files": { "utpl": Value::Object(m) } }))
        }
        _ => Err(AcumenImportError("Unsupported risk input file".to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantile_exact() {
        assert_eq!(quantile(&[], 0.5), None);
        let hist = vec![(10.0, 2.0), (20.0, 3.0), (30.0, 5.0)];
        assert_eq!(quantile(&hist, 0.5), Some(20.0));
        assert_eq!(quantile(&hist, 0.8), Some(30.0));
        assert_eq!(quantile(&hist, 0.2), Some(10.0));
    }

    #[test]
    fn malformed_inputs_never_panic() {
        assert!(import_acumen("empty.xml", &[], "metrics").is_err());
        assert!(import_acumen("bad.afw", &[1, 2, 3], "metrics").is_err());
        assert!(import_acumen("bad.zip", &[0x50, 0x4b, 0x03], "risk").is_err());
        assert!(import_acumen("bad.riskoutputs", &[0, 1, 2], "risk").is_err());
    }
}
