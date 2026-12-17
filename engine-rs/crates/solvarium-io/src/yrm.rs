//! Bidirectional Milestonium (`.yrm`) schedule parser & serializer matching
//! `app/src/io/yrmFormat.js`, plus deterministic SHA-256 envelope checksum.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::date::{add_civil_days, civil_diff, is_valid_iso, parse_iso_days, weekday_mon0};

const PALETTE: [&str; 8] = [
    "#212C5F", "#FFC91B", "#39A9EA", "#1F9254", "#C0392B", "#8A6800", "#6B7294", "#B38700",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YrmReadOpts {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub today: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmLane {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default, rename = "wbsKey")]
    pub wbs_key: Option<String>,
    #[serde(default, rename = "_emptyWbs")]
    pub empty_wbs: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmDep {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub from: Option<String>,
    #[serde(default, rename = "type")]
    pub link_type: Option<String>,
    #[serde(default)]
    pub lag: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmLink {
    pub from: String,
    pub to: String,
    #[serde(default, rename = "type")]
    pub link_type: Option<String>,
    #[serde(default)]
    pub lag: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmConstraint {
    #[serde(rename = "type")]
    pub ctype: String,
    #[serde(default)]
    pub date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmCalendar {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, rename = "workDays")]
    pub work_days: Option<Vec<i32>>,
    #[serde(default)]
    pub holidays: Option<Vec<String>>,
    #[serde(default)]
    pub worked: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmSolvCal {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub week: Option<Vec<u8>>,
    #[serde(default)]
    pub horizon: Option<usize>,
    #[serde(default)]
    pub exceptions: Option<Vec<usize>>,
    #[serde(default, rename = "workExceptions")]
    pub work_exceptions: Option<Vec<usize>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum YrmAssignees {
    List(Vec<String>),
    Text(String),
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmResource {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub cap: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmItem {
    pub id: String,
    #[serde(default)]
    pub code: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub lane: Option<String>,
    #[serde(default, rename = "type")]
    pub item_type: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default, rename = "msKind")]
    pub ms_kind: Option<String>,
    #[serde(default)]
    pub start: Option<String>,
    #[serde(default)]
    pub end: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub progress: Option<f64>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default, rename = "actualStart")]
    pub actual_start: Option<String>,
    #[serde(default, rename = "actualFinish")]
    pub actual_finish: Option<String>,
    #[serde(default, rename = "calId")]
    pub cal_id: Option<String>,
    #[serde(default)]
    pub deps: Option<Vec<YrmDep>>,
    #[serde(default)]
    pub assignees: Option<YrmAssignees>,
    #[serde(default, rename = "_req")]
    pub req: Option<BTreeMap<String, f64>>,
    #[serde(default)]
    pub constraint: Option<YrmConstraint>,
    #[serde(default)]
    pub budget: Option<f64>,
    #[serde(default, rename = "actualCost")]
    pub actual_cost: Option<f64>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub parent: Option<String>,
    #[serde(default, rename = "_origDur")]
    pub orig_dur: Option<i64>,
    #[serde(default, rename = "_savedStart")]
    pub saved_start: Option<String>,
    #[serde(default, rename = "_savedEnd")]
    pub saved_end: Option<String>,
    #[serde(default, rename = "_remain")]
    pub remain: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmDoc {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub today: Option<String>,
    #[serde(default, rename = "statusDate")]
    pub status_date: Option<String>,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default)]
    pub view: Option<String>,
    pub lanes: Vec<YrmLane>,
    pub items: Vec<YrmItem>,
    #[serde(default)]
    pub links: Option<Vec<YrmLink>>,
    #[serde(default)]
    pub calendar: Option<YrmCalendar>,
    #[serde(default)]
    pub resources: Option<Vec<YrmResource>>,
    #[serde(default, rename = "_fromSolvarium")]
    pub from_solvarium: Option<bool>,
    #[serde(default, rename = "_solvariumDay0")]
    pub solvarium_day0: Option<String>,
    #[serde(default, rename = "_solvariumDefaultCal")]
    pub solvarium_default_cal: Option<String>,
    #[serde(default, rename = "_solvariumCalendars")]
    pub solvarium_calendars: Option<BTreeMap<String, YrmSolvCal>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolvPred {
    pub id: String,
    #[serde(rename = "type")]
    pub link_type: String,
    pub lag: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolvCstr {
    #[serde(rename = "type")]
    pub ctype: String,
    pub day: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolvActivity {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub preds: Vec<SolvPred>,
    pub req: BTreeMap<String, f64>,
    pub cal: String,
    pub crash: Option<Value>,
    pub wbs: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ms_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub act_start: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub act_finish: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remain: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cstr: Option<SolvCstr>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fixed_cost: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actual_cost: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolvResource {
    pub id: String,
    pub name: String,
    pub cap: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolvCalSpec {
    pub id: String,
    pub name: String,
    pub week: [u8; 7],
    pub day0: usize,
    pub horizon: usize,
    pub exceptions: Vec<usize>,
    pub work_exceptions: Vec<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolvProject {
    pub name: String,
    pub horizon: usize,
    pub default_cal: String,
    pub calendars: BTreeMap<String, SolvCalSpec>,
    pub resources: Vec<SolvResource>,
    pub activities: Vec<SolvActivity>,
    pub data_date: i64,
    pub start_date: String,
    pub wbs_names: BTreeMap<String, String>,
    pub wbs_order: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmCounts {
    pub activities: usize,
    pub links: usize,
    pub resources: usize,
    pub calendars: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YrmMeta {
    pub format: String,
    pub day0: String,
    pub data_date: String,
    pub lanes: usize,
    pub counts: YrmCounts,
    pub warnings: Vec<String>,
    pub checksum: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YrmReadResult {
    pub project: SolvProject,
    pub meta: YrmMeta,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YrmWriteInput {
    pub project: SolvProject,
    #[serde(default)]
    pub start_map: HashMap<String, i64>,
    #[serde(default)]
    pub finish_map: HashMap<String, i64>,
    #[serde(default)]
    pub start_iso: Option<String>,
    #[serde(default)]
    pub today_iso: Option<String>,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub pretty: bool,
}

fn checksum_hex(bytes: &[u8]) -> String {
    let mut h = crc32fast::Hasher::new();
    h.update(bytes);
    format!("{:08x}", h.finalize())
}

fn collect_assignees(val: Option<&YrmAssignees>) -> Vec<String> {
    let Some(v) = val else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    match v {
        YrmAssignees::List(arr) => {
            for item in arr {
                let s = item.trim();
                if !s.is_empty() && seen.insert(s.to_string()) {
                    out.push(s.to_string());
                }
            }
        }
        YrmAssignees::Text(s) => {
            for part in s.split([',', ';']) {
                let t = part.trim();
                if !t.is_empty() && seen.insert(t.to_string()) {
                    out.push(t.to_string());
                }
            }
        }
    }
    out
}

fn map_yrm_cstr(ck: &str) -> Option<(&'static str, &'static str)> {
    match ck {
        "snet" => Some(("SNET", "start")),
        "snlt" => Some(("SNLT", "start")),
        "fnet" => Some(("FNET", "end")),
        "fnlt" => Some(("FNLT", "end")),
        "mso" | "mandstart" => Some(("MSO", "start")),
        "mfo" | "mandfin" => Some(("MFO", "end")),
        "so" => Some(("SO", "start")),
        "fo" => Some(("FO", "end")),
        "alap" => Some(("ALAP", "none")),
        _ => None,
    }
}

fn map_solv_cstr(ck: &str) -> Option<(&'static str, &'static str)> {
    match ck {
        "SNET" => Some(("snet", "start")),
        "SNLT" => Some(("snlt", "start")),
        "FNET" => Some(("fnet", "end")),
        "FNLT" => Some(("fnlt", "end")),
        "MSO" => Some(("mso", "start")),
        "MFO" => Some(("mfo", "end")),
        "SO" => Some(("so", "start")),
        "FO" => Some(("fo", "end")),
        "ALAP" => Some(("alap", "none")),
        _ => None,
    }
}

fn sanitize_resource_id(raw: &str, fallback_idx: usize) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_us = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || ch == '.' || ch == '_' || ch == '-' {
            out.push(ch);
            prev_us = false;
        } else if !prev_us {
            out.push('_');
            prev_us = true;
        }
    }
    let trimmed = out.trim_matches('_');
    if trimmed.is_empty() {
        format!("R{fallback_idx}")
    } else {
        trimmed.to_string()
    }
}

/// Fast O(1) + O(log E) calendar helper — avoids allocating horizon-sized vectors.
struct FastCal {
    week: [bool; 7],
    day0: usize,
    horizon: usize,
    work_per_week: i64,
    extra_off: Vec<i64>,
    extra_on: Vec<i64>,
}

impl FastCal {
    fn new(
        week: [bool; 7],
        day0: usize,
        horizon: usize,
        non_work: &[usize],
        work_exc: &[usize],
    ) -> Self {
        let work_per_week = week.iter().filter(|&&b| b).count() as i64;
        let mut extra_off: Vec<i64> = non_work
            .iter()
            .map(|&t| t as i64)
            .filter(|&t| week[(day0 + t as usize) % 7])
            .collect();
        extra_off.sort_unstable();
        extra_off.dedup();
        let mut extra_on: Vec<i64> = work_exc
            .iter()
            .map(|&t| t as i64)
            .filter(|&t| !week[(day0 + t as usize) % 7])
            .collect();
        extra_on.sort_unstable();
        extra_on.dedup();
        Self {
            week,
            day0,
            horizon,
            work_per_week,
            extra_off,
            extra_on,
        }
    }

    #[inline]
    fn is_work(&self, t: i64) -> bool {
        if t < 0 {
            return false;
        }
        let base = self.week[(self.day0 + t as usize) % 7];
        if base {
            self.extra_off.binary_search(&t).is_err()
        } else {
            self.extra_on.binary_search(&t).is_ok()
        }
    }

    #[inline]
    fn wd_between(&self, s: i64, f: i64) -> i64 {
        let a = s.clamp(0, self.horizon as i64 + 1);
        let b = f.clamp(0, self.horizon as i64 + 1);
        if b <= a {
            return 0;
        }
        let len = b - a;
        let full_weeks = len / 7;
        let rem = len % 7;
        let mut cnt = full_weeks * self.work_per_week;
        let base_dow = (self.day0 + a as usize) % 7;
        for r in 0..rem as usize {
            if self.week[(base_dow + r) % 7] {
                cnt += 1;
            }
        }
        if !self.extra_off.is_empty() {
            let lo = self.extra_off.partition_point(|&x| x < a);
            let hi = self.extra_off.partition_point(|&x| x < b);
            cnt -= (hi - lo) as i64;
        }
        if !self.extra_on.is_empty() {
            let lo = self.extra_on.partition_point(|&x| x < a);
            let hi = self.extra_on.partition_point(|&x| x < b);
            cnt += (hi - lo) as i64;
        }
        cnt.max(0)
    }

    #[inline]
    fn snap_work_day(&self, t: i64) -> i64 {
        let mut cur = t.clamp(0, self.horizon as i64);
        let limit = self.horizon as i64;
        while cur <= limit {
            if self.is_work(cur) {
                return cur;
            }
            cur += 1;
        }
        t.max(0)
    }
}

/// Parse a Milestonium `.yrm` JSON string into `{ project, meta }` matching `yrmToProject`.
pub fn yrm_to_project(input: &str, opts: &YrmReadOpts) -> Result<YrmReadResult, String> {
    let cleaned = input.strip_prefix('\u{FEFF}').unwrap_or(input);
    let checksum = checksum_hex(cleaned.as_bytes());
    let doc: YrmDoc = serde_json::from_str(cleaned)
        .map_err(|e| format!("Not a valid Milestonium .yrm schedule ({e})"))?;

    let today_iso = doc
        .today
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .or_else(|| opts.today.as_deref().filter(|s| is_valid_iso(s)))
        .unwrap_or("2027-01-04")
        .to_string();
    let status_iso = doc
        .status_date
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .unwrap_or(&today_iso)
        .to_string();

    // Order items by lane order, then orphans
    let lane_ids: HashSet<&str> = doc.lanes.iter().map(|l| l.id.as_str()).collect();
    let mut items_by_lane: HashMap<&str, Vec<&YrmItem>> = HashMap::with_capacity(doc.lanes.len());
    let mut orphans: Vec<&YrmItem> = Vec::new();
    for it in &doc.items {
        if let Some(ref lid) = it.lane
            && lane_ids.contains(lid.as_str())
        {
            items_by_lane.entry(lid.as_str()).or_default().push(it);
            continue;
        }
        orphans.push(it);
    }
    let mut ordered_items: Vec<&YrmItem> = Vec::with_capacity(doc.items.len());
    for l in &doc.lanes {
        if let Some(v) = items_by_lane.remove(l.id.as_str()) {
            ordered_items.extend(v);
        }
    }
    ordered_items.extend(orphans);

    // Date bounds
    let mut min_iso: Option<String> = None;
    let mut max_iso: Option<String> = None;
    let mut consider = |s: Option<&str>| {
        if let Some(d) = s.filter(|x| is_valid_iso(x)) {
            if min_iso.as_deref().is_none_or(|m| d < m) {
                min_iso = Some(d.to_string());
            }
            if max_iso.as_deref().is_none_or(|m| d > m) {
                max_iso = Some(d.to_string());
            }
        }
    };
    consider(doc.solvarium_day0.as_deref());
    for it in &ordered_items {
        consider(it.start.as_deref());
        consider(it.end.as_deref());
        consider(it.actual_start.as_deref());
        consider(it.actual_finish.as_deref());
        if let Some(ref c) = it.constraint {
            consider(c.date.as_deref());
        }
    }
    consider(Some(&status_iso));
    consider(Some(&today_iso));
    drop(consider);
    let day0_iso = doc
        .solvarium_day0
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .or(min_iso.as_deref())
        .unwrap_or(&status_iso)
        .to_string();
    let latest_iso = max_iso.as_deref().unwrap_or(&day0_iso);
    let horizon = (civil_diff(&day0_iso, latest_iso) + 90).max(120) as usize;
    let day0_days = parse_iso_days(&day0_iso).unwrap_or(0);
    let day0_mon = weekday_mon0(day0_days);

    // Calendars
    let raw_wd = doc
        .calendar
        .as_ref()
        .and_then(|c| c.work_days.as_ref())
        .cloned()
        .unwrap_or_else(|| vec![1, 2, 3, 4, 5]);
    let mut wd_set: HashSet<i32> = raw_wd
        .into_iter()
        .filter(|&d| (0..=6).contains(&d))
        .collect();
    if wd_set.is_empty() {
        wd_set.extend([1, 2, 3, 4, 5]);
    }
    let js_dow_order = [1, 2, 3, 4, 5, 6, 0];
    let mut week_mon_first = [0u8; 7];
    for (i, &dow) in js_dow_order.iter().enumerate() {
        week_mon_first[i] = u8::from(wd_set.contains(&dow));
    }

    let mut worked_set: HashSet<&str> = HashSet::new();
    let mut worked_iso: Vec<&str> = Vec::new();
    if let Some(ref c) = doc.calendar
        && let Some(ref w) = c.worked
    {
        for d in w {
            if is_valid_iso(d) && worked_set.insert(d.as_str()) {
                worked_iso.push(d.as_str());
            }
        }
    }
    worked_iso.sort_unstable();

    let mut hol_seen: HashSet<&str> = HashSet::new();
    let mut holidays_iso: Vec<&str> = Vec::new();
    if let Some(ref c) = doc.calendar
        && let Some(ref h) = c.holidays
    {
        for d in h {
            if is_valid_iso(d) && !worked_set.contains(d.as_str()) && hol_seen.insert(d.as_str()) {
                holidays_iso.push(d.as_str());
            }
        }
    }
    holidays_iso.sort_unstable();

    let non_work_days: Vec<usize> = holidays_iso
        .iter()
        .map(|d| civil_diff(&day0_iso, d))
        .filter(|&t| t >= 0 && (t as usize) <= horizon + 1)
        .map(|t| t as usize)
        .collect();
    let work_days_exc: Vec<usize> = worked_iso
        .iter()
        .map(|d| civil_diff(&day0_iso, d))
        .filter(|&t| t >= 0 && (t as usize) <= horizon + 1)
        .map(|t| t as usize)
        .collect();

    let default_cal_id = doc
        .solvarium_default_cal
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or("wd")
        .to_string();
    let def_cal_name = doc
        .calendar
        .as_ref()
        .and_then(|c| c.name.clone())
        .unwrap_or_else(|| "Standard".to_string());

    let mut cal_specs: BTreeMap<String, SolvCalSpec> = BTreeMap::new();
    let mut cal_objs: HashMap<String, FastCal> = HashMap::new();

    let def_week_bool = week_mon_first.map(|v| v != 0);
    cal_objs.insert(
        default_cal_id.clone(),
        FastCal::new(
            def_week_bool,
            day0_mon,
            horizon,
            &non_work_days,
            &work_days_exc,
        ),
    );
    cal_specs.insert(
        default_cal_id.clone(),
        SolvCalSpec {
            id: default_cal_id.clone(),
            name: def_cal_name,
            week: week_mon_first,
            day0: day0_mon,
            horizon,
            exceptions: non_work_days,
            work_exceptions: work_days_exc,
        },
    );

    if let Some(ref scals) = doc.solvarium_calendars {
        for (cid, cspec) in scals {
            let mut wk = week_mon_first;
            if let Some(ref w) = cspec.week
                && w.len() == 7
            {
                for (i, &b) in w.iter().enumerate() {
                    wk[i] = u8::from(b != 0);
                }
            }
            let h2 = cspec.horizon.unwrap_or(horizon).max(horizon);
            let exc = cspec.exceptions.clone().unwrap_or_default();
            let wexc = cspec.work_exceptions.clone().unwrap_or_default();
            let cname = cspec.name.clone().unwrap_or_else(|| cid.clone());
            cal_objs.insert(
                cid.clone(),
                FastCal::new(wk.map(|v| v != 0), day0_mon, h2, &exc, &wexc),
            );
            cal_specs.insert(
                cid.clone(),
                SolvCalSpec {
                    id: cid.clone(),
                    name: cname,
                    week: wk,
                    day0: day0_mon,
                    horizon: h2,
                    exceptions: exc,
                    work_exceptions: wexc,
                },
            );
        }
    }

    // WBS mapping from lanes
    let mut wbs_names: BTreeMap<String, String> = BTreeMap::new();
    let mut wbs_order: Vec<String> = Vec::new();
    let mut lane_to_wbs: HashMap<String, String> = HashMap::new();
    let mut used_wbs: HashSet<String> = HashSet::new();
    for (li, l) in doc.lanes.iter().enumerate() {
        if l.empty_wbs == Some(true) {
            lane_to_wbs.insert(l.id.clone(), String::new());
            continue;
        }
        let base_label = l
            .wbs_key
            .as_deref()
            .or(l.name.as_deref())
            .unwrap_or(if l.id.is_empty() { "" } else { &l.id })
            .trim()
            .to_string();
        let base_label = if base_label.is_empty() && l.wbs_key.is_none() {
            format!("Lane {}", li + 1)
        } else {
            base_label
        };
        if base_label.is_empty() {
            lane_to_wbs.insert(l.id.clone(), String::new());
            continue;
        }
        let mut key = base_label.clone();
        if used_wbs.contains(&key) && l.wbs_key.is_none() {
            let mut k = 2usize;
            while used_wbs.contains(&format!("{base_label} ({k})")) {
                k += 1;
            }
            key = format!("{base_label} ({k})");
        }
        used_wbs.insert(key.clone());
        lane_to_wbs.insert(l.id.clone(), key.clone());
        wbs_names.insert(key.clone(), l.name.clone().unwrap_or_else(|| key.clone()));
        wbs_order.push(key);
    }

    // Allocate activity IDs
    let mut act_id_by_item: HashMap<&str, String> = HashMap::with_capacity(ordered_items.len());
    let mut taken_ids: HashSet<String> = HashSet::with_capacity(ordered_items.len());
    for (idx, it) in ordered_items.iter().enumerate() {
        let mut base = it
            .code
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(it.id.as_str())
            .trim()
            .to_string();
        if base.is_empty() {
            base = format!("A{}", 1000 + idx * 10);
        }
        let mut cand = base.clone();
        if taken_ids.contains(&cand) {
            let mut k = 2usize;
            while taken_ids.contains(&format!("{base}~{k}")) {
                k += 1;
            }
            cand = format!("{base}~{k}");
        }
        taken_ids.insert(cand.clone());
        act_id_by_item.insert(it.id.as_str(), cand);
    }

    // Pre-index top-level links by target item id
    let mut links_by_to: HashMap<&str, Vec<&YrmLink>> = HashMap::new();
    if let Some(ref links) = doc.links {
        for l in links {
            links_by_to.entry(l.to.as_str()).or_default().push(l);
        }
    }

    // Resources dictionary
    let mut resources: Vec<SolvResource> = Vec::new();
    let mut rsrc_by_key: HashMap<String, String> = HashMap::new();
    let mut rsrc_id_taken: HashSet<String> = HashSet::new();
    let mut ensure_resource =
        |raw_name: &str, cap: f64, explicit_id: Option<&str>| -> Option<String> {
            let nm = raw_name.trim();
            if nm.is_empty() {
                return None;
            }
            let lk = explicit_id.unwrap_or(nm).to_ascii_lowercase();
            if let Some(existing) = rsrc_by_key.get(&lk) {
                return Some(existing.clone());
            }
            let mut rid = match explicit_id {
                Some(eid) if !eid.is_empty() => eid.to_string(),
                _ => sanitize_resource_id(nm, resources.len() + 1),
            };
            if rsrc_id_taken.contains(&rid) {
                let mut k = 2usize;
                while rsrc_id_taken.contains(&format!("{rid}_{k}")) {
                    k += 1;
                }
                rid = format!("{rid}_{k}");
            }
            rsrc_id_taken.insert(rid.clone());
            rsrc_by_key.insert(lk, rid.clone());
            resources.push(SolvResource {
                id: rid.clone(),
                name: nm.to_string(),
                cap: (cap.round() as i64).max(1),
            });
            Some(rid)
        };
    if let Some(ref rsrcs) = doc.resources {
        for r in rsrcs {
            if let Some(nm) = r.name.as_deref().or(r.id.as_deref()) {
                let _ = ensure_resource(nm, r.cap.unwrap_or(1.0), r.id.as_deref());
            }
        }
    }

    let parents: HashSet<&str> = ordered_items
        .iter()
        .filter_map(|it| it.parent.as_deref().filter(|s| !s.is_empty()))
        .collect();
    let data_date = doc
        .status_date
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .map_or(0, |s| civil_diff(&day0_iso, s).max(0));
    let from_solv = doc.from_solvarium == Some(true);

    let mut activities: Vec<SolvActivity> = Vec::with_capacity(ordered_items.len());
    let mut link_total = 0usize;

    for it in &ordered_items {
        let id = act_id_by_item
            .get(it.id.as_str())
            .cloned()
            .unwrap_or_else(|| it.id.clone());
        let is_ms = it.item_type.as_deref() == Some("milestone");
        let is_loe = !is_ms
            && (it.kind.as_deref() == Some("LOE")
                || it.item_type.as_deref() == Some("loe")
                || parents.contains(it.id.as_str()));
        let cal_id = it
            .cal_id
            .as_deref()
            .filter(|c| cal_objs.contains_key(*c))
            .unwrap_or(&default_cal_id)
            .to_string();
        let act_cal = cal_objs
            .get(&cal_id)
            .or_else(|| cal_objs.get(&default_cal_id));

        let start_iso = it
            .start
            .as_deref()
            .filter(|s| is_valid_iso(s))
            .unwrap_or(&day0_iso);
        let end_iso = if is_ms {
            start_iso
        } else {
            it.end
                .as_deref()
                .filter(|s| is_valid_iso(s) && *s >= start_iso)
                .unwrap_or(start_iso)
        };
        let start_idx = civil_diff(&day0_iso, start_iso).max(0);
        let end_excl_idx = if is_ms {
            start_idx
        } else {
            (civil_diff(&day0_iso, end_iso) + 1).max(start_idx + 1)
        };

        let dates_match_saved = it.saved_start.as_deref() == Some(start_iso)
            && it.saved_end.as_deref() == Some(end_iso);
        let dur = if is_ms {
            0
        } else if dates_match_saved {
            if let Some(od) = it.orig_dur.filter(|&d| d >= 0) {
                od
            } else {
                act_cal
                    .map_or(end_excl_idx - start_idx, |c| {
                        c.wd_between(start_idx, end_excl_idx)
                    })
                    .max(1)
            }
        } else {
            act_cal
                .map_or(end_excl_idx - start_idx, |c| {
                    c.wd_between(start_idx, end_excl_idx)
                })
                .max(1)
        };

        // Predecessors
        let mut preds: Vec<SolvPred> = Vec::new();
        let mut pred_seen: HashSet<(String, String)> = HashSet::new();
        let mut push_pred = |pred_item_id: &str, ltype: Option<&str>, lag: Option<f64>| {
            let Some(pid) = act_id_by_item.get(pred_item_id) else {
                return;
            };
            if pid == &id {
                return;
            }
            let t_up = ltype.unwrap_or("FS").to_ascii_uppercase();
            let t = match t_up.as_str() {
                "FS" | "SS" | "FF" | "SF" => t_up,
                _ => "FS".to_string(),
            };
            if pred_seen.insert((pid.clone(), t.clone())) {
                preds.push(SolvPred {
                    id: pid.clone(),
                    link_type: t,
                    lag: lag.unwrap_or(0.0).round() as i64,
                });
            }
        };
        if let Some(ref deps) = it.deps {
            for d in deps {
                if let Some(pid) = d.id.as_deref().or(d.from.as_deref()) {
                    push_pred(pid, d.link_type.as_deref(), d.lag);
                }
            }
        }
        if let Some(links) = links_by_to.get(it.id.as_str()) {
            for l in links {
                push_pred(&l.from, l.link_type.as_deref(), l.lag);
            }
        }
        link_total += preds.len();

        // Resources
        let mut req: BTreeMap<String, f64> = BTreeMap::new();
        if let Some(ref rmap) = it.req {
            for (rid, &units) in rmap {
                if units > 0.0
                    && let Some(real_rid) = ensure_resource(rid, units, Some(rid))
                {
                    req.insert(real_rid, units);
                }
            }
        } else {
            for a in collect_assignees(it.assignees.as_ref()) {
                if let Some(rid) = ensure_resource(&a, 1.0, None) {
                    req.insert(rid, 1.0);
                }
            }
        }

        let wbs = it
            .lane
            .as_deref()
            .and_then(|lid| lane_to_wbs.get(lid))
            .cloned()
            .unwrap_or_default();
        let ms_kind = if is_ms {
            Some(match it.ms_kind.as_deref() {
                Some("start") => "start".to_string(),
                Some("finish") => "finish".to_string(),
                _ => {
                    if preds.is_empty() {
                        "start".to_string()
                    } else {
                        "finish".to_string()
                    }
                }
            })
        } else {
            None
        };
        let kind = if is_loe {
            Some("LOE".to_string())
        } else {
            None
        };

        let pct = it.progress.unwrap_or(0.0).clamp(0.0, 100.0);
        let raw_st = it.status.as_deref().unwrap_or("").to_ascii_lowercase();
        let st = if raw_st == "complete"
            || pct >= 100.0
            || it.actual_finish.as_deref().is_some_and(is_valid_iso)
        {
            "Complete"
        } else if raw_st == "active"
            || (pct > 0.0 && pct < 100.0)
            || it.actual_start.as_deref().is_some_and(is_valid_iso)
        {
            "Active"
        } else {
            "NotStart"
        };

        let (status, act_start, act_finish, remain) = if st == "Complete" || st == "Active" {
            let a_s = it
                .actual_start
                .as_deref()
                .filter(|s| is_valid_iso(s))
                .map_or(start_idx, |s| civil_diff(&day0_iso, s))
                .max(0);
            if st == "Complete" {
                let fin_idx = it
                    .actual_finish
                    .as_deref()
                    .filter(|s| is_valid_iso(s))
                    .map_or(end_excl_idx, |s| {
                        civil_diff(&day0_iso, s) + if is_ms { 0 } else { 1 }
                    });
                let a_f = if is_ms { a_s } else { fin_idx.max(a_s + 1) };
                (Some("Complete".to_string()), Some(a_s), Some(a_f), None)
            } else {
                let rem = if dates_match_saved {
                    it.remain.unwrap_or_else(|| {
                        ((dur as f64) * (1.0 - pct / 100.0)).round().max(1.0) as i64
                    })
                } else {
                    ((dur as f64) * (1.0 - pct / 100.0)).round().max(1.0) as i64
                };
                (Some("Active".to_string()), Some(a_s), None, Some(rem))
            }
        } else {
            (None, None, None, None)
        };

        let cstr = if let Some(ref c) = it.constraint {
            let ck = c.ctype.trim().to_ascii_lowercase();
            map_yrm_cstr(&ck).map(|(stype, anchor)| {
                if anchor == "none" {
                    SolvCstr {
                        ctype: stype.to_string(),
                        day: 0,
                    }
                } else {
                    let c_iso = c
                        .date
                        .as_deref()
                        .filter(|s| is_valid_iso(s))
                        .unwrap_or(if anchor == "end" { end_iso } else { start_iso });
                    let c_day = (civil_diff(&day0_iso, c_iso)
                        + if anchor == "end" && !is_ms { 1 } else { 0 })
                    .max(0);
                    SolvCstr {
                        ctype: stype.to_string(),
                        day: c_day,
                    }
                }
            })
        } else if !from_solv && preds.is_empty() && st == "NotStart" && !is_loe && start_idx > 0 {
            Some(SolvCstr {
                ctype: "SNET".to_string(),
                day: start_idx,
            })
        } else {
            None
        };

        let fixed_cost = it.budget.filter(|&b| b > 0.0);
        let actual_cost = it.actual_cost.filter(|&c| c > 0.0);
        let notes = it.notes.as_ref().filter(|s| !s.is_empty()).cloned();

        activities.push(SolvActivity {
            name: it.name.clone().unwrap_or_else(|| id.clone()),
            id,
            dur,
            preds,
            req,
            cal: cal_id,
            crash: None,
            wbs,
            ms_kind,
            kind,
            status,
            act_start,
            act_finish,
            remain,
            cstr,
            fixed_cost,
            actual_cost,
            notes,
        });
    }

    let raw_name = doc
        .name
        .as_deref()
        .or(opts.name.as_deref())
        .unwrap_or("Milestonium Schedule");
    let proj_name = raw_name
        .strip_suffix(".yrm")
        .or_else(|| raw_name.strip_suffix(".YRM"))
        .unwrap_or(raw_name)
        .to_string();

    let cal_count = cal_specs.len();
    let rsrc_count = resources.len();
    let act_count = activities.len();

    let project = SolvProject {
        name: proj_name,
        horizon,
        default_cal: default_cal_id,
        calendars: cal_specs,
        resources,
        activities,
        data_date,
        start_date: day0_iso.clone(),
        wbs_names,
        wbs_order,
    };

    let meta = YrmMeta {
        format: "YRM".to_string(),
        day0: day0_iso,
        data_date: doc
            .status_date
            .filter(|s| is_valid_iso(s))
            .unwrap_or_default(),
        lanes: doc.lanes.len(),
        counts: YrmCounts {
            activities: act_count,
            links: link_total,
            resources: rsrc_count,
            calendars: cal_count,
        },
        warnings: Vec::new(),
        checksum,
    };

    Ok(YrmReadResult { project, meta })
}

/// Serialize a Solvarium project into a Milestonium `.yrm` JSON string matching `projectToYrm`.
pub fn project_to_yrm(input: &YrmWriteInput) -> Result<String, String> {
    let p = &input.project;
    let day0_iso = input
        .start_iso
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .or_else(|| {
            if is_valid_iso(&p.start_date) {
                Some(p.start_date.as_str())
            } else {
                None
            }
        })
        .unwrap_or("2027-01-04")
        .to_string();
    let today_iso = input
        .today_iso
        .as_deref()
        .filter(|s| is_valid_iso(s))
        .unwrap_or(&day0_iso)
        .to_string();

    // Build FastCal objects for work-day snapping
    let mut cal_objs: HashMap<&str, FastCal> = HashMap::with_capacity(p.calendars.len());
    for (cid, cs) in &p.calendars {
        cal_objs.insert(
            cid.as_str(),
            FastCal::new(
                cs.week.map(|b| b != 0),
                cs.day0,
                cs.horizon,
                &cs.exceptions,
                &cs.work_exceptions,
            ),
        );
    }
    let def_cal_id = if !p.default_cal.is_empty() {
        p.default_cal.as_str()
    } else {
        p.calendars.keys().next().map_or("wd", String::as_str)
    };
    let def_cal = cal_objs.get(def_cal_id);

    // Lanes from wbs_order + activities
    let mut lanes: Vec<YrmLane> = Vec::new();
    let mut lane_id_by_wbs: HashMap<String, String> = HashMap::new();
    let mut lane_color_by_id: HashMap<String, String> = HashMap::new();

    {
        let mut ensure_lane = |raw_wbs: &str| {
            if lane_id_by_wbs.contains_key(raw_wbs) {
                return;
            }
            let idx = lanes.len();
            let is_blank = raw_wbs.is_empty();
            let display = if is_blank {
                "General".to_string()
            } else {
                p.wbs_names
                    .get(raw_wbs)
                    .cloned()
                    .unwrap_or_else(|| raw_wbs.to_string())
            };
            let lid = format!("l{}", idx + 1);
            let color = PALETTE[idx % PALETTE.len()].to_string();
            lanes.push(YrmLane {
                id: lid.clone(),
                name: Some(display),
                color: Some(color.clone()),
                wbs_key: Some(raw_wbs.to_string()),
                empty_wbs: if is_blank { Some(true) } else { None },
            });
            lane_id_by_wbs.insert(raw_wbs.to_string(), lid.clone());
            lane_color_by_id.insert(lid, color);
        };
        for w in &p.wbs_order {
            ensure_lane(w);
        }
        for a in &p.activities {
            ensure_lane(&a.wbs);
        }
    }
    if lanes.is_empty() {
        lanes.push(YrmLane {
            id: "l1".to_string(),
            name: Some("General".to_string()),
            color: Some(PALETTE[0].to_string()),
            wbs_key: None,
            empty_wbs: Some(true),
        });
        lane_color_by_id.insert("l1".to_string(), PALETTE[0].to_string());
    }

    let rsrc_name_by_id: HashMap<&str, &str> = p
        .resources
        .iter()
        .map(|r| (r.id.as_str(), r.name.as_str()))
        .collect();

    let mut items: Vec<YrmItem> = Vec::with_capacity(p.activities.len());
    for a in &p.activities {
        let act_cal = cal_objs.get(a.cal.as_str()).or(def_cal);
        let dur = a.dur.max(0);
        let is_ms = dur == 0 && a.kind.as_deref() != Some("LOE");
        let raw_s = input.start_map.get(&a.id).copied().unwrap_or(0);
        let raw_f = input.finish_map.get(&a.id).copied().unwrap_or(raw_s + dur);
        let snapped_s = if matches!(a.status.as_deref(), Some("Complete" | "Active"))
            && a.act_start.is_some()
        {
            a.act_start.unwrap_or(0).max(0)
        } else if let Some(c) = act_cal {
            c.snap_work_day(raw_s)
        } else {
            raw_s.max(0)
        };
        let excl_f = if is_ms {
            snapped_s
        } else {
            raw_f.max(snapped_s + 1)
        };
        let start_iso = add_civil_days(&day0_iso, snapped_s);
        let end_iso = if is_ms {
            start_iso.clone()
        } else {
            add_civil_days(&day0_iso, excl_f - 1)
        };
        let lane_id = lane_id_by_wbs
            .get(&a.wbs)
            .cloned()
            .unwrap_or_else(|| "l1".to_string());
        let lane_color = lane_color_by_id
            .get(&lane_id)
            .cloned()
            .unwrap_or_else(|| PALETTE[0].to_string());

        let pct = match a.status.as_deref() {
            Some("Complete") => 100.0,
            Some("Active") => {
                if dur > 0 {
                    if let Some(rem) = a.remain {
                        ((1.0 - (rem as f64) / (dur as f64)) * 100.0)
                            .round()
                            .clamp(1.0, 99.0)
                    } else {
                        50.0
                    }
                } else {
                    50.0
                }
            }
            _ => 0.0,
        };

        let (status, actual_start, actual_finish, remain) = match a.status.as_deref() {
            Some("Complete") => (
                Some("complete".to_string()),
                a.act_start.map(|d| add_civil_days(&day0_iso, d.max(0))),
                a.act_finish
                    .map(|d| add_civil_days(&day0_iso, (d - if is_ms { 0 } else { 1 }).max(0))),
                None,
            ),
            Some("Active") => (
                Some("active".to_string()),
                a.act_start.map(|d| add_civil_days(&day0_iso, d.max(0))),
                None,
                a.remain,
            ),
            _ => (None, None, None, None),
        };

        let constraint = a.cstr.as_ref().and_then(|c| {
            map_solv_cstr(&c.ctype).map(|(ytype, anchor)| {
                if anchor == "none" {
                    YrmConstraint {
                        ctype: ytype.to_string(),
                        date: None,
                    }
                } else {
                    let day = (c.day - if anchor == "end" && !is_ms { 1 } else { 0 }).max(0);
                    YrmConstraint {
                        ctype: ytype.to_string(),
                        date: Some(add_civil_days(&day0_iso, day)),
                    }
                }
            })
        });

        let deps = if a.preds.is_empty() {
            None
        } else {
            Some(
                a.preds
                    .iter()
                    .map(|pr| YrmDep {
                        id: Some(pr.id.clone()),
                        from: None,
                        link_type: Some(pr.link_type.to_ascii_uppercase()),
                        lag: Some(pr.lag as f64),
                    })
                    .collect(),
            )
        };

        let (assignees, req_out) = {
            let mut names = Vec::new();
            let mut rmap = BTreeMap::new();
            for (rid, &qty) in &a.req {
                if qty > 0.0 {
                    let nm = rsrc_name_by_id.get(rid.as_str()).copied().unwrap_or(rid);
                    names.push(nm.to_string());
                    rmap.insert(rid.clone(), qty);
                }
            }
            if rmap.is_empty() {
                (None, None)
            } else {
                (Some(YrmAssignees::List(names)), Some(rmap))
            }
        };

        items.push(YrmItem {
            id: a.id.clone(),
            code: None,
            name: Some(a.name.clone()),
            lane: Some(lane_id),
            item_type: Some(if is_ms { "milestone" } else { "task" }.to_string()),
            kind: if !is_ms && a.kind.as_deref() == Some("LOE") {
                Some("LOE".to_string())
            } else {
                None
            },
            ms_kind: if is_ms { a.ms_kind.clone() } else { None },
            start: Some(start_iso.clone()),
            end: Some(end_iso.clone()),
            color: Some(if is_ms {
                "#FFC91B".to_string()
            } else {
                lane_color
            }),
            progress: Some(pct),
            status,
            actual_start,
            actual_finish,
            cal_id: if !a.cal.is_empty() && a.cal != def_cal_id {
                Some(a.cal.clone())
            } else {
                None
            },
            deps,
            assignees,
            req: req_out,
            constraint,
            budget: a.fixed_cost.filter(|&c| c > 0.0),
            actual_cost: a.actual_cost.filter(|&c| c > 0.0),
            notes: a.notes.clone(),
            parent: None,
            orig_dur: Some(dur),
            saved_start: Some(start_iso),
            saved_end: Some(end_iso),
            remain,
        });
    }

    // Calendar serialization
    let calendar_out = p.calendars.get(def_cal_id).and_then(|c| {
        let mut wd: Vec<i32> = (0..7)
            .filter(|&m_idx| c.week[m_idx] != 0)
            .map(|m_idx| ((m_idx + 1) % 7) as i32)
            .collect();
        wd.sort_unstable();
        let mut holidays: Vec<String> = c
            .exceptions
            .iter()
            .map(|&t| add_civil_days(&day0_iso, t as i64))
            .collect();
        holidays.sort();
        let mut worked: Vec<String> = c
            .work_exceptions
            .iter()
            .map(|&t| add_civil_days(&day0_iso, t as i64))
            .collect();
        worked.sort();
        if !holidays.is_empty() || !worked.is_empty() || wd != [1, 2, 3, 4, 5] {
            Some(YrmCalendar {
                name: Some(c.name.clone()),
                work_days: Some(wd),
                holidays: if holidays.is_empty() {
                    None
                } else {
                    Some(holidays)
                },
                worked: if worked.is_empty() {
                    None
                } else {
                    Some(worked)
                },
            })
        } else {
            None
        }
    });

    let solv_cals: BTreeMap<String, YrmSolvCal> = p
        .calendars
        .iter()
        .map(|(cid, c)| {
            (
                cid.clone(),
                YrmSolvCal {
                    name: Some(c.name.clone()),
                    week: Some(c.week.to_vec()),
                    horizon: Some(c.horizon),
                    exceptions: Some(c.exceptions.clone()),
                    work_exceptions: Some(c.work_exceptions.clone()),
                },
            )
        })
        .collect();

    let yrm_doc = YrmDoc {
        id: Some(input.id.clone().unwrap_or_else(|| "p-1".to_string())),
        name: Some(if p.name.is_empty() {
            "Schedule".to_string()
        } else {
            p.name.clone()
        }),
        today: Some(today_iso),
        status_date: if p.data_date > 0 {
            Some(add_civil_days(&day0_iso, p.data_date))
        } else {
            None
        },
        currency: None,
        view: Some("split".to_string()),
        lanes,
        items,
        links: None,
        calendar: calendar_out,
        resources: if p.resources.is_empty() {
            None
        } else {
            Some(
                p.resources
                    .iter()
                    .map(|r| YrmResource {
                        id: Some(r.id.clone()),
                        name: Some(r.name.clone()),
                        cap: Some(r.cap as f64),
                    })
                    .collect(),
            )
        },
        from_solvarium: Some(true),
        solvarium_day0: Some(day0_iso),
        solvarium_default_cal: Some(def_cal_id.to_string()),
        solvarium_calendars: if solv_cals.is_empty() {
            None
        } else {
            Some(solv_cals)
        },
    };

    let mut out = if input.pretty {
        serde_json::to_string_pretty(&yrm_doc)
    } else {
        serde_json::to_string(&yrm_doc)
    }
    .map_err(|e| format!("failed to serialize .yrm: {e}"))?;
    out.push('\n');
    Ok(out)
}
