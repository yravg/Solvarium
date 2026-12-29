use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

pub const MAX_SCNF_BYTES: usize = 5 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderLayoutRow {
    #[serde(rename = "Code", default)]
    pub code: Option<String>,
    #[serde(rename = "Name", default)]
    pub name: Option<String>,
    #[serde(rename = "Source", default)]
    pub source: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderGanttColumn {
    pub field: String,
    pub width: i64,
    pub flag: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderGanttScale {
    pub unit: Option<i64>,
    pub begin: Option<i64>,
    pub end: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderGanttConfig {
    pub columns: Vec<SpiderGanttColumn>,
    pub filters: Vec<String>,
    pub sort: Option<String>,
    pub scale: SpiderGanttScale,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderUnknownBit {
    pub pane: String,
    pub field: String,
    pub bit: serde_json::Value,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderPaneOwner {
    #[serde(rename = "type")]
    pub owner_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderRawSeries {
    pub text: String,
    pub sub: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderPaneRaw {
    pub diag: BTreeMap<String, String>,
    pub series: Vec<SpiderRawSeries>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderPaneQuery {
    pub source: String,
    pub period: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub measure: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub split: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub owner: Option<SpiderPaneOwner>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ids: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cumulative: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub baseline: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alap: Option<bool>,
    #[serde(rename = "withPlan", skip_serializing_if = "Option::is_none")]
    pub with_plan: Option<bool>,
    #[serde(rename = "withFact", skip_serializing_if = "Option::is_none")]
    pub with_fact: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spend: Option<String>,
    pub raw: SpiderPaneRaw,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderPaneOptions {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub colors: Option<BTreeMap<String, String>>,
    #[serde(rename = "followFilters", skip_serializing_if = "Option::is_none")]
    pub follow_filters: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderPaneDescription {
    pub v: u32,
    pub id: String,
    pub title: String,
    pub form: String,
    pub query: SpiderPaneQuery,
    pub options: SpiderPaneOptions,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderMode {
    pub code: String,
    pub name: String,
    pub gantt: SpiderGanttConfig,
    pub panes: Vec<SpiderPaneDescription>,
    #[serde(rename = "unknownBits")]
    pub unknown_bits: Vec<SpiderUnknownBit>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderModeReport {
    pub code: String,
    pub becomes: String,
    pub panes: usize,
    pub result: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImportedSpiderModes {
    pub modes: Vec<SpiderMode>,
    pub report: Vec<SpiderModeReport>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScnfMode {
    #[serde(flatten)]
    pub mode: SpiderMode,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ScnfReadResult {
    Ok {
        ok: bool,
        name: String,
        mode: Box<ScnfMode>,
        report: Vec<SpiderModeReport>,
    },
    Err {
        ok: bool,
        error: String,
    },
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct WriteScnfInput {
    pub name: Option<String>,
    pub gantt: Option<SpiderGanttConfig>,
    pub source: Option<String>,
}

struct SimpleXml {
    name: String,
    text: String,
    kids: Vec<SimpleXml>,
}

fn unesc_xml(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn esc_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn parse_simple_xml(src: &str) -> SimpleXml {
    let mut root = SimpleXml {
        name: "ROOT".to_string(),
        text: String::new(),
        kids: Vec::new(),
    };
    let mut stack: Vec<SimpleXml> = Vec::new();
    let bytes = src.as_bytes();
    let mut pos = 0usize;

    while pos < bytes.len() {
        if let Some(lt_rel) = src[pos..].find('<') {
            if lt_rel > 0 {
                let text = unesc_xml(&src[pos..pos + lt_rel]);
                if let Some(top) = stack.last_mut() {
                    top.text.push_str(&text);
                }
            }
            pos += lt_rel;
            let Some(gt_rel) = src[pos..].find('>') else {
                break;
            };
            let tag_content = &src[pos + 1..pos + gt_rel];
            pos += gt_rel + 1;
            let trimmed = tag_content.trim();
            if trimmed.is_empty() || trimmed.starts_with('?') || trimmed.starts_with('!') {
                continue;
            }
            if let Some(close_name) = trimmed.strip_prefix('/') {
                let cname = close_name.trim();
                if let Some(idx) = stack.iter().rposition(|n| n.name == cname) {
                    while stack.len() > idx {
                        if let Some(node) = stack.pop() {
                            if let Some(parent) = stack.last_mut() {
                                parent.kids.push(node);
                            } else {
                                root.kids.push(node);
                            }
                        }
                    }
                }
                continue;
            }
            let self_closing = trimmed.ends_with('/');
            let header = if self_closing {
                trimmed[..trimmed.len() - 1].trim()
            } else {
                trimmed
            };
            let name = header
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_string();
            if name.is_empty() {
                continue;
            }
            let node = SimpleXml {
                name,
                text: String::new(),
                kids: Vec::new(),
            };
            if self_closing {
                if let Some(parent) = stack.last_mut() {
                    parent.kids.push(node);
                } else {
                    root.kids.push(node);
                }
            } else {
                stack.push(node);
            }
        } else {
            break;
        }
    }
    while let Some(node) = stack.pop() {
        if let Some(parent) = stack.last_mut() {
            parent.kids.push(node);
        } else {
            root.kids.push(node);
        }
    }
    root
}

fn find_all<'a>(node: &'a SimpleXml, name: &str, out: &mut Vec<&'a SimpleXml>) {
    if node.name == name {
        out.push(node);
    }
    for k in &node.kids {
        find_all(k, name, out);
    }
}

fn kid<'a>(node: &'a SimpleXml, name: &str) -> Option<&'a SimpleXml> {
    node.kids.iter().find(|k| k.name == name)
}

fn kids_of<'a>(node: &'a SimpleXml, name: &str) -> Vec<&'a SimpleXml> {
    node.kids.iter().filter(|k| k.name == name).collect()
}

fn txt<'a>(node: &'a SimpleXml, name: &str) -> &'a str {
    kid(node, name).map(|k| k.text.as_str()).unwrap_or("")
}

fn source_of_kind(kind: &str) -> Option<&'static str> {
    match kind {
        "CenterCost" | "Cost" => Some("cost"),
        "CenterRes" | "Resource" => Some("resource"),
        "Material" => Some("material"),
        "UserField" => Some("userfield"),
        _ => None,
    }
}

fn field_source(code: &str) -> Option<&'static str> {
    match code {
        "CostTotal" => Some("cost"),
        "WorkLoadSum" | "Number" => Some("resource"),
        _ => None,
    }
}

fn measure_of(field: &str) -> Option<&'static str> {
    match field {
        "WorkLoadSum" => Some("hours"),
        "Number" => Some("units"),
        _ => None,
    }
}

fn owner_of(code: i64) -> Option<&'static str> {
    match code {
        0x8200_0000 => Some("phase"),
        0x8300_0000 => Some("obs"),
        0x0200_0000 => Some("activity"),
        _ => None,
    }
}

const CUMULATIVE: u64 = 64;
const EVERY_PANE: &[u64] = &[8, 128, 16_384, 8_388_608, 16_777_216, 33_554_432, 67_108_864];

fn is_yes(v: &str) -> bool {
    matches!(
        v.trim().to_ascii_lowercase().as_str(),
        "y" | "yes" | "1" | "true"
    )
}

fn bits_of(n: u64) -> Vec<u64> {
    let mut out = Vec::new();
    let mut b = 1u64;
    while b <= n && out.len() < 53 {
        if (n / b) % 2 == 1 {
            out.push(b);
        }
        match b.checked_mul(2) {
            Some(next) => b = next,
            None => break,
        }
    }
    out
}

fn colorref_hex(v: &str) -> Option<String> {
    let n: i64 = v.trim().parse().ok()?;
    if !(0..=0x00FF_FFFF).contains(&n) {
        return None;
    }
    let r = n % 256;
    let g = (n / 256) % 256;
    let b = n / 65_536;
    Some(format!("#{r:02x}{g:02x}{b:02x}"))
}

fn parse_series(text: &str) -> (String, Vec<(String, String)>) {
    let trimmed = text.trim();
    let (ty, rest) = match trimmed.find(|c: char| c.is_ascii_whitespace()) {
        Some(idx) => (trimmed[..idx].to_string(), trimmed[idx..].trim_start()),
        None => (String::new(), trimmed),
    };
    let mut pairs: Vec<(String, String)> = Vec::new();
    for part in rest.split(',') {
        if let Some(colon) = part.find(':') {
            let k = part[..colon].trim();
            if !k.is_empty() && k.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
                pairs.push((k.to_string(), part[colon + 1..].to_string()));
                continue;
            }
        }
        if let Some(last) = pairs.last_mut() {
            last.1.push(',');
            last.1.push_str(part);
        }
    }
    (ty, pairs)
}

fn mode_code(name: &str, used: &mut HashSet<String>) -> String {
    let lower = name.to_ascii_lowercase();
    let mut base = String::new();
    for prefix in ["mode", "modo"] {
        if let Some(pos) = lower.find(prefix) {
            let before_ok = pos == 0 || !lower.as_bytes()[pos - 1].is_ascii_alphanumeric();
            if before_ok {
                let after = lower[pos + prefix.len()..].trim_start();
                let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
                if !digits.is_empty() {
                    base = digits;
                    break;
                }
            }
        }
    }
    if base.is_empty() {
        let mut slug = String::new();
        let mut prev_dash = false;
        for ch in lower.chars() {
            if ch.is_ascii_alphanumeric() {
                slug.push(ch);
                prev_dash = false;
            } else if !prev_dash && !slug.is_empty() {
                slug.push('-');
                prev_dash = true;
            }
        }
        let trimmed = slug.trim_matches('-');
        let clipped: String = trimmed.chars().take(40).collect();
        base = if clipped.is_empty() {
            "mode".to_string()
        } else {
            clipped
        };
    }
    let mut code = base.clone();
    let mut n = 2usize;
    while used.contains(&code) {
        code = format!("{base}-{n}");
        n += 1;
    }
    used.insert(code.clone());
    code
}

fn gantt_of(g: &SimpleXml) -> SpiderGanttConfig {
    let cols: Vec<&str> = txt(g, "Columns2").split_whitespace().collect();
    let mut columns = Vec::new();
    let mut i = 0;
    while i < cols.len() {
        let field = cols[i].to_string();
        let width = cols
            .get(i + 1)
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        let flag = cols
            .get(i + 2)
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        columns.push(SpiderGanttColumn { field, width, flag });
        i += 3;
    }
    let num_opt = |k: &str| -> Option<i64> {
        let s = txt(g, k).trim();
        if s.is_empty() {
            None
        } else {
            s.parse::<i64>().ok()
        }
    };
    let filter_s = txt(g, "Filter");
    let sort_s = txt(g, "Sort");
    SpiderGanttConfig {
        columns,
        filters: if filter_s.is_empty() {
            Vec::new()
        } else {
            vec![filter_s.to_string()]
        },
        sort: if sort_s.is_empty() {
            None
        } else {
            Some(sort_s.to_string())
        },
        scale: SpiderGanttScale {
            unit: num_opt("ScaleUnit"),
            begin: num_opt("ScaleBegin"),
            end: num_opt("ScaleEnd"),
        },
    }
}

struct ParsedSeriesEntry {
    f: BTreeMap<String, String>,
    sub: bool,
    kind: String,
    code: String,
    raw_text: String,
}

fn pane_of(
    d: &SimpleXml,
    id: String,
    unknown: &mut Vec<SpiderUnknownBit>,
) -> Option<SpiderPaneDescription> {
    let mut raw_diag = BTreeMap::new();
    for k in &d.kids {
        if k.kids.is_empty() {
            raw_diag.insert(k.name.clone(), k.text.clone());
        }
    }
    let mut raw_series = Vec::new();
    let mut all = Vec::new();
    for (tag, is_sub) in [("Graph", false), ("SubGraph", true)] {
        for g in kids_of(d, tag) {
            for s in kids_of(g, "Source") {
                let (_, pairs) = parse_series(&s.text);
                let mut f = BTreeMap::new();
                for (k, v) in &pairs {
                    f.insert(k.clone(), v.clone());
                }
                let (kind, code) = pairs
                    .first()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .unwrap_or_default();
                raw_series.push(SpiderRawSeries {
                    text: s.text.clone(),
                    sub: is_sub,
                });
                all.push(ParsedSeriesEntry {
                    f,
                    sub: is_sub,
                    kind,
                    code,
                    raw_text: s.text.clone(),
                });
            }
        }
    }

    for field in ["Style", "Style1"] {
        let t = txt(d, field);
        if t.is_empty() {
            continue;
        }
        match t.parse::<u64>() {
            Ok(n) => {
                for b in bits_of(n) {
                    if !(field == "Style" && (b == CUMULATIVE || EVERY_PANE.contains(&b))) {
                        unknown.push(SpiderUnknownBit {
                            pane: id.clone(),
                            field: field.to_string(),
                            bit: serde_json::Value::from(b),
                        });
                    }
                }
            }
            Err(_) => unknown.push(SpiderUnknownBit {
                pane: id.clone(),
                field: field.to_string(),
                bit: serde_json::Value::from(t),
            }),
        }
    }

    let shape = txt(d, "f_DiagramShape");
    if !shape.is_empty()
        && !shape.eq_ignore_ascii_case("histogram")
        && !shape.eq_ignore_ascii_case("line")
    {
        unknown.push(SpiderUnknownBit {
            pane: id.clone(),
            field: "f_DiagramShape".to_string(),
            bit: serde_json::Value::from(shape),
        });
    }

    let src_of = |s: &ParsedSeriesEntry| -> Option<&'static str> {
        if s.kind == "Field" {
            field_source(&s.code)
        } else {
            source_of_kind(&s.kind)
        }
    };

    let mut mapped: Vec<&ParsedSeriesEntry> = Vec::new();
    for s in &all {
        if src_of(s).is_some() {
            mapped.push(s);
        } else {
            let bit_s = if s.kind == "Field" {
                format!("Field:{}", s.code)
            } else if !s.kind.is_empty() {
                s.kind.clone()
            } else {
                s.raw_text.clone()
            };
            unknown.push(SpiderUnknownBit {
                pane: id.clone(),
                field: "series".to_string(),
                bit: serde_json::Value::from(bit_s),
            });
        }
    }
    if mapped.is_empty() {
        return None;
    }

    let first_source = src_of(mapped[0])?.to_string();
    let measure_field = mapped.iter().find_map(|s| {
        let cand = if s.kind == "Field" {
            Some(s.code.as_str())
        } else {
            s.f.get("Field").map(String::as_str)
        };
        cand.and_then(measure_of)
    });

    let mut spends: Vec<&'static str> = Vec::new();
    for s in &mapped {
        if let Some(st) = s.f.get("SpendType") {
            let mapped_sp = match st.trim().to_ascii_uppercase().as_str() {
                "I" => Some("income"),
                "E" => Some("expense"),
                _ => None,
            };
            if let Some(sp) = mapped_sp
                && !spends.contains(&sp) {
                    spends.push(sp);
                }
        }
    }

    let measure = if let Some(m) = measure_field {
        Some(m.to_string())
    } else if !spends.is_empty() {
        Some(
            if spends.len() > 1 {
                "inout"
            } else if spends[0] == "income" {
                "in"
            } else {
                "out"
            }
            .to_string(),
        )
    } else {
        None
    };

    let centres: Vec<&&ParsedSeriesEntry> = mapped
        .iter()
        .filter(|s| s.kind == "CenterCost" || s.kind == "CenterRes")
        .collect();
    let objs: Vec<&&ParsedSeriesEntry> = mapped
        .iter()
        .filter(|s| s.kind != "Field" && s.kind != "CenterCost" && s.kind != "CenterRes")
        .collect();
    let mut ids: Vec<String> = Vec::new();
    for s in &mapped {
        if s.kind != "Field" && !ids.contains(&s.code) {
            ids.push(s.code.clone());
        }
    }
    let obj_codes: HashSet<&str> = objs.iter().map(|s| s.code.as_str()).collect();
    let split = if !centres.is_empty() && (!objs.is_empty() || mapped.iter().any(|s| s.sub)) {
        Some("component".to_string())
    } else if !centres.is_empty() && centres.iter().all(|s| s.kind == "CenterCost") {
        Some("costCentre".to_string())
    } else if obj_codes.len() > 1 {
        Some("member".to_string())
    } else {
        None
    };

    let mot_txt = txt(d, "MainObjType");
    let mot_code = mot_txt.parse::<i64>().ok();
    let owner_code = txt(d, "MainObjCode");
    let mut owner_type = mot_code.and_then(owner_of);
    if owner_type == Some("phase") {
        owner_type = if txt(d, "MainObjIsMain") == "1" {
            Some("project")
        } else {
            let sc = txt(d, "MainObjStructCode");
            if sc.is_empty() || sc == "struct_main" {
                Some("phase")
            } else {
                Some("wbs")
            }
        };
    }
    let owner = if let Some(ot) = owner_type {
        Some(SpiderPaneOwner {
            owner_type: ot.to_string(),
            id: if owner_code.is_empty() {
                None
            } else {
                Some(owner_code.to_string())
            },
        })
    } else {
        if !mot_txt.is_empty() {
            let bit = match mot_code {
                Some(n) => serde_json::Value::from(n),
                None => serde_json::Value::from(mot_txt),
            };
            unknown.push(SpiderUnknownBit {
                pane: id.clone(),
                field: "MainObjType".to_string(),
                bit,
            });
        }
        None
    };

    let style_cum = txt(d, "Style")
        .parse::<u64>()
        .map(|n| bits_of(n).contains(&CUMULATIVE))
        .unwrap_or(false);
    let cumulative =
        style_cum || mapped.iter().any(|s| s.f.get("Inc").map(|v| is_yes(v)).unwrap_or(false));
    let base = mapped
        .iter()
        .any(|s| s.f.get("BaseType").map(|v| is_yes(v)).unwrap_or(false));
    let alap = mapped
        .iter()
        .any(|s| s.f.get("Alap").map(|v| is_yes(v)).unwrap_or(false));
    let with_plan = mapped
        .iter()
        .find_map(|s| s.f.get("WithPlan").map(|v| is_yes(v)));
    let with_fact = mapped
        .iter()
        .find_map(|s| s.f.get("WithFact").map(|v| is_yes(v)));

    let form = if !spends.is_empty() {
        "flow"
    } else if alap
        && mapped
            .iter()
            .any(|s| !s.f.get("Alap").map(|v| is_yes(v)).unwrap_or(false))
    {
        "banana"
    } else if split.as_deref() == Some("component") {
        "stacked"
    } else if base || shape.eq_ignore_ascii_case("line") {
        "line"
    } else {
        "histogram"
    }
    .to_string();

    let height = txt(d, "Height")
        .parse::<f64>()
        .ok()
        .filter(|h| h.is_finite() && *h > 0.0);
    let mut colors = BTreeMap::new();
    for s in &mapped {
        if let Some(c_raw) = s.f.get("Color")
            && let Some(c) = colorref_hex(c_raw) {
                let n = s
                    .f
                    .get("Name")
                    .map(String::as_str)
                    .filter(|x| !x.is_empty())
                    .unwrap_or(&s.code)
                    .trim();
                if !n.is_empty() && !colors.contains_key(n) {
                    colors.insert(n.to_string(), c);
                }
            }
    }

    let obj_name = txt(d, "ObjName");
    let title = if !obj_name.is_empty() {
        obj_name.to_string()
    } else {
        mapped[0]
            .f
            .get("Name")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| id.clone())
    };

    Some(SpiderPaneDescription {
        v: 1,
        id,
        title,
        form,
        query: SpiderPaneQuery {
            source: first_source,
            period: "day".to_string(),
            measure,
            split,
            owner,
            ids: if ids.is_empty() { None } else { Some(ids) },
            cumulative: Some(cumulative),
            baseline: if base {
                Some("baseline".to_string())
            } else {
                None
            },
            alap: if alap { Some(true) } else { None },
            with_plan,
            with_fact,
            spend: if spends.len() == 1 {
                Some(spends[0].to_string())
            } else {
                None
            },
            raw: SpiderPaneRaw {
                diag: raw_diag,
                series: raw_series,
            },
        },
        options: SpiderPaneOptions {
            height,
            colors: if colors.is_empty() {
                None
            } else {
                Some(colors)
            },
            follow_filters: Some(true),
        },
    })
}

pub fn import_spider_modes(layouts_rows: &[SpiderLayoutRow]) -> ImportedSpiderModes {
    let mut modes = Vec::new();
    let mut report = Vec::new();
    let mut used = HashSet::new();

    for row in layouts_rows {
        let name = row
            .name
            .as_deref()
            .or(row.code.as_deref())
            .unwrap_or("")
            .trim()
            .to_string();
        let code = mode_code(&name, &mut used);
        let source = row.source.as_deref().unwrap_or("");
        let parsed = parse_simple_xml(source);
        let mut gantts = Vec::new();
        find_all(&parsed, "GantAct", &mut gantts);
        let Some(gantt) = gantts.first().copied() else {
            report.push(SpiderModeReport {
                code,
                becomes: "Gantt layout".to_string(),
                panes: 0,
                result: if source.is_empty() {
                    "skipped: the Mode has no Source"
                } else {
                    "skipped: no Gantt layout (GantAct) in the Mode Source"
                }
                .to_string(),
            });
            continue;
        };
        let mut unknown_bits = Vec::new();
        let mut panes = Vec::new();
        if let Some(diags) = kid(gantt, "Diags") {
            for (i, d) in kids_of(diags, "Diag").into_iter().enumerate() {
                if let Some(p) = pane_of(d, format!("{code}-{}", i + 1), &mut unknown_bits) {
                    panes.push(p);
                }
            }
        }
        let pane_count = panes.len();
        let has_unknown = !unknown_bits.is_empty();
        modes.push(SpiderMode {
            code: code.clone(),
            name,
            gantt: gantt_of(gantt),
            panes,
            unknown_bits,
        });
        report.push(SpiderModeReport {
            code,
            becomes: if pane_count > 0 {
                "Gantt + panes"
            } else {
                "Gantt layout"
            }
            .to_string(),
            panes: pane_count,
            result: if has_unknown {
                "imported, bits kept"
            } else {
                "imported"
            }
            .to_string(),
        });
    }

    ImportedSpiderModes { modes, report }
}

pub fn decode_scnf(b: &[u8]) -> String {
    let le = (b.len() >= 2 && b[0] == 0xFF && b[1] == 0xFE)
        || (b.len() > 3 && b[0] != 0 && b[1] == 0 && b[3] == 0);
    let be = (b.len() >= 2 && b[0] == 0xFE && b[1] == 0xFF)
        || (b.len() > 3 && b[0] == 0 && b[1] != 0 && b[2] == 0);

    let decoded = if le {
        let units: Vec<u16> = b
            .as_chunks::<2>().0.iter()
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&units)
    } else if be {
        let units: Vec<u16> = b
            .as_chunks::<2>().0.iter()
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(b).into_owned()
    };
    decoded.strip_prefix('\u{FEFF}').unwrap_or(&decoded).to_string()
}

fn base_name(file_name: Option<&str>) -> String {
    let s = file_name.unwrap_or("");
    let tail = s.rsplit(['/', '\\']).next().unwrap_or(s);
    let lower = tail.to_ascii_lowercase();
    let trimmed = if lower.ends_with(".scnf") {
        &tail[..tail.len() - 5]
    } else if lower.ends_with(".stc") {
        &tail[..tail.len() - 4]
    } else {
        tail
    };
    trimmed.trim().to_string()
}

pub fn read_scnf(text: &str, file_name: Option<&str>) -> ScnfReadResult {
    if text.len() > MAX_SCNF_BYTES {
        return ScnfReadResult::Err {
            ok: false,
            error: "too large".to_string(),
        };
    }
    if !text.contains("<GantAct>") {
        return ScnfReadResult::Err {
            ok: false,
            error: "no Gantt layout (GantAct)".to_string(),
        };
    }
    let conf_name = text
        .find("<ConfName>")
        .and_then(|start| {
            let body_start = start + "<ConfName>".len();
            let end = text[body_start..].find("</ConfName>")?;
            let val = unesc_xml(&text[body_start..body_start + end])
                .trim()
                .to_string();
            if val.is_empty() { None } else { Some(val) }
        });
    let name = conf_name
        .or_else(|| {
            let b = base_name(file_name);
            if b.is_empty() { None } else { Some(b) }
        })
        .unwrap_or_else(|| "Layout".to_string());

    let imported = import_spider_modes(&[SpiderLayoutRow {
        code: Some(name.clone()),
        name: Some(name.clone()),
        source: Some(text.to_string()),
    }]);
    let Some(mode) = imported.modes.into_iter().next() else {
        let err = imported
            .report
            .first()
            .map(|r| r.result.clone())
            .unwrap_or_else(|| "no Gantt layout".to_string());
        return ScnfReadResult::Err {
            ok: false,
            error: err,
        };
    };
    ScnfReadResult::Ok {
        ok: true,
        name,
        mode: Box::new(ScnfMode {
            mode,
            source: text.to_string(),
        }),
        report: imported.report,
    }
}

pub fn write_scnf(input: &WriteScnfInput) -> String {
    let raw_name = input.name.as_deref().unwrap_or("Layout").trim();
    let nm = esc_xml(if raw_name.is_empty() {
        "Layout"
    } else {
        raw_name
    });
    if let Some(source) = &input.source
        && source.contains("<GantAct>") {
            if let Some(start) = source.find("<ConfName>")
                && let Some(end_rel) = source[start..].find("</ConfName>") {
                    let end = start + end_rel + "</ConfName>".len();
                    let mut out = String::with_capacity(source.len() + nm.len());
                    out.push_str(&source[..start]);
                    out.push_str("<ConfName>");
                    out.push_str(&nm);
                    out.push_str("</ConfName>");
                    out.push_str(&source[end..]);
                    return out;
                }
            return format!("<ConfName>{nm}</ConfName>{source}");
        }

    let mut cols_parts = Vec::new();
    let mut filter_tag = String::new();
    let mut sort_tag = String::new();
    let mut unit_s = String::new();
    let mut begin_s = String::new();
    let mut end_s = String::new();

    if let Some(g) = &input.gantt {
        for c in &g.columns {
            let w = if c.width == 0 { 100 } else { c.width };
            cols_parts.push(format!("{} {} {}", c.field, w, c.flag));
        }
        if let Some(f) = g.filters.first().filter(|s| !s.is_empty()) {
            filter_tag = format!("<Filter>{}</Filter>", esc_xml(f));
        }
        if let Some(s) = g.sort.as_deref().filter(|s| !s.is_empty()) {
            sort_tag = format!("<Sort>{}</Sort>", esc_xml(s));
        }
        if let Some(u) = g.scale.unit {
            unit_s = u.to_string();
        }
        if let Some(b) = g.scale.begin {
            begin_s = b.to_string();
        }
        if let Some(e) = g.scale.end {
            end_s = e.to_string();
        }
    }
    let cols = cols_parts.join(" ");
    let cols_space = if cols.is_empty() { "" } else { " " };
    format!(
        "<Version>2</Version><ConfName>{nm}</ConfName><Project><GantAct><Columns2>{}{cols_space}</Columns2>{filter_tag}{sort_tag}<ScaleUnit>{unit_s}</ScaleUnit><ScaleBegin>{begin_s}</ScaleBegin><ScaleEnd>{end_s}</ScaleEnd><Diags><DiagsNum>0</DiagsNum></Diags></GantAct></Project>",
        esc_xml(&cols)
    )
}
