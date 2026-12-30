//! Deltek Acumen Risk `.uncertaintytemplate`, `.eventtemplate`, Risk Matrix scoring,
//! and Excel risk-register / activity-uncertainty readers (port of `app/src/io/acumenRisk.ts`).

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AcumenRiskError(pub String);

impl fmt::Display for AcumenRiskError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for AcumenRiskError {}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UncertaintyItem {
    pub index: Option<f64>,
    pub name: Option<String>,
    pub shape: Option<String>,
    #[serde(rename = "type")]
    pub raw_type: Option<String>,
    pub min: Option<f64>,
    pub mode: Option<f64>,
    pub max: Option<f64>,
    pub mean: Option<f64>,
    pub sd: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UncertaintyTemplate {
    pub size: f64,
    pub items: Vec<UncertaintyItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImpactCell {
    pub index: Option<f64>,
    pub name: Option<String>,
    pub value: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskImpact {
    pub name: Option<String>,
    #[serde(rename = "type")]
    pub impact_type: Option<String>,
    pub relative: bool,
    pub prefix: String,
    pub suffix: String,
    pub cells: Vec<ImpactCell>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskProbRow {
    pub name: Option<String>,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub scores: BTreeMap<String, Option<f64>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskThresholdBand {
    pub color: String,
    #[serde(rename = "upTo")]
    pub up_to: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EventTemplate {
    pub impacts: Vec<RiskImpact>,
    pub ranges: Vec<String>,
    pub probs: Vec<RiskProbRow>,
    pub thresholds: Vec<RiskThresholdBand>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImpactRangeResult {
    pub lo: f64,
    pub hi: f64,
    pub relative: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProbRangeResult {
    pub min: Option<f64>,
    pub max: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DurTextResult {
    pub value: Option<f64>,
    pub unit: String,
}

pub fn shape_of(s: Option<&str>) -> Option<&'static str> {
    let clean: String = s?.chars().filter(|c| !c.is_whitespace()).collect();
    match clean.as_str() {
        "Triangle" => Some("tri"),
        "BetaPert" => Some("pert"),
        "Uniform" => Some("uni"),
        "Normal" => Some("normal"),
        "TriGen" => Some("trigen"),
        _ => None,
    }
}

pub fn default_thresholds() -> Vec<RiskThresholdBand> {
    vec![
        RiskThresholdBand {
            color: "#008000".into(),
            up_to: Some(8.0),
        },
        RiskThresholdBand {
            color: "#FFFF00".into(),
            up_to: Some(16.0),
        },
        RiskThresholdBand {
            color: "#FF0000".into(),
            up_to: None,
        },
    ]
}

fn unxml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&'
            && let Some(semi) = s[i + 1..].find(';')
        {
            let ent = &s[i + 1..i + 1 + semi];
            let rep = if let Some(rest) = ent.strip_prefix('#') {
                let code =
                    if let Some(hex) = rest.strip_prefix('x').or_else(|| rest.strip_prefix('X')) {
                        u32::from_str_radix(hex, 16).ok()
                    } else {
                        rest.parse::<u32>().ok()
                    };
                code.and_then(char::from_u32).map(|c| c.to_string())
            } else {
                match ent {
                    "amp" => Some("&".to_owned()),
                    "lt" => Some("<".to_owned()),
                    "gt" => Some(">".to_owned()),
                    "quot" => Some("\"".to_owned()),
                    "apos" => Some("'".to_owned()),
                    _ => None,
                }
            };
            if let Some(r) = rep {
                out.push_str(&r);
                i += semi + 2;
                continue;
            }
        }
        if let Some(ch) = s[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

fn clean_text(src: &str) -> String {
    let s = src.strip_prefix('\u{FEFF}').unwrap_or(src);
    s.replace("_x000D_", "").replace("_x000d_", "")
}

fn tags<'a>(x: &'a str, name: &str) -> Vec<&'a str> {
    let open = format!("<{name}>");
    let close = format!("</{name}>");
    let mut out = Vec::new();
    let mut pos = 0;
    while let Some(rel) = x[pos..].find(&open) {
        let body_start = pos + rel + open.len();
        let Some(end_rel) = x[body_start..].find(&close) else {
            break;
        };
        out.push(&x[body_start..body_start + end_rel]);
        pos = body_start + end_rel + close.len();
    }
    out
}

fn one(x: &str, name: &str) -> Option<String> {
    tags(x, name).first().map(|v| unxml(v.trim()))
}

fn num_opt(v: Option<&str>) -> Option<f64> {
    let s = v?.trim();
    if s.is_empty() {
        return None;
    }
    s.parse::<f64>().ok().filter(|n| n.is_finite())
}

fn has_open_tag(x: &str, tag: &str) -> bool {
    let pat = format!("<{tag}");
    let mut pos = 0;
    while let Some(rel) = x[pos..].find(&pat) {
        let after = pos + rel + pat.len();
        if let Some(&b) = x.as_bytes().get(after)
            && (b == b'>' || b.is_ascii_whitespace())
        {
            return true;
        }
        pos = after;
    }
    false
}

/// Parse an Acumen `.uncertaintytemplate` XML string.
pub fn parse_uncertainty_template(src: &str) -> Result<UncertaintyTemplate, AcumenRiskError> {
    let x = clean_text(src);
    if !has_open_tag(&x, "RiskDistributionTemplate") {
        return Err(AcumenRiskError(
            "Not an Acumen uncertainty template (no RiskDistributionTemplate)".into(),
        ));
    }
    let items: Vec<UncertaintyItem> = tags(&x, "TemplatedRiskDistribution")
        .into_iter()
        .map(|t| {
            let raw_type = one(t, "Type");
            let shape = shape_of(raw_type.as_deref()).map(str::to_owned);
            UncertaintyItem {
                index: num_opt(one(t, "Index").as_deref()),
                name: one(t, "Name"),
                shape,
                raw_type,
                min: num_opt(one(t, "Min").as_deref()),
                mode: num_opt(one(t, "Mode").as_deref()),
                max: num_opt(one(t, "Max").as_deref()),
                mean: num_opt(one(t, "Mean").as_deref()),
                sd: num_opt(one(t, "StandardDeviation").as_deref()),
            }
        })
        .collect();
    let size = num_opt(one(&x, "Size").as_deref()).unwrap_or(items.len() as f64);
    Ok(UncertaintyTemplate { size, items })
}

/// Parse an Acumen `.eventtemplate` Risk Matrix XML string.
pub fn parse_event_template(src: &str) -> Result<EventTemplate, AcumenRiskError> {
    let x = clean_text(src);
    if !has_open_tag(&x, "RiskEventTemplate") {
        return Err(AcumenRiskError(
            "Not an Acumen risk matrix (no RiskEventTemplate)".into(),
        ));
    }
    let impacts: Vec<RiskImpact> = tags(&x, "RiskImpact")
        .into_iter()
        .map(|t| {
            let mut cells: Vec<ImpactCell> = tags(t, "ImpactCell")
                .into_iter()
                .map(|c| ImpactCell {
                    index: num_opt(one(c, "Index").as_deref()),
                    name: one(c, "ImpactName"),
                    value: num_opt(one(c, "Value").as_deref()),
                })
                .collect();
            cells.sort_by(|a, b| a.index.unwrap_or(0.0).total_cmp(&b.index.unwrap_or(0.0)));
            RiskImpact {
                name: one(t, "Name"),
                impact_type: one(t, "Type"),
                relative: one(t, "IsRelative").as_deref() == Some("true"),
                prefix: one(t, "Prefix").unwrap_or_default(),
                suffix: one(t, "Suffix").unwrap_or_default(),
                cells,
            }
        })
        .collect();

    let ranges_x = tags(&x, "ImpactRanges").first().copied().unwrap_or("");
    let ranges: Vec<String> = tags(ranges_x, "string")
        .into_iter()
        .map(|s| unxml(s.trim()))
        .collect();

    let probs: Vec<RiskProbRow> = tags(&x, "RiskProbabilityImpact")
        .into_iter()
        .map(|t| {
            let mut scores = BTreeMap::new();
            for c in tags(t, "ProbabilityImpactCell") {
                if let Some(k) = one(c, "ImpactName") {
                    scores.insert(k, num_opt(one(c, "Value").as_deref()));
                }
            }
            RiskProbRow {
                name: one(t, "Name"),
                min: num_opt(one(t, "MinValue").as_deref()),
                max: num_opt(one(t, "MaxValue").as_deref()),
                scores,
            }
        })
        .collect();

    let mut thresholds: Vec<RiskThresholdBand> = tags(&x, "Threshold")
        .into_iter()
        .map(|t| {
            let raw = one(t, "HexColor").unwrap_or_default();
            let stripped = raw.strip_prefix('#').unwrap_or(&raw);
            let tail: String = if stripped.len() >= 6 {
                stripped[stripped.len() - 6..].to_owned()
            } else {
                stripped.to_owned()
            };
            RiskThresholdBand {
                color: format!("#{tail}"),
                up_to: num_opt(one(t, "UpperBound").as_deref()),
            }
        })
        .collect();
    if thresholds.is_empty() {
        thresholds = default_thresholds();
    }

    Ok(EventTemplate {
        impacts,
        ranges,
        probs,
        thresholds,
    })
}

/// Colour of a risk score under `thresholds` (or default Green <= 8, Yellow <= 16, Red).
pub fn score_color(thresholds: Option<&[RiskThresholdBand]>, score: Option<f64>) -> Option<String> {
    let sc = score?;
    let def = default_thresholds();
    let list = thresholds.unwrap_or(&def);
    list.iter()
        .find(|t| t.up_to.is_none_or(|u| sc <= u))
        .map(|t| t.color.clone())
}

/// Value range `{ lo, hi, relative }` for a named impact level in an [`EventTemplate`].
pub fn impact_range(
    tpl: &EventTemplate,
    impact_type: &str,
    name: &str,
) -> Option<ImpactRangeResult> {
    let imp = tpl.impacts.iter().find(|i| {
        i.impact_type.as_deref() == Some(impact_type) || i.name.as_deref() == Some(impact_type)
    })?;
    let pos = imp
        .cells
        .iter()
        .position(|c| c.name.as_deref() == Some(name));
    match pos {
        None => Some(ImpactRangeResult {
            lo: 0.0,
            hi: 0.0,
            relative: imp.relative,
        }),
        Some(k) => {
            let lo = if k > 0 {
                imp.cells[k - 1].value.unwrap_or(0.0)
            } else {
                0.0
            };
            let hi = imp.cells[k].value.unwrap_or(0.0);
            Some(ImpactRangeResult {
                lo,
                hi,
                relative: imp.relative,
            })
        }
    }
}

/// Probability band `{ min, max }` for a named probability level.
pub fn prob_range(tpl: &EventTemplate, name: &str) -> Option<ProbRangeResult> {
    let p = tpl.probs.iter().find(|r| r.name.as_deref() == Some(name))?;
    Some(ProbRangeResult {
        min: p.min,
        max: p.max,
    })
}

/// Score a risk from probability name and one or more impact level names.
pub fn risk_score(tpl: &EventTemplate, prob: &str, levels: &[&str]) -> Option<f64> {
    let row = tpl.probs.iter().find(|r| r.name.as_deref() == Some(prob))?;
    let mut best: Option<(usize, &str)> = None;
    for &lvl in levels {
        if let Some(rank) = tpl.ranges.iter().position(|r| r == lvl)
            && best.is_none_or(|(br, _)| rank > br)
        {
            best = Some((rank, lvl));
        }
    }
    let (_, top) = best?;
    row.scores.get(top).copied().flatten()
}

/// Parse duration text like `"0d"`, `"12h"`, `"3.5"` into `{ value, unit }`.
pub fn dur_text(v: &Value) -> DurTextResult {
    if let Some(n) = v.as_f64() {
        return DurTextResult {
            value: Some(n),
            unit: String::new(),
        };
    }
    let s = match v {
        Value::String(s) => s.trim(),
        _ => {
            return DurTextResult {
                value: None,
                unit: String::new(),
            };
        }
    };
    let mut split_at = 0;
    for (idx, ch) in s.char_indices() {
        if ch.is_ascii_digit() || ch == '.' || (idx == 0 && ch == '-') {
            split_at = idx + ch.len_utf8();
        } else {
            break;
        }
    }
    if split_at == 0 {
        return DurTextResult {
            value: None,
            unit: String::new(),
        };
    }
    let num_part = &s[..split_at];
    let unit_part = s[split_at..].trim();
    if !unit_part.bytes().all(|b| b.is_ascii_alphabetic()) {
        return DurTextResult {
            value: None,
            unit: String::new(),
        };
    }
    match num_part.parse::<f64>() {
        Ok(n) if n.is_finite() => DurTextResult {
            value: Some(n),
            unit: unit_part.to_ascii_lowercase(),
        },
        _ => DurTextResult {
            value: None,
            unit: String::new(),
        },
    }
}

/// Sniff Acumen file type from raw bytes (`"xlsx"`, `"uncertaintytemplate"`, `"eventtemplate"`, or `None`).
pub fn sniff_acumen(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 2 && bytes[0] == 0x50 && bytes[1] == 0x4b {
        return Some("xlsx");
    }
    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(600)]);
    if has_open_tag(&head, "RiskDistributionTemplate") {
        Some("uncertaintytemplate")
    } else if has_open_tag(&head, "RiskEventTemplate") {
        Some("eventtemplate")
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_uncertainty_and_event_templates() {
        let uxml = "<RiskDistributionTemplate><Size>1</Size><TemplatedRiskDistribution><Index>0</Index><Name>Conservative</Name><Type>Triangle</Type><Min>90</Min><Mode>100</Mode><Max>125</Max></TemplatedRiskDistribution></RiskDistributionTemplate>";
        let u = parse_uncertainty_template(uxml).expect("parse u");
        assert_eq!(u.size, 1.0);
        assert_eq!(u.items[0].shape.as_deref(), Some("tri"));

        let exml = "<RiskEventTemplate><RiskImpact><Name>Schedule</Name><Type>Schedule</Type><IsRelative>false</IsRelative><ImpactCell><Index>0</Index><ImpactName>Low</ImpactName><Value>40</Value></ImpactCell><ImpactCell><Index>1</Index><ImpactName>Medium</ImpactName><Value>60</Value></ImpactCell></RiskImpact><ImpactRanges><string>Low</string><string>Medium</string></ImpactRanges><RiskProbabilityImpact><Name>Likely</Name><MinValue>0.5</MinValue><MaxValue>0.75</MaxValue><ProbabilityImpactCell><ImpactName>Low</ImpactName><Value>6</Value></ProbabilityImpactCell><ProbabilityImpactCell><ImpactName>Medium</ImpactName><Value>12</Value></ProbabilityImpactCell></RiskProbabilityImpact></RiskEventTemplate>";
        let e = parse_event_template(exml).expect("parse e");
        let ir = impact_range(&e, "Schedule", "Medium").expect("ir");
        assert_eq!(ir.lo, 40.0);
        assert_eq!(ir.hi, 60.0);
        assert_eq!(risk_score(&e, "Likely", &["Low", "Medium"]), Some(12.0));
        assert_eq!(
            score_color(Some(&e.thresholds), Some(12.0)).as_deref(),
            Some("#FFFF00")
        );
        assert_eq!(sniff_acumen(exml.as_bytes()), Some("eventtemplate"));
    }
}
