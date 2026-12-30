//! High-speed, zero-DOM streaming Microsoft Project XML (MSPDI) parser & writer
//! matching `app/src/io/mspxml.js` (`mspxmlToTables` and `writeMSPXML`).

use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt::Write as _;

use serde::{Deserialize, Serialize};

use crate::date::{
    days_from_civil, days_to_iso, iso_to_serial, parse_iso_prefix_days, push_msp_date,
    serial_to_iso, xer_date,
};
use crate::import_check::is_mspxml_head;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspHeader {
    pub raw: String,
    pub version: String,
    pub date: String,
    pub kind: String,
    pub user: String,
    pub db: String,
    #[serde(rename = "dbName")]
    pub db_name: String,
    pub product: String,
    pub currency: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspTable {
    pub fields: Vec<String>,
    pub rows: Vec<BTreeMap<String, String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspPx {
    pub header: MspHeader,
    pub tables: BTreeMap<String, MspTable>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspTablesResult {
    pub px: MspPx,
    pub unmapped: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MspWriteOpts {
    #[serde(default)]
    pub links: Option<bool>,
    #[serde(default)]
    pub resources: Option<bool>,
    #[serde(default)]
    pub manual: bool,
    #[serde(default)]
    pub deadline: bool,
    #[serde(default)]
    pub spider_code: bool,
    #[serde(default)]
    pub dur_format: Option<u32>,
    #[serde(default)]
    pub lag_format: Option<u32>,
    #[serde(default)]
    pub minutes_per_day: Option<i64>,
    #[serde(default)]
    pub minutes_per_week: Option<i64>,
    #[serde(default)]
    pub days_per_month: Option<i64>,
    #[serde(default)]
    pub costs: HashMap<String, f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspWriteWarning {
    pub code: String,
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MspWriteResult {
    pub xml: String,
    pub warnings: Vec<MspWriteWarning>,
}

/// True when `head` contains `<Project ... schemas.microsoft.com/project`.
#[inline]
pub fn is_mspxml(head: &str) -> bool {
    is_mspxml_head(head)
}

// ---------------------------------------------------------------------------
// Zero-DOM streaming XML scanner (byte-level, no intermediate DOM allocation)
// ---------------------------------------------------------------------------

struct XmlScanner<'a> {
    src: &'a str,
    bytes: &'a [u8],
    pos: usize,
}

enum Token<'a> {
    Open { name: &'a str, self_closing: bool },
    Close { name: &'a str },
    Text(&'a str),
}

impl<'a> XmlScanner<'a> {
    #[inline]
    fn new(src: &'a str) -> Self {
        let s = src.strip_prefix('\u{FEFF}').unwrap_or(src);
        Self {
            src: s,
            bytes: s.as_bytes(),
            pos: 0,
        }
    }

    #[inline]
    fn next_token(&mut self) -> Option<Token<'a>> {
        let len = self.bytes.len();
        while self.pos < len {
            if self.bytes[self.pos] == b'<' {
                if self.pos + 1 >= len {
                    self.pos = len;
                    return None;
                }
                let next = self.bytes[self.pos + 1];
                // Comment <!-- ... -->
                if next == b'!' && self.bytes.get(self.pos..self.pos + 4) == Some(b"<!--") {
                    if let Some(end) = self.src[self.pos + 4..].find("-->") {
                        self.pos += 4 + end + 3;
                        continue;
                    }
                    self.pos = len;
                    return None;
                }
                // CDATA <![CDATA[ ... ]]>
                if next == b'!' && self.bytes.get(self.pos..self.pos + 9) == Some(b"<![CDATA[") {
                    if let Some(end) = self.src[self.pos + 9..].find("]]>") {
                        let txt = &self.src[self.pos + 9..self.pos + 9 + end];
                        self.pos += 9 + end + 3;
                        return Some(Token::Text(txt));
                    }
                    self.pos = len;
                    return None;
                }
                // Processing instruction <? ... ?> or <!DOCTYPE ...>
                if next == b'?' || next == b'!' {
                    let close = if next == b'?' { "?>" } else { ">" };
                    if let Some(end) = self.src[self.pos + 2..].find(close) {
                        self.pos += 2 + end + close.len();
                        continue;
                    }
                    self.pos = len;
                    return None;
                }
                // Closing tag </Name>
                if next == b'/' {
                    let start = self.pos + 2;
                    let mut p = start;
                    while p < len && self.bytes[p] != b'>' {
                        p += 1;
                    }
                    let raw = self.src[start..p].trim();
                    let name = raw.rsplit_once(':').map_or(raw, |(_, n)| n);
                    self.pos = if p < len { p + 1 } else { len };
                    return Some(Token::Close { name });
                }
                // Opening tag <Name ...> or <Name .../>
                let name_start = self.pos + 1;
                let mut p = name_start;
                while p < len {
                    let c = self.bytes[p];
                    if c.is_ascii_whitespace() || c == b'>' || c == b'/' {
                        break;
                    }
                    p += 1;
                }
                let raw_name = &self.src[name_start..p];
                let name = raw_name.rsplit_once(':').map_or(raw_name, |(_, n)| n);
                // Scan to '>' respecting quotes
                let mut in_quote: u8 = 0;
                while p < len {
                    let c = self.bytes[p];
                    if in_quote != 0 {
                        if c == in_quote {
                            in_quote = 0;
                        }
                    } else if c == b'"' || c == b'\'' {
                        in_quote = c;
                    } else if c == b'>' {
                        break;
                    }
                    p += 1;
                }
                let self_closing = p > name_start && self.bytes[p - 1] == b'/';
                self.pos = if p < len { p + 1 } else { len };
                return Some(Token::Open { name, self_closing });
            } else {
                let start = self.pos;
                while self.pos < len && self.bytes[self.pos] != b'<' {
                    self.pos += 1;
                }
                return Some(Token::Text(&self.src[start..self.pos]));
            }
        }
        None
    }

    /// Read text content of a leaf element until its closing tag (skipping any unexpected children).
    fn read_leaf_text(&mut self, tag: &str) -> Cow<'a, str> {
        let mut first: Option<&'a str> = None;
        let mut owned: Option<String> = None;
        let mut depth: usize = 0;
        while let Some(tok) = self.next_token() {
            match tok {
                Token::Open { self_closing, .. } => {
                    if !self_closing {
                        depth += 1;
                    }
                }
                Token::Close { name } => {
                    if depth == 0 && name == tag {
                        break;
                    }
                    depth = depth.saturating_sub(1);
                }
                Token::Text(t) if depth == 0 => {
                    if let Some(ref mut s) = owned {
                        s.push_str(t);
                    } else if let Some(f) = first {
                        let mut s = String::with_capacity(f.len() + t.len());
                        s.push_str(f);
                        s.push_str(t);
                        owned = Some(s);
                    } else {
                        first = Some(t);
                    }
                }
                Token::Text(_) => {}
            }
        }
        match owned {
            Some(s) => {
                let t = s.trim();
                if t.contains('&') {
                    Cow::Owned(unescape_xml(t))
                } else {
                    Cow::Owned(t.to_string())
                }
            }
            None => {
                let t = first.unwrap_or("").trim();
                if t.contains('&') {
                    Cow::Owned(unescape_xml(t))
                } else {
                    Cow::Borrowed(t)
                }
            }
        }
    }

    fn skip_element(&mut self, tag: &str) {
        let mut depth: usize = 0;
        while let Some(tok) = self.next_token() {
            match tok {
                Token::Open { self_closing, .. } => {
                    if !self_closing {
                        depth += 1;
                    }
                }
                Token::Close { name } => {
                    if depth == 0 && name == tag {
                        break;
                    }
                    depth = depth.saturating_sub(1);
                }
                Token::Text(_) => {}
            }
        }
    }
}

fn unescape_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'&'
            && let Some(semi) = s[i + 1..].find(';')
        {
            let ent = &s[i + 1..i + 1 + semi];
            match ent {
                "amp" => out.push('&'),
                "lt" => out.push('<'),
                "gt" => out.push('>'),
                "quot" => out.push('"'),
                "apos" => out.push('\''),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    if let Ok(code) = u32::from_str_radix(&ent[2..], 16)
                        && let Some(ch) = char::from_u32(code)
                    {
                        out.push(ch);
                    }
                }
                _ if ent.starts_with('#') => {
                    if let Ok(code) = ent[1..].parse::<u32>()
                        && let Some(ch) = char::from_u32(code)
                    {
                        out.push(ch);
                    }
                }
                _ => {
                    out.push('&');
                    out.push_str(ent);
                    out.push(';');
                }
            }
            i += semi + 2;
            continue;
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

#[inline]
fn escape_xml_into(out: &mut String, s: &str) {
    let bytes = s.as_bytes();
    let mut last = 0;
    for (i, &c) in bytes.iter().enumerate() {
        let repl = match c {
            b'&' => "&amp;",
            b'<' => "&lt;",
            b'>' => "&gt;",
            b'"' => "&quot;",
            0x00..=0x08 | 0x0B | 0x0C | 0x0E..=0x1F => "",
            _ => continue,
        };
        if last < i {
            out.push_str(&s[last..i]);
        }
        out.push_str(repl);
        last = i + 1;
    }
    if last < bytes.len() {
        out.push_str(&s[last..]);
    }
}

#[inline]
fn push_tag(out: &mut String, name: &str, val: &str) {
    if val.is_empty() {
        return;
    }
    out.push('<');
    out.push_str(name);
    out.push('>');
    escape_xml_into(out, val);
    out.push_str("</");
    out.push_str(name);
    out.push('>');
}

// ---------------------------------------------------------------------------
// ISO 8601 duration parser: PT16H30M0S -> 16.5 hours
// ---------------------------------------------------------------------------

fn hours_of(v: &str) -> f64 {
    let s = v.trim();
    if s.is_empty() {
        return 0.0;
    }
    let (neg, rest) = match s.strip_prefix('-') {
        Some(r) => (true, r),
        None => (false, s),
    };
    let Some(rest) = rest.strip_prefix('P') else {
        return 0.0;
    };
    let mut days = 0.0;
    let mut hours = 0.0;
    let mut mins = 0.0;
    let mut secs = 0.0;
    let mut num_start: Option<usize> = None;
    let b = rest.as_bytes();
    for (i, &c) in b.iter().enumerate() {
        if c.is_ascii_digit() || c == b'.' {
            if num_start.is_none() {
                num_start = Some(i);
            }
        } else if let Some(ns) = num_start.take() {
            let val: f64 = rest[ns..i].parse().unwrap_or(0.0);
            match c {
                b'D' => days = val,
                b'H' => hours = val,
                b'M' => mins = val,
                b'S' => secs = val,
                _ => {}
            }
        }
    }
    let h = days * 24.0 + hours + mins / 60.0 + secs / 3600.0;
    if neg { -h } else { h }
}

fn fmt_num(x: f64) -> String {
    if !x.is_finite() {
        return "0".to_string();
    }
    if x == 0.0 {
        return "0".to_string();
    }
    if x.fract() == 0.0 && x.abs() < 1e15 {
        return format!("{}", x as i64);
    }
    // Match JS String(number) for typical float values
    let mut s = format!("{x}");
    if s.contains('.') {
        while s.ends_with('0') {
            s.pop();
        }
        if s.ends_with('.') {
            s.pop();
        }
    }
    s
}

#[inline]
fn hm(v: &str) -> &str {
    v.get(0..5).unwrap_or(v)
}

fn days_range(a: &str, b: &str) -> Vec<String> {
    let (Some(start), Some(end)) = (parse_iso_prefix_days(a), parse_iso_prefix_days(b)) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let mut t = start;
    while t <= end && out.len() < 3700 {
        out.push(days_to_iso(t));
        t += 1;
    }
    out
}

fn hours_of_week(week: &[Vec<(String, String)>; 8]) -> f64 {
    let mut max_h = 0.0_f64;
    for shifts in &week[1..=7] {
        let mut dh = 0.0;
        for (s, f) in shifts {
            let a = parse_hm_mins(s);
            let b = if f == "00:00" || f == "24:00" {
                1440.0
            } else {
                parse_hm_mins(f)
            };
            dh += (b - a).max(0.0) / 60.0;
        }
        if dh > 0.0 {
            max_h = max_h.max(dh);
        }
    }
    if max_h > 0.0 { max_h } else { 8.0 }
}

fn parse_hm_mins(s: &str) -> f64 {
    let h = s
        .get(0..2)
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(0.0);
    let m = s
        .get(3..5)
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(0.0);
    h * 60.0 + m
}

fn build_clndr_data(
    week: &[Vec<(String, String)>; 8],
    exc: &[(String, Vec<(String, String)>)],
) -> String {
    let mut out = String::with_capacity(512 + exc.len() * 48);
    out.push_str("(0||CalendarData()((0||DaysOfWeek()(");
    for (d, shifts) in week.iter().enumerate().skip(1) {
        let _ = write!(out, "(0||{d}()(");
        for (i, (s, f)) in shifts.iter().enumerate() {
            let f_str = if f == "24:00" { "00:00" } else { f.as_str() };
            let _ = write!(out, "(0||{i}(s|{s}|f|{f_str})())");
        }
        out.push_str("))");
    }
    out.push_str("))(0||Exceptions()(");
    for (i, (date, shifts)) in exc.iter().enumerate() {
        let ser = iso_to_serial(date);
        let _ = write!(out, "(0||{i}(d|{ser})(");
        for (j, (s, f)) in shifts.iter().enumerate() {
            let f_str = if f == "24:00" { "00:00" } else { f.as_str() };
            let _ = write!(out, "(0||{j}(s|{s}|f|{f_str})())");
        }
        out.push_str("))");
    }
    out.push_str("))))");
    out
}

// ---------------------------------------------------------------------------
// Intermediate raw structs for streaming parse
// ---------------------------------------------------------------------------

#[derive(Default)]
struct RawWeekDay {
    day_type: i32,
    day_working: bool,
    from_date: String,
    to_date: String,
    shifts: Vec<(String, String)>,
}

#[derive(Default)]
struct RawException {
    exc_type: String,
    day_working: bool,
    from_date: String,
    to_date: String,
    shifts: Vec<(String, String)>,
}

#[derive(Default)]
struct RawCalendar {
    uid: String,
    name: String,
    is_base: bool,
    base_uid: String,
    week_days: Vec<RawWeekDay>,
    exceptions: Vec<RawException>,
}

#[derive(Default)]
struct RawPred {
    pred_uid: String,
    link_type: String,
    link_lag: f64,
    lag_format: i32,
}

#[derive(Default)]
struct RawBaseline {
    number: String,
    start: String,
    finish: String,
}

#[derive(Default)]
struct RawExtAttr {
    field_id: String,
    field_name: String,
    alias: String,
    value: String,
}

#[derive(Default)]
struct RawOutlineValue {
    value_id: String,
    parent_value_id: String,
    value: String,
    description: String,
}

#[derive(Default)]
struct RawOutlineCode {
    field_id: String,
    field_name: String,
    alias: String,
    values: Vec<RawOutlineValue>,
}

#[derive(Default)]
struct RawTask {
    uid: String,
    id: String,
    name: String,
    is_null: bool,
    summary: bool,
    milestone: bool,
    manual: bool,
    recurring: bool,
    has_split: bool,
    outline_level: Option<usize>,
    outline_number: String,
    wbs: String,
    calendar_uid: String,
    duration: String,
    remaining_duration: String,
    physical: Option<f64>,
    stop: String,
    resume: String,
    percent_complete: f64,
    actual_start: String,
    actual_finish: String,
    early_start: String,
    early_finish: String,
    start: String,
    finish: String,
    late_start: String,
    late_finish: String,
    total_slack: String,
    constraint_type: i32,
    constraint_date: String,
    notes: String,
    preds: Vec<RawPred>,
    baselines: Vec<RawBaseline>,
    ext_attrs: Vec<RawExtAttr>,
}

#[derive(Default)]
struct RawResource {
    uid: String,
    name: String,
    initials: String,
    rsrc_type: String,
    max_units: String,
    standard_rate: String,
    ext_attr_count: usize,
}

#[derive(Default)]
struct RawAssignment {
    uid: String,
    task_uid: String,
    resource_uid: String,
    units: String,
}

fn parse_working_times(sc: &mut XmlScanner<'_>) -> Vec<(String, String)> {
    let mut shifts = Vec::new();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "WorkingTime",
                self_closing: false,
            } => {
                let mut from = String::new();
                let mut to = String::new();
                while let Some(t2) = sc.next_token() {
                    match t2 {
                        Token::Open {
                            name: "FromTime",
                            self_closing: false,
                        } => from = sc.read_leaf_text("FromTime").into_owned(),
                        Token::Open {
                            name: "ToTime",
                            self_closing: false,
                        } => to = sc.read_leaf_text("ToTime").into_owned(),
                        Token::Open {
                            name,
                            self_closing: false,
                        } => sc.skip_element(name),
                        Token::Close {
                            name: "WorkingTime",
                        } => break,
                        _ => {}
                    }
                }
                let s = hm(&from);
                let f_raw = hm(&to);
                let f = if f_raw == "00:00" { "24:00" } else { f_raw };
                if !s.is_empty() && !f.is_empty() {
                    shifts.push((s.to_string(), f.to_string()));
                }
            }
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close {
                name: "WorkingTimes",
            } => break,
            _ => {}
        }
    }
    shifts
}

fn parse_time_period(sc: &mut XmlScanner<'_>) -> (String, String) {
    let mut from = String::new();
    let mut to = String::new();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "FromDate",
                self_closing: false,
            } => from = sc.read_leaf_text("FromDate").into_owned(),
            Token::Open {
                name: "ToDate",
                self_closing: false,
            } => to = sc.read_leaf_text("ToDate").into_owned(),
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close { name: "TimePeriod" } => break,
            _ => {}
        }
    }
    (from, to)
}

fn parse_calendar(sc: &mut XmlScanner<'_>) -> RawCalendar {
    let mut cal = RawCalendar::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "UID",
                self_closing: false,
            } => cal.uid = sc.read_leaf_text("UID").into_owned(),
            Token::Open {
                name: "Name",
                self_closing: false,
            } => cal.name = sc.read_leaf_text("Name").into_owned(),
            Token::Open {
                name: "IsBaseCalendar",
                self_closing: false,
            } => cal.is_base = sc.read_leaf_text("IsBaseCalendar") == "1",
            Token::Open {
                name: "BaseCalendarUID",
                self_closing: false,
            } => cal.base_uid = sc.read_leaf_text("BaseCalendarUID").into_owned(),
            Token::Open {
                name: "WeekDays",
                self_closing: false,
            } => {
                while let Some(t2) = sc.next_token() {
                    match t2 {
                        Token::Open {
                            name: "WeekDay",
                            self_closing: false,
                        } => {
                            let mut wd = RawWeekDay::default();
                            while let Some(t3) = sc.next_token() {
                                match t3 {
                                    Token::Open {
                                        name: "DayType",
                                        self_closing: false,
                                    } => {
                                        wd.day_type =
                                            sc.read_leaf_text("DayType").parse().unwrap_or(0);
                                    }
                                    Token::Open {
                                        name: "DayWorking",
                                        self_closing: false,
                                    } => wd.day_working = sc.read_leaf_text("DayWorking") == "1",
                                    Token::Open {
                                        name: "TimePeriod",
                                        self_closing: false,
                                    } => {
                                        let (f, t) = parse_time_period(sc);
                                        wd.from_date = f;
                                        wd.to_date = t;
                                    }
                                    Token::Open {
                                        name: "WorkingTimes",
                                        self_closing: false,
                                    } => wd.shifts = parse_working_times(sc),
                                    Token::Open {
                                        name,
                                        self_closing: false,
                                    } => sc.skip_element(name),
                                    Token::Close { name: "WeekDay" } => break,
                                    _ => {}
                                }
                            }
                            cal.week_days.push(wd);
                        }
                        Token::Open {
                            name,
                            self_closing: false,
                        } => sc.skip_element(name),
                        Token::Close { name: "WeekDays" } => break,
                        _ => {}
                    }
                }
            }
            Token::Open {
                name: "Exceptions",
                self_closing: false,
            } => {
                while let Some(t2) = sc.next_token() {
                    match t2 {
                        Token::Open {
                            name: "Exception",
                            self_closing: false,
                        } => {
                            let mut ex = RawException::default();
                            while let Some(t3) = sc.next_token() {
                                match t3 {
                                    Token::Open {
                                        name: "Type",
                                        self_closing: false,
                                    } => ex.exc_type = sc.read_leaf_text("Type").into_owned(),
                                    Token::Open {
                                        name: "DayWorking",
                                        self_closing: false,
                                    } => ex.day_working = sc.read_leaf_text("DayWorking") == "1",
                                    Token::Open {
                                        name: "TimePeriod",
                                        self_closing: false,
                                    } => {
                                        let (f, t) = parse_time_period(sc);
                                        ex.from_date = f;
                                        ex.to_date = t;
                                    }
                                    Token::Open {
                                        name: "WorkingTimes",
                                        self_closing: false,
                                    } => ex.shifts = parse_working_times(sc),
                                    Token::Open {
                                        name,
                                        self_closing: false,
                                    } => sc.skip_element(name),
                                    Token::Close { name: "Exception" } => break,
                                    _ => {}
                                }
                            }
                            cal.exceptions.push(ex);
                        }
                        Token::Open {
                            name,
                            self_closing: false,
                        } => sc.skip_element(name),
                        Token::Close { name: "Exceptions" } => break,
                        _ => {}
                    }
                }
            }
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close { name: "Calendar" } => break,
            _ => {}
        }
    }
    cal
}

fn parse_ext_attr(sc: &mut XmlScanner<'_>) -> RawExtAttr {
    let mut ea = RawExtAttr::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "FieldID",
                self_closing: false,
            } => ea.field_id = sc.read_leaf_text("FieldID").into_owned(),
            Token::Open {
                name: "FieldName",
                self_closing: false,
            } => ea.field_name = sc.read_leaf_text("FieldName").into_owned(),
            Token::Open {
                name: "Alias",
                self_closing: false,
            } => ea.alias = sc.read_leaf_text("Alias").into_owned(),
            Token::Open {
                name: "Value",
                self_closing: false,
            } => ea.value = sc.read_leaf_text("Value").into_owned(),
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close {
                name: "ExtendedAttribute",
            } => break,
            _ => {}
        }
    }
    ea
}

fn parse_outline_code(sc: &mut XmlScanner<'_>) -> RawOutlineCode {
    let mut oc = RawOutlineCode::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "FieldID",
                self_closing: false,
            } => oc.field_id = sc.read_leaf_text("FieldID").into_owned(),
            Token::Open {
                name: "FieldName",
                self_closing: false,
            } => oc.field_name = sc.read_leaf_text("FieldName").into_owned(),
            Token::Open {
                name: "Alias",
                self_closing: false,
            } => oc.alias = sc.read_leaf_text("Alias").into_owned(),
            Token::Open {
                name: "Values",
                self_closing: false,
            } => {
                while let Some(t2) = sc.next_token() {
                    match t2 {
                        Token::Open {
                            name: "Value",
                            self_closing: false,
                        } => {
                            let mut ov = RawOutlineValue::default();
                            while let Some(t3) = sc.next_token() {
                                match t3 {
                                    Token::Open {
                                        name: "ValueID",
                                        self_closing: false,
                                    } => ov.value_id = sc.read_leaf_text("ValueID").into_owned(),
                                    Token::Open {
                                        name: "ParentValueID",
                                        self_closing: false,
                                    } => {
                                        ov.parent_value_id =
                                            sc.read_leaf_text("ParentValueID").into_owned();
                                    }
                                    Token::Open {
                                        name: "Value",
                                        self_closing: false,
                                    } => ov.value = sc.read_leaf_text("Value").into_owned(),
                                    Token::Open {
                                        name: "Description",
                                        self_closing: false,
                                    } => {
                                        ov.description =
                                            sc.read_leaf_text("Description").into_owned();
                                    }
                                    Token::Open {
                                        name,
                                        self_closing: false,
                                    } => sc.skip_element(name),
                                    Token::Close { name: "Value" } => break,
                                    _ => {}
                                }
                            }
                            oc.values.push(ov);
                        }
                        Token::Open {
                            name,
                            self_closing: false,
                        } => sc.skip_element(name),
                        Token::Close { name: "Values" } => break,
                        _ => {}
                    }
                }
            }
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close {
                name: "OutlineCode",
            } => break,
            _ => {}
        }
    }
    oc
}

fn parse_task(sc: &mut XmlScanner<'_>) -> RawTask {
    let mut t = RawTask::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name,
                self_closing: false,
            } => match name {
                "UID" => t.uid = sc.read_leaf_text("UID").into_owned(),
                "ID" => t.id = sc.read_leaf_text("ID").into_owned(),
                "Name" => t.name = sc.read_leaf_text("Name").into_owned(),
                "IsNull" => t.is_null = sc.read_leaf_text("IsNull") == "1",
                "Summary" => t.summary = sc.read_leaf_text("Summary") == "1",
                "Milestone" => t.milestone = sc.read_leaf_text("Milestone") == "1",
                "Manual" => t.manual = sc.read_leaf_text("Manual") == "1",
                "Recurring" => t.recurring = sc.read_leaf_text("Recurring") == "1",
                "SplitParts" => {
                    t.has_split = true;
                    sc.skip_element("SplitParts");
                }
                "OutlineLevel" => {
                    let s = sc.read_leaf_text("OutlineLevel");
                    if !s.is_empty() {
                        t.outline_level = s.parse().ok();
                    }
                }
                "OutlineNumber" => {
                    t.outline_number = sc.read_leaf_text("OutlineNumber").into_owned()
                }
                "WBS" => t.wbs = sc.read_leaf_text("WBS").into_owned(),
                "CalendarUID" => t.calendar_uid = sc.read_leaf_text("CalendarUID").into_owned(),
                "Duration" => t.duration = sc.read_leaf_text("Duration").into_owned(),
                "RemainingDuration" => {
                    t.remaining_duration = sc.read_leaf_text("RemainingDuration").into_owned();
                }
                "PercentComplete" => {
                    t.percent_complete =
                        sc.read_leaf_text("PercentComplete").parse().unwrap_or(0.0);
                }
                "PhysicalPercentComplete" => {
                    t.physical = sc.read_leaf_text("PhysicalPercentComplete").parse().ok()
                }
                "Stop" => t.stop = sc.read_leaf_text("Stop").into_owned(),
                "Resume" => t.resume = sc.read_leaf_text("Resume").into_owned(),
                "ActualStart" => t.actual_start = sc.read_leaf_text("ActualStart").into_owned(),
                "ActualFinish" => t.actual_finish = sc.read_leaf_text("ActualFinish").into_owned(),
                "EarlyStart" => t.early_start = sc.read_leaf_text("EarlyStart").into_owned(),
                "EarlyFinish" => t.early_finish = sc.read_leaf_text("EarlyFinish").into_owned(),
                "Start" => t.start = sc.read_leaf_text("Start").into_owned(),
                "Finish" => t.finish = sc.read_leaf_text("Finish").into_owned(),
                "LateStart" => t.late_start = sc.read_leaf_text("LateStart").into_owned(),
                "LateFinish" => t.late_finish = sc.read_leaf_text("LateFinish").into_owned(),
                "TotalSlack" => t.total_slack = sc.read_leaf_text("TotalSlack").into_owned(),
                "ConstraintType" => {
                    t.constraint_type = sc.read_leaf_text("ConstraintType").parse().unwrap_or(0);
                }
                "ConstraintDate" => {
                    t.constraint_date = sc.read_leaf_text("ConstraintDate").into_owned();
                }
                "Notes" => {
                    t.notes = sc.read_leaf_text("Notes").into_owned();
                }
                "PredecessorLink" => {
                    let mut p = RawPred::default();
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "PredecessorUID",
                                self_closing: false,
                            } => p.pred_uid = sc.read_leaf_text("PredecessorUID").into_owned(),
                            Token::Open {
                                name: "Type",
                                self_closing: false,
                            } => p.link_type = sc.read_leaf_text("Type").into_owned(),
                            Token::Open {
                                name: "LinkLag",
                                self_closing: false,
                            } => p.link_lag = sc.read_leaf_text("LinkLag").parse().unwrap_or(0.0),
                            Token::Open {
                                name: "LagFormat",
                                self_closing: false,
                            } => p.lag_format = sc.read_leaf_text("LagFormat").parse().unwrap_or(0),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close {
                                name: "PredecessorLink",
                            } => break,
                            _ => {}
                        }
                    }
                    t.preds.push(p);
                }
                "Baseline" => {
                    let mut bl = RawBaseline::default();
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "Number",
                                self_closing: false,
                            } => bl.number = sc.read_leaf_text("Number").into_owned(),
                            Token::Open {
                                name: "Start",
                                self_closing: false,
                            } => bl.start = sc.read_leaf_text("Start").into_owned(),
                            Token::Open {
                                name: "Finish",
                                self_closing: false,
                            } => bl.finish = sc.read_leaf_text("Finish").into_owned(),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close { name: "Baseline" } => break,
                            _ => {}
                        }
                    }
                    t.baselines.push(bl);
                }
                "ExtendedAttribute" => {
                    t.ext_attrs.push(parse_ext_attr(sc));
                }
                _ => sc.skip_element(name),
            },
            Token::Close { name: "Task" } => break,
            _ => {}
        }
    }
    t
}

fn parse_resource(sc: &mut XmlScanner<'_>) -> RawResource {
    let mut r = RawResource::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "UID",
                self_closing: false,
            } => r.uid = sc.read_leaf_text("UID").into_owned(),
            Token::Open {
                name: "Name",
                self_closing: false,
            } => r.name = sc.read_leaf_text("Name").into_owned(),
            Token::Open {
                name: "Initials",
                self_closing: false,
            } => r.initials = sc.read_leaf_text("Initials").into_owned(),
            Token::Open {
                name: "Type",
                self_closing: false,
            } => r.rsrc_type = sc.read_leaf_text("Type").into_owned(),
            Token::Open {
                name: "MaxUnits",
                self_closing: false,
            } => r.max_units = sc.read_leaf_text("MaxUnits").into_owned(),
            Token::Open {
                name: "StandardRate",
                self_closing: false,
            } => r.standard_rate = sc.read_leaf_text("StandardRate").into_owned(),
            Token::Open {
                name: "ExtendedAttribute",
                self_closing: false,
            } => {
                r.ext_attr_count += 1;
                sc.skip_element("ExtendedAttribute");
            }
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close { name: "Resource" } => break,
            _ => {}
        }
    }
    r
}

fn parse_assignment(sc: &mut XmlScanner<'_>) -> RawAssignment {
    let mut a = RawAssignment::default();
    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name: "UID",
                self_closing: false,
            } => a.uid = sc.read_leaf_text("UID").into_owned(),
            Token::Open {
                name: "TaskUID",
                self_closing: false,
            } => a.task_uid = sc.read_leaf_text("TaskUID").into_owned(),
            Token::Open {
                name: "ResourceUID",
                self_closing: false,
            } => a.resource_uid = sc.read_leaf_text("ResourceUID").into_owned(),
            Token::Open {
                name: "Units",
                self_closing: false,
            } => a.units = sc.read_leaf_text("Units").into_owned(),
            Token::Open {
                name,
                self_closing: false,
            } => sc.skip_element(name),
            Token::Close { name: "Assignment" } => break,
            _ => {}
        }
    }
    a
}

fn make_table(fields: &[&str], rows: Vec<BTreeMap<String, String>>) -> MspTable {
    MspTable {
        fields: fields.iter().map(|s| (*s).to_string()).collect(),
        rows,
    }
}

/// Parse an MS Project XML (MSPDI) string into XER-shaped tables matching `mspxmlToTables`.
pub fn parse_mspxml_tables(text: &str) -> Result<MspTablesResult, String> {
    let mut sc = XmlScanner::new(text);

    // Find <Project>
    let mut found_project = false;
    while let Some(tok) = sc.next_token() {
        if let Token::Open {
            name: "Project",
            self_closing: false,
        } = tok
        {
            found_project = true;
            break;
        }
    }
    if !found_project {
        return Err("MSP XML has no <Project>".to_string());
    }

    let mut proj_name = String::new();
    let mut proj_title = String::new();
    let mut save_version = String::new();
    let mut currency = String::new();
    let mut min_per_day = 480.0_f64;
    let mut proj_cal = String::from("1");
    let mut start_date = String::new();
    let mut finish_date = String::new();
    let mut status_date = String::new();
    let mut current_date = String::new();

    let mut raw_cals: Vec<RawCalendar> = Vec::new();
    let mut raw_ext_defs: Vec<RawExtAttr> = Vec::new();
    let mut raw_outline_codes: Vec<RawOutlineCode> = Vec::new();
    let mut raw_tasks: Vec<RawTask> = Vec::new();
    let mut raw_resources: Vec<RawResource> = Vec::new();
    let mut raw_assignments: Vec<RawAssignment> = Vec::new();

    while let Some(tok) = sc.next_token() {
        match tok {
            Token::Open {
                name,
                self_closing: false,
            } => match name {
                "Name" => proj_name = sc.read_leaf_text("Name").into_owned(),
                "Title" => proj_title = sc.read_leaf_text("Title").into_owned(),
                "SaveVersion" => save_version = sc.read_leaf_text("SaveVersion").into_owned(),
                "CurrencyCode" => currency = sc.read_leaf_text("CurrencyCode").into_owned(),
                "MinutesPerDay" => {
                    let v: f64 = sc.read_leaf_text("MinutesPerDay").parse().unwrap_or(0.0);
                    if v > 0.0 {
                        min_per_day = v;
                    }
                }
                "CalendarUID" => {
                    let s = sc.read_leaf_text("CalendarUID");
                    if !s.is_empty() {
                        proj_cal = s.into_owned();
                    }
                }
                "StartDate" => start_date = sc.read_leaf_text("StartDate").into_owned(),
                "FinishDate" => finish_date = sc.read_leaf_text("FinishDate").into_owned(),
                "StatusDate" => status_date = sc.read_leaf_text("StatusDate").into_owned(),
                "CurrentDate" => current_date = sc.read_leaf_text("CurrentDate").into_owned(),
                "Calendars" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "Calendar",
                                self_closing: false,
                            } => raw_cals.push(parse_calendar(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close { name: "Calendars" } => break,
                            _ => {}
                        }
                    }
                }
                "ExtendedAttributes" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "ExtendedAttribute",
                                self_closing: false,
                            } => raw_ext_defs.push(parse_ext_attr(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close {
                                name: "ExtendedAttributes",
                            } => break,
                            _ => {}
                        }
                    }
                }
                "OutlineCodes" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "OutlineCode",
                                self_closing: false,
                            } => raw_outline_codes.push(parse_outline_code(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close {
                                name: "OutlineCodes",
                            } => break,
                            _ => {}
                        }
                    }
                }
                "Tasks" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "Task",
                                self_closing: false,
                            } => raw_tasks.push(parse_task(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close { name: "Tasks" } => break,
                            _ => {}
                        }
                    }
                }
                "Resources" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "Resource",
                                self_closing: false,
                            } => raw_resources.push(parse_resource(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close { name: "Resources" } => break,
                            _ => {}
                        }
                    }
                }
                "Assignments" => {
                    while let Some(t2) = sc.next_token() {
                        match t2 {
                            Token::Open {
                                name: "Assignment",
                                self_closing: false,
                            } => raw_assignments.push(parse_assignment(&mut sc)),
                            Token::Open {
                                name: n2,
                                self_closing: false,
                            } => sc.skip_element(n2),
                            Token::Close {
                                name: "Assignments",
                            } => break,
                            _ => {}
                        }
                    }
                }
                _ => sc.skip_element(name),
            },
            Token::Close { name: "Project" } => break,
            _ => {}
        }
    }

    let mut unmapped: Vec<String> = Vec::new();
    let mut unmapped_seen: HashSet<String> = HashSet::new();
    let mut add_unmapped = |msg: String| {
        if unmapped_seen.insert(msg.clone()) {
            unmapped.push(msg);
        }
    };

    // Build calendars
    let cal_by_uid: HashMap<&str, usize> = raw_cals
        .iter()
        .enumerate()
        .map(|(i, c)| (c.uid.as_str(), i))
        .collect();
    let default_shifts = || {
        vec![
            ("08:00".to_string(), "12:00".to_string()),
            ("13:00".to_string(), "17:00".to_string()),
        ]
    };

    let mut cal_rows: Vec<BTreeMap<String, String>> = Vec::with_capacity(raw_cals.len());
    for c in &raw_cals {
        let mut week: [Option<Vec<(String, String)>>; 8] = Default::default();
        let mut exc: Vec<(String, Vec<(String, String)>)> = Vec::new();
        let mut apply_wd = |src: &RawCalendar| {
            for wd in &src.week_days {
                if (1..=7).contains(&wd.day_type) {
                    let dt = wd.day_type as usize;
                    week[dt] = Some(if wd.day_working {
                        if wd.shifts.is_empty() {
                            default_shifts()
                        } else {
                            wd.shifts.clone()
                        }
                    } else {
                        Vec::new()
                    });
                } else if wd.day_type == 0 && !wd.from_date.is_empty() {
                    for d in days_range(&wd.from_date, &wd.to_date) {
                        exc.push((
                            d,
                            if wd.day_working {
                                wd.shifts.clone()
                            } else {
                                Vec::new()
                            },
                        ));
                    }
                }
            }
        };
        if let Some(&bi) = cal_by_uid.get(c.base_uid.as_str()) {
            apply_wd(&raw_cals[bi]);
        }
        apply_wd(c);

        for e in &c.exceptions {
            if e.from_date.is_empty() {
                continue;
            }
            let recurring = !e.exc_type.is_empty() && e.exc_type != "1";
            if recurring {
                add_unmapped(format!(
                    "recurring calendar exception on \"{}\" (first day kept)",
                    c.name
                ));
            }
            let ds = days_range(&e.from_date, &e.to_date);
            let slice = if recurring && !ds.is_empty() {
                &ds[0..1]
            } else {
                &ds[..]
            };
            for d in slice {
                exc.push((
                    d.clone(),
                    if e.day_working {
                        e.shifts.clone()
                    } else {
                        Vec::new()
                    },
                ));
            }
        }

        let mut week_final: [Vec<(String, String)>; 8] = Default::default();
        for d in 1..=7 {
            week_final[d] = match week[d].take() {
                Some(v) => v,
                None => {
                    if d == 1 || d == 7 {
                        Vec::new()
                    } else {
                        default_shifts()
                    }
                }
            };
        }
        let has_work = week_final[1..=7].iter().any(|w| !w.is_empty());
        let hpd = if has_work {
            hours_of_week(&week_final)
        } else {
            min_per_day / 60.0
        };

        let mut row = BTreeMap::new();
        row.insert("clndr_id".to_string(), c.uid.clone());
        row.insert(
            "clndr_name".to_string(),
            if c.name.is_empty() {
                format!("Calendar {}", c.uid)
            } else {
                c.name.clone()
            },
        );
        row.insert(
            "clndr_type".to_string(),
            if c.is_base { "CA_Base" } else { "CA_Rsrc" }.to_string(),
        );
        row.insert(
            "default_flag".to_string(),
            if c.uid == proj_cal { "Y" } else { "N" }.to_string(),
        );
        row.insert("day_hr_cnt".to_string(), fmt_num(hpd));
        row.insert(
            "clndr_data".to_string(),
            build_clndr_data(&week_final, &exc),
        );
        cal_rows.push(row);
    }

    let pid = "1";
    let short_name = if !proj_name.is_empty() {
        proj_name
    } else if !proj_title.is_empty() {
        proj_title
    } else {
        "MSP".to_string()
    };
    let recalc = [&status_date, &current_date, &start_date]
        .into_iter()
        .map(|date| xer_date(date))
        .find(|date| !date.is_empty())
        .unwrap_or_default();
    let mut proj_row = BTreeMap::new();
    proj_row.insert("proj_id".to_string(), pid.to_string());
    proj_row.insert("proj_short_name".to_string(), short_name.clone());
    proj_row.insert("clndr_id".to_string(), proj_cal.clone());
    proj_row.insert("plan_start_date".to_string(), xer_date(&start_date));
    proj_row.insert("plan_end_date".to_string(), String::new());
    proj_row.insert("scd_end_date".to_string(), xer_date(&finish_date));
    proj_row.insert("last_recalc_date".to_string(), recalc);
    proj_row.insert("export_flag".to_string(), "Y".to_string());

    let mut sched_row = BTreeMap::new();
    sched_row.insert("proj_id".to_string(), pid.to_string());
    sched_row.insert("sched_retained_logic".to_string(), "Y".to_string());
    sched_row.insert("sched_progress_override".to_string(), "N".to_string());
    sched_row.insert(
        "sched_calendar_on_relationship_lag".to_string(),
        "rcal_Successor".to_string(),
    );
    sched_row.insert("sched_float_type".to_string(), "FT_FF".to_string());
    sched_row.insert("sched_open_critical_flag".to_string(), "N".to_string());

    let mut wbs_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut root_wbs = BTreeMap::new();
    root_wbs.insert("wbs_id".to_string(), "W0".to_string());
    root_wbs.insert("proj_id".to_string(), pid.to_string());
    root_wbs.insert("proj_node_flag".to_string(), "Y".to_string());
    root_wbs.insert("wbs_short_name".to_string(), short_name.clone());
    root_wbs.insert("wbs_name".to_string(), short_name);
    root_wbs.insert("parent_wbs_id".to_string(), String::new());
    wbs_rows.push(root_wbs);

    // UDF types
    struct UdfMeta {
        id: usize,
        logical_type: String,
    }
    let mut udft_map: HashMap<String, UdfMeta> = HashMap::new();
    let mut udft_rows: Vec<BTreeMap<String, String>> = Vec::new();
    for d in &raw_ext_defs {
        if d.field_id.is_empty() {
            continue;
        }
        let udf_id = 9100 + udft_map.len() + 1;
        let lower_name = d.field_name.to_ascii_lowercase();
        let ldt = if lower_name.starts_with("number") {
            "FT_FLOAT"
        } else if lower_name.starts_with("start") || lower_name.starts_with("date") {
            "FT_START_DATE"
        } else if lower_name.starts_with("finish") {
            "FT_END_DATE"
        } else {
            "FT_TEXT"
        };
        let label = if !d.alias.is_empty() {
            d.alias.clone()
        } else if !d.field_name.is_empty() {
            d.field_name.clone()
        } else {
            d.field_id.clone()
        };
        let mut r = BTreeMap::new();
        r.insert("udf_type_id".to_string(), udf_id.to_string());
        r.insert("table_name".to_string(), "TASK".to_string());
        r.insert(
            "udf_type_name".to_string(),
            if d.field_name.is_empty() {
                d.field_id.clone()
            } else {
                d.field_name.clone()
            },
        );
        r.insert("udf_type_label".to_string(), label);
        r.insert("super_flag".to_string(), "N".to_string());
        r.insert("logical_data_type".to_string(), ldt.to_string());
        udft_rows.push(r);
        udft_map.insert(
            d.field_id.clone(),
            UdfMeta {
                id: udf_id,
                logical_type: ldt.to_string(),
            },
        );
    }

    // Outline codes
    struct OcMeta {
        type_id: usize,
        by_value: HashMap<String, usize>,
    }
    let mut oct_map: HashMap<String, OcMeta> = HashMap::new();
    let mut actv_type_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut actv_code_rows: Vec<BTreeMap<String, String>> = Vec::new();
    for oc in &raw_outline_codes {
        let name = if !oc.alias.is_empty() {
            &oc.alias
        } else {
            &oc.field_name
        };
        if oc.field_id.is_empty() || name.is_empty() {
            continue;
        }
        let type_id = 9200 + oct_map.len() + 1;
        let seq_num = oct_map.len() + 1;
        let mut short_len = 1usize;
        let mut by_value: HashMap<String, usize> = HashMap::new();
        let start_idx = actv_code_rows.len();
        for v in &oc.values {
            if v.description.is_empty() {
                continue;
            }
            let code_id = 9300 + actv_code_rows.len() + 1;
            let code_seq = actv_code_rows.len() + 1;
            short_len = short_len.max(v.description.len());
            let mut r = BTreeMap::new();
            r.insert("actv_code_id".to_string(), code_id.to_string());
            r.insert("parent_actv_code_id".to_string(), v.parent_value_id.clone());
            r.insert("actv_code_type_id".to_string(), type_id.to_string());
            r.insert("actv_code_name".to_string(), v.description.clone());
            r.insert(
                "short_name".to_string(),
                if v.value.is_empty() {
                    v.description.clone()
                } else {
                    v.value.clone()
                },
            );
            r.insert("seq_num".to_string(), code_seq.to_string());
            by_value.insert(v.value_id.clone(), code_id);
            actv_code_rows.push(r);
        }
        for r in &mut actv_code_rows[start_idx..] {
            let pvid = r.get("parent_actv_code_id").cloned().unwrap_or_default();
            let resolved = by_value
                .get(&pvid)
                .map(|id| id.to_string())
                .unwrap_or_default();
            r.insert("parent_actv_code_id".to_string(), resolved);
        }
        let mut tr = BTreeMap::new();
        tr.insert("actv_code_type_id".to_string(), type_id.to_string());
        tr.insert("actv_short_len".to_string(), short_len.to_string());
        tr.insert("seq_num".to_string(), seq_num.to_string());
        tr.insert("actv_code_type".to_string(), name.clone());
        tr.insert("proj_id".to_string(), String::new());
        tr.insert("wbs_id".to_string(), String::new());
        tr.insert("actv_code_type_scope".to_string(), "AS_Global".to_string());
        actv_type_rows.push(tr);
        oct_map.insert(oc.field_id.clone(), OcMeta { type_id, by_value });
    }

    // Tasks
    let mut task_rows: Vec<BTreeMap<String, String>> = Vec::with_capacity(raw_tasks.len());
    let mut pred_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut udfv_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut tak_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut parent_at: Vec<String> = Vec::new();
    let mut leaf: HashSet<String> = HashSet::with_capacity(raw_tasks.len());
    let mut sum_attrs = 0usize;
    let mut bad_code = 0usize;
    let mut other_baselines = 0usize;
    let mut manual_tasks = 0usize;
    let mut recurring_tasks = 0usize;
    let mut split_tasks = 0usize;

    for t in &raw_tasks {
        if t.is_null {
            continue;
        }
        let lvl = t.outline_level.unwrap_or(1);
        if lvl == 0 {
            continue;
        }
        let parent = parent_at
            .get(lvl.saturating_sub(1))
            .filter(|s| !s.is_empty())
            .cloned()
            .unwrap_or_else(|| "W0".to_string());
        if t.summary {
            let wid = format!("W{}", t.uid);
            let mut wr = BTreeMap::new();
            wr.insert("wbs_id".to_string(), wid.clone());
            wr.insert("proj_id".to_string(), pid.to_string());
            wr.insert("proj_node_flag".to_string(), "N".to_string());
            wr.insert(
                "wbs_short_name".to_string(),
                if !t.wbs.is_empty() {
                    t.wbs.clone()
                } else if !t.outline_number.is_empty() {
                    t.outline_number.clone()
                } else {
                    t.uid.clone()
                },
            );
            wr.insert("wbs_name".to_string(), t.name.clone());
            wr.insert("parent_wbs_id".to_string(), parent);
            wbs_rows.push(wr);
            if parent_at.len() <= lvl {
                parent_at.resize(lvl + 1, String::new());
            }
            parent_at[lvl] = wid;
            parent_at.truncate(lvl + 1);
            sum_attrs += t.ext_attrs.len();
            continue;
        }

        leaf.insert(t.uid.clone());
        if t.manual {
            manual_tasks += 1;
        }
        if t.recurring {
            recurring_tasks += 1;
        }
        if t.has_split {
            split_tasks += 1;
        }
        for ea in &t.ext_attrs {
            if ea.value.is_empty() {
                continue;
            }
            if let Some(f) = udft_map.get(&ea.field_id) {
                let mut r = BTreeMap::new();
                r.insert("udf_type_id".to_string(), f.id.to_string());
                r.insert("fk_id".to_string(), t.uid.clone());
                r.insert("proj_id".to_string(), pid.to_string());
                let mut udate = String::new();
                let mut unum = String::new();
                let mut utext = String::new();
                if f.logical_type == "FT_FLOAT" {
                    if let Ok(n) = ea.value.parse::<f64>() {
                        if n.is_finite() {
                            unum = fmt_num(n);
                        } else {
                            utext = ea.value.clone();
                        }
                    } else {
                        utext = ea.value.clone();
                    }
                } else if f.logical_type != "FT_TEXT" {
                    let xd = xer_date(&ea.value);
                    if !xd.is_empty() {
                        udate = xd;
                    } else {
                        utext = ea.value.clone();
                    }
                } else {
                    utext = ea.value.clone();
                }
                r.insert("udf_date".to_string(), udate);
                r.insert("udf_number".to_string(), unum);
                r.insert("udf_text".to_string(), utext);
                r.insert("udf_code_id".to_string(), String::new());
                udfv_rows.push(r);
            } else if let Some(oc) = oct_map.get(&ea.field_id) {
                if let Some(&cid) = oc.by_value.get(&ea.value) {
                    let mut r = BTreeMap::new();
                    r.insert("task_id".to_string(), t.uid.clone());
                    r.insert("actv_code_type_id".to_string(), oc.type_id.to_string());
                    r.insert("actv_code_id".to_string(), cid.to_string());
                    r.insert("proj_id".to_string(), pid.to_string());
                    tak_rows.push(r);
                } else {
                    bad_code += 1;
                }
            }
        }

        let dur = hours_of(&t.duration);
        let a_s = xer_date(&t.actual_start);
        let a_f = xer_date(&t.actual_finish);
        let pct = if a_f.is_empty() {
            t.percent_complete.clamp(0.0, 100.0)
        } else {
            100.0
        };
        let rem = if pct >= 100.0 {
            0.0
        } else if !t.remaining_duration.is_empty() {
            hours_of(&t.remaining_duration).max(0.0)
        } else {
            dur * (100.0 - pct) / 100.0
        };
        let mile = t.milestone && dur == 0.0;
        let ct = t.constraint_type;
        if ct > 7 {
            add_unmapped(format!("constraint type {ct}"));
        }
        let cstr_type = match ct {
            1 => "CS_ALAP",
            2 => "CS_MANDSTART",
            3 => "CS_MANDFIN",
            4 => "CS_MSOA",
            5 => "CS_MSOB",
            6 => "CS_MEOA",
            7 => "CS_MEOB",
            _ => "",
        };
        let bl0 = t.baselines.iter().find(|b| b.number == "0");
        if t.baselines.iter().any(|b| b.number != "0") {
            other_baselines += 1;
        }
        let clndr_id = if !t.calendar_uid.is_empty()
            && t.calendar_uid != "-1"
            && cal_by_uid.contains_key(t.calendar_uid.as_str())
        {
            t.calendar_uid.clone()
        } else {
            proj_cal.clone()
        };
        let task_code = if !t.wbs.is_empty() {
            t.wbs.clone()
        } else if !t.id.is_empty() {
            t.id.clone()
        } else {
            t.uid.clone()
        };
        let task_type = if mile {
            if !t.preds.is_empty() {
                "TT_FinMile"
            } else {
                "TT_Mile"
            }
        } else {
            "TT_Task"
        };
        let status_code = if !a_f.is_empty() || pct >= 100.0 {
            "TK_Complete"
        } else if !a_s.is_empty() || pct > 0.0 {
            "TK_Active"
        } else {
            "TK_NotStart"
        };
        let es_src = if !t.early_start.is_empty() {
            &t.early_start
        } else {
            &t.start
        };
        let ef_src = if !t.early_finish.is_empty() {
            &t.early_finish
        } else {
            &t.finish
        };
        let total_float = if !t.total_slack.is_empty() {
            let v = t.total_slack.parse::<f64>().unwrap_or(0.0) / 600.0;
            fmt_num(v)
        } else {
            String::new()
        };

        let mut tr = BTreeMap::new();
        tr.insert("task_id".to_string(), t.uid.clone());
        tr.insert("proj_id".to_string(), pid.to_string());
        tr.insert("wbs_id".to_string(), parent);
        tr.insert("clndr_id".to_string(), clndr_id);
        tr.insert("task_code".to_string(), task_code);
        tr.insert("task_name".to_string(), t.name.clone());
        tr.insert("task_type".to_string(), task_type.to_string());
        tr.insert("status_code".to_string(), status_code.to_string());
        tr.insert("target_drtn_hr_cnt".to_string(), fmt_num(dur));
        tr.insert("remain_drtn_hr_cnt".into(), fmt_num(rem));
        tr.insert(
            "phys_complete_pct".into(),
            fmt_num(t.physical.unwrap_or(pct)),
        );
        tr.insert("msp_percent_complete".into(), fmt_num(pct));
        tr.insert("msp_start".into(), xer_date(&t.start));
        tr.insert("suspend_date".into(), xer_date(&t.stop));
        tr.insert("resume_date".into(), xer_date(&t.resume));
        tr.insert("act_start_date".to_string(), a_s);
        tr.insert("act_end_date".to_string(), a_f);
        tr.insert(
            "target_start_date".to_string(),
            bl0.map_or_else(String::new, |b| xer_date(&b.start)),
        );
        tr.insert(
            "target_end_date".to_string(),
            bl0.map_or_else(String::new, |b| xer_date(&b.finish)),
        );
        tr.insert("early_start_date".to_string(), xer_date(es_src));
        tr.insert("early_end_date".to_string(), xer_date(ef_src));
        tr.insert("late_start_date".to_string(), xer_date(&t.late_start));
        tr.insert("late_end_date".to_string(), xer_date(&t.late_finish));
        tr.insert("total_float_hr_cnt".to_string(), total_float);
        tr.insert("cstr_type".to_string(), cstr_type.to_string());
        tr.insert(
            "cstr_date".to_string(),
            if !cstr_type.is_empty() {
                xer_date(&t.constraint_date)
            } else {
                String::new()
            },
        );
        task_rows.push(tr);

        for l in &t.preds {
            if l.lag_format == 19 || l.lag_format == 20 {
                add_unmapped(format!("percent lag on a link into {} (read as 0)", t.name));
            }
            let pred_type = match l.link_type.as_str() {
                "0" => "PR_FF",
                "1" => "PR_FS",
                "2" => "PR_SF",
                "3" => "PR_SS",
                _ => "PR_FS",
            };
            let lag_hr = if l.lag_format == 19 || l.lag_format == 20 {
                0.0
            } else {
                l.link_lag / 600.0
            };
            let mut pr = BTreeMap::new();
            pr.insert(
                "task_pred_id".to_string(),
                (pred_rows.len() + 1).to_string(),
            );
            pr.insert("task_id".to_string(), t.uid.clone());
            pr.insert("pred_task_id".to_string(), l.pred_uid.clone());
            pr.insert("proj_id".to_string(), pid.to_string());
            pr.insert("pred_proj_id".to_string(), pid.to_string());
            pr.insert("pred_type".to_string(), pred_type.to_string());
            pr.insert("lag_hr_cnt".to_string(), fmt_num(lag_hr));
            pred_rows.push(pr);
        }
    }

    let dropped = pred_rows
        .iter()
        .filter(|r| !leaf.contains(r.get("pred_task_id").map_or("", String::as_str)))
        .count();
    if dropped > 0 {
        add_unmapped(format!("{dropped} link(s) to or from summary tasks"));
    }
    let filtered_preds: Vec<BTreeMap<String, String>> = pred_rows
        .into_iter()
        .filter(|r| leaf.contains(r.get("pred_task_id").map_or("", String::as_str)))
        .collect();

    let mut memo_rows: Vec<BTreeMap<String, String>> = Vec::new();
    for t in &raw_tasks {
        if t.is_null || t.summary {
            continue;
        }
        let lvl = t.outline_level.unwrap_or(1);
        if lvl == 0 {
            continue;
        }
        let note = t.notes.trim();
        if !note.is_empty() {
            let mut mr = BTreeMap::new();
            mr.insert("memo_id".to_string(), (memo_rows.len() + 1).to_string());
            mr.insert("memo_type_id".to_string(), "1".to_string());
            mr.insert("proj_id".to_string(), pid.to_string());
            mr.insert("task_id".to_string(), t.uid.clone());
            mr.insert("task_memo".to_string(), note.to_string());
            memo_rows.push(mr);
        }
    }

    let mut rsrc_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut rsrc_rate_rows: Vec<BTreeMap<String, String>> = Vec::new();
    let mut rsrc_ids: HashSet<String> = HashSet::new();
    let mut res_attrs = 0usize;
    for r in &raw_resources {
        res_attrs += r.ext_attr_count;
        if r.name.is_empty() {
            continue;
        }
        rsrc_ids.insert(r.uid.clone());
        if let Ok(sr) = r.standard_rate.trim().parse::<f64>()
            && sr > 0.0
        {
            let mut rate_row = BTreeMap::new();
            rate_row.insert(
                "rsrc_rate_id".to_string(),
                (rsrc_rate_rows.len() + 1).to_string(),
            );
            rate_row.insert("rsrc_id".to_string(), r.uid.clone());
            rate_row.insert("cost_per_qty".to_string(), fmt_num(sr));
            rsrc_rate_rows.push(rate_row);
        }
        let mut rr = BTreeMap::new();
        rr.insert("rsrc_id".to_string(), r.uid.clone());
        rr.insert(
            "rsrc_short_name".to_string(),
            if r.initials.is_empty() {
                r.name.clone()
            } else {
                r.initials.clone()
            },
        );
        rr.insert("rsrc_name".to_string(), r.name.clone());
        rr.insert(
            "rsrc_type".to_string(),
            match r.rsrc_type.as_str() {
                "0" => "RT_Mat",
                "2" => "RT_Equip",
                _ => "RT_Labor",
            }
            .to_string(),
        );
        rr.insert(
            "def_qty_per_hr".to_string(),
            if r.max_units.is_empty() {
                "1".to_string()
            } else {
                r.max_units.clone()
            },
        );
        rsrc_rows.push(rr);
    }

    let mut tr_rows: Vec<BTreeMap<String, String>> = Vec::new();
    for a in &raw_assignments {
        if leaf.contains(&a.task_uid) && rsrc_ids.contains(&a.resource_uid) {
            let mut ar = BTreeMap::new();
            ar.insert("taskrsrc_id".to_string(), a.uid.clone());
            ar.insert("task_id".to_string(), a.task_uid.clone());
            ar.insert("proj_id".to_string(), pid.to_string());
            ar.insert("rsrc_id".to_string(), a.resource_uid.clone());
            ar.insert(
                "target_qty_per_hr".to_string(),
                if a.units.is_empty() {
                    "1".to_string()
                } else {
                    a.units.clone()
                },
            );
            tr_rows.push(ar);
        }
    }

    if sum_attrs > 0 {
        add_unmapped(format!(
            "{sum_attrs} extended attribute value(s) on summary tasks (user fields are read on activities only)"
        ));
    }
    if res_attrs > 0 {
        add_unmapped(format!(
            "{res_attrs} extended attribute value(s) on resources"
        ));
    }
    if bad_code > 0 {
        add_unmapped(format!(
            "{bad_code} outline code value(s) not in their code's value list (skipped)"
        ));
    }
    if other_baselines > 0 {
        add_unmapped(format!(
            "baselines 1-10 on {other_baselines} activities (only baseline 0 is read, as the baseline start / finish)"
        ));
    }
    if manual_tasks > 0 {
        add_unmapped(format!(
            "{manual_tasks} manually scheduled task(s) (imported as auto-scheduled CPM activities)"
        ));
    }
    if recurring_tasks > 0 {
        add_unmapped(format!(
            "{recurring_tasks} recurring task(s) (imported as standard activities without recurrence rule)"
        ));
    }
    if split_tasks > 0 {
        add_unmapped(format!(
            "{split_tasks} split task(s) (imported as continuous durations)"
        ));
    }

    let mut tables = BTreeMap::new();
    if !cal_rows.is_empty() {
        tables.insert(
            "CALENDAR".to_string(),
            make_table(
                &[
                    "clndr_id",
                    "clndr_name",
                    "clndr_type",
                    "default_flag",
                    "day_hr_cnt",
                    "clndr_data",
                ],
                cal_rows,
            ),
        );
    }
    tables.insert(
        "PROJECT".to_string(),
        make_table(
            &[
                "proj_id",
                "proj_short_name",
                "clndr_id",
                "plan_start_date",
                "plan_end_date",
                "scd_end_date",
                "last_recalc_date",
                "export_flag",
            ],
            vec![proj_row],
        ),
    );
    tables.insert(
        "SCHEDOPTIONS".to_string(),
        make_table(
            &[
                "proj_id",
                "sched_retained_logic",
                "sched_progress_override",
                "sched_calendar_on_relationship_lag",
                "sched_float_type",
                "sched_open_critical_flag",
            ],
            vec![sched_row],
        ),
    );
    tables.insert(
        "PROJWBS".to_string(),
        make_table(
            &[
                "wbs_id",
                "proj_id",
                "proj_node_flag",
                "wbs_short_name",
                "wbs_name",
                "parent_wbs_id",
            ],
            wbs_rows,
        ),
    );
    if !rsrc_rows.is_empty() {
        tables.insert(
            "RSRC".to_string(),
            make_table(
                &[
                    "rsrc_id",
                    "rsrc_short_name",
                    "rsrc_name",
                    "rsrc_type",
                    "def_qty_per_hr",
                ],
                rsrc_rows,
            ),
        );
    }
    if !task_rows.is_empty() {
        tables.insert(
            "TASK".to_string(),
            make_table(
                &[
                    "task_id",
                    "proj_id",
                    "wbs_id",
                    "clndr_id",
                    "task_code",
                    "task_name",
                    "task_type",
                    "status_code",
                    "target_drtn_hr_cnt",
                    "remain_drtn_hr_cnt",
                    "phys_complete_pct",
                    "msp_percent_complete",
                    "msp_start",
                    "suspend_date",
                    "resume_date",
                    "act_start_date",
                    "act_end_date",
                    "target_start_date",
                    "target_end_date",
                    "early_start_date",
                    "early_end_date",
                    "late_start_date",
                    "late_end_date",
                    "total_float_hr_cnt",
                    "cstr_type",
                    "cstr_date",
                ],
                task_rows,
            ),
        );
    }
    tables.insert(
        "TASKPRED".to_string(),
        make_table(
            &[
                "task_pred_id",
                "task_id",
                "pred_task_id",
                "proj_id",
                "pred_proj_id",
                "pred_type",
                "lag_hr_cnt",
            ],
            filtered_preds,
        ),
    );
    if !tr_rows.is_empty() {
        tables.insert(
            "TASKRSRC".to_string(),
            make_table(
                &[
                    "taskrsrc_id",
                    "task_id",
                    "proj_id",
                    "rsrc_id",
                    "target_qty_per_hr",
                ],
                tr_rows,
            ),
        );
    }
    if !udft_rows.is_empty() {
        tables.insert(
            "UDFTYPE".to_string(),
            make_table(
                &[
                    "udf_type_id",
                    "table_name",
                    "udf_type_name",
                    "udf_type_label",
                    "super_flag",
                    "logical_data_type",
                ],
                udft_rows,
            ),
        );
    }
    if !udfv_rows.is_empty() {
        tables.insert(
            "UDFVALUE".to_string(),
            make_table(
                &[
                    "udf_type_id",
                    "fk_id",
                    "proj_id",
                    "udf_date",
                    "udf_number",
                    "udf_text",
                    "udf_code_id",
                ],
                udfv_rows,
            ),
        );
    }
    if !actv_type_rows.is_empty() {
        tables.insert(
            "ACTVTYPE".to_string(),
            make_table(
                &[
                    "actv_code_type_id",
                    "actv_short_len",
                    "seq_num",
                    "actv_code_type",
                    "proj_id",
                    "wbs_id",
                    "actv_code_type_scope",
                ],
                actv_type_rows,
            ),
        );
    }
    if !actv_code_rows.is_empty() {
        tables.insert(
            "ACTVCODE".to_string(),
            make_table(
                &[
                    "actv_code_id",
                    "parent_actv_code_id",
                    "actv_code_type_id",
                    "actv_code_name",
                    "short_name",
                    "seq_num",
                ],
                actv_code_rows,
            ),
        );
    }
    if !tak_rows.is_empty() {
        tables.insert(
            "TASKACTV".to_string(),
            make_table(
                &["task_id", "actv_code_type_id", "actv_code_id", "proj_id"],
                tak_rows,
            ),
        );
    }
    if !rsrc_rate_rows.is_empty() {
        tables.insert(
            "RSRCRATE".to_string(),
            make_table(&["rsrc_rate_id", "rsrc_id", "cost_per_qty"], rsrc_rate_rows),
        );
    }
    if !memo_rows.is_empty() {
        let mut mt = BTreeMap::new();
        mt.insert("memo_type_id".to_string(), "1".to_string());
        mt.insert("memo_type".to_string(), "Notes".to_string());
        tables.insert(
            "MEMOTYPE".to_string(),
            make_table(&["memo_type_id", "memo_type"], vec![mt]),
        );
        tables.insert(
            "TASKMEMO".to_string(),
            make_table(
                &["memo_id", "memo_type_id", "proj_id", "task_id", "task_memo"],
                memo_rows,
            ),
        );
    }

    let header = MspHeader {
        raw: "ERMHDR\tMSP XML\t\tProject\t\t\t\tMS Project XML\t".to_string(),
        version: format!("MSP XML {save_version}"),
        date: String::new(),
        kind: "Project".to_string(),
        user: String::new(),
        db: String::new(),
        db_name: String::new(),
        product: "MS Project XML".to_string(),
        currency,
    };

    Ok(MspTablesResult {
        px: MspPx { header, tables },
        unmapped,
    })
}

// ---------------------------------------------------------------------------
// Fast MSPDI XML Writer (inverse of parse_mspxml_tables, matches writeMSPXML)
// ---------------------------------------------------------------------------

fn row_str<'a>(row: &'a BTreeMap<String, String>, key: &str) -> &'a str {
    row.get(key).map_or("", String::as_str)
}

fn row_num(row: &BTreeMap<String, String>, key: &str) -> f64 {
    row.get(key)
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|v| v.is_finite())
        .unwrap_or(0.0)
}

fn parse_clndr_shifts(seg: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut pos = 0;
    while let Some(rel) = seg[pos..].find("(s|") {
        let start = pos + rel + 3;
        let Some(end) = seg[start..].find(')') else {
            break;
        };
        let body = &seg[start..start + end];
        if let Some((s, f)) = body.split_once("|f|") {
            out.push((pad_hm(s), pad_hm(f)));
        }
        pos = start + end + 1;
    }
    out
}

fn pad_hm(s: &str) -> String {
    if let Some((h, m)) = s.split_once(':')
        && h.len() == 1
    {
        return format!("0{h}:{m}");
    }
    s.to_string()
}

struct CalParts {
    week: [Vec<(String, String)>; 8],
    holidays: Vec<(String, Vec<(String, String)>)>,
    has_days: bool,
}

fn parse_calendar_parts(clndr_data: &str) -> CalParts {
    let mut week: [Vec<(String, String)>; 8] = Default::default();
    let mut holidays = Vec::new();
    let dow = clndr_data.find("DaysOfWeek");
    let exc = clndr_data.find("Exceptions");
    let has_days = dow.is_some();
    if let Some(d_pos) = dow {
        let end = exc.filter(|&e| e > d_pos).unwrap_or(clndr_data.len());
        let block = &clndr_data[d_pos..end];
        let mut starts = [None; 8];
        for (d, slot) in starts.iter_mut().enumerate().skip(1) {
            let pat = format!("(0||{d}()(");
            *slot = block.find(&pat);
        }
        for d in 1..=7 {
            if let Some(st) = starts[d] {
                let next = starts[1..=7]
                    .iter()
                    .flatten()
                    .copied()
                    .filter(|&x| x > st)
                    .min()
                    .unwrap_or(block.len());
                week[d] = parse_clndr_shifts(&block[st..next]);
            }
        }
    }
    if let Some(e_pos) = exc {
        let body = &clndr_data[e_pos..];
        let mut hits: Vec<(usize, usize, i64)> = Vec::new();
        let mut p = 0;
        while let Some(rel) = body[p..].find("(d|") {
            let st = p + rel;
            if let Some(cl) = body[st + 3..].find(')') {
                if let Ok(ser) = body[st + 3..st + 3 + cl].parse::<i64>() {
                    hits.push((st, st + 3 + cl + 1, ser));
                }
                p = st + 3 + cl + 1;
            } else {
                break;
            }
        }
        for (i, &(_, after, ser)) in hits.iter().enumerate() {
            let end = hits.get(i + 1).map_or(body.len(), |h| h.0);
            let date = serial_to_iso(ser as f64);
            holidays.push((date, parse_clndr_shifts(&body[after..end])));
        }
    }
    CalParts {
        week,
        holidays,
        has_days,
    }
}

fn push_mdur(out: &mut String, h: f64) {
    let m = (h * 60.0).round().max(0.0) as i64;
    let _ = write!(out, "PT{}H{}M0S", m / 60, m % 60);
}

fn push_date_tag(out: &mut String, name: &str, val: &str) {
    if val.is_empty() {
        return;
    }
    let start_len = out.len();
    out.push('<');
    out.push_str(name);
    out.push('>');
    if push_msp_date(out, val) {
        out.push_str("</");
        out.push_str(name);
        out.push('>');
    } else {
        out.truncate(start_len);
    }
}

fn push_working_times(out: &mut String, shifts: &[(String, String)]) {
    for (s, f) in shifts {
        out.push_str("<WorkingTime><FromTime>");
        out.push_str(s);
        out.push_str(":00</FromTime><ToTime>");
        out.push_str(f);
        out.push_str(":00</ToTime></WorkingTime>");
    }
}

/// Write XER-shaped `MspPx` tables to MS Project XML (MSPDI) string matching `writeMSPXML`.
pub fn write_mspxml(px: &MspPx, msp: &MspWriteOpts) -> Result<MspWriteResult, String> {
    let empty: Vec<BTreeMap<String, String>> = Vec::new();
    let get_rows = |name: &str| -> &[BTreeMap<String, String>] {
        px.tables.get(name).map_or(&empty, |t| &t.rows)
    };

    let proj_rows = get_rows("PROJECT");
    let proj = proj_rows
        .iter()
        .find(|p| row_str(p, "export_flag") == "Y")
        .or_else(|| proj_rows.first())
        .ok_or_else(|| "no PROJECT row to write".to_string())?;
    let pid = row_str(proj, "proj_id");

    let mut tasks: Vec<&BTreeMap<String, String>> = get_rows("TASK")
        .iter()
        .filter(|t| row_str(t, "proj_id") == pid)
        .collect();
    tasks.sort_by(|a, b| {
        let an = row_num(a, "task_id");
        let bn = row_num(b, "task_id");
        an.total_cmp(&bn)
    });
    let mine: HashSet<&str> = tasks.iter().map(|t| row_str(t, "task_id")).collect();

    let mut warnings: Vec<MspWriteWarning> = Vec::new();
    let mut warn = |code: &str, ids: Vec<String>| {
        if !ids.is_empty() {
            warnings.push(MspWriteWarning {
                code: code.to_string(),
                ids,
            });
        }
    };

    // Calendars
    let cal_rows = get_rows("CALENDAR");
    let mut used_cals: HashSet<&str> = tasks
        .iter()
        .map(|t| row_str(t, "clndr_id"))
        .filter(|s| !s.is_empty())
        .collect();
    let proj_clndr = row_str(proj, "clndr_id");
    if !proj_clndr.is_empty() {
        used_cals.insert(proj_clndr);
    }
    let mut cals: Vec<&BTreeMap<String, String>> = cal_rows
        .iter()
        .filter(|c| used_cals.contains(row_str(c, "clndr_id")))
        .collect();
    let fallback_cal = {
        let mut m = BTreeMap::new();
        m.insert("clndr_id".to_string(), "1".to_string());
        m.insert("clndr_name".to_string(), "Standard".to_string());
        m.insert("day_hr_cnt".to_string(), "8".to_string());
        m.insert("clndr_data".to_string(), String::new());
        m
    };
    if cals.is_empty() {
        cals.push(&fallback_cal);
    }
    let cal_uids: HashSet<&str> = cals.iter().map(|c| row_str(c, "clndr_id")).collect();
    let def_cal = if cal_uids.contains(proj_clndr) {
        proj_clndr
    } else {
        row_str(cals[0], "clndr_id")
    };
    let hpd_of = |c: &BTreeMap<String, String>| {
        let v = row_num(c, "day_hr_cnt");
        if v > 0.0 { v } else { 8.0 }
    };
    let def_hpd = cals
        .iter()
        .find(|c| row_str(c, "clndr_id") == def_cal)
        .map_or(8.0, |c| hpd_of(c));
    let dur_fmt = if msp.dur_format == Some(5) { 5 } else { 7 };
    let lag_fmt = if msp.lag_format == Some(7) { 7 } else { 5 };

    let mut xml = String::with_capacity(tasks.len() * 640 + 4096);

    // Header
    let proj_name = {
        let n = row_str(proj, "proj_short_name");
        if n.is_empty() { "Project" } else { n }
    };
    xml.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Project xmlns=\"http://schemas.microsoft.com/project\"><SaveVersion>14</SaveVersion>");
    push_tag(&mut xml, "Name", proj_name);
    push_tag(&mut xml, "Title", proj_name);
    xml.push_str("<ScheduleFromStart>1</ScheduleFromStart>");
    push_date_tag(&mut xml, "StartDate", row_str(proj, "plan_start_date"));
    let fin_src = {
        let s = row_str(proj, "scd_end_date");
        if s.is_empty() {
            row_str(proj, "plan_end_date")
        } else {
            s
        }
    };
    push_date_tag(&mut xml, "FinishDate", fin_src);
    let cur = &px.header.currency;
    if cur.len() == 3 && cur.bytes().all(|b| b.is_ascii_uppercase()) {
        push_tag(&mut xml, "CurrencyCode", cur);
    }
    push_tag(&mut xml, "CalendarUID", def_cal);
    let mpd = msp
        .minutes_per_day
        .unwrap_or_else(|| (def_hpd * 60.0).round() as i64);
    let mpw = msp
        .minutes_per_week
        .unwrap_or_else(|| (def_hpd * 60.0 * 5.0).round() as i64);
    let dpm = msp.days_per_month.unwrap_or(20);
    let _ = write!(
        xml,
        "<DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime><MinutesPerDay>{mpd}</MinutesPerDay><MinutesPerWeek>{mpw}</MinutesPerWeek><DaysPerMonth>{dpm}</DaysPerMonth>"
    );
    let recalc = row_str(proj, "last_recalc_date");
    push_date_tag(&mut xml, "StatusDate", recalc);
    push_date_tag(&mut xml, "CurrentDate", recalc);

    // Calendars XML
    xml.push_str("<Calendars>");
    for c in &cals {
        let mut parts = parse_calendar_parts(row_str(c, "clndr_data"));
        let hpd = hpd_of(c);
        if !parts.has_days {
            for d in 2..=6 {
                parts.week[d] = if hpd >= 24.0 {
                    vec![("00:00".to_string(), "00:00".to_string())]
                } else {
                    vec![
                        ("08:00".to_string(), "12:00".to_string()),
                        ("13:00".to_string(), "17:00".to_string()),
                    ]
                };
            }
        }
        xml.push_str("<Calendar>");
        let cid = row_str(c, "clndr_id");
        push_tag(&mut xml, "UID", cid);
        let cname = row_str(c, "clndr_name");
        if cname.is_empty() {
            let _ = write!(xml, "<Name>Calendar {cid}</Name>");
        } else {
            push_tag(&mut xml, "Name", cname);
        }
        xml.push_str("<IsBaseCalendar>1</IsBaseCalendar><WeekDays>");
        for d in 1..=7 {
            let working = !parts.week[d].is_empty();
            let _ = write!(
                xml,
                "<WeekDay><DayType>{d}</DayType><DayWorking>{}</DayWorking>",
                if working { 1 } else { 0 }
            );
            if working {
                xml.push_str("<WorkingTimes>");
                push_working_times(&mut xml, &parts.week[d]);
                xml.push_str("</WorkingTimes>");
            }
            xml.push_str("</WeekDay>");
        }
        xml.push_str("</WeekDays>");
        if !parts.holidays.is_empty() {
            xml.push_str("<Exceptions>");
            for (hdate, hshifts) in &parts.holidays {
                let working = !hshifts.is_empty();
                let _ = write!(
                    xml,
                    "<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>{hdate}T00:00:00</FromDate><ToDate>{hdate}T23:59:00</ToDate></TimePeriod><Type>1</Type><DayWorking>{}</DayWorking>",
                    if working { 1 } else { 0 }
                );
                if working {
                    xml.push_str("<WorkingTimes>");
                    push_working_times(&mut xml, hshifts);
                    xml.push_str("</WorkingTimes>");
                }
                xml.push_str("</Exception>");
            }
            xml.push_str("</Exceptions>");
        }
        xml.push_str("</Calendar>");
    }
    xml.push_str("</Calendars>");

    // UIDs
    let mut uid_of: HashMap<&str, u64> = HashMap::with_capacity(tasks.len());
    let mut taken: HashSet<u64> = HashSet::with_capacity(tasks.len() + 32);
    taken.insert(0);
    let mut max_uid = 0u64;
    for t in &tasks {
        let tid = row_str(t, "task_id");
        if let Ok(n) = tid.parse::<u64>()
            && n > 0
            && taken.insert(n)
        {
            uid_of.insert(tid, n);
            if n > max_uid {
                max_uid = n;
            }
        }
    }
    let mut next_uid = max_uid + 1;
    let mut alloc_uid = || -> u64 {
        while !taken.insert(next_uid) {
            next_uid += 1;
        }
        let u = next_uid;
        next_uid += 1;
        u
    };
    for t in &tasks {
        let tid = row_str(t, "task_id");
        if !uid_of.contains_key(tid) {
            let u = alloc_uid();
            uid_of.insert(tid, u);
        }
    }

    // WBS tree
    let wbs_rows: Vec<&BTreeMap<String, String>> = get_rows("PROJWBS")
        .iter()
        .filter(|w| {
            let wp = row_str(w, "proj_id");
            wp == pid || wp.is_empty()
        })
        .collect();
    let root_wbs = wbs_rows
        .iter()
        .copied()
        .find(|w| row_str(w, "proj_node_flag") == "Y");
    let root_id = root_wbs.map_or("__root", |w| row_str(w, "wbs_id"));
    let known_wbs: HashSet<&str> = wbs_rows.iter().map(|w| row_str(w, "wbs_id")).collect();

    let mut kids_of_wbs: HashMap<&str, Vec<&BTreeMap<String, String>>> = HashMap::new();
    for &w in &wbs_rows {
        if let Some(rw) = root_wbs
            && std::ptr::eq(w, rw)
        {
            continue;
        }
        let p = row_str(w, "parent_wbs_id");
        let parent_key = if p.is_empty() {
            root_wbs.map_or("", |rw| row_str(rw, "wbs_id"))
        } else {
            p
        };
        kids_of_wbs.entry(parent_key).or_default().push(w);
    }
    for kids in kids_of_wbs.values_mut() {
        kids.sort_by(|a, b| row_num(a, "seq_num").total_cmp(&row_num(b, "seq_num")));
    }

    let mut tasks_by_wbs: HashMap<&str, Vec<&BTreeMap<String, String>>> = HashMap::new();
    for &t in &tasks {
        let wid = row_str(t, "wbs_id");
        let bucket = if known_wbs.contains(wid) {
            wid
        } else {
            root_id
        };
        tasks_by_wbs.entry(bucket).or_default().push(t);
    }

    let mut preds_by_task: HashMap<&str, Vec<&BTreeMap<String, String>>> = HashMap::new();
    let mut ext_only: Vec<String> = Vec::new();
    let mut ext_seen: HashSet<String> = HashSet::new();
    let code_by_id: HashMap<&str, &str> = tasks
        .iter()
        .map(|t| (row_str(t, "task_id"), row_str(t, "task_code")))
        .collect();
    for r in get_rows("TASKPRED") {
        let tid = row_str(r, "task_id");
        let pid_t = row_str(r, "pred_task_id");
        let in_t = mine.contains(tid);
        let in_p = mine.contains(pid_t);
        if in_t && in_p {
            preds_by_task.entry(tid).or_default().push(r);
        } else if in_t != in_p {
            let label = code_by_id
                .get(tid)
                .or_else(|| code_by_id.get(pid_t))
                .copied()
                .unwrap_or(tid)
                .to_string();
            if ext_seen.insert(label.clone()) {
                ext_only.push(label);
            }
        }
    }
    warn("msp-ext-links", ext_only);

    let loe_ids: Vec<String> = tasks
        .iter()
        .filter(|t| {
            let tt = row_str(t, "task_type");
            tt == "TT_LOE" || tt == "TT_WBS"
        })
        .map(|t| row_str(t, "task_code").to_string())
        .collect();
    warn("msp-loe", loe_ids);

    let soft_cstr: Vec<String> = tasks
        .iter()
        .filter(|t| {
            let ct = row_str(t, "cstr_type");
            ct == "CS_MSO" || ct == "CS_MEO" || !row_str(t, "cstr_type2").is_empty()
        })
        .map(|t| row_str(t, "task_code").to_string())
        .collect();
    warn("msp-constraint", soft_cstr);

    // Lag conversion
    let hpd_by_id: HashMap<&str, f64> = cals
        .iter()
        .map(|c| (row_str(c, "clndr_id"), hpd_of(c)))
        .collect();
    let hpd_for = |id: &str| hpd_by_id.get(id).copied().unwrap_or(def_hpd);
    let sched_opts = get_rows("SCHEDOPTIONS");
    let lag_rule = sched_opts
        .iter()
        .find(|o| row_str(o, "proj_id") == pid)
        .or_else(|| sched_opts.first())
        .map(|o| row_str(o, "sched_calendar_on_relationship_lag"))
        .filter(|s| !s.is_empty())
        .unwrap_or("rcal_Successor");
    let task_by_id: HashMap<&str, &BTreeMap<String, String>> =
        tasks.iter().map(|&t| (row_str(t, "task_id"), t)).collect();

    // Emit Tasks
    xml.push_str("<Tasks>");
    let mut seq_id = 0usize;
    let write_links = msp.links != Some(false);

    let write_leaf = |out: &mut String,
                      t: &BTreeMap<String, String>,
                      level: usize,
                      outline: &str,
                      seq: &mut usize| {
        *seq += 1;
        let tid = row_str(t, "task_id");
        let uid = uid_of.get(tid).copied().unwrap_or(0);
        let tt = row_str(t, "task_type");
        let mile = tt == "TT_Mile" || tt == "TT_FinMile";
        let status = row_str(t, "status_code");
        let tgt = row_num(t, "target_drtn_hr_cnt");
        let rem_str = row_str(t, "remain_drtn_hr_cnt");
        let rem = if status == "TK_Complete" {
            0.0
        } else if rem_str.is_empty() {
            tgt
        } else {
            row_num(t, "remain_drtn_hr_cnt")
        };
        let pct_str = row_str(t, "phys_complete_pct");
        let mut pct = if status == "TK_Complete" {
            100.0
        } else if !pct_str.is_empty() {
            row_num(t, "phys_complete_pct")
        } else if status == "TK_Active" && tgt > 0.0 {
            (100.0 * (1.0 - rem / tgt)).round().max(1.0)
        } else {
            0.0
        };
        if status == "TK_Active" && pct == 0.0 && tgt > 0.0 {
            pct = (100.0 * (1.0 - rem / tgt)).round().max(1.0);
        }
        if status == "TK_NotStart" {
            pct = 0.0;
        }
        if !row_str(t, "msp_percent_complete").is_empty() {
            pct = row_num(t, "msp_percent_complete");
        }
        let es = [
            row_str(t, "msp_start"),
            row_str(t, "early_start_date"),
            row_str(t, "restart_date"),
            row_str(t, "target_start_date"),
        ]
        .into_iter()
        .find(|s| !s.is_empty())
        .unwrap_or("");
        let ef = [
            row_str(t, "early_end_date"),
            row_str(t, "reend_date"),
            row_str(t, "target_end_date"),
        ]
        .into_iter()
        .find(|s| !s.is_empty())
        .unwrap_or("");
        let a_s = row_str(t, "act_start_date");
        let a_f = row_str(t, "act_end_date");
        let ct = row_str(t, "cstr_type");
        let as_deadline = msp.deadline && ct == "CS_MEOB";
        let cs: Option<u32> = if as_deadline {
            None
        } else {
            match ct {
                "CS_ALAP" => Some(1),
                "CS_MANDSTART" | "CS_MSO" => Some(2),
                "CS_MANDFIN" | "CS_MEO" => Some(3),
                "CS_MSOA" => Some(4),
                "CS_MSOB" => Some(5),
                "CS_MEOA" => Some(6),
                "CS_MEOB" => Some(7),
                _ => None,
            }
        };

        let _ = write!(out, "<Task><UID>{uid}</UID><ID>{}</ID>", *seq);
        push_tag(out, "Name", row_str(t, "task_name"));
        out.push_str("<Type>0</Type><IsNull>0</IsNull>");
        if msp.manual {
            out.push_str("<Manual>1</Manual>");
        }
        push_tag(out, "WBS", row_str(t, "task_code"));
        push_tag(out, "OutlineNumber", outline);
        let _ = write!(out, "<OutlineLevel>{level}</OutlineLevel>");
        push_date_tag(out, "Start", es);
        push_date_tag(out, "Finish", ef);
        out.push_str("<Duration>");
        push_mdur(out, if mile { 0.0 } else { tgt });
        out.push_str("</Duration>");
        if msp.manual {
            push_date_tag(out, "ManualStart", es);
            push_date_tag(out, "ManualFinish", ef);
            out.push_str("<ManualDuration>");
            push_mdur(out, if mile { 0.0 } else { tgt });
            out.push_str("</ManualDuration>");
        }
        let _ = write!(
            out,
            "<DurationFormat>{dur_fmt}</DurationFormat><Milestone>{}</Milestone><Summary>0</Summary>",
            if mile { 1 } else { 0 }
        );
        push_date_tag(out, "EarlyStart", row_str(t, "early_start_date"));
        push_date_tag(out, "EarlyFinish", row_str(t, "early_end_date"));
        push_date_tag(out, "LateStart", row_str(t, "late_start_date"));
        push_date_tag(out, "LateFinish", row_str(t, "late_end_date"));
        let tf_str = row_str(t, "total_float_hr_cnt");
        if !tf_str.is_empty() {
            let slack = (row_num(t, "total_float_hr_cnt") * 600.0).round() as i64;
            let _ = write!(out, "<TotalSlack>{slack}</TotalSlack>");
        }
        let _ = write!(out, "<PercentComplete>{}</PercentComplete>", fmt_num(pct));
        push_date_tag(out, "ActualStart", a_s);
        push_date_tag(out, "ActualFinish", a_f);
        push_date_tag(out, "Stop", row_str(t, "suspend_date"));
        push_date_tag(out, "Resume", row_str(t, "resume_date"));
        out.push_str("<RemainingDuration>");
        push_mdur(out, if mile { 0.0 } else { rem });
        out.push_str("</RemainingDuration>");
        let _ = write!(out, "<ConstraintType>{}</ConstraintType>", cs.unwrap_or(0));
        let tcal = row_str(t, "clndr_id");
        if cal_uids.contains(tcal) {
            push_tag(out, "CalendarUID", tcal);
        }
        if let Some(cval) = cs
            && cval != 1
        {
            push_date_tag(out, "ConstraintDate", row_str(t, "cstr_date"));
        }
        if as_deadline {
            push_date_tag(out, "Deadline", row_str(t, "cstr_date"));
        }
        if let Some(&cost_val) = msp.costs.get(row_str(t, "task_code")) {
            let c100 = (cost_val * 100.0).round() as i64;
            let _ = write!(out, "<Cost>{c100}</Cost>");
        }
        let _ = write!(
            out,
            "<PhysicalPercentComplete>{}</PhysicalPercentComplete>",
            if pct_str.is_empty() {
                fmt_num(pct)
            } else {
                fmt_num(row_num(t, "phys_complete_pct"))
            }
        );
        if write_links && let Some(plinks) = preds_by_task.get(tid) {
            for r in plinks {
                let p_uid = uid_of.get(row_str(r, "pred_task_id")).copied().unwrap_or(0);
                let ltype = match row_str(r, "pred_type") {
                    "PR_FF" => 0,
                    "PR_SF" => 2,
                    "PR_SS" => 3,
                    _ => 1,
                };
                let base_h = match lag_rule {
                    "rcal_Predecessor" => task_by_id
                        .get(row_str(r, "pred_task_id"))
                        .map_or(def_hpd, |pt| hpd_for(row_str(pt, "clndr_id"))),
                    "rcal_24hr" => 24.0,
                    "rcal_Project" => hpd_for(proj_clndr),
                    _ => hpd_for(tcal),
                };
                let lag_h = row_num(r, "lag_hr_cnt") / base_h * hpd_for(tcal);
                let link_lag = (lag_h * 600.0).round() as i64;
                let _ = write!(
                    out,
                    "<PredecessorLink><PredecessorUID>{p_uid}</PredecessorUID><Type>{ltype}</Type><LinkLag>{link_lag}</LinkLag><LagFormat>{lag_fmt}</LagFormat></PredecessorLink>"
                );
            }
        }
        let mut notes_by_task: HashMap<&str, Vec<&str>> = HashMap::new();
        for m in get_rows("TASKMEMO") {
            let tid = row_str(m, "task_id");
            let body = row_str(m, "task_memo").trim();
            if !tid.is_empty() && !body.is_empty() {
                notes_by_task.entry(tid).or_default().push(body);
            }
        }
        let bl_s = row_str(t, "target_start_date");
        let bl_f = row_str(t, "target_end_date");
        if !bl_s.is_empty() || !bl_f.is_empty() {
            out.push_str("<Baseline><Number>0</Number>");
            push_date_tag(out, "Start", bl_s);
            push_date_tag(out, "Finish", bl_f);
            out.push_str("</Baseline>");
        }
        if let Some(ns) = notes_by_task.get(tid) {
            let joined = ns.join("\n");
            push_tag(out, "Notes", &joined);
        }
        out.push_str("</Task>");
    };

    // Iterative DFS over WBS tree
    struct Frame<'a> {
        wbs: Option<&'a BTreeMap<String, String>>,
        level: usize,
        outline: String,
    }
    let mut stack: Vec<Frame<'_>> = vec![Frame {
        wbs: root_wbs,
        level: 0,
        outline: String::new(),
    }];
    let mut reached: HashSet<&str> = HashSet::new();

    while let Some(frame) = stack.pop() {
        let is_root = match (frame.wbs, root_wbs) {
            (None, _) => true,
            (Some(w), Some(rw)) => std::ptr::eq(w, rw),
            _ => false,
        };
        let node_id = if is_root {
            root_id
        } else {
            frame.wbs.map_or(root_id, |w| row_str(w, "wbs_id"))
        };
        reached.insert(node_id);

        let name = if is_root {
            proj_name
        } else {
            let wn = frame.wbs.map_or("", |w| row_str(w, "wbs_name"));
            if wn.is_empty() {
                frame.wbs.map_or("", |w| row_str(w, "wbs_short_name"))
            } else {
                wn
            }
        };
        let uid = if is_root { 0 } else { alloc_uid() };
        seq_id += 1;
        let _ = write!(xml, "<Task><UID>{uid}</UID><ID>{seq_id}</ID>");
        push_tag(&mut xml, "Name", name);
        xml.push_str("<Type>0</Type><IsNull>0</IsNull>");
        if !is_root {
            let ws = frame.wbs.map_or("", |w| row_str(w, "wbs_short_name"));
            let wbs_val = if ws.is_empty() { name } else { ws };
            push_tag(&mut xml, "WBS", wbs_val);
        }
        let ol = if frame.outline.is_empty() {
            "0"
        } else {
            frame.outline.as_str()
        };
        push_tag(&mut xml, "OutlineNumber", ol);
        let _ = write!(
            xml,
            "<OutlineLevel>{}</OutlineLevel><Milestone>0</Milestone><Summary>1</Summary></Task>",
            frame.level
        );

        let mut n = 0usize;
        if let Some(ts) = tasks_by_wbs.get(node_id) {
            for &t in ts {
                n += 1;
                let ol_t = if frame.outline.is_empty() {
                    n.to_string()
                } else {
                    format!("{}.{n}", frame.outline)
                };
                write_leaf(&mut xml, t, frame.level + 1, &ol_t, &mut seq_id);
            }
        }
        if let Some(kids) = kids_of_wbs.get(node_id) {
            let mut child_frames = Vec::with_capacity(kids.len());
            for &c in kids {
                n += 1;
                let ol_c = if frame.outline.is_empty() {
                    n.to_string()
                } else {
                    format!("{}.{n}", frame.outline)
                };
                child_frames.push(Frame {
                    wbs: Some(c),
                    level: frame.level + 1,
                    outline: ol_c,
                });
            }
            for cf in child_frames.into_iter().rev() {
                stack.push(cf);
            }
        }
    }

    // Orphaned tasks
    let mut on = 0usize;
    for &t in &tasks {
        let wid = row_str(t, "wbs_id");
        let bucket = if known_wbs.contains(wid) {
            wid
        } else {
            root_id
        };
        if !reached.contains(bucket) {
            on += 1;
            let ol = format!("x{on}");
            write_leaf(&mut xml, t, 1, &ol, &mut seq_id);
        }
    }
    xml.push_str("</Tasks>");

    // Resources and Assignments
    if msp.resources != Some(false) {
        let asg: Vec<&BTreeMap<String, String>> = get_rows("TASKRSRC")
            .iter()
            .filter(|x| mine.contains(row_str(x, "task_id")) && !row_str(x, "rsrc_id").is_empty())
            .collect();
        let rids: HashSet<&str> = asg.iter().map(|x| row_str(x, "rsrc_id")).collect();
        let rsrc: Vec<&BTreeMap<String, String>> = get_rows("RSRC")
            .iter()
            .filter(|r| rids.contains(row_str(r, "rsrc_id")))
            .collect();
        if !rsrc.is_empty() {
            xml.push_str("<Resources>");
            for (i, r) in rsrc.iter().enumerate() {
                xml.push_str("<Resource>");
                push_tag(&mut xml, "UID", row_str(r, "rsrc_id"));
                let _ = write!(xml, "<ID>{}</ID>", i + 1);
                let rname = {
                    let n = row_str(r, "rsrc_name");
                    if n.is_empty() {
                        row_str(r, "rsrc_short_name")
                    } else {
                        n
                    }
                };
                push_tag(&mut xml, "Name", rname);
                let rtype = match row_str(r, "rsrc_type") {
                    "RT_Mat" => 0,
                    "RT_Equip" => 2,
                    _ => 1,
                };
                let _ = write!(xml, "<Type>{rtype}</Type>");
                push_tag(&mut xml, "Initials", row_str(r, "rsrc_short_name"));
                let max_u = {
                    let u = row_str(r, "def_qty_per_hr");
                    if u.is_empty() { "1" } else { u }
                };
                push_tag(&mut xml, "MaxUnits", max_u);
                if let Some(rate_row) = get_rows("RSRCRATE")
                    .iter()
                    .find(|rr| row_str(rr, "rsrc_id") == row_str(r, "rsrc_id"))
                {
                    let sr = row_str(rate_row, "cost_per_qty");
                    if !sr.is_empty() && row_num(rate_row, "cost_per_qty") > 0.0 {
                        push_tag(&mut xml, "StandardRate", sr);
                    }
                }
                xml.push_str("</Resource>");
            }
            xml.push_str("</Resources>");
        }
        let known_r: HashSet<&str> = rsrc.iter().map(|r| row_str(r, "rsrc_id")).collect();
        let valid_asg: Vec<&BTreeMap<String, String>> = asg
            .into_iter()
            .filter(|x| known_r.contains(row_str(x, "rsrc_id")))
            .collect();
        if !valid_asg.is_empty() {
            xml.push_str("<Assignments>");
            for (i, x) in valid_asg.iter().enumerate() {
                xml.push_str("<Assignment>");
                let auid = row_str(x, "taskrsrc_id");
                if auid.is_empty() {
                    let _ = write!(xml, "<UID>{}</UID>", i + 1);
                } else {
                    push_tag(&mut xml, "UID", auid);
                }
                let tuid = uid_of.get(row_str(x, "task_id")).copied().unwrap_or(0);
                let _ = write!(xml, "<TaskUID>{tuid}</TaskUID>");
                push_tag(&mut xml, "ResourceUID", row_str(x, "rsrc_id"));
                let units = {
                    let u = row_str(x, "target_qty_per_hr");
                    if u.is_empty() { "1" } else { u }
                };
                push_tag(&mut xml, "Units", units);
                xml.push_str("</Assignment>");
            }
            xml.push_str("</Assignments>");
        }
    }

    xml.push_str("</Project>");
    let _ = days_from_civil(2027, 1, 1);

    Ok(MspWriteResult { xml, warnings })
}

#[cfg(test)]
mod tests {
    use super::parse_mspxml_tables;

    #[test]
    fn reports_unsupported_msp_features_as_unmapped_warnings() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>MSP Feature Test</Name>
  <StartDate>2026-01-05T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars>
    <Calendar>
      <UID>1</UID>
      <Name>Standard</Name>
      <IsBaseCalendar>1</IsBaseCalendar>
    </Calendar>
  </Calendars>
  <Tasks>
    <Task>
      <UID>1</UID><ID>1</ID><Name>Manual Recurring Split</Name>
      <Summary>0</Summary><OutlineLevel>1</OutlineLevel>
      <Duration>PT16H0M0S</Duration>
      <Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish>
      <Manual>1</Manual>
      <Recurring>1</Recurring>
      <SplitParts><SplitPart><Start>2026-01-05T08:00:00</Start></SplitPart></SplitParts>
      <Baseline><Number>2</Number><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish></Baseline>
    </Task>
  </Tasks>
</Project>"#;
        let parsed = parse_mspxml_tables(xml).expect("parse msp xml");
        assert!(
            parsed
                .unmapped
                .iter()
                .any(|u| u.contains("manually scheduled")),
            "unmapped={:?}",
            parsed.unmapped
        );
        assert!(
            parsed.unmapped.iter().any(|u| u.contains("recurring task")),
            "unmapped={:?}",
            parsed.unmapped
        );
        assert!(
            parsed.unmapped.iter().any(|u| u.contains("split task")),
            "unmapped={:?}",
            parsed.unmapped
        );
        assert!(
            parsed.unmapped.iter().any(|u| u.contains("baselines 1-10")),
            "unmapped={:?}",
            parsed.unmapped
        );
    }
}
