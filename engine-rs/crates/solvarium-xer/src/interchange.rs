//! Lossless P6 XML (`APIBusinessObjects`), Microsoft Project XML (`.xml` / `.mspdi`),
//! and `.mpp` metadata interchange module inside `solvarium-xer`.
//!
//! Provides a zero-dependency XML DOM parser matching `app/src/io/p6xml.js` `parseXML()`,
//! structured validation & repair diagnostics, unknown-element round-trip preservation for
//! both P6 XML and MSPDI XML, and `.mpp` OLE/XML header probing.

use std::collections::{BTreeMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};

use crate::Diagnostic;

/// Errors produced when parsing malformed XML interchange documents.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InterchangeError {
    EmptyDocument,
    UnknownXmlFormat,
}

impl fmt::Display for InterchangeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyDocument => write!(f, "XML document is empty"),
            Self::UnknownXmlFormat => {
                write!(
                    f,
                    "XML document is neither P6 APIBusinessObjects nor MSPDI Project"
                )
            }
        }
    }
}

impl std::error::Error for InterchangeError {}

/// XML DOM node matching `app/src/io/p6xml.js` `parseXML()` (`{ name, attrs, kids, text }`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XmlNode {
    pub name: String,
    pub attrs: BTreeMap<String, String>,
    pub kids: Vec<XmlNode>,
    pub text: String,
}

impl XmlNode {
    fn new(name: String, attrs: BTreeMap<String, String>) -> Self {
        Self {
            name,
            attrs,
            kids: Vec::new(),
            text: String::new(),
        }
    }

    /// Direct child by local name.
    pub fn kid(&self, name: &str) -> Option<&XmlNode> {
        self.kids.iter().find(|k| k.name == name)
    }

    /// Trimmed text of direct child `name`, or empty string.
    pub fn txt(&self, name: &str) -> &str {
        self.kid(name).map_or("", |k| k.text.trim())
    }

    /// Recursive search matching `p6xml.js` `findAll` (stops descending into matched nodes).
    pub fn find_all<'a>(&'a self, name: &str, out: &mut Vec<&'a XmlNode>) {
        for k in &self.kids {
            if k.name == name {
                out.push(k);
            } else {
                k.find_all(name, out);
            }
        }
    }
}

fn unescape_xml(s: &str) -> String {
    if !s.contains('&') {
        return s.to_owned();
    }
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&'
            && let Some(rel) = s[i + 1..].find(';')
        {
            let ent = &s[i + 1..i + 1 + rel];
            let decoded = match ent {
                "amp" => Some("&".to_owned()),
                "lt" => Some("<".to_owned()),
                "gt" => Some(">".to_owned()),
                "quot" => Some("\"".to_owned()),
                "apos" => Some("'".to_owned()),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    u32::from_str_radix(&ent[2..], 16)
                        .ok()
                        .and_then(char::from_u32)
                        .map(|c| c.to_string())
                }
                _ if ent.starts_with('#') => ent[1..]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string()),
                _ => None,
            };
            if let Some(rep) = decoded {
                out.push_str(&rep);
                i += rel + 2;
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

fn strip_ns(name: &str) -> String {
    match name.rsplit_once(':') {
        Some((_, local)) => local.to_owned(),
        None => name.to_owned(),
    }
}

fn parse_attrs(raw: &str) -> BTreeMap<String, String> {
    let mut attrs = BTreeMap::new();
    let bytes = raw.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let name_start = i;
        while i < bytes.len()
            && !bytes[i].is_ascii_whitespace()
            && bytes[i] != b'='
            && bytes[i] != b'/'
            && bytes[i] != b'>'
        {
            i += 1;
        }
        let attr_name = &raw[name_start..i];
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() || bytes[i] != b'=' {
            if i == name_start {
                i += 1;
            }
            continue;
        }
        i += 1;
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() || (bytes[i] != b'"' && bytes[i] != b'\'') {
            continue;
        }
        let quote = bytes[i];
        i += 1;
        let val_start = i;
        while i < bytes.len() && bytes[i] != quote {
            i += 1;
        }
        let val = &raw[val_start..i];
        if i < bytes.len() {
            i += 1;
        }
        if !attr_name.is_empty() {
            attrs.insert(strip_ns(attr_name), unescape_xml(val));
        }
    }
    attrs
}

/// Dependency-free XML DOM parser matching `app/src/io/p6xml.js` `parseXML()`.
pub fn parse_xml(text: &str) -> XmlNode {
    let s = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let mut stack: Vec<XmlNode> = vec![XmlNode::new("#root".to_owned(), BTreeMap::new())];
    let bytes = s.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            let rest = &s[i..];
            if let Some(after) = rest.strip_prefix("<![CDATA[") {
                if let Some(end) = after.find("]]>") {
                    if let Some(top) = stack.last_mut() {
                        top.text.push_str(&after[..end]);
                    }
                    i += 9 + end + 3;
                    continue;
                }
            } else if let Some(after) = rest.strip_prefix("<!--") {
                if let Some(end) = after.find("-->") {
                    i += 4 + end + 3;
                    continue;
                }
            } else if let Some(after) = rest.strip_prefix("<?") {
                if let Some(end) = after.find("?>") {
                    i += 2 + end + 2;
                    continue;
                }
            } else if let Some(after) = rest.strip_prefix("<!DOCTYPE") {
                if let Some(end) = after.find('>') {
                    i += 9 + end + 1;
                    continue;
                }
            } else if let Some(after) = rest.strip_prefix("</") {
                if let Some(end) = after.find('>') {
                    if stack.len() > 1
                        && let Some(done) = stack.pop()
                        && let Some(parent) = stack.last_mut()
                    {
                        parent.kids.push(done);
                    }
                    i += 2 + end + 1;
                    continue;
                }
            } else if let Some(end) = find_tag_end(rest) {
                let inner = &rest[1..end];
                let self_closing = inner.ends_with('/');
                let body = if self_closing {
                    inner[..inner.len() - 1].trim_end()
                } else {
                    inner.trim_end()
                };
                let (raw_name, raw_attrs) = match body.find(char::is_whitespace) {
                    Some(sp) => (&body[..sp], &body[sp..]),
                    None => (body, ""),
                };
                if !raw_name.is_empty() {
                    let node = XmlNode::new(strip_ns(raw_name), parse_attrs(raw_attrs));
                    if self_closing {
                        if let Some(top) = stack.last_mut() {
                            top.kids.push(node);
                        }
                    } else {
                        stack.push(node);
                    }
                }
                i += end + 1;
                continue;
            }
            // Malformed '<': treat as literal character
            if let Some(top) = stack.last_mut() {
                top.text.push('<');
            }
            i += 1;
        } else {
            let next_lt = s[i..].find('<').map_or(bytes.len(), |rel| i + rel);
            if let Some(top) = stack.last_mut() {
                top.text.push_str(&unescape_xml(&s[i..next_lt]));
            }
            i = next_lt;
        }
    }

    while stack.len() > 1 {
        if let Some(done) = stack.pop()
            && let Some(parent) = stack.last_mut()
        {
            parent.kids.push(done);
        }
    }
    stack
        .pop()
        .unwrap_or_else(|| XmlNode::new("#root".to_owned(), BTreeMap::new()))
}

fn find_tag_end(rest: &str) -> Option<usize> {
    let bytes = rest.as_bytes();
    let mut quote: Option<u8> = None;
    for (idx, &b) in bytes.iter().enumerate().skip(1) {
        match quote {
            Some(q) if b == q => quote = None,
            Some(_) => {}
            None if b == b'"' || b == b'\'' => quote = Some(b),
            None if b == b'>' => return Some(idx),
            None => {}
        }
    }
    None
}

fn escape_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Serialize an `XmlNode` subtree back to XML verbatim.
pub fn write_xml_node(node: &XmlNode) -> String {
    let mut out = String::new();
    out.push('<');
    out.push_str(&node.name);
    for (k, v) in &node.attrs {
        out.push(' ');
        out.push_str(k);
        out.push_str("=\"");
        out.push_str(&escape_xml(v));
        out.push('"');
    }
    if node.kids.is_empty() && node.text.is_empty() {
        out.push_str("/>");
        return out;
    }
    out.push('>');
    if !node.text.is_empty() {
        out.push_str(&escape_xml(&node.text));
    }
    for k in &node.kids {
        out.push_str(&write_xml_node(k));
    }
    out.push_str("</");
    out.push_str(&node.name);
    out.push('>');
    out
}

/// Structured validation result for P6 XML or Microsoft Project XML (MSPDI).
#[derive(Debug, Clone, Serialize)]
pub struct XmlValidation {
    pub format: String,
    #[serde(rename = "projectCount")]
    pub project_count: usize,
    #[serde(rename = "taskCount")]
    pub task_count: usize,
    #[serde(rename = "preservedElements")]
    pub preserved_elements: Vec<String>,
    pub diagnostics: Vec<Diagnostic>,
}

const P6_KNOWN_TOP: &[&str] = &[
    "Calendar",
    "Resource",
    "Project",
    "Relationship",
    "ActivityCodeType",
    "ActivityCode",
    "ActivityCodeAssignment",
    "UDFType",
    "UDFValue",
];

const MSP_KNOWN_TOP: &[&str] = &[
    "Name",
    "Title",
    "ScheduleFromStart",
    "StartDate",
    "FinishDate",
    "StatusDate",
    "CurrentDate",
    "CalendarUID",
    "MinutesPerDay",
    "MinutesPerWeek",
    "DaysPerMonth",
    "DefaultStartTime",
    "DefaultFinishTime",
    "CurrencySymbol",
    "ExtendedAttributes",
    "OutlineCodes",
    "Calendars",
    "Tasks",
    "Resources",
    "Assignments",
];

/// Validate a P6 XML (`APIBusinessObjects`) or MSPDI (`Project`) document and report
/// structured diagnostics + preserved unknown element names.
pub fn validate_xml(text: &str) -> Result<XmlValidation, InterchangeError> {
    let trimmed = text.strip_prefix('\u{FEFF}').unwrap_or(text).trim();
    if trimmed.is_empty() {
        return Err(InterchangeError::EmptyDocument);
    }
    let root = parse_xml(trimmed);
    let mut apis = Vec::new();
    root.find_all("APIBusinessObjects", &mut apis);
    if let Some(api) = apis.first().copied() {
        return Ok(validate_p6_xml_node(api));
    }
    let mut projs = Vec::new();
    root.find_all("Project", &mut projs);
    if let Some(proj) = projs.first().copied() {
        return Ok(validate_msp_xml_node(proj));
    }
    Err(InterchangeError::UnknownXmlFormat)
}

const P6_KNOWN_ACT_TYPES: &[&str] = &[
    "Task Dependent",
    "Resource Dependent",
    "Level of Effort",
    "Start Milestone",
    "Finish Milestone",
    "WBS Summary",
];

const P6_KNOWN_CONSTRAINTS: &[&str] = &[
    "Start On",
    "Start On or After",
    "Start On or Before",
    "Finish On",
    "Finish On or After",
    "Finish On or Before",
    "As Late As Possible",
    "Mandatory Start",
    "Mandatory Finish",
];

const P6_KNOWN_REL_TYPES: &[&str] = &[
    "Finish to Start",
    "Start to Start",
    "Finish to Finish",
    "Start to Finish",
];

fn validate_p6_xml_node(api: &XmlNode) -> XmlValidation {
    let mut diags = Vec::new();
    let mut preserved = Vec::new();
    let mut seen_preserved = HashSet::new();

    for k in &api.kids {
        if !P6_KNOWN_TOP.contains(&k.name.as_str()) && seen_preserved.insert(k.name.clone()) {
            preserved.push(k.name.clone());
        }
    }
    let mut cals = Vec::new();
    api.find_all("Calendar", &mut cals);
    let cal_ids: HashSet<&str> = cals
        .iter()
        .map(|c| c.txt("ObjectId"))
        .filter(|id| !id.is_empty())
        .collect();

    let mut projects = Vec::new();
    api.find_all("Project", &mut projects);
    let mut task_ids = HashSet::new();
    let mut total_tasks = 0usize;
    let mut missing_cal_refs: HashSet<String> = HashSet::new();
    let mut unsupported_types: HashSet<String> = HashSet::new();
    let mut unsupported_cstrs: HashSet<String> = HashSet::new();
    let mut unsupported_rels: HashSet<String> = HashSet::new();

    if projects.len() > 1 {
        diags.push(Diagnostic {
            severity: "info".into(),
            code: "P6XML_MULTI_PROJECT".into(),
            table: Some("Project".into()),
            row_index: None,
            message: format!(
                "P6 XML file holds {} projects; Solvarium imports the selected project and keeps others as external-link stubs.",
                projects.len()
            ),
            repairable: false,
            suggestion: Some(
                "Re-import and pick a different project in the Import Preview dropdown if you want another project from this file."
                    .into(),
            ),
        });
    }

    for p in &projects {
        let mut acts = Vec::new();
        p.find_all("Activity", &mut acts);
        total_tasks += acts.len();
        for (idx, a) in acts.iter().enumerate() {
            let oid = a.txt("ObjectId");
            if !oid.is_empty() && !task_ids.insert(oid.to_owned()) {
                diags.push(Diagnostic {
                    severity: "warning".into(),
                    code: "P6XML_DUPLICATE_ACTIVITY".into(),
                    table: Some("Activity".into()),
                    row_index: Some(idx),
                    message: format!("Duplicate Activity ObjectId \"{oid}\"."),
                    repairable: false,
                    suggestion: Some(
                        "Duplicate IDs were suffixed (~2, ~3); rename them in the Activity Table if you need exact source IDs."
                            .into(),
                    ),
                });
            }
            let cid = a.txt("CalendarObjectId");
            if !cid.is_empty() && !cal_ids.is_empty() && !cal_ids.contains(cid) {
                missing_cal_refs.insert(cid.to_owned());
            }
            let atype = a.txt("Type");
            if !atype.is_empty() && !P6_KNOWN_ACT_TYPES.contains(&atype) {
                unsupported_types.insert(atype.to_owned());
            }
            for tag in &["PrimaryConstraintType", "SecondaryConstraintType"] {
                let cs = a.txt(tag);
                if !cs.is_empty() && cs != "<None>" && !P6_KNOWN_CONSTRAINTS.contains(&cs) {
                    unsupported_cstrs.insert(cs.to_owned());
                }
            }
        }
        let mut rels = Vec::new();
        p.find_all("Relationship", &mut rels);
        for (idx, r) in rels.iter().enumerate() {
            let pred = r.txt("PredecessorActivityObjectId");
            let succ = r.txt("SuccessorActivityObjectId");
            if (!pred.is_empty() && !task_ids.contains(pred))
                || (!succ.is_empty() && !task_ids.contains(succ))
            {
                diags.push(Diagnostic {
                    severity: "warning".into(),
                    code: "P6XML_ORPHAN_RELATIONSHIP".into(),
                    table: Some("Relationship".into()),
                    row_index: Some(idx),
                    message: format!(
                        "Relationship references missing activity (pred={pred}, succ={succ})."
                    ),
                    repairable: true,
                    suggestion: Some(
                        "Skipped invalid or summary-level links; run Logic Check (F21) to review open ends."
                            .into(),
                    ),
                });
            }
            let rtype = r.txt("Type");
            if !rtype.is_empty() && !P6_KNOWN_REL_TYPES.contains(&rtype) {
                unsupported_rels.insert(rtype.to_owned());
            }
        }
    }

    if total_tasks == 0 {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_NO_ACTIVITIES".into(),
            table: Some("Activity".into()),
            row_index: None,
            message: "P6 XML file contains no <Activity> elements.".into(),
            repairable: false,
            suggestion: Some(
                "Confirm the exported project contains at least one activity and re-export from Primavera P6."
                    .into(),
            ),
        });
    }
    if cal_ids.is_empty() && total_tasks > 0 {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_MISSING_CALENDARS".into(),
            table: Some("Calendar".into()),
            row_index: None,
            message: "P6 XML file has no <Calendar> definitions; defaulting to 5-day 8h/day calendar.".into(),
            repairable: true,
            suggestion: Some(
                "Open Calendars (F05) or Activity Inspector to assign the intended working calendar."
                    .into(),
            ),
        });
    } else if !missing_cal_refs.is_empty() {
        let mut sorted: Vec<String> = missing_cal_refs.into_iter().collect();
        sorted.sort();
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_MISSING_CALENDAR_REF".into(),
            table: Some("Calendar".into()),
            row_index: None,
            message: format!(
                "{} missing calendar reference(s) ({}) not found in <Calendar>; defaulted to 5x8.",
                sorted.len(),
                sorted.join(", ")
            ),
            repairable: true,
            suggestion: Some(
                "Open Calendars (F05) or Activity Inspector to assign the intended working calendar."
                    .into(),
            ),
        });
    }
    for t in unsupported_types {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_UNSUPPORTED_ACTIVITY_TYPE".into(),
            table: Some("Activity".into()),
            row_index: None,
            message: format!(
                "Unsupported P6 XML activity type \"{t}\" imported as Task Dependent."
            ),
            repairable: true,
            suggestion: Some(
                "Review activity type in Activity Inspector -> General and adjust if needed."
                    .into(),
            ),
        });
    }
    for cs in unsupported_cstrs {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_UNSUPPORTED_CONSTRAINT".into(),
            table: Some("Activity".into()),
            row_index: None,
            message: format!("Unsupported P6 XML constraint type \"{cs}\" skipped."),
            repairable: true,
            suggestion: Some(
                "Review activity constraints in Activity Inspector -> Dates & Constraints.".into(),
            ),
        });
    }
    for rt in unsupported_rels {
        diags.push(Diagnostic {
            severity: "warning".into(),
            code: "P6XML_UNSUPPORTED_RELATIONSHIP_TYPE".into(),
            table: Some("Relationship".into()),
            row_index: None,
            message: format!(
                "Unsupported P6 XML relationship type \"{rt}\" imported as Finish-to-Start."
            ),
            repairable: true,
            suggestion: Some(
                "Review relationship type in Activity Inspector -> Predecessors.".into(),
            ),
        });
    }

    let mut emitted_preserved = HashSet::new();
    for extra in &[
        "ActivityNote",
        "Baseline",
        "BaselineProject",
        "ActivityStep",
        "ProjectIssue",
        "Risk",
        "ResourceCurve",
        "FinancialPeriod",
    ] {
        let mut hits = Vec::new();
        api.find_all(extra, &mut hits);
        if !hits.is_empty() {
            emitted_preserved.insert((*extra).to_owned());
            if seen_preserved.insert((*extra).to_owned()) {
                preserved.push((*extra).to_owned());
            }
            diags.push(Diagnostic {
                severity: "info".into(),
                code: "P6XML_PRESERVED_ELEMENT".into(),
                table: Some((*extra).to_owned()),
                row_index: None,
                message: format!(
                    "{} <{extra}> element(s) preserved on round-trip.",
                    hits.len()
                ),
                repairable: false,
                suggestion: Some(
                    "No action needed: extra P6 XML elements are preserved verbatim on export."
                        .into(),
                ),
            });
        }
    }
    for unk in &preserved {
        if !emitted_preserved.contains(unk) {
            diags.push(Diagnostic {
                severity: "info".into(),
                code: "P6XML_UNKNOWN_TOP_ELEMENT".into(),
                table: Some(unk.clone()),
                row_index: None,
                message: format!(
                    "Unknown P6 XML element <{unk}> preserved verbatim on round-trip."
                ),
                repairable: false,
                suggestion: Some(
                    "No action needed: extra P6 XML elements are preserved verbatim on export."
                        .into(),
                ),
            });
        }
    }

    XmlValidation {
        format: "p6xml".into(),
        project_count: projects.len(),
        task_count: total_tasks,
        preserved_elements: preserved,
        diagnostics: diags,
    }
}

fn validate_msp_xml_node(proj: &XmlNode) -> XmlValidation {
    let mut diags = Vec::new();
    let mut preserved = Vec::new();
    let mut seen_preserved = HashSet::new();

    for k in &proj.kids {
        if !MSP_KNOWN_TOP.contains(&k.name.as_str()) && seen_preserved.insert(k.name.clone()) {
            preserved.push(k.name.clone());
            diags.push(Diagnostic {
                severity: "info".into(),
                code: "MSPXML_PRESERVED_ELEMENT".into(),
                table: Some(k.name.clone()),
                row_index: None,
                message: format!(
                    "Unknown MSPDI element <{}> preserved on round-trip.",
                    k.name
                ),
                repairable: false,
                suggestion: None,
            });
        }
    }

    let mut tasks = Vec::new();
    if let Some(tblock) = proj.kid("Tasks") {
        tblock.find_all("Task", &mut tasks);
    }
    let mut uids = HashSet::new();
    for (idx, t) in tasks.iter().enumerate() {
        let uid = t.txt("UID");
        if !uid.is_empty() && !uids.insert(uid.to_owned()) {
            diags.push(Diagnostic {
                severity: "warning".into(),
                code: "MSPXML_DUPLICATE_UID".into(),
                table: Some("Task".into()),
                row_index: Some(idx),
                message: format!("Duplicate Task UID \"{uid}\"."),
                repairable: false,
                suggestion: None,
            });
        }
    }
    for (idx, t) in tasks.iter().enumerate() {
        let mut preds = Vec::new();
        t.find_all("PredecessorLink", &mut preds);
        for p in preds {
            let puid = p.txt("PredecessorUID");
            if !puid.is_empty() && !uids.contains(puid) {
                diags.push(Diagnostic {
                    severity: "warning".into(),
                    code: "MSPXML_ORPHAN_PREDECESSOR".into(),
                    table: Some("PredecessorLink".into()),
                    row_index: Some(idx),
                    message: format!(
                        "Task UID {} references missing PredecessorUID {puid}.",
                        t.txt("UID")
                    ),
                    repairable: true,
                    suggestion: None,
                });
            }
        }
    }

    XmlValidation {
        format: "mspxml".into(),
        project_count: 1,
        task_count: tasks.len(),
        preserved_elements: preserved,
        diagnostics: diags,
    }
}

/// Lossless XML round-trip preserver for both P6 XML (`APIBusinessObjects`) and MSPDI XML
/// (`Project`): injects any unknown top-level elements from `base_xml` that are absent in
/// `exported_xml` right before the closing root tag.
pub fn preserve_xml_roundtrip(
    base_xml: &str,
    exported_xml: &str,
) -> Result<String, InterchangeError> {
    let base_root = parse_xml(base_xml);
    let exp_root = parse_xml(exported_xml);

    let (container_name, known): (&str, &[&str]) = if base_root.kid("APIBusinessObjects").is_some()
        && exp_root.kid("APIBusinessObjects").is_some()
    {
        ("APIBusinessObjects", P6_KNOWN_TOP)
    } else if base_root.kid("Project").is_some() && exp_root.kid("Project").is_some() {
        ("Project", MSP_KNOWN_TOP)
    } else {
        return Err(InterchangeError::UnknownXmlFormat);
    };

    let Some(base_container) = base_root.kid(container_name) else {
        return Err(InterchangeError::UnknownXmlFormat);
    };
    let Some(exp_container) = exp_root.kid(container_name) else {
        return Err(InterchangeError::UnknownXmlFormat);
    };

    let exp_names: HashSet<&str> = exp_container.kids.iter().map(|k| k.name.as_str()).collect();
    let extras: Vec<String> = base_container
        .kids
        .iter()
        .filter(|k| !known.contains(&k.name.as_str()) && !exp_names.contains(k.name.as_str()))
        .map(write_xml_node)
        .collect();

    if extras.is_empty() {
        return Ok(exported_xml.to_owned());
    }

    let close_tag = format!("</{container_name}>");
    let Some(pos) = exported_xml.rfind(&close_tag) else {
        return Ok(exported_xml.to_owned());
    };
    let mut out = String::with_capacity(
        exported_xml.len() + extras.iter().map(String::len).sum::<usize>() + 16,
    );
    out.push_str(&exported_xml[..pos]);
    for frag in extras {
        out.push_str(&frag);
        out.push('\n');
    }
    out.push_str(&exported_xml[pos..]);
    Ok(out)
}

/// Metadata probe result for Microsoft Project `.mpp` binary / XML files.
#[derive(Debug, Clone, Serialize)]
pub struct MppProbe {
    pub kind: String,
    #[serde(rename = "isOle")]
    pub is_ole: bool,
    #[serde(rename = "isXml")]
    pub is_xml: bool,
    #[serde(rename = "byteLength")]
    pub byte_length: usize,
    pub diagnostics: Vec<Diagnostic>,
}

/// Inspect raw `.mpp` bytes (OLE Compound Document `D0 CF 11 E0` vs XML disguised as `.mpp`).
pub fn inspect_mpp_bytes(bytes: &[u8]) -> MppProbe {
    let is_ole = bytes.len() >= 4 && bytes[0..4] == [0xD0, 0xCF, 0x11, 0xE0];
    let head_len = bytes.len().min(4096);
    let head = String::from_utf8_lossy(&bytes[..head_len]);
    let head_trim = head.strip_prefix('\u{FEFF}').unwrap_or(&head).trim_start();
    let is_xml = head_trim.starts_with("<?xml")
        || head_trim.starts_with("<Project")
        || head_trim.contains("schemas.microsoft.com/project");

    let mut diagnostics = Vec::new();
    let kind = if is_xml {
        "mspxml"
    } else if is_ole {
        if bytes.len() < 512 {
            diagnostics.push(Diagnostic {
                severity: "error".into(),
                code: "MPP_TRUNCATED_OLE".into(),
                table: None,
                row_index: None,
                message: "OLE compound file is shorter than 512-byte header.".into(),
                repairable: false,
                suggestion: Some("The .mpp file appears truncated; export as MS Project XML (.xml) from Microsoft Project.".into()),
            });
        }
        "mpp-ole"
    } else {
        diagnostics.push(Diagnostic {
            severity: "error".into(),
            code: "MPP_UNKNOWN_FORMAT".into(),
            table: None,
            row_index: None,
            message:
                "Not a Microsoft Project .mpp file (expected OLE compound header or MSPDI XML)."
                    .into(),
            repairable: false,
            suggestion: Some(
                "Open the file in Microsoft Project and save as XML Format (*.xml).".into(),
            ),
        });
        "unknown"
    };

    MppProbe {
        kind: kind.into(),
        is_ole,
        is_xml,
        byte_length: bytes.len(),
        diagnostics,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_xml_matching_p6xml_js_rules() {
        let xml = "\u{FEFF}<?xml version=\"1.0\"?><!-- note --><p6:APIBusinessObjects version=\"19.12\"><Project><Name>A &amp; B</Name><Note><![CDATA[<raw>]]></Note><Empty/></Project></p6:APIBusinessObjects>";
        let root = parse_xml(xml);
        let api = root.kid("APIBusinessObjects").expect("api");
        assert_eq!(api.attrs.get("version").map(String::as_str), Some("19.12"));
        let proj = api.kid("Project").expect("proj");
        assert_eq!(proj.txt("Name"), "A & B");
        assert_eq!(proj.txt("Note"), "<raw>");
        assert!(proj.kid("Empty").is_some());
    }

    #[test]
    fn preserves_unknown_elements_in_p6_and_msp_xml() {
        let base_p6 = "<?xml version=\"1.0\"?>\n<APIBusinessObjects version=\"19.12\"><Project><ObjectId>1</ObjectId><Activity><ObjectId>10</ObjectId></Activity></Project><ResourceCurve><ObjectId>99</ObjectId><Name>Bell</Name></ResourceCurve></APIBusinessObjects>";
        let exp_p6 = "<?xml version=\"1.0\"?>\n<APIBusinessObjects version=\"19.12\"><Project><ObjectId>1</ObjectId><Activity><ObjectId>10</ObjectId></Activity></Project></APIBusinessObjects>";
        let merged = preserve_xml_roundtrip(base_p6, exp_p6).expect("preserve p6");
        assert!(
            merged.contains(
                "<ResourceCurve><ObjectId>99</ObjectId><Name>Bell</Name></ResourceCurve>"
            )
        );
        let val = validate_xml(&merged).expect("validate p6");
        assert_eq!(val.format, "p6xml");
        assert_eq!(val.task_count, 1);
        assert!(val.preserved_elements.contains(&"ResourceCurve".to_owned()));

        let base_msp = "<Project xmlns=\"http://schemas.microsoft.com/project\"><Name>M</Name><CustomMetadata><Owner>Enrico</Owner></CustomMetadata><Tasks><Task><UID>1</UID></Task></Tasks></Project>";
        let exp_msp = "<Project xmlns=\"http://schemas.microsoft.com/project\"><Name>M</Name><Tasks><Task><UID>1</UID></Task></Tasks></Project>";
        let merged_msp = preserve_xml_roundtrip(base_msp, exp_msp).expect("preserve msp");
        assert!(merged_msp.contains("<CustomMetadata><Owner>Enrico</Owner></CustomMetadata>"));
        let val_msp = validate_xml(&merged_msp).expect("validate msp");
        assert_eq!(val_msp.format, "mspxml");
        assert!(
            val_msp
                .preserved_elements
                .contains(&"CustomMetadata".to_owned())
        );
    }

    #[test]
    fn probes_mpp_ole_and_xml_headers() {
        let mut ole = vec![0xD0, 0xCF, 0x11, 0xE0];
        ole.resize(512, 0);
        let p = inspect_mpp_bytes(&ole);
        assert_eq!(p.kind, "mpp-ole");
        assert!(p.is_ole && !p.is_xml);
        assert!(p.diagnostics.is_empty());

        let xml =
            b"<?xml version=\"1.0\"?><Project xmlns=\"http://schemas.microsoft.com/project\"/>";
        let px = inspect_mpp_bytes(xml);
        assert_eq!(px.kind, "mspxml");
        assert!(px.is_xml && !px.is_ole);
    }

    #[test]
    fn p6xml_diagnostics_cover_calendars_unsupported_and_suggestions() {
        let xml = r#"<?xml version="1.0"?>
<APIBusinessObjects version="20.12">
  <VendorCustomNode><Key>V1</Key></VendorCustomNode>
  <Project>
    <ObjectId>1</ObjectId>
    <Id>P1</Id>
    <Activity>
      <ObjectId>10</ObjectId>
      <Id>A10</Id>
      <Name>Mobilize</Name>
      <Type>Hammock</Type>
      <PrimaryConstraintType>CustomPin</PrimaryConstraintType>
    </Activity>
    <Relationship>
      <ObjectId>50</ObjectId>
      <PredecessorActivityObjectId>10</PredecessorActivityObjectId>
      <SuccessorActivityObjectId>999</SuccessorActivityObjectId>
      <Type>CustomLink</Type>
    </Relationship>
    <Risk><ObjectId>7</ObjectId></Risk>
  </Project>
  <Project>
    <ObjectId>2</ObjectId>
    <Id>P2</Id>
  </Project>
</APIBusinessObjects>"#;
        let val = validate_xml(xml).expect("validate p6");
        let codes: Vec<&str> = val.diagnostics.iter().map(|d| d.code.as_str()).collect();
        assert!(codes.contains(&"P6XML_MULTI_PROJECT"));
        assert!(codes.contains(&"P6XML_MISSING_CALENDARS"));
        assert!(codes.contains(&"P6XML_UNSUPPORTED_ACTIVITY_TYPE"));
        assert!(codes.contains(&"P6XML_UNSUPPORTED_CONSTRAINT"));
        assert!(codes.contains(&"P6XML_UNSUPPORTED_RELATIONSHIP_TYPE"));
        assert!(codes.contains(&"P6XML_ORPHAN_RELATIONSHIP"));
        assert!(codes.contains(&"P6XML_PRESERVED_ELEMENT"));
        assert!(codes.contains(&"P6XML_UNKNOWN_TOP_ELEMENT"));
        assert!(val.diagnostics.iter().all(|d| d.suggestion.is_some()));

        let cal_ref_xml = r#"<APIBusinessObjects><Calendar><ObjectId>1</ObjectId></Calendar><Project><ObjectId>1</ObjectId><Activity><ObjectId>10</ObjectId><CalendarObjectId>99</CalendarObjectId></Activity></Project></APIBusinessObjects>"#;
        let val_ref = validate_xml(cal_ref_xml).expect("validate cal ref");
        assert!(
            val_ref
                .diagnostics
                .iter()
                .any(|d| d.code == "P6XML_MISSING_CALENDAR_REF" && d.suggestion.is_some())
        );

        let empty_xml =
            r#"<APIBusinessObjects><Project><ObjectId>1</ObjectId></Project></APIBusinessObjects>"#;
        let val_empty = validate_xml(empty_xml).expect("validate empty");
        assert!(
            val_empty
                .diagnostics
                .iter()
                .any(|d| d.code == "P6XML_NO_ACTIVITIES")
        );
    }
}
