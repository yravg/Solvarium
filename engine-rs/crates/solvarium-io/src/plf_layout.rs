//! P6 layout (`.plf`) to Solvarium layout mapper & lossless writer
//! (port of `app/src/io/plfLayout.ts`).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::plf::{PlfDoc, PlfNode, get_pair, set_pair, write_plf_bytes};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfColumn {
    pub field: String,
    pub key: Option<String>,
    pub width: Option<f64>,
    pub title: String,
    pub unknown: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfGroupField {
    pub table: String,
    pub join: String,
    #[serde(rename = "type")]
    pub field_type: String,
    pub sort: String,
    pub show: String,
    #[serde(rename = "maxLevel")]
    pub max_level: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfSortField {
    pub field: String,
    pub key: Option<String>,
    pub dir: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfBarFilter {
    pub filter: String,
    pub field: String,
    pub op: String,
    pub arg: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfBarLabel {
    pub field: String,
    pub position: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfBar {
    pub name: String,
    pub path: String,
    #[serde(rename = "startField")]
    pub start_field: String,
    #[serde(rename = "endField")]
    pub end_field: String,
    #[serde(rename = "percentField")]
    pub percent_field: String,
    pub summary: bool,
    pub hide: bool,
    #[serde(rename = "showCollapsed")]
    pub show_collapsed: bool,
    pub row: Option<f64>,
    pub shape: Option<f64>,
    pub pattern: Option<f64>,
    pub color: String,
    #[serde(rename = "startShape")]
    pub start_shape: Option<f64>,
    #[serde(rename = "endShape")]
    pub end_shape: Option<f64>,
    #[serde(rename = "startColor")]
    pub start_color: String,
    #[serde(rename = "endColor")]
    pub end_color: String,
    pub labels: Vec<PlfBarLabel>,
    pub filters: Vec<PlfBarFilter>,
    pub kind: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfGridColumn {
    pub field: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfUdfDetails {
    #[serde(rename = "hideEmpty")]
    pub hide_empty: Option<bool>,
    pub columns: Vec<PlfGridColumn>,
    pub widths: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfSummaryDetails {
    pub cost: BTreeMap<String, String>,
    pub dates: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfDetailTab {
    pub p6: String,
    pub id: Option<String>,
    pub width: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfPosition {
    pub x: Option<f64>,
    pub y: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfDetails {
    pub tabs: Vec<PlfDetailTab>,
    #[serde(rename = "unknownTabs")]
    pub unknown_tabs: Vec<String>,
    pub active: Option<String>,
    #[serde(rename = "activeP6")]
    pub active_p6: String,
    #[serde(rename = "showBottom")]
    pub show_bottom: bool,
    pub position: PlfPosition,
    pub rect: BTreeMap<String, String>,
    #[serde(rename = "bottomWindow")]
    pub bottom_window: String,
    pub grids: BTreeMap<String, Vec<PlfGridColumn>>,
    pub udf: Option<PlfUdfDetails>,
    pub summary: Option<PlfSummaryDetails>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfGroup {
    pub fields: Vec<PlfGroupField>,
    pub totals: Option<bool>,
    pub indent: Option<bool>,
    pub show: String,
    pub sort: Vec<PlfSortField>,
    pub bands: Vec<String>,
    #[serde(rename = "bandColors")]
    pub band_colors: Option<bool>,
    #[serde(rename = "bandPalette")]
    pub band_palette: String,
    pub structure: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfFilterCriterion {
    pub table: String,
    pub field: String,
    pub op: String,
    pub arg1: String,
    pub arg2: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfFilter {
    pub table: String,
    pub combine: String,
    pub name: String,
    pub id: String,
    pub criteria: Vec<PlfFilterCriterion>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfTimescale {
    #[serde(rename = "lineCount")]
    pub line_count: Option<f64>,
    pub start: String,
    pub major: String,
    pub minor: String,
    pub ordinal: String,
    #[serde(rename = "ordinalStart")]
    pub ordinal_start: String,
    #[serde(rename = "dateScale")]
    pub date_scale: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfTableStyle {
    pub font: String,
    pub size: String,
    pub style: String,
    #[serde(rename = "rowHeight")]
    pub row_height: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfUnmappedPair {
    pub path: String,
    pub key: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlfLayout {
    pub name: String,
    pub columns: Vec<PlfColumn>,
    #[serde(rename = "unknownColumns")]
    pub unknown_columns: Vec<PlfColumn>,
    pub group: PlfGroup,
    pub filter: PlfFilter,
    pub bars: Vec<PlfBar>,
    pub timescale: PlfTimescale,
    pub table: PlfTableStyle,
    pub details: PlfDetails,
    pub unmapped: Vec<PlfUnmappedPair>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<PlfDoc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfBarSettings {
    #[serde(rename = "barColors")]
    pub bar_colors: Option<BTreeMap<String, String>>,
    #[serde(rename = "showCompared", skip_serializing_if = "Option::is_none")]
    pub show_compared: Option<bool>,
    #[serde(rename = "showMilestones", skip_serializing_if = "Option::is_none")]
    pub show_milestones: Option<bool>,
    #[serde(rename = "showGroupBars", skip_serializing_if = "Option::is_none")]
    pub show_group_bars: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfTimescaleSettings {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub major: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minor: Option<String>,
}

const PASTEL: [&str; 5] = ["#D0FFD0", "#D0FFFF", "#D0D0FF", "#FFD0FF", "#FFFFD0"];
const P6BAND: [&str; 9] = [
    "#0000FF", "#80FF80", "#FFFF00", "#0000FF", "#FF0000", "#80FFFF", "#FF80FF", "#FFFF80",
    "#000000",
];

fn field_key(f: &str) -> Option<&'static str> {
    match f {
        "task_code" => Some("id"),
        "task_name" => Some("name"),
        "start_date" => Some("sd"),
        "end_date" => Some("fd"),
        "target_drtn_hr_cnt" => Some("dur"),
        "remain_drtn_hr_cnt" => Some("remain"),
        "sched_complete_pct" => Some("schedPct"),
        "total_float_hr_cnt" => Some("tf"),
        "target_cost" => Some("budgCost"),
        "act_work_qty" => Some("actLabor"),
        "role_list" => Some("roles"),
        "resource_list" => Some("resources"),
        _ => None,
    }
}

fn rev_field(k: &str) -> Option<&'static str> {
    match k {
        "id" => Some("task_code"),
        "name" => Some("task_name"),
        "sd" => Some("start_date"),
        "fd" => Some("end_date"),
        "dur" => Some("target_drtn_hr_cnt"),
        "remain" => Some("remain_drtn_hr_cnt"),
        "schedPct" => Some("sched_complete_pct"),
        "tf" => Some("total_float_hr_cnt"),
        "budgCost" => Some("target_cost"),
        "actLabor" => Some("act_work_qty"),
        "roles" => Some("role_list"),
        "resources" => Some("resource_list"),
        _ => None,
    }
}

fn sort_key(f: &str) -> Option<&'static str> {
    match f {
        "task_code" => Some("id"),
        "task_name" => Some("name"),
        "target_drtn_hr_cnt" => Some("dur"),
        "start_date" => Some("sd"),
        "end_date" => Some("fd"),
        "total_float_hr_cnt" => Some("tf"),
        _ => None,
    }
}

fn rev_sort(k: &str) -> Option<&'static str> {
    match k {
        "id" => Some("task_code"),
        "name" => Some("task_name"),
        "dur" => Some("target_drtn_hr_cnt"),
        "sd" => Some("start_date"),
        "fd" => Some("end_date"),
        "tf" => Some("total_float_hr_cnt"),
        _ => None,
    }
}

fn tab_id(p6: &str) -> Option<&'static str> {
    match p6 {
        "tbsGeneral" => Some("general"),
        "tbsTaskDate" => Some("status"),
        "tbsTaskActv" => Some("codes"),
        "tbsTaskRsrc" => Some("resources"),
        "tbsLeanTask" => Some("tasks"),
        "tbsProjCost" => Some("expenses"),
        "tbsTaskPred" => Some("preds"),
        "tbsTaskSucc" => Some("succs"),
        "tbsTaskMemo" => Some("notebook"),
        "tbsTaskDocs" => Some("wpdocs"),
        "tbsTaskProc" => Some("steps"),
        "tbsTaskNote" => Some("feedback"),
        "tbsDiscussion" => Some("discussion"),
        "tbsTaskSumm" => Some("summary"),
        "tbsTaskExpedition" => Some("cmdocs"),
        "tbsRelationships" => Some("relationships"),
        "tbsTaskRisks" => Some("risks"),
        "tbsUdf" => Some("udf"),
        _ => None,
    }
}

fn rev_tab(id: &str) -> Option<&'static str> {
    match id {
        "general" => Some("tbsGeneral"),
        "status" => Some("tbsTaskDate"),
        "codes" => Some("tbsTaskActv"),
        "resources" => Some("tbsTaskRsrc"),
        "tasks" => Some("tbsLeanTask"),
        "expenses" => Some("tbsProjCost"),
        "preds" => Some("tbsTaskPred"),
        "succs" => Some("tbsTaskSucc"),
        "notebook" => Some("tbsTaskMemo"),
        "wpdocs" => Some("tbsTaskDocs"),
        "steps" => Some("tbsTaskProc"),
        "feedback" => Some("tbsTaskNote"),
        "discussion" => Some("tbsDiscussion"),
        "summary" => Some("tbsTaskSumm"),
        "cmdocs" => Some("tbsTaskExpedition"),
        "relationships" => Some("tbsRelationships"),
        "risks" => Some("tbsTaskRisks"),
        "udf" => Some("tbsUdf"),
        _ => None,
    }
}

fn grid_id(label: &str) -> Option<&'static str> {
    match label {
        "TaskRsrcColumns" => Some("resources"),
        "TaskPredColumns" => Some("preds"),
        "TaskSuccColumns" => Some("succs"),
        "TaskProcColumns" => Some("steps"),
        "ProjCostColumns" => Some("expenses"),
        "TaskExpeditionColumns" => Some("cmdocs"),
        "TaskRelatPredColumns" => Some("relPred"),
        "TaskRelatSuccColumns" => Some("relSucc"),
        "TaskRiskColumns" => Some("risks"),
        _ => None,
    }
}

fn grid_label(id: &str) -> Option<&'static str> {
    match id {
        "resources" => Some("TaskRsrcColumns"),
        "preds" => Some("TaskPredColumns"),
        "succs" => Some("TaskSuccColumns"),
        "steps" => Some("TaskProcColumns"),
        "expenses" => Some("ProjCostColumns"),
        "cmdocs" => Some("TaskExpeditionColumns"),
        "relPred" => Some("TaskRelatPredColumns"),
        "relSucc" => Some("TaskRelatSuccColumns"),
        "risks" => Some("TaskRiskColumns"),
        _ => None,
    }
}

fn show_name(code: &str) -> &'static str {
    match code {
        "V" => "name",
        "B" => "both",
        "C" => "code",
        _ => "",
    }
}

fn show_code(name: &str) -> Option<&'static str> {
    match name {
        "name" => Some("V"),
        "both" => Some("B"),
        "code" => Some("C"),
        _ => None,
    }
}

fn ts_unit(code: &str) -> Option<&'static str> {
    match code {
        "Y" => Some("year"),
        "Q" => Some("quarter"),
        "M" => Some("month"),
        "W" => Some("week"),
        "D" => Some("day"),
        _ => None,
    }
}

fn ts_code(unit: &str) -> Option<&'static str> {
    match unit {
        "year" => Some("Y"),
        "quarter" => Some("Q"),
        "month" => Some("M"),
        "week" => Some("W"),
        "day" => Some("D"),
        _ => None,
    }
}

fn default_title(field: &str) -> &'static str {
    match field {
        "task_code" => "Activity ID",
        "task_name" => "Activity Name",
        "start_date" => "Start",
        "end_date" => "Finish",
        "target_drtn_hr_cnt" => "Planned Duration",
        "remain_drtn_hr_cnt" => "Remaining Duration",
        _ => "",
    }
}

fn is_bar_color_kind(kind: &str) -> bool {
    matches!(
        kind,
        "normal" | "critical" | "actual" | "baseline" | "summary" | "milestone" | "float"
    )
}

fn parse_num(v: Option<&str>) -> Option<f64> {
    let s = v?.trim();
    if s.is_empty() {
        return None;
    }
    s.parse::<f64>().ok().filter(|n| n.is_finite())
}

fn color_hex(v: Option<&str>) -> String {
    let Some(n) = parse_num(v) else {
        return String::new();
    };
    if n < 0.0 {
        return String::new();
    }
    let u = n as u64 as u32;
    format!(
        "#{:02X}{:02X}{:02X}",
        u & 0xff,
        (u >> 8) & 0xff,
        (u >> 16) & 0xff
    )
}

fn hex_to_p6(hex: &str) -> String {
    let h = hex.strip_prefix('#').unwrap_or(hex);
    if h.len() < 6 {
        return String::new();
    }
    let Ok(r) = u32::from_str_radix(&h[0..2], 16) else {
        return String::new();
    };
    let Ok(g) = u32::from_str_radix(&h[2..4], 16) else {
        return String::new();
    };
    let Ok(b) = u32::from_str_radix(&h[4..6], 16) else {
        return String::new();
    };
    (r | (g << 8) | (b << 16)).to_string()
}

fn palette_name(hex: &[String]) -> String {
    if hex.is_empty() {
        return String::new();
    }
    let matches_pal = |pal: &[&str]| {
        let len = hex.len().min(pal.len());
        (0..len).all(|i| hex[i] == pal[i])
    };
    if matches_pal(&PASTEL) {
        "pastel".to_owned()
    } else if matches_pal(&P6BAND) {
        "p6".to_owned()
    } else {
        String::new()
    }
}

fn bar_kind(b: &PlfBar) -> String {
    let s = b.start_field.as_str();
    let e = b.end_field.as_str();
    let has = |field: &str, arg: Option<&str>, op: Option<&str>| {
        b.filters.iter().any(|f| {
            f.field == field && arg.is_none_or(|a| f.arg == a) && op.is_none_or(|o| f.op == o)
        })
    };
    if b.summary {
        return "summary".to_owned();
    }
    if has("task_type", Some("TT_LOE"), None) {
        return "loe".to_owned();
    }
    if s == "act_start_date" {
        return "actual".to_owned();
    }
    if s == "restart_date" || s == "reend_date" {
        return if has("critical_flag", Some("Y"), Some("=")) {
            "critical".to_owned()
        } else {
            "remaining".to_owned()
        };
    }
    if s.starts_with("target_") || s.starts_with("base_") || s.ends_with("_base_start_date") {
        return "baseline".to_owned();
    }
    if s == "late_end_date" || e == "late_end_date" {
        return "float".to_owned();
    }
    if b.shape.is_none() && b.start_shape == Some(4.0) && b.end_shape == Some(4.0) {
        return "milestone".to_owned();
    }
    if !b.percent_field.is_empty() {
        return "percent".to_owned();
    }
    String::new()
}

fn blank_layout() -> PlfLayout {
    PlfLayout {
        name: String::new(),
        columns: Vec::new(),
        unknown_columns: Vec::new(),
        group: PlfGroup {
            fields: Vec::new(),
            totals: None,
            indent: None,
            show: String::new(),
            sort: Vec::new(),
            bands: Vec::new(),
            band_colors: None,
            band_palette: String::new(),
            structure: String::new(),
        },
        filter: PlfFilter {
            table: String::new(),
            combine: String::new(),
            name: String::new(),
            id: String::new(),
            criteria: Vec::new(),
        },
        bars: Vec::new(),
        timescale: PlfTimescale {
            line_count: None,
            start: String::new(),
            major: String::new(),
            minor: String::new(),
            ordinal: String::new(),
            ordinal_start: String::new(),
            date_scale: String::new(),
        },
        table: PlfTableStyle {
            font: String::new(),
            size: String::new(),
            style: String::new(),
            row_height: None,
        },
        details: PlfDetails {
            tabs: Vec::new(),
            unknown_tabs: Vec::new(),
            active: None,
            active_p6: String::new(),
            show_bottom: false,
            position: PlfPosition { x: None, y: None },
            rect: BTreeMap::new(),
            bottom_window: String::new(),
            grids: BTreeMap::new(),
            udf: None,
            summary: None,
        },
        unmapped: Vec::new(),
        source: None,
    }
}

fn is_item_label(label: &str) -> bool {
    label
        .strip_prefix("Item")
        .is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()))
}

/// Convert a parsed [`PlfDoc`] into a structured [`PlfLayout`].
pub fn layout_from_plf(doc: &PlfDoc) -> PlfLayout {
    let mut out = blank_layout();
    out.source = Some(doc.clone());
    let PlfDoc::Paren { root, .. } = doc else {
        return out;
    };

    let mut mapped: HashSet<String> = HashSet::new();
    fn take_pair(
        mapped: &mut HashSet<String>,
        node: &PlfNode,
        path: &str,
        key: &str,
    ) -> Option<String> {
        let v = get_pair(node, key)?;
        mapped.insert(format!("{path}\0{key}"));
        Some(v.unwrap_or("").to_owned())
    }

    let mut found: HashMap<&'static str, (&PlfNode, String)> = HashMap::new();
    let mut grids: Vec<(&'static str, &PlfNode, String)> = Vec::new();

    fn visit<'a>(
        node: &'a PlfNode,
        path: String,
        found: &mut HashMap<&'static str, (&'a PlfNode, String)>,
        grids: &mut Vec<(&'static str, &'a PlfNode, String)>,
    ) {
        let label = node.label.as_str();
        if path == "TaskView/Columns" || path == "Columns" {
            found.insert("columns", (node, path.clone()));
        } else if path == "TaskView/GroupSortBy" {
            found.insert("group", (node, path.clone()));
        } else if path == "TaskView/Filter" {
            found.insert("filter", (node, path.clone()));
        } else if path == "TaskView/GanttSettings/GanttBars" {
            found.insert("bars", (node, path.clone()));
        } else if path == "TaskView/GridSettings/DataStyle" {
            found.insert("font", (node, path.clone()));
        } else if path == "Settings" {
            found.insert("settings", (node, path.clone()));
        } else if path == "TaskTabs" {
            found.insert("tabs", (node, path.clone()));
        } else if path == "DateRange" {
            found.insert("range", (node, path.clone()));
        } else if path == "DateSettings" && !found.contains_key("dateSettings") {
            found.insert("dateSettings", (node, path.clone()));
        } else if label == "UDFTAB" && !found.contains_key("udf") && !path.contains("PageSetup") {
            found.insert("udf", (node, path.clone()));
        } else if label == "SummaryTab"
            && !found.contains_key("summary")
            && !path.contains("PageSetup")
        {
            found.insert("summary", (node, path.clone()));
        } else if let Some(gid) = grid_id(label)
            && !path.contains("PageSetup")
            && !grids.iter().any(|g| g.0 == gid)
        {
            grids.push((gid, node, path.clone()));
        }
        for c in &node.children {
            let child_path = if path.is_empty() {
                c.label.clone()
            } else {
                format!("{path}/{}", c.label)
            };
            visit(c, child_path, found, grids);
        }
    }
    visit(root, String::new(), &mut found, &mut grids);

    out.name = take_pair(&mut mapped, root, "", "view_name").unwrap_or_default();

    if let Some(&(cols_node, ref cols_path)) = found.get("columns") {
        for c in &cols_node.children {
            let p = format!("{cols_path}/{}", c.label);
            let width = parse_num(take_pair(&mut mapped, c, &p, "width").as_deref());
            let title = take_pair(&mut mapped, c, &p, "column_title").unwrap_or_default();
            let key = field_key(&c.label).map(str::to_owned);
            let col = PlfColumn {
                field: c.label.clone(),
                unknown: key.is_none(),
                key,
                width,
                title,
            };
            if col.unknown {
                out.unknown_columns.push(col.clone());
            }
            out.columns.push(col);
        }
    }

    if let Some(&(g, ref gp)) = found.get("group") {
        let tot = take_pair(&mut mapped, g, gp, "show_group_totals");
        let shrink = take_pair(&mut mapped, g, gp, "shrink_vertical_bands");
        out.group.totals = tot.as_deref().map(|v| v == "Y");
        out.group.indent = shrink.as_deref().map(|v| v != "Y");
        if let Some(gb) = g.children.iter().find(|c| c.label == "GroupBys") {
            for item in &gb.children {
                let p = format!("{gp}/GroupBys/{}", item.label);
                let show_val =
                    take_pair(&mut mapped, item, &p, "show_code_value").unwrap_or_default();
                out.group.fields.push(PlfGroupField {
                    table: take_pair(&mut mapped, item, &p, "table_name").unwrap_or_default(),
                    join: take_pair(&mut mapped, item, &p, "join_path").unwrap_or_default(),
                    field_type: take_pair(&mut mapped, item, &p, "groupby_type")
                        .unwrap_or_default(),
                    sort: take_pair(&mut mapped, item, &p, "sort_type")
                        .unwrap_or_default()
                        .to_ascii_lowercase(),
                    show: show_name(&show_val).to_owned(),
                    max_level: parse_num(take_pair(&mut mapped, item, &p, "max_level").as_deref()),
                });
            }
        }
        if let Some(sb) = g.children.iter().find(|c| c.label == "SortBys") {
            for item in &sb.children {
                let p = format!("{gp}/SortBys/{}", item.label);
                let field = take_pair(&mut mapped, item, &p, "source_field").unwrap_or_default();
                let dir_raw = take_pair(&mut mapped, item, &p, "sort_type")
                    .unwrap_or_else(|| "ASC".to_owned())
                    .to_ascii_lowercase();
                out.group.sort.push(PlfSortField {
                    key: sort_key(&field).map(str::to_owned),
                    field,
                    dir: if dir_raw == "desc" { "desc" } else { "asc" }.to_owned(),
                });
            }
        }
        if let Some(lv) = g.children.iter().find(|c| c.label == "Levels") {
            for item in &lv.children {
                let p = format!("{gp}/Levels/{}", item.label);
                let hex = color_hex(take_pair(&mut mapped, item, &p, "back_color").as_deref());
                if !hex.is_empty() {
                    out.group.bands.push(hex);
                }
            }
        }
        if let Some(first) = out.group.fields.first() {
            out.group.structure = if first.join == "PROJWBS" {
                "wbs".to_owned()
            } else {
                String::new()
            };
            out.group.show = first.show.clone();
        }
        out.group.band_palette = palette_name(&out.group.bands);
        out.group.band_colors = if !out.group.band_palette.is_empty() {
            Some(true)
        } else if !out.group.bands.is_empty() {
            None
        } else {
            Some(false)
        };
    }

    if let Some(&(f, ref fp)) = found.get("filter") {
        out.filter.table = take_pair(&mut mapped, f, fp, "table_name").unwrap_or_default();
        out.filter.combine = take_pair(&mut mapped, f, fp, "source_field").unwrap_or_default();
        out.filter.name = take_pair(&mut mapped, f, fp, "filter_name").unwrap_or_default();
        out.filter.id = take_pair(&mut mapped, f, fp, "filter_id").unwrap_or_default();
        fn collect_filter(
            node: &PlfNode,
            path: &str,
            mapped: &mut HashSet<String>,
            out: &mut Vec<PlfFilterCriterion>,
        ) {
            for c in &node.children {
                let p = format!("{path}/{}", c.label);
                if c.label == "Filter" {
                    collect_filter(c, &p, mapped, out);
                    continue;
                }
                if !is_item_label(&c.label) {
                    continue;
                }
                let mut tk = |k: &str| {
                    let v = get_pair(c, k)?;
                    mapped.insert(format!("{p}\0{k}"));
                    Some(v.unwrap_or("").to_owned())
                };
                out.push(PlfFilterCriterion {
                    table: tk("table_name").unwrap_or_default(),
                    field: tk("source_field").unwrap_or_default(),
                    op: tk("op").unwrap_or_default(),
                    arg1: tk("arg1").unwrap_or_default(),
                    arg2: tk("arg2").unwrap_or_default(),
                });
            }
        }
        collect_filter(f, fp, &mut mapped, &mut out.filter.criteria);
    }

    if let Some(&(bars_node, ref bars_path)) = found.get("bars") {
        for bar in &bars_node.children {
            let p = format!("{bars_path}/{}", bar.label);
            let kid = |l: &str| bar.children.iter().find(|c| c.label == l);
            let mid = kid("MidRect");
            let st = kid("StartPoint");
            let en = kid("EndPoint");
            let labels_node = kid("Labels");
            let list = kid("FilterList");

            let mut filters = Vec::new();
            if let Some(fl) = list {
                fn collect_bar_filters(
                    node: &PlfNode,
                    path: &str,
                    mapped: &mut HashSet<String>,
                    out: &mut Vec<PlfBarFilter>,
                ) {
                    for c in &node.children {
                        let cp = format!("{path}/{}", c.label);
                        if let Some(field_opt) = get_pair(c, "source_field") {
                            mapped.insert(format!("{cp}\0source_field"));
                            let field = field_opt.unwrap_or("");
                            if field != "bool_or" && field != "bool_and" {
                                let filter = get_pair(c, "filter_name")
                                    .map(|v| {
                                        mapped.insert(format!("{cp}\0filter_name"));
                                        v.unwrap_or("").to_owned()
                                    })
                                    .unwrap_or_default();
                                let op = get_pair(c, "op")
                                    .map(|v| {
                                        mapped.insert(format!("{cp}\0op"));
                                        v.unwrap_or("").to_owned()
                                    })
                                    .unwrap_or_default();
                                let arg = get_pair(c, "arg1")
                                    .map(|v| {
                                        mapped.insert(format!("{cp}\0arg1"));
                                        v.unwrap_or("").to_owned()
                                    })
                                    .unwrap_or_default();
                                out.push(PlfBarFilter {
                                    filter,
                                    field: field.to_owned(),
                                    op,
                                    arg,
                                });
                            }
                        }
                        collect_bar_filters(c, &cp, mapped, out);
                    }
                }
                collect_bar_filters(fl, &format!("{p}/FilterList"), &mut mapped, &mut filters);
            }

            let labels = labels_node
                .map(|ln| {
                    ln.children
                        .iter()
                        .map(|c| {
                            let lp = format!("{p}/Labels/{}", c.label);
                            let pos =
                                take_pair(&mut mapped, c, &lp, "position").unwrap_or_default();
                            PlfBarLabel {
                                field: c.label.clone(),
                                position: pos,
                            }
                        })
                        .collect()
                })
                .unwrap_or_default();

            let mut rec = PlfBar {
                name: bar.label.clone(),
                path: p.clone(),
                start_field: take_pair(&mut mapped, bar, &p, "start_source_field")
                    .unwrap_or_default(),
                end_field: take_pair(&mut mapped, bar, &p, "end_source_field").unwrap_or_default(),
                percent_field: take_pair(&mut mapped, bar, &p, "percent_source_field")
                    .unwrap_or_default(),
                summary: take_pair(&mut mapped, bar, &p, "summary").as_deref() == Some("Y"),
                hide: take_pair(&mut mapped, bar, &p, "hide").as_deref() == Some("Y"),
                show_collapsed: take_pair(&mut mapped, bar, &p, "show_collapsed").as_deref()
                    == Some("Y"),
                row: parse_num(take_pair(&mut mapped, bar, &p, "row_position").as_deref()),
                shape: mid.and_then(|m| {
                    parse_num(
                        take_pair(&mut mapped, m, &format!("{p}/MidRect"), "shape").as_deref(),
                    )
                }),
                pattern: mid.and_then(|m| {
                    parse_num(
                        take_pair(&mut mapped, m, &format!("{p}/MidRect"), "brush_style")
                            .as_deref(),
                    )
                }),
                color: mid
                    .map(|m| {
                        color_hex(
                            take_pair(&mut mapped, m, &format!("{p}/MidRect"), "color").as_deref(),
                        )
                    })
                    .unwrap_or_default(),
                start_shape: st.and_then(|s| {
                    parse_num(
                        take_pair(&mut mapped, s, &format!("{p}/StartPoint"), "shape").as_deref(),
                    )
                }),
                end_shape: en.and_then(|e| {
                    parse_num(
                        take_pair(&mut mapped, e, &format!("{p}/EndPoint"), "shape").as_deref(),
                    )
                }),
                start_color: st
                    .map(|s| {
                        color_hex(
                            take_pair(&mut mapped, s, &format!("{p}/StartPoint"), "color")
                                .as_deref(),
                        )
                    })
                    .unwrap_or_default(),
                end_color: en
                    .map(|e| {
                        color_hex(
                            take_pair(&mut mapped, e, &format!("{p}/EndPoint"), "color").as_deref(),
                        )
                    })
                    .unwrap_or_default(),
                labels,
                filters,
                kind: String::new(),
            };
            rec.kind = bar_kind(&rec);
            out.bars.push(rec);
        }
    }

    if let Some(&(d, ref dp)) = found.get("range").or_else(|| found.get("dateSettings")) {
        let ts = d.children.iter().find(|c| c.label == "timescale");
        let tp = format!("{dp}/timescale");
        out.timescale = PlfTimescale {
            line_count: ts
                .and_then(|t| parse_num(take_pair(&mut mapped, t, &tp, "line_count").as_deref())),
            start: take_pair(&mut mapped, d, dp, "start_date").unwrap_or_default(),
            major: ts
                .and_then(|t| take_pair(&mut mapped, t, &tp, "major_date_unit"))
                .filter(|s| !s.is_empty())
                .or_else(|| take_pair(&mut mapped, d, dp, "major_date_unit"))
                .unwrap_or_default(),
            minor: ts
                .and_then(|t| take_pair(&mut mapped, t, &tp, "minor_date_unit"))
                .filter(|s| !s.is_empty())
                .or_else(|| take_pair(&mut mapped, d, dp, "minor_date_unit"))
                .unwrap_or_default(),
            ordinal: take_pair(&mut mapped, d, dp, "ordinal_unit").unwrap_or_default(),
            ordinal_start: take_pair(&mut mapped, d, dp, "ordinal_start_date").unwrap_or_default(),
            date_scale: take_pair(&mut mapped, d, dp, "date_scale").unwrap_or_default(),
        };
    }

    if let Some(&(n, ref p)) = found.get("font") {
        out.table = PlfTableStyle {
            font: take_pair(&mut mapped, n, p, "font_name").unwrap_or_default(),
            size: take_pair(&mut mapped, n, p, "size").unwrap_or_default(),
            style: take_pair(&mut mapped, n, p, "style").unwrap_or_default(),
            row_height: parse_num(take_pair(&mut mapped, n, p, "row_height").as_deref()),
        };
    }

    if let Some(&(n, ref p)) = found.get("settings") {
        let active_p6 = take_pair(&mut mapped, n, p, "active_tab").unwrap_or_default();
        out.details.active = tab_id(&active_p6).map(str::to_owned);
        out.details.active_p6 = active_p6;
        out.details.show_bottom =
            take_pair(&mut mapped, n, p, "show_bottom").as_deref() == Some("Y");
        out.details.position = PlfPosition {
            x: parse_num(take_pair(&mut mapped, n, p, "position_x").as_deref()),
            y: parse_num(take_pair(&mut mapped, n, p, "position_y").as_deref()),
        };
        out.details.bottom_window =
            take_pair(&mut mapped, n, p, "bottom_window").unwrap_or_default();
    }

    if let Some(&(n, ref p)) = found.get("tabs") {
        for rk in ["left", "top", "width", "height"] {
            out.details.rect.insert(
                rk.to_owned(),
                take_pair(&mut mapped, n, p, rk).unwrap_or_default(),
            );
        }
        for c in &n.children {
            let cp = format!("{p}/{}", c.label);
            let id = tab_id(&c.label).map(str::to_owned);
            let width = take_pair(&mut mapped, c, &cp, "width").unwrap_or_default();
            if id.is_none() {
                out.details.unknown_tabs.push(c.label.clone());
            }
            out.details.tabs.push(PlfDetailTab {
                p6: c.label.clone(),
                id,
                width,
            });
        }
    }

    for (gid, gnode, gpath) in grids {
        let cols: Vec<PlfGridColumn> = gnode
            .children
            .iter()
            .filter(|c| grid_id(&c.label).is_none())
            .map(|c| {
                let p = format!("{gpath}/{}", c.label);
                PlfGridColumn {
                    field: c.label.clone(),
                    width: parse_num(take_pair(&mut mapped, c, &p, "width").as_deref()),
                    title: take_pair(&mut mapped, c, &p, "column_title").unwrap_or_default(),
                }
            })
            .collect();
        out.details.grids.insert(gid.to_owned(), cols);
    }

    if let Some(&(n, ref p)) = found.get("udf") {
        let widths_n = n.children.iter().find(|c| c.label == "COLUMNWIDTH");
        let cols_n = n.children.iter().find(|c| c.label == "COLUMNS");
        let mut widths = BTreeMap::new();
        if let Some(wn) = widths_n {
            for (k, v) in &wn.pairs {
                widths.insert(k.clone(), v.clone().unwrap_or_default());
                mapped.insert(format!("{p}/COLUMNWIDTH\0{k}"));
            }
        }
        let mut columns = Vec::new();
        if let Some(cn) = cols_n {
            for (k, v) in &cn.pairs {
                columns.push(PlfGridColumn {
                    title: k.clone(),
                    field: v.clone().unwrap_or_default(),
                    width: None,
                });
                mapped.insert(format!("{p}/COLUMNS\0{k}"));
            }
            for c in &cn.children {
                let cp = format!("{p}/COLUMNS/{}", c.label);
                columns.push(PlfGridColumn {
                    field: c.label.clone(),
                    width: parse_num(take_pair(&mut mapped, c, &cp, "width").as_deref()),
                    title: take_pair(&mut mapped, c, &cp, "column_title").unwrap_or_default(),
                });
            }
        }
        out.details.udf = Some(PlfUdfDetails {
            hide_empty: Some(take_pair(&mut mapped, n, p, "HIDEEMPTY").as_deref() == Some("Y")),
            columns,
            widths,
        });
    }

    if let Some(&(n, ref p)) = found.get("summary") {
        let collect_pairs =
            |label: &str, mapped: &mut HashSet<String>| -> BTreeMap<String, String> {
                let mut o = BTreeMap::new();
                if let Some(ch) = n.children.iter().find(|c| c.label == label) {
                    for (k, v) in &ch.pairs {
                        o.insert(k.clone(), v.clone().unwrap_or_default());
                        mapped.insert(format!("{p}/{label}\0{k}"));
                    }
                }
                o
            };
        let cost = collect_pairs("CostColumnWidths", &mut mapped);
        let dates = collect_pairs("DateColumnWidths", &mut mapped);
        out.details.summary = Some(PlfSummaryDetails { cost, dates });
    }

    fn collect_unmapped(
        node: &PlfNode,
        path: String,
        mapped: &HashSet<String>,
        out: &mut Vec<PlfUnmappedPair>,
    ) {
        for (k, _) in &node.pairs {
            if !mapped.contains(&format!("{path}\0{k}")) {
                out.push(PlfUnmappedPair {
                    path: path.clone(),
                    key: k.clone(),
                });
            }
        }
        for c in &node.children {
            let cp = if path.is_empty() {
                c.label.clone()
            } else {
                format!("{path}/{}", c.label)
            };
            collect_unmapped(c, cp, mapped, out);
        }
    }
    collect_unmapped(root, String::new(), &mapped, &mut out.unmapped);

    out
}

/// Extract per-kind bar colours and layer toggles from a [`PlfLayout`].
pub fn bar_settings_from_plf(layout: &PlfLayout) -> PlfBarSettings {
    let mut colors = BTreeMap::new();
    for b in &layout.bars {
        let kind = if b.kind == "remaining" {
            "normal"
        } else {
            b.kind.as_str()
        };
        if kind.is_empty() || b.hide || !is_bar_color_kind(kind) || colors.contains_key(kind) {
            continue;
        }
        let c = if kind == "milestone" {
            if !b.start_color.is_empty() {
                &b.start_color
            } else {
                &b.end_color
            }
        } else {
            &b.color
        };
        if !c.is_empty() {
            colors.insert(kind.to_owned(), c.clone());
        }
    }
    let has = |k: &str| layout.bars.iter().any(|b| b.kind == k);
    let shown = |k: &str| layout.bars.iter().any(|b| b.kind == k && !b.hide);
    PlfBarSettings {
        bar_colors: if colors.is_empty() {
            None
        } else {
            Some(colors)
        },
        show_compared: has("baseline").then(|| shown("baseline")),
        show_milestones: has("milestone").then(|| shown("milestone")),
        show_group_bars: has("summary").then(|| shown("summary")),
    }
}

/// Extract the two timescale rows from a [`PlfLayout`].
pub fn timescale_settings_from_plf(layout: &PlfLayout) -> Option<PlfTimescaleSettings> {
    let major = ts_unit(&layout.timescale.major).map(str::to_owned);
    let minor = ts_unit(&layout.timescale.minor).map(str::to_owned);
    if major.is_none() && minor.is_none() {
        None
    } else {
        Some(PlfTimescaleSettings { major, minor })
    }
}

/// Build the Solvarium layout patch JSON object from a [`PlfLayout`].
pub fn layout_patch_from_plf(layout: &PlfLayout) -> Value {
    let mut lay_cols: Vec<Value> = Vec::new();
    let mut col_w = Map::new();
    for c in &layout.columns {
        if let Some(k) = c.key.as_ref() {
            lay_cols.push(Value::String(k.clone()));
            if let Some(w) = c.width {
                col_w.insert(k.clone(), json!(w));
            }
        }
    }

    let mut gantt = Map::new();
    gantt.insert("layCols".into(), Value::Array(lay_cols));
    gantt.insert("colW".into(), Value::Object(col_w));
    gantt.insert("view".into(), Value::String("act".into()));
    gantt.insert("layoutId".into(), Value::String("plf".into()));

    if layout.group.structure == "wbs" {
        gantt.insert("structure".into(), Value::String("wbs".into()));
        gantt.insert("wbs".into(), Value::Bool(true));
    }
    if let Some(sort) = layout.group.sort.first()
        && let Some(sk) = sort.key.as_ref()
    {
        gantt.insert("sortKey".into(), Value::String(sk.clone()));
        gantt.insert("sortDir".into(), Value::String(sort.dir.clone()));
    }
    if let Some(tot) = layout.group.totals {
        gantt.insert("groupTotals".into(), Value::Bool(tot));
    }
    if !layout.group.show.is_empty() {
        gantt.insert("groupShow".into(), Value::String(layout.group.show.clone()));
    }
    if !layout.group.band_palette.is_empty() {
        gantt.insert("bandColors".into(), Value::Bool(true));
        gantt.insert(
            "bandPalette".into(),
            Value::String(layout.group.band_palette.clone()),
        );
    } else if layout.group.band_colors == Some(false) {
        gantt.insert("bandColors".into(), Value::Bool(false));
    }
    if let Some(rh) = layout.table.row_height
        && rh > 0.0
    {
        gantt.insert("rowH".into(), json!(rh.round() as i64));
    }

    let bs = bar_settings_from_plf(layout);
    gantt.insert(
        "barColors".into(),
        serde_json::to_value(&bs.bar_colors).unwrap_or(Value::Null),
    );
    if let Some(v) = bs.show_compared {
        gantt.insert("showCompared".into(), Value::Bool(v));
    }
    if let Some(v) = bs.show_milestones {
        gantt.insert("showMilestones".into(), Value::Bool(v));
    }
    if let Some(v) = bs.show_group_bars {
        gantt.insert("showGroupBars".into(), Value::Bool(v));
    }
    gantt.insert(
        "timescale".into(),
        serde_json::to_value(timescale_settings_from_plf(layout)).unwrap_or(Value::Null),
    );

    let ids: Vec<String> = layout
        .details
        .tabs
        .iter()
        .filter_map(|t| t.id.clone())
        .collect();
    let bottom = if layout.details.show_bottom {
        let mut b = Map::new();
        b.insert("open".into(), Value::Bool(true));
        b.insert("panel".into(), Value::String("p6".into()));
        let active_tab = layout
            .details
            .active
            .clone()
            .or_else(|| ids.first().cloned())
            .unwrap_or_else(|| "general".to_owned());
        b.insert("tab".into(), Value::String(active_tab));
        b.insert("max".into(), Value::Bool(false));
        if !ids.is_empty() {
            b.insert("display".into(), json!(ids));
        }
        Value::Object(b)
    } else {
        json!({ "open": false })
    };

    json!({
        "id": "plf",
        "tab": "gantt",
        "ribbon": { "collapsed": true },
        "bottom": bottom,
        "gantt": Value::Object(gantt),
        "details": {
            "udf": layout.details.udf,
            "grids": layout.details.grids,
            "summary": layout.details.summary,
        }
    })
}

fn make_node(
    label: &str,
    pairs: Vec<(&str, String)>,
    children: Vec<PlfNode>,
    num: &str,
) -> PlfNode {
    PlfNode {
        num: num.to_owned(),
        label: label.to_owned(),
        label_raw: None,
        pairs: pairs
            .into_iter()
            .map(|(k, v)| (k.to_owned(), Some(v)))
            .collect(),
        raw_keys: Vec::new(),
        raw_vals: Vec::new(),
        children,
    }
}

fn find_node_mut<'a>(root: &'a mut PlfNode, path: &str) -> Option<&'a mut PlfNode> {
    let segs: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    let mut cur = root;
    let mut i = if !segs.is_empty() && segs[0] == cur.label {
        1
    } else {
        0
    };
    while i < segs.len() {
        let target = segs[i];
        cur = cur.children.iter_mut().find(|c| c.label == target)?;
        i += 1;
    }
    Some(cur)
}

fn put_pair(n: &mut PlfNode, key: &str, val: &str) {
    if get_pair(n, key) == Some(Some(val)) {
        return;
    }
    set_pair(n, key, Some(val.to_owned()));
}

fn minimal_doc(layout: Option<&PlfLayout>, state: Option<&Value>) -> PlfDoc {
    let g = state.and_then(|s| s.get("gantt"));
    let b = state.and_then(|s| s.get("bottom"));
    let name = state
        .and_then(|s| s.get("name"))
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .or_else(|| layout.map(|l| l.name.as_str()).filter(|s| !s.is_empty()))
        .unwrap_or("Layout");

    let lay_cols: Vec<String> = g
        .and_then(|v| v.get("layCols"))
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_else(|| {
            layout
                .map(|l| l.columns.iter().filter_map(|c| c.key.clone()).collect())
                .unwrap_or_default()
        });

    let col_w = g.and_then(|v| v.get("colW")).and_then(Value::as_object);
    let mut col_nodes = Vec::new();
    for key in &lay_cols {
        let Some(field) = rev_field(key) else {
            continue;
        };
        let from = layout.and_then(|l| l.columns.iter().find(|c| c.key.as_deref() == Some(key)));
        let w_str = col_w
            .and_then(|m| m.get(key))
            .filter(|v| !v.is_null())
            .map(|v| match v {
                Value::String(s) => s.clone(),
                Value::Number(n) => n.to_string(),
                _ => v.to_string(),
            })
            .or_else(|| from.and_then(|c| c.width).map(|w| w.to_string()))
            .unwrap_or_default();
        let title = from
            .map(|c| c.title.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| default_title(field));
        col_nodes.push(make_node(
            field,
            vec![("width", w_str), ("column_title", title.to_owned())],
            Vec::new(),
            "0",
        ));
    }

    let mut task_kids = vec![make_node("Columns", Vec::new(), col_nodes, "0")];

    let totals = g
        .and_then(|v| v.get("groupTotals"))
        .and_then(Value::as_bool)
        .or_else(|| layout.and_then(|l| l.group.totals));
    let sort_key_str = g
        .and_then(|v| v.get("sortKey"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| {
            layout
                .and_then(|l| l.group.sort.first())
                .and_then(|s| s.key.clone())
        })
        .unwrap_or_default();
    let palette = g
        .and_then(|v| v.get("bandPalette"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| layout.map(|l| l.group.band_palette.clone()))
        .unwrap_or_default();
    let group_show = g
        .and_then(|v| v.get("groupShow"))
        .and_then(Value::as_str)
        .unwrap_or("");
    if totals.is_some() || !sort_key_str.is_empty() || !palette.is_empty() || !group_show.is_empty()
    {
        let mut gkids = Vec::new();
        if !group_show.is_empty() {
            gkids.push(make_node(
                "GroupBys",
                Vec::new(),
                vec![make_node(
                    "Item1",
                    vec![(
                        "show_code_value",
                        show_code(group_show).unwrap_or("V").to_owned(),
                    )],
                    Vec::new(),
                    "0",
                )],
                "0",
            ));
        }
        if let Some(sf) = rev_sort(&sort_key_str) {
            let dir = if g
                .and_then(|v| v.get("sortDir"))
                .and_then(Value::as_str)
                .is_some_and(|d| d.eq_ignore_ascii_case("desc"))
            {
                "DESC"
            } else {
                "ASC"
            };
            gkids.push(make_node(
                "SortBys",
                Vec::new(),
                vec![make_node(
                    "Item1",
                    vec![
                        ("source_field", sf.to_owned()),
                        ("sort_type", dir.to_owned()),
                    ],
                    Vec::new(),
                    "0",
                )],
                "0",
            ));
        }
        if palette == "pastel" || palette == "p6" {
            let pal: &[&str] = if palette == "pastel" {
                &PASTEL
            } else {
                &P6BAND
            };
            let lv_kids = pal
                .iter()
                .take(3)
                .enumerate()
                .map(|(i, hex)| {
                    make_node(
                        &format!("Item{}", i + 1),
                        vec![("back_color", hex_to_p6(hex))],
                        Vec::new(),
                        "0",
                    )
                })
                .collect();
            gkids.push(make_node("Levels", Vec::new(), lv_kids, "0"));
        }
        task_kids.push(make_node(
            "GroupSortBy",
            vec![(
                "show_group_totals",
                if totals == Some(true) { "Y" } else { "N" }.to_owned(),
            )],
            gkids,
            "0",
        ));
    }

    let display: Vec<String> = b
        .and_then(|v| v.get("display"))
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_else(|| {
            layout
                .map(|l| l.details.tabs.iter().filter_map(|t| t.id.clone()).collect())
                .unwrap_or_default()
        });
    let tab = b
        .and_then(|v| v.get("tab"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| layout.and_then(|l| l.details.active.clone()))
        .or_else(|| display.first().cloned())
        .unwrap_or_default();
    let open = b
        .and_then(|v| v.get("open"))
        .and_then(Value::as_bool)
        .unwrap_or_else(|| layout.is_some_and(|l| l.details.show_bottom));

    let mut children = vec![
        make_node("TaskView", Vec::new(), task_kids, "0"),
        make_node(
            "Settings",
            vec![
                ("active_tab", rev_tab(&tab).unwrap_or("").to_owned()),
                ("show_bottom", if open { "Y" } else { "N" }.to_owned()),
            ],
            Vec::new(),
            "0",
        ),
        make_node(
            "TaskTabs",
            Vec::new(),
            display
                .iter()
                .filter_map(|id| {
                    rev_tab(id)
                        .map(|p6| make_node(p6, vec![("width", String::new())], Vec::new(), "0"))
                })
                .collect(),
            "0",
        ),
    ];

    if let Some(lay) = layout {
        for (id, list) in &lay.details.grids {
            if let Some(label) = grid_label(id) {
                let gkids = list
                    .iter()
                    .map(|c| {
                        make_node(
                            if c.field.is_empty() { "col" } else { &c.field },
                            vec![
                                ("width", c.width.map(|w| w.to_string()).unwrap_or_default()),
                                ("column_title", c.title.clone()),
                            ],
                            Vec::new(),
                            "0",
                        )
                    })
                    .collect();
                children.push(make_node(label, Vec::new(), gkids, "0"));
            }
        }
    }

    PlfDoc::Paren {
        nul: false,
        crlf: true,
        encoding: "cp1252".to_owned(),
        root: make_node(
            "ViewSettings",
            vec![
                ("view_name", name.to_owned()),
                ("view_type", "VP_ACT".to_owned()),
                ("app_name", "ORIONVDBENGINE".to_owned()),
                ("product_id", "orion".to_owned()),
            ],
            children,
            "50000000",
        ),
    }
}

/// Serialize a [`PlfLayout`] back to `.plf` bytes, updating only keys modified in `state` when a source doc is present.
pub fn plf_from_layout(layout: Option<&PlfLayout>, state: Option<&Value>) -> Vec<u8> {
    let Some(lay) = layout else {
        return write_plf_bytes(&minimal_doc(None, state));
    };
    let Some(src) = lay.source.as_ref() else {
        return write_plf_bytes(&minimal_doc(Some(lay), state));
    };
    match src {
        PlfDoc::Xml { .. } => write_plf_bytes(src),
        PlfDoc::Empty { .. } => write_plf_bytes(&minimal_doc(Some(lay), state)),
        PlfDoc::Paren { .. } => {
            let mut doc = src.clone();
            if let (PlfDoc::Paren { root, .. }, Some(st)) = (&mut doc, state) {
                if let Some(name) = st.get("name").and_then(Value::as_str)
                    && name != lay.name
                {
                    put_pair(root, "view_name", name);
                }
                if let Some(g) = st.get("gantt") {
                    if let Some(col_w) = g.get("colW").and_then(Value::as_object) {
                        for (k, wv) in col_w {
                            if wv.is_null() {
                                continue;
                            }
                            let ws = match wv {
                                Value::String(s) if !s.is_empty() => s.clone(),
                                Value::Number(n) => n.to_string(),
                                _ => continue,
                            };
                            let field = lay
                                .columns
                                .iter()
                                .find(|c| c.key.as_deref() == Some(k.as_str()))
                                .map(|c| c.field.as_str())
                                .or_else(|| rev_field(k));
                            if let Some(f) = field {
                                let p1 = format!("TaskView/Columns/{f}");
                                let p2 = format!("Columns/{f}");
                                if let Some(ch) = find_node_mut(root, &p1) {
                                    put_pair(ch, "width", &ws);
                                } else if let Some(ch) = find_node_mut(root, &p2) {
                                    put_pair(ch, "width", &ws);
                                }
                            }
                        }
                    }
                    if let Some(ts_next) = g.get("timescale").and_then(Value::as_object)
                        && let Some(range) = find_node_mut(root, "DateRange")
                    {
                        for k in ["major", "minor"] {
                            if let Some(u) = ts_next.get(k).and_then(Value::as_str)
                                && let Some(code) = ts_code(u)
                            {
                                let pair_key = format!("{k}_date_unit");
                                if let Some(ts_child) =
                                    range.children.iter_mut().find(|c| c.label == "timescale")
                                {
                                    put_pair(ts_child, &pair_key, code);
                                }
                                put_pair(range, &pair_key, code);
                            }
                        }
                    }
                }
            }
            write_plf_bytes(&doc)
        }
    }
}

/// Apply Activity Details preferences from [`PlfDetails`] into a key-value map.
pub fn apply_activity_details(details: &PlfDetails) -> BTreeMap<String, Value> {
    let mut prefs = BTreeMap::new();
    if let Some(udf) = details.udf.as_ref() {
        prefs.insert(
            "udfHideEmpty".into(),
            Value::Bool(udf.hide_empty.unwrap_or(false)),
        );
        prefs.insert("udfColumns".into(), json!(udf.columns));
        prefs.insert("udfWidths".into(), json!(udf.widths));
        let names: Vec<String> = udf
            .columns
            .iter()
            .filter_map(|c| {
                if !c.title.is_empty() {
                    Some(c.title.clone())
                } else if !c.field.is_empty() {
                    Some(c.field.clone())
                } else {
                    None
                }
            })
            .collect();
        if !names.is_empty() {
            prefs.insert("udfSelected".into(), json!(names));
        }
    }
    if let Some(summary) = details.summary.as_ref() {
        prefs.insert("plfSummary".into(), json!(summary));
    }
    for (id, cols) in &details.grids {
        prefs.insert(format!("plfGrid:{id}"), json!(cols));
        let spec = match id.as_str() {
            "resources" => Some(("resources", "resources")),
            "preds" => Some(("predecessors", "predecessors")),
            "succs" => Some(("successors", "successors")),
            "relPred" => Some(("rel-pred", "relationships")),
            "relSucc" => Some(("rel-succ", "relationships")),
            _ => None,
        };
        if let Some((pref, cat)) = spec {
            let mut ids: Vec<String> = Vec::new();
            let mut widths: BTreeMap<String, f64> = BTreeMap::new();
            for c in cols {
                let sid = match (cat, c.field.as_str()) {
                    ("resources", "rsrc_id" | "rsrc_name") => Some("rsrcName"),
                    ("resources", "role_id") => Some("role"),
                    ("predecessors" | "successors" | "relationships", "task_code") => Some("actId"),
                    ("predecessors" | "successors" | "relationships", "task_name") => {
                        Some("actName")
                    }
                    ("predecessors" | "successors" | "relationships", "pred_type") => Some("type"),
                    ("predecessors" | "successors" | "relationships", "lag_hr_cnt") => Some("lag"),
                    _ => None,
                };
                if let Some(s) = sid
                    && !ids.iter().any(|x| x == s)
                {
                    ids.push(s.to_owned());
                    if let Some(w) = c.width {
                        widths.insert(s.to_owned(), w);
                    }
                }
            }
            if !ids.is_empty() {
                prefs.insert(pref.to_owned(), json!(ids));
            }
            if !widths.is_empty() {
                prefs.insert(format!("{pref}:w"), json!(widths));
            }
        }
    }
    prefs
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plf::parse_plf;

    #[test]
    fn parses_plf_layout_and_builds_patch() {
        let raw = "(0||ViewSettings(view_name|Classic WBS)(\
            (0||TaskView()(\
                (0||Columns()(\
                    (0||task_code(width|110|column_title|Activity ID)())\
                    (0||task_name(width|240|column_title|Activity Name)())\
                ))\
                (0||GroupSortBy(show_group_totals|Y)(\
                    (0||GroupBys()((0||Item1(join_path|PROJWBS|show_code_value|B)())))\
                    (0||SortBys()((0||Item1(source_field|start_date|sort_type|ASC)())))\
                ))\
            ))\
            (0||DateRange(major_date_unit|M|minor_date_unit|W)())\
            (0||Settings(active_tab|tbsTaskPred|show_bottom|Y)())\
            (0||TaskTabs()((0||tbsGeneral(width|80)())(0||tbsTaskPred(width|90)())))\
        ))\r\n";
        let doc = parse_plf(raw).expect("parse plf");
        let lay = layout_from_plf(&doc);
        assert_eq!(lay.name, "Classic WBS");
        assert_eq!(lay.columns.len(), 2);
        assert_eq!(lay.group.structure, "wbs");
        assert_eq!(lay.group.show, "both");
        let ts = timescale_settings_from_plf(&lay).expect("ts");
        assert_eq!(ts.major.as_deref(), Some("month"));
        assert_eq!(ts.minor.as_deref(), Some("week"));
        let patch = layout_patch_from_plf(&lay);
        assert_eq!(patch["bottom"]["tab"], "preds");
        assert_eq!(patch["gantt"]["layCols"], json!(["id", "name"]));
        let bytes = plf_from_layout(Some(&lay), None);
        assert!(!bytes.is_empty());
    }
}
