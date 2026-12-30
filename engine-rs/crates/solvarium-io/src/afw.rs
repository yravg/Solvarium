//! Acumen Fuse workbook (`.afw`) metric library & `.riskoutputs` binary reader
//! (port of `app/src/io/afw.ts`).
//!
//! Zero panics on truncated, corrupted, or arbitrary byte slices.

use std::collections::{BTreeMap, HashMap};
use std::fmt;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AfwFilterExpression {
    pub left: Option<String>,
    pub op: Option<String>,
    pub right: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AfwFilter {
    pub expressions: Vec<AfwFilterExpression>,
    pub include: BTreeMap<String, bool>,
    #[serde(rename = "timePhase")]
    pub time_phase: u8,
    pub basis: u8,
    pub prorate: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AfwThreshold {
    pub color: String,
    pub description: String,
    pub fail: bool,
    pub min: f64,
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AfwMetric {
    pub name: Option<String>,
    #[serde(rename = "advancedPrimary")]
    pub advanced_primary: bool,
    #[serde(rename = "advancedSecondary")]
    pub advanced_secondary: bool,
    #[serde(rename = "advancedTripwire")]
    pub advanced_tripwire: bool,
    pub description: String,
    pub formula: String,
    #[serde(rename = "percentFormula")]
    pub percent_formula: String,
    #[serde(rename = "highlightFormula")]
    pub highlight_formula: String,
    pub remarks: String,
    #[serde(rename = "formulaFormat")]
    pub formula_format: String,
    #[serde(rename = "percentFormulaFormat")]
    pub percent_formula_format: String,
    #[serde(rename = "basedOnPercent")]
    pub based_on_percent: bool,
    pub filters: BTreeMap<String, AfwFilter>,
    pub thresholds: Vec<AfwThreshold>,
    pub weight: i32,
    #[serde(rename = "appliesToRibbons")]
    pub applies_to_ribbons: bool,
    #[serde(rename = "appliesToPhases")]
    pub applies_to_phases: bool,
    #[serde(rename = "type")]
    pub metric_type: u8,
    #[serde(rename = "usePercentFormula")]
    pub use_percent_formula: bool,
    #[serde(rename = "useHighlightFormula")]
    pub use_highlight_formula: bool,
    #[serde(rename = "relationshipBased")]
    pub relationship_based: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AfwMetricGroup {
    pub name: Option<String>,
    pub remarks: String,
    pub metrics: Vec<AfwMetric>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AfwMetricsResult {
    pub groups: Vec<AfwMetricGroup>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RiskOutputsResult {
    pub version: u32,
    pub iterations: usize,
    pub activities: usize,
    pub critical: Vec<u8>,
    pub driving: Vec<BTreeMap<u32, i32>>,
    pub records: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AfwError(pub String);

impl fmt::Display for AfwError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for AfwError {}

pub fn afw_op(code: u8) -> Option<&'static str> {
    match code {
        13 => Some("="),
        15 => Some(">"),
        16 => Some(">="),
        20 => Some("<"),
        21 => Some("<="),
        35 => Some("<>"),
        _ => None,
    }
}

fn inc_key(k: &str) -> Option<&'static str> {
    match k {
        "IncludeComplete" => Some("complete"),
        "IncludeHammock" => Some("hammock"),
        "IncludeInProgress" => Some("inProgress"),
        "IncludeMilestone" => Some("milestone"),
        "IncludeNormal" => Some("normal"),
        "IncludePlanned" => Some("planned"),
        "IncludeSummary" => Some("summary"),
        _ => None,
    }
}

fn u24(b: &[u8], p: usize) -> Option<usize> {
    let s = b.get(p..p + 3)?;
    Some(usize::from(s[0]) | (usize::from(s[1]) << 8) | (usize::from(s[2]) << 16))
}

fn u32_le(b: &[u8], p: usize) -> Option<u32> {
    let s = b.get(p..p + 4)?;
    Some(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn i32_le(b: &[u8], p: usize) -> Option<i32> {
    let s = b.get(p..p + 4)?;
    Some(i32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn u64_le(b: &[u8], p: usize) -> Option<u64> {
    let s = b.get(p..p + 8)?;
    Some(u64::from_le_bytes([
        s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7],
    ]))
}

fn f64_le(b: &[u8], p: usize) -> Option<f64> {
    let s = b.get(p..p + 8)?;
    Some(f64::from_le_bytes([
        s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7],
    ]))
}

fn decode_utf16le(bytes: &[u8]) -> Option<String> {
    if !bytes.len().is_multiple_of(2) {
        return None;
    }
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16(&units).ok()
}

fn valid_afw_string(s: &str) -> bool {
    !s.chars().any(|c| {
        let cp = c as u32;
        cp <= 0x08 || cp == 0x0b || cp == 0x0c || (0x0e..=0x1f).contains(&cp)
    })
}

fn scan_strings(b: &[u8]) -> HashMap<u32, String> {
    let mut st = HashMap::new();
    let mut p = 0;
    while p + 8 < b.len() {
        if b[p] == 2
            && b[p + 7] == 0
            && let (Some(n), Some(id)) = (u24(b, p + 5), u32_le(b, p + 1))
            && n > 0
            && n.is_multiple_of(2)
            && n <= 200_000
            && p + 8 + n <= b.len()
            && id <= 50_000_000
            && !st.contains_key(&id)
            && let Some(t) = decode_utf16le(&b[p + 8..p + 8 + n])
            && valid_afw_string(&t)
        {
            st.insert(id, t);
        }
        p += 1;
    }
    st
}

fn scan_members(b: &[u8]) -> Vec<(String, usize)> {
    let mut out = Vec::new();
    let mut p = 0;
    while p + 6 < b.len() {
        let l = usize::from(b[p]);
        if l >= 2 && l.is_multiple_of(2) && b[p + 1] == 0 && b[p + 2] == 0 && p + 3 + l <= b.len() {
            let c0 = b[p + 3];
            if b[p + 4] == 0 && (c0.is_ascii_alphabetic() || c0 == b'_') {
                let mut ok = true;
                let mut i = 0;
                while i < l {
                    let c = b[p + 3 + i];
                    if b[p + 4 + i] != 0 || !(c.is_ascii_alphanumeric() || c == b'_') {
                        ok = false;
                        break;
                    }
                    i += 2;
                }
                if ok {
                    let mut key = String::with_capacity(l / 2);
                    let mut j = 0;
                    while j < l {
                        key.push(char::from(b[p + 3 + j]));
                        j += 2;
                    }
                    out.push((key, p + 3 + l));
                }
            }
        }
        p += 1;
    }
    out
}

/// Read the metric library groups from a decompressed `.afw` workbook.
pub fn read_afw_metrics(b: &[u8]) -> AfwMetricsResult {
    let st = scan_strings(b);
    let read_str = |p: usize| -> Option<String> {
        let t = *b.get(p)?;
        if t == 2 {
            let n = u24(b, p + 5)?;
            let slice = b.get(p + 8..p + 8 + n)?;
            decode_utf16le(slice)
        } else if t == 4 {
            let id = u32_le(b, p + 1)?;
            st.get(&id).cloned()
        } else if t == 1 {
            Some(String::new())
        } else {
            None
        }
    };

    let mut groups: Vec<AfwMetricGroup> = Vec::new();
    let mut open: Vec<AfwMetric> = Vec::new();
    let mut has_metric = false;
    let mut closed = false;
    let mut flt_key: Option<String> = None;
    let mut in_thr = false;

    for (key, at) in scan_members(b) {
        if key == "AdvancedPrimaryFormula" {
            open.push(AfwMetric {
                name: None,
                advanced_primary: b.get(at).copied().unwrap_or(0) != 0,
                advanced_secondary: false,
                advanced_tripwire: false,
                description: String::new(),
                formula: String::new(),
                percent_formula: String::new(),
                highlight_formula: String::new(),
                remarks: String::new(),
                formula_format: String::new(),
                percent_formula_format: String::new(),
                based_on_percent: false,
                filters: BTreeMap::new(),
                thresholds: Vec::new(),
                weight: 0,
                applies_to_ribbons: true,
                applies_to_phases: true,
                metric_type: 0,
                use_percent_formula: false,
                use_highlight_formula: false,
                relationship_based: false,
            });
            has_metric = true;
            flt_key = None;
            in_thr = false;
            closed = false;
            continue;
        }
        if !has_metric {
            continue;
        }
        if closed {
            if key == "Name" {
                let name = read_str(at);
                if !open.is_empty() {
                    groups.push(AfwMetricGroup {
                        name,
                        remarks: String::new(),
                        metrics: std::mem::take(&mut open),
                    });
                }
            } else if key == "Remarks"
                && let Some(last) = groups.last_mut()
                && last.remarks.is_empty()
            {
                last.remarks = read_str(at).unwrap_or_default();
            }
            continue;
        }
        let Some(m) = open.last_mut() else {
            continue;
        };
        let byte_at = |off: usize| b.get(at + off).copied().unwrap_or(0);
        match key.as_str() {
            "AdvancedSecondaryFormula" => m.advanced_secondary = byte_at(0) != 0,
            "AdvancedTripwireFormula" => m.advanced_tripwire = byte_at(0) != 0,
            "AppliesToPhases" => m.applies_to_phases = byte_at(0) != 0,
            "AppliesToRibbons" => m.applies_to_ribbons = byte_at(0) != 0,
            "BaseMetricsOnPercentFormula" => m.based_on_percent = byte_at(0) != 0,
            "Description" => {
                if in_thr {
                    if let Some(t) = m.thresholds.last_mut() {
                        t.description = read_str(at).unwrap_or_default();
                    }
                } else if m.name.is_none() {
                    m.description = read_str(at).unwrap_or_default();
                }
            }
            "Formula" => {
                if m.name.is_none() {
                    m.formula = read_str(at).unwrap_or_default();
                }
            }
            "FormulaFormat" => {
                if m.name.is_none() {
                    m.formula_format = read_str(at).unwrap_or_default();
                }
            }
            "HighlightFormula" => {
                if m.name.is_none() {
                    m.highlight_formula = read_str(at).unwrap_or_default();
                }
            }
            "IsRelationshipBased" => m.relationship_based = byte_at(0) != 0,
            "Name" => {
                if m.name.is_none() {
                    m.name = read_str(at);
                } else if in_thr {
                    if let Some(t) = m.thresholds.last_mut() {
                        t.name = read_str(at);
                    }
                    in_thr = false;
                }
            }
            "PercentFormula" => m.percent_formula = read_str(at).unwrap_or_default(),
            "PercentFormulaFormat" => m.percent_formula_format = read_str(at).unwrap_or_default(),
            "PrimaryFilter" | "SecondaryFilter" | "TripwireFilter" => {
                let fk = key.replace("Filter", "").to_ascii_lowercase();
                m.filters.insert(
                    fk.clone(),
                    AfwFilter {
                        expressions: Vec::new(),
                        include: BTreeMap::new(),
                        time_phase: 0,
                        basis: 0,
                        prorate: true,
                    },
                );
                flt_key = Some(fk);
                in_thr = false;
            }
            "PhaseAnalysisBasis" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                {
                    f.basis = byte_at(2);
                }
            }
            "ProrateSwitch" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                {
                    f.prorate = byte_at(2) == 1;
                }
            }
            "TimePhaseFilter" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                {
                    f.time_phase = byte_at(2);
                }
            }
            "LeftField" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                {
                    f.expressions.push(AfwFilterExpression {
                        left: read_str(at),
                        op: None,
                        right: None,
                    });
                }
            }
            "Operation" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                    && let Some(expr) = f.expressions.last_mut()
                {
                    expr.op = afw_op(byte_at(2)).map(str::to_owned);
                }
            }
            "RightField" => {
                if let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                    && let Some(expr) = f.expressions.last_mut()
                {
                    expr.right = read_str(at);
                }
            }
            "Remarks" => {
                m.remarks = read_str(at).unwrap_or_default();
                flt_key = None;
            }
            "Color" => {
                m.thresholds.push(AfwThreshold {
                    color: read_str(at).unwrap_or_default(),
                    description: String::new(),
                    fail: false,
                    min: 0.0,
                    name: Some(String::new()),
                });
                in_thr = true;
                flt_key = None;
            }
            "Fail" => {
                if in_thr && let Some(t) = m.thresholds.last_mut() {
                    t.fail = byte_at(0) != 0;
                }
            }
            "MinValue" => {
                if in_thr && let Some(t) = m.thresholds.last_mut() {
                    t.min = f64_le(b, at).unwrap_or(0.0);
                }
            }
            "Type" => {
                if !in_thr {
                    m.metric_type = byte_at(2);
                }
            }
            "UseHighlightFormula" => m.use_highlight_formula = byte_at(0) != 0,
            "UsePercentFormula" => m.use_percent_formula = byte_at(0) != 0,
            "Weight" => {
                m.weight = i32_le(b, at).unwrap_or(0);
                closed = true;
            }
            other => {
                if let Some(ik) = inc_key(other)
                    && let Some(fk) = flt_key.as_ref()
                    && let Some(f) = m.filters.get_mut(fk)
                {
                    f.include.insert(ik.to_owned(), byte_at(0) != 0);
                }
            }
        }
    }

    AfwMetricsResult { groups }
}

/// Read Acumen's binary `.riskoutputs` per-iteration file.
pub fn read_risk_outputs(b: &[u8], summary: bool) -> Result<RiskOutputsResult, AfwError> {
    if b.len() < 48 {
        return Err(AfwError("readRiskOutputs: bytes expected".into()));
    }
    let version = u32_le(b, 0).ok_or_else(|| AfwError("truncated header".into()))?;
    let s1 = u64_le(b, 12).ok_or_else(|| AfwError("truncated header".into()))? as usize;
    let s2 = u64_le(b, 24).ok_or_else(|| AfwError("truncated header".into()))? as usize;
    let s3 = u64_le(b, 36).ok_or_else(|| AfwError("truncated header".into()))? as usize;
    if version != 3 || s1 != 44 || s2 < s1 + 4 || s3 < s2 + 4 || s3 + 4 > b.len() {
        return Err(AfwError("Unsupported or invalid riskoutputs header".into()));
    }
    let n_iters = u32_le(b, s2).ok_or_else(|| AfwError("bad s2".into()))? as usize;
    let count = u32_le(b, s1).ok_or_else(|| AfwError("bad s1".into()))? as usize;
    let s3_iters = u32_le(b, s3).ok_or_else(|| AfwError("bad s3".into()))? as usize;
    if n_iters == 0 || !count.is_multiple_of(n_iters) {
        return Err(AfwError(
            "readRiskOutputs: section 1 is not iterations x activities".into(),
        ));
    }
    let n_acts = count / n_iters;
    if n_acts == 0
        || n_acts > 500_000
        || n_iters > 100_000
        || s1
            .saturating_add(4)
            .saturating_add(9usize.saturating_mul(count))
            != s2
        || s3_iters != n_iters
        || s3
            .saturating_add(4)
            .saturating_add(4usize.saturating_mul(n_iters))
            != b.len()
    {
        return Err(AfwError(
            "readRiskOutputs: section 1 is not iterations x activities".into(),
        ));
    }

    let mut critical = vec![2u8; count];
    for r in 0..count {
        let p = s1 + 4 + 9 * r;
        let it = u32_le(b, p).ok_or_else(|| AfwError("truncated s1".into()))? as usize;
        let a = u32_le(b, p + 4).ok_or_else(|| AfwError("truncated s1".into()))? as usize;
        let flag = *b
            .get(p + 8)
            .ok_or_else(|| AfwError("truncated s1".into()))?;
        if it >= n_iters || a >= n_acts || flag > 1 || critical[it * n_acts + a] != 2 {
            return Err(AfwError(
                "readRiskOutputs: section 1 record out of range".into(),
            ));
        }
        critical[it * n_acts + a] = flag;
    }

    let mut driving: Vec<BTreeMap<u32, i32>> = Vec::new();
    let mut records = 0usize;
    let mut p = s2 + 4;
    for _ in 0..n_iters {
        let m = u32_le(b, p).ok_or_else(|| AfwError("truncated s2".into()))? as usize;
        p += 4;
        records = records.saturating_add(m);
        let need = p.saturating_add(8usize.saturating_mul(m));
        if need > s3 {
            return Err(AfwError("readRiskOutputs: section 2 is cut short".into()));
        }
        if summary {
            p = need;
            continue;
        }
        let mut mp = BTreeMap::new();
        for _ in 0..m {
            let rel_idx = u32_le(b, p).ok_or_else(|| AfwError("truncated s2".into()))?;
            let delta = i32_le(b, p + 4).ok_or_else(|| AfwError("truncated s2".into()))?;
            mp.insert(rel_idx, delta);
            p += 8;
        }
        driving.push(mp);
    }
    if p != s3 {
        return Err(AfwError("Invalid driving section length".into()));
    }

    Ok(RiskOutputsResult {
        version,
        iterations: n_iters,
        activities: n_acts,
        critical,
        driving,
        records,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn push_member(buf: &mut Vec<u8>, name: &str) {
        let l = (name.len() * 2) as u32;
        buf.push((l & 0xff) as u8);
        buf.push(((l >> 8) & 0xff) as u8);
        buf.push(((l >> 16) & 0xff) as u8);
        for b in name.bytes() {
            buf.push(b);
            buf.push(0);
        }
    }

    fn push_str_val(buf: &mut Vec<u8>, id: u32, s: &str) {
        buf.push(2);
        buf.extend_from_slice(&id.to_le_bytes());
        let l = (s.len() * 2) as u32;
        buf.push((l & 0xff) as u8);
        buf.push(((l >> 8) & 0xff) as u8);
        buf.push(((l >> 16) & 0xff) as u8);
        for u in s.encode_utf16() {
            buf.extend_from_slice(&u.to_le_bytes());
        }
    }

    #[test]
    fn reads_synthetic_afw_metrics() {
        let mut buf = Vec::new();
        push_member(&mut buf, "AdvancedPrimaryFormula");
        buf.push(0);
        push_member(&mut buf, "Formula");
        push_str_val(&mut buf, 1, "COUNT");
        push_member(&mut buf, "Name");
        push_str_val(&mut buf, 2, "Missing Logic");
        push_member(&mut buf, "Weight");
        buf.extend_from_slice(&10i32.to_le_bytes());
        push_member(&mut buf, "Name");
        push_str_val(&mut buf, 3, "DCMA");
        let res = read_afw_metrics(&buf);
        assert_eq!(res.groups.len(), 1);
        assert_eq!(res.groups[0].name.as_deref(), Some("DCMA"));
        assert_eq!(
            res.groups[0].metrics[0].name.as_deref(),
            Some("Missing Logic")
        );
        assert_eq!(res.groups[0].metrics[0].weight, 10);
    }

    #[test]
    fn reads_valid_riskoutputs_and_rejects_bad() {
        // 1 iteration, 2 activities, 1 driving record
        let s1: u64 = 44;
        let s2: u64 = 44 + 4 + 9 * 2; // 66
        let s3: u64 = s2 + 4 + 4 + 8; // 82
        let mut b = Vec::new();
        b.extend_from_slice(&3u32.to_le_bytes()); // 0..4
        b.extend_from_slice(&0u64.to_le_bytes()); // 4..12
        b.extend_from_slice(&s1.to_le_bytes()); // 12..20
        b.extend_from_slice(&0u32.to_le_bytes()); // 20..24
        b.extend_from_slice(&s2.to_le_bytes()); // 24..32
        b.extend_from_slice(&0u32.to_le_bytes()); // 32..36
        b.extend_from_slice(&s3.to_le_bytes()); // 36..44
        assert_eq!(b.len(), 44);
        // section 1
        b.extend_from_slice(&2u32.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b.push(1);
        b.extend_from_slice(&0u32.to_le_bytes());
        b.extend_from_slice(&1u32.to_le_bytes());
        b.push(0);
        // section 2
        b.extend_from_slice(&1u32.to_le_bytes());
        b.extend_from_slice(&1u32.to_le_bytes());
        b.extend_from_slice(&7u32.to_le_bytes());
        b.extend_from_slice(&(-120i32).to_le_bytes());
        // section 3
        b.extend_from_slice(&1u32.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());

        let r = read_risk_outputs(&b, false).expect("ok");
        assert_eq!(r.iterations, 1);
        assert_eq!(r.activities, 2);
        assert_eq!(r.critical, vec![1, 0]);
        assert_eq!(r.driving[0].get(&7), Some(&-120));
        assert!(read_risk_outputs(b"short", false).is_err());
    }
}
