use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MetricExpression {
    pub left: String,
    pub op: String,
    pub right: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MetricFilter {
    pub include: BTreeMap<String, bool>,
    pub expressions: Vec<MetricExpression>,
    pub basis: i32,
    #[serde(rename = "timePhase")]
    pub time_phase: i32,
    pub prorate: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MetricThreshold {
    pub name: String,
    pub description: String,
    pub min: f64,
    pub color: String,
    pub fail: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MetricFilters {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary: Option<MetricFilter>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub secondary: Option<MetricFilter>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MetricDefinition {
    pub name: String,
    pub description: String,
    pub remarks: String,
    pub weight: u32,
    pub filters: MetricFilters,
    pub thresholds: Vec<MetricThreshold>,
    #[serde(rename = "advancedPrimary")]
    pub advanced_primary: bool,
    pub formula: String,
    #[serde(rename = "formulaFormat")]
    pub formula_format: String,
    #[serde(rename = "advancedSecondary")]
    pub advanced_secondary: bool,
    #[serde(rename = "percentFormula")]
    pub percent_formula: String,
    #[serde(rename = "percentFormulaFormat")]
    pub percent_formula_format: String,
    #[serde(rename = "usePercentFormula")]
    pub use_percent_formula: bool,
    #[serde(rename = "basedOnPercent")]
    pub based_on_percent: bool,
    #[serde(rename = "advancedTripwire")]
    pub advanced_tripwire: bool,
    #[serde(rename = "highlightFormula")]
    pub highlight_formula: String,
    #[serde(rename = "useHighlightFormula")]
    pub use_highlight_formula: bool,
    #[serde(rename = "relationshipBased")]
    pub relationship_based: bool,
    #[serde(rename = "appliesToPhases")]
    pub applies_to_phases: bool,
    #[serde(rename = "appliesToRibbons")]
    pub applies_to_ribbons: bool,
    #[serde(rename = "type")]
    pub metric_type: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MetricGroup {
    pub name: String,
    pub remarks: String,
    pub metrics: Vec<MetricDefinition>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MetricLibrary {
    pub groups: Vec<MetricGroup>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MetricXmlError(pub String);

impl std::fmt::Display for MetricXmlError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Metric XML: {}", self.0)
    }
}

impl std::error::Error for MetricXmlError {}

fn invalid<T>(reason: impl Into<String>) -> Result<T, MetricXmlError> {
    Err(MetricXmlError(reason.into()))
}

const FIELDS: &[&str] = &[
    "OriginalDuration",
    "RemainingDuration",
    "ActualDuration",
    "TotalFloat",
    "FreeFloat",
    "NumberOfPredecessors",
    "NumberOfSuccessors",
    "NumberOfExternalPredecessors",
    "NumberOfExternalSuccessors",
    "NumberOfFSPredecessors",
    "NumberOfSFPredecessors",
    "NumberOfLags",
    "NumberOfLeads",
];

const FLAGS: &[&str] = &[
    "complete",
    "inProgress",
    "planned",
    "normal",
    "hammock",
    "milestone",
    "summary",
];

struct XmlNode {
    tag: String,
    attrs: BTreeMap<String, String>,
    children: Vec<XmlNode>,
}

fn decode_attr(value: &str) -> Result<String, MetricXmlError> {
    if value.len() > 4096 {
        return invalid("attribute too long");
    }
    let mut out = String::with_capacity(value.len());
    let bytes = value.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'\t' || b == b'\n' {
            out.push(' ');
            i += 1;
            continue;
        }
        if b == b'&' {
            let Some(semi_rel) = value[i + 1..].find(';') else {
                return invalid("unsupported XML entity");
            };
            let ent = &value[i + 1..i + 1 + semi_rel];
            match ent {
                "amp" => out.push('&'),
                "lt" => out.push('<'),
                "gt" => out.push('>'),
                "apos" => out.push('\''),
                "quot" => out.push('"'),
                _ if ent.starts_with('#') => {
                    let num_part = &ent[1..];
                    let cp = if let Some(hex) = num_part.strip_prefix('x') {
                        if hex.is_empty() || !hex.bytes().all(|c| c.is_ascii_hexdigit()) {
                            return invalid("unsupported XML entity");
                        }
                        u32::from_str_radix(hex, 16)
                            .map_err(|_| MetricXmlError("invalid character reference".into()))?
                    } else {
                        if num_part.is_empty() || !num_part.bytes().all(|c| c.is_ascii_digit()) {
                            return invalid("unsupported XML entity");
                        }
                        num_part
                            .parse::<u32>()
                            .map_err(|_| MetricXmlError("invalid character reference".into()))?
                    };
                    let ok = matches!(cp, 9 | 10 | 13 | 32..=0xD7FF | 0xE000..=0xFFFD | 0x10000..=0x10FFFF);
                    if !ok {
                        return invalid("invalid character reference");
                    }
                    let Some(ch) = char::from_u32(cp) else {
                        return invalid("invalid character reference");
                    };
                    out.push(ch);
                }
                _ => return invalid("unsupported XML entity"),
            }
            i += semi_rel + 2;
            continue;
        }
        if let Some(ch) = value[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    Ok(out)
}

fn parse_document_root(text: &str) -> Result<XmlNode, MetricXmlError> {
    if text.len() > 2_097_152 {
        return invalid("library too large");
    }
    for ch in text.chars() {
        let c = ch as u32;
        if (c <= 0x08)
            || c == 0x0B
            || c == 0x0C
            || (0x0E..=0x1F).contains(&c)
            || c == 0xFFFE
            || c == 0xFFFF
        {
            return invalid("invalid XML character");
        }
    }

    let stripped = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let src = stripped.replace("\r\n", "\n").replace('\r', "\n");
    let bytes = src.as_bytes();
    let mut pos = 0usize;

    if src.starts_with("<?xml") {
        let Some(end_pi) = src.find("?>") else {
            return invalid("unsupported or malformed markup at 0");
        };
        let pi = &src[5..end_pi];
        let valid_pi = pi.trim_start() != pi
            && (pi.contains("version=\"1.0\"") || pi.contains("version='1.0'"));
        if !valid_pi {
            return invalid("unsupported or malformed markup at 0");
        }
        pos = end_pi + 2;
    }

    let mut stack: Vec<XmlNode> = Vec::new();
    let mut root: Option<XmlNode> = None;
    let mut count = 0usize;

    let skip_ws = |p: &mut usize| {
        while *p < bytes.len() && matches!(bytes[*p], b' ' | b'\t' | b'\n') {
            *p += 1;
        }
    };

    while pos < bytes.len() {
        skip_ws(&mut pos);
        if pos >= bytes.len() {
            break;
        }
        if bytes[pos] != b'<' {
            return invalid(format!("unsupported or malformed markup at {pos}"));
        }
        if pos + 1 < bytes.len() && bytes[pos + 1] == b'/' {
            pos += 2;
            let name_start = pos;
            while pos < bytes.len() && bytes[pos].is_ascii_alphabetic() {
                pos += 1;
            }
            if pos == name_start {
                return invalid(format!("unsupported or malformed markup at {pos}"));
            }
            let close_tag = &src[name_start..pos];
            skip_ws(&mut pos);
            if pos >= bytes.len() || bytes[pos] != b'>' {
                return invalid(format!("unsupported or malformed markup at {pos}"));
            }
            pos += 1;
            let Some(finished) = stack.pop() else {
                return invalid(format!("mismatched closing tag at {pos}"));
            };
            if finished.tag != close_tag {
                return invalid(format!("mismatched closing tag at {pos}"));
            }
            if let Some(parent) = stack.last_mut() {
                parent.children.push(finished);
            } else if root.is_some() {
                return invalid("multiple roots");
            } else {
                root = Some(finished);
            }
            continue;
        }

        pos += 1;
        let name_start = pos;
        while pos < bytes.len() && bytes[pos].is_ascii_alphabetic() {
            pos += 1;
        }
        if pos == name_start {
            return invalid(format!("unsupported or malformed markup at {pos}"));
        }
        let tag = src[name_start..pos].to_string();
        count += 1;
        if count > 16_384 || stack.len() >= 5 {
            return invalid("too many elements or excessive nesting");
        }

        let mut attrs = BTreeMap::new();
        let mut self_closing = false;
        let mut attr_count = 0usize;
        loop {
            let ws_before = pos;
            skip_ws(&mut pos);
            let had_ws = pos > ws_before;
            if pos + 1 < bytes.len() && bytes[pos] == b'/' && bytes[pos + 1] == b'>' {
                pos += 2;
                self_closing = true;
                break;
            }
            if pos < bytes.len() && bytes[pos] == b'>' {
                pos += 1;
                break;
            }
            if !had_ws {
                return invalid(format!("invalid attribute at {pos}"));
            }
            let k_start = pos;
            while pos < bytes.len() && bytes[pos].is_ascii_alphabetic() {
                pos += 1;
            }
            if pos == k_start {
                return invalid(format!("invalid attribute at {pos}"));
            }
            let k = src[k_start..pos].to_string();
            skip_ws(&mut pos);
            if pos >= bytes.len() || bytes[pos] != b'=' {
                return invalid(format!("invalid attribute at {pos}"));
            }
            pos += 1;
            skip_ws(&mut pos);
            if pos >= bytes.len() || (bytes[pos] != b'"' && bytes[pos] != b'\'') {
                return invalid(format!("invalid attribute at {pos}"));
            }
            let quote = bytes[pos];
            pos += 1;
            let v_start = pos;
            while pos < bytes.len() && bytes[pos] != quote && bytes[pos] != b'<' {
                pos += 1;
            }
            if pos >= bytes.len() || bytes[pos] != quote {
                return invalid(format!("invalid attribute at {pos}"));
            }
            let v_raw = &src[v_start..pos];
            pos += 1;
            attr_count += 1;
            if attr_count > 12 || attrs.contains_key(&k) {
                return invalid(format!("duplicate or excessive attributes on {tag}"));
            }
            attrs.insert(k, decode_attr(v_raw)?);
        }

        let node = XmlNode {
            tag,
            attrs,
            children: Vec::new(),
        };
        if self_closing {
            if let Some(parent) = stack.last_mut() {
                parent.children.push(node);
            } else if root.is_some() {
                return invalid("multiple roots");
            } else {
                root = Some(node);
            }
        } else {
            stack.push(node);
        }
    }

    if !stack.is_empty() {
        return invalid("empty or incomplete document");
    }
    root.ok_or_else(|| MetricXmlError("empty or incomplete document".into()))
}

fn validate_node<'a>(
    node: &'a XmlNode,
    tag: &str,
    required: &[&str],
    optional: &[&str],
    children: &[&str],
) -> Result<&'a BTreeMap<String, String>, MetricXmlError> {
    if node.tag != tag {
        return invalid(format!("expected {tag}"));
    }
    for &key in required {
        match node.attrs.get(key) {
            Some(v) if !v.trim().is_empty() => {}
            _ => return invalid(format!("{tag} requires {key}")),
        }
    }
    for key in node.attrs.keys() {
        if !required.contains(&key.as_str()) && !optional.contains(&key.as_str()) {
            return invalid(format!("unsupported {tag} attribute {key}"));
        }
    }
    for child in &node.children {
        if !children.contains(&child.tag.as_str()) {
            return invalid(format!("unsupported {} in {tag}", child.tag));
        }
    }
    Ok(&node.attrs)
}

fn parse_bool(value: &str) -> Result<bool, MetricXmlError> {
    match value {
        "true" => Ok(true),
        "false" => Ok(false),
        _ => invalid("expected true or false"),
    }
}

fn parse_decimal(value: &str) -> Result<f64, MetricXmlError> {
    let s = value.strip_prefix('-').unwrap_or(value);
    let mut parts = s.split('.');
    let int_part = parts.next().unwrap_or("");
    let frac_part = parts.next();
    if parts.next().is_some()
        || int_part.is_empty()
        || !int_part.bytes().all(|b| b.is_ascii_digit())
    {
        return invalid("invalid decimal");
    }
    if let Some(fp) = frac_part
        && (fp.is_empty() || !fp.bytes().all(|b| b.is_ascii_digit())) {
            return invalid("invalid decimal");
        }
    let n: f64 = value
        .parse()
        .map_err(|_| MetricXmlError("invalid decimal".into()))?;
    if !n.is_finite() || (n == 0.0 && value.bytes().any(|b| (b'1'..=b'9').contains(&b))) {
        return invalid("invalid decimal");
    }
    Ok(n)
}

fn parse_expression(node: &XmlNode) -> Result<MetricExpression, MetricXmlError> {
    let a = validate_node(node, "Expression", &["left", "op", "right"], &[], &[])?;
    let left = a["left"].clone();
    let op = a["op"].clone();
    let right = a["right"].clone();
    if !matches!(op.as_str(), "=" | "<>" | "<" | "<=" | ">" | ">=") {
        return invalid("unsupported operator");
    }
    if left == "Critical" {
        if !matches!(op.as_str(), "=" | "<>") {
            return invalid("unsupported boolean comparison");
        }
        parse_bool(&right)?;
    } else {
        if !FIELDS.contains(&left.as_str()) {
            return invalid("unsupported numeric field");
        }
        parse_decimal(&right)?;
    }
    Ok(MetricExpression { left, op, right })
}

fn parse_filter(node: &XmlNode) -> Result<MetricFilter, MetricXmlError> {
    let a = validate_node(node, &node.tag, &[], FLAGS, &["Expression"])?;
    if node.children.len() > 32 {
        return invalid("too many expressions");
    }
    let mut include = BTreeMap::new();
    for &flag in FLAGS {
        let v = a.get(flag).map(String::as_str).unwrap_or("true");
        include.insert(flag.to_string(), parse_bool(v)?);
    }
    let mut expressions = Vec::with_capacity(node.children.len());
    for c in &node.children {
        expressions.push(parse_expression(c)?);
    }
    Ok(MetricFilter {
        include,
        expressions,
        basis: 0,
        time_phase: 0,
        prorate: true,
    })
}

fn parse_threshold(node: &XmlNode) -> Result<MetricThreshold, MetricXmlError> {
    let a = validate_node(
        node,
        "Threshold",
        &["min", "name", "color", "fail"],
        &["description"],
        &[],
    )?;
    let color = &a["color"];
    let valid_color = color.len() == 9
        && color.as_bytes()[0] == b'#'
        && color[1..3].eq_ignore_ascii_case("FF")
        && color[3..].bytes().all(|b| b.is_ascii_hexdigit());
    if !valid_color {
        return invalid("expected opaque #FFRRGGBB color");
    }
    Ok(MetricThreshold {
        name: a["name"].trim().to_string(),
        description: a.get("description").cloned().unwrap_or_default(),
        min: parse_decimal(&a["min"])?,
        color: color.clone(),
        fail: parse_bool(&a["fail"])?,
    })
}

fn parse_aggregate(formula: &str) -> Option<&str> {
    for prefix in ["SUM(", "AVERAGE(", "MIN(", "MAX("] {
        if let Some(rest) = formula.strip_prefix(prefix)
            && let Some(field) = rest.strip_suffix(')')
                && !field.is_empty() && field.bytes().all(|b| b.is_ascii_alphabetic()) {
                    return Some(field);
                }
    }
    None
}

fn parse_metric(node: &XmlNode) -> Result<MetricDefinition, MetricXmlError> {
    let a = validate_node(
        node,
        "Metric",
        &["name", "weight", "formula", "highlight"],
        &["description", "remarks"],
        &["PrimaryFilter", "SecondaryFilter", "Threshold"],
    )?;
    let weight_s = &a["weight"];
    if weight_s.is_empty() || !weight_s.bytes().all(|b| b.is_ascii_digit()) {
        return invalid("invalid weight");
    }
    let weight: u32 = weight_s
        .parse()
        .ok()
        .filter(|&w| w <= 2_147_483_647)
        .ok_or_else(|| MetricXmlError("invalid weight".into()))?;

    let mut primary: Option<MetricFilter> = None;
    let mut secondary: Option<MetricFilter> = None;
    let mut thresholds: Vec<MetricThreshold> = Vec::new();

    for child in &node.children {
        if child.tag == "Threshold" {
            if thresholds.len() >= 32 {
                return invalid("too many thresholds");
            }
            let band = parse_threshold(child)?;
            if thresholds.iter().any(|t| t.min == band.min) {
                return invalid("duplicate threshold minimum");
            }
            thresholds.push(band);
        } else if child.tag == "PrimaryFilter" {
            if primary.is_some() {
                return invalid("duplicate PrimaryFilter");
            }
            primary = Some(parse_filter(child)?);
        } else {
            if secondary.is_some() {
                return invalid("duplicate SecondaryFilter");
            }
            secondary = Some(parse_filter(child)?);
        }
    }

    if primary.is_none() {
        return invalid("missing PrimaryFilter");
    }
    let ratio = secondary.is_some();
    let formula_raw = &a["formula"];
    let agg_field = parse_aggregate(formula_raw);
    let is_agg = agg_field.is_some();
    if formula_raw != "COUNT" {
        match agg_field {
            Some(f) if FIELDS.contains(&f) && !ratio => {}
            _ => return invalid("unsupported formula or ratio"),
        }
    }

    Ok(MetricDefinition {
        name: a["name"].trim().to_string(),
        description: a.get("description").cloned().unwrap_or_default(),
        remarks: a.get("remarks").cloned().unwrap_or_default(),
        weight,
        filters: MetricFilters { primary, secondary },
        thresholds,
        advanced_primary: is_agg,
        formula: if is_agg {
            formula_raw.clone()
        } else {
            String::new()
        },
        formula_format: if is_agg { "{0:0.00}" } else { "{0:0}" }.to_string(),
        advanced_secondary: false,
        percent_formula: String::new(),
        percent_formula_format: if ratio { "{0:0%}" } else { "" }.to_string(),
        use_percent_formula: ratio,
        based_on_percent: ratio,
        advanced_tripwire: false,
        highlight_formula: String::new(),
        use_highlight_formula: parse_bool(&a["highlight"])?,
        relationship_based: false,
        applies_to_phases: true,
        applies_to_ribbons: true,
        metric_type: 0,
    })
}

pub fn read_metric_xml(text: &str) -> Result<MetricLibrary, MetricXmlError> {
    let root = parse_document_root(text)?;
    let a = validate_node(&root, "MetricLibrary", &["version"], &[], &["Group"])?;
    if a["version"] != "1" {
        return invalid("unsupported library version");
    }
    if root.children.is_empty() || root.children.len() > 64 {
        return invalid("expected 1 to 64 groups");
    }
    let mut group_names = HashSet::new();
    let mut groups = Vec::with_capacity(root.children.len());
    for gnode in &root.children {
        let ga = validate_node(gnode, "Group", &["name"], &["remarks"], &["Metric"])?;
        let gname = ga["name"].trim().to_string();
        if !group_names.insert(gname.clone()) {
            return invalid("duplicate name in groups");
        }
        if gnode.children.is_empty() || gnode.children.len() > 256 {
            return invalid("expected 1 to 256 metrics");
        }
        let mut mnames = HashSet::new();
        let mut metrics = Vec::with_capacity(gnode.children.len());
        for mnode in &gnode.children {
            let m = parse_metric(mnode)?;
            if !mnames.insert(m.name.clone()) {
                return invalid("duplicate name in metrics");
            }
            metrics.push(m);
        }
        groups.push(MetricGroup {
            name: gname,
            remarks: ga.get("remarks").cloned().unwrap_or_default(),
            metrics,
        });
    }
    Ok(MetricLibrary { groups })
}
