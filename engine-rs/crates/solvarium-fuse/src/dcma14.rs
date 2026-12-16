//! Deterministic DCMA 14-Point Schedule Assessment (`app/src/analysis/quality/dcma14.js`)
//! folded into `solvarium-fuse`.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub struct DcmaThresholds {
    #[serde(rename = "logicPct", default = "d_5")]
    pub logic_pct: f64,
    #[serde(rename = "lagsPct", default = "d_5")]
    pub lags_pct: f64,
    #[serde(rename = "fsPct", default = "d_90")]
    pub fs_pct: f64,
    #[serde(rename = "hardPct", default = "d_5")]
    pub hard_pct: f64,
    #[serde(rename = "floatWd", default = "d_44")]
    pub float_wd: f64,
    #[serde(rename = "floatPct", default = "d_5")]
    pub float_pct: f64,
    #[serde(rename = "durWd", default = "d_44")]
    pub dur_wd: f64,
    #[serde(rename = "durPct", default = "d_5")]
    pub dur_pct: f64,
    #[serde(rename = "missedPct", default = "d_5")]
    pub missed_pct: f64,
    #[serde(default = "d_095")]
    pub cpli: f64,
    #[serde(default = "d_095")]
    pub bei: f64,
    #[serde(rename = "warnPt", default = "d_1")]
    pub warn_pt: f64,
    #[serde(rename = "lagWd", default = "d_5")]
    pub lag_wd: f64,
}

fn d_5() -> f64 {
    5.0
}
fn d_90() -> f64 {
    90.0
}
fn d_44() -> f64 {
    44.0
}
fn d_095() -> f64 {
    0.95
}
fn d_1() -> f64 {
    1.0
}

impl Default for DcmaThresholds {
    fn default() -> Self {
        Self {
            logic_pct: 5.0,
            lags_pct: 5.0,
            fs_pct: 90.0,
            hard_pct: 5.0,
            float_wd: 44.0,
            float_pct: 5.0,
            dur_wd: 44.0,
            dur_pct: 5.0,
            missed_pct: 5.0,
            cpli: 0.95,
            bei: 0.95,
            warn_pt: 1.0,
            lag_wd: 5.0,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct DcmaAct {
    pub id: String,
    #[serde(default)]
    pub incomplete: bool,
    #[serde(default)]
    pub done: bool,
    #[serde(default)]
    pub loe: bool,
    #[serde(default)]
    pub task: bool,
    #[serde(rename = "openEnd", default)]
    pub open_end: bool,
    #[serde(default)]
    pub hard: bool,
    #[serde(rename = "hasRes", default)]
    pub has_res: bool,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub rem: f64,
    #[serde(rename = "tfWd")]
    pub tf_wd: Option<f64>,
    #[serde(rename = "aS")]
    pub a_s: Option<f64>,
    #[serde(rename = "aF")]
    pub a_f: Option<f64>,
    pub es: Option<f64>,
    #[serde(rename = "blF")]
    pub bl_f: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DcmaLink {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub link_type: String,
    pub lag: f64,
    #[serde(default)]
    pub volume: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DcmaCpt {
    pub id: Option<String>,
    pub name: Option<String>,
    #[serde(default)]
    pub delay: f64,
    #[serde(rename = "finishShift", default)]
    pub finish_shift: f64,
    #[serde(rename = "actShift", default)]
    pub act_shift: f64,
    #[serde(default)]
    pub pass: bool,
    #[serde(default)]
    pub gated: bool,
    pub state: Option<String>,
    #[serde(default)]
    pub minute: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DcmaCpli {
    pub cp: f64,
    pub ff: f64,
    pub value: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DcmaInput {
    pub acts: Vec<DcmaAct>,
    pub links: Vec<DcmaLink>,
    #[serde(rename = "DD", default)]
    pub dd: f64,
    #[serde(rename = "hasCpm", default)]
    pub has_cpm: bool,
    #[serde(rename = "hasResources", default)]
    pub has_resources: bool,
    #[serde(rename = "hasBaseline", default)]
    pub has_baseline: bool,
    pub cpt: Option<DcmaCpt>,
    pub cpli: Option<DcmaCpli>,
    #[serde(default)]
    pub thresholds: DcmaThresholds,
}

#[derive(Debug, Clone, Serialize)]
pub struct DcmaRow {
    pub no: u8,
    pub key: String,
    pub name: String,
    pub num: serde_json::Value,
    pub den: serde_json::Value,
    pub value: serde_json::Value,
    pub fmt: String,
    pub thr: String,
    pub over: String,
    pub result: String,
    pub ids: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub links: Option<Vec<DcmaLink>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overridden: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpt: Option<DcmaCpt>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DcmaCounts {
    pub pass: usize,
    pub warn: usize,
    pub fail: usize,
    #[serde(rename = "n/c")]
    pub nc: usize,
    pub info: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct DcmaReport {
    pub rows: Vec<DcmaRow>,
    pub counts: DcmaCounts,
    #[serde(rename = "denomNote")]
    pub denom_note: String,
}

fn pct(n: usize, d: usize) -> f64 {
    if d == 0 {
        0.0
    } else {
        (100.0 * (n as f64)) / (d as f64)
    }
}

fn band_low(v: f64, lim: f64, w: f64) -> &'static str {
    if v <= lim {
        "pass"
    } else if lim > 0.0 && v <= lim + w {
        "warn"
    } else {
        "fail"
    }
}

fn band_high(v: f64, lim: f64, w: f64) -> &'static str {
    if v >= lim {
        "pass"
    } else if v >= lim - w {
        "warn"
    } else {
        "fail"
    }
}

fn unique_targets(links: &[DcmaLink]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for l in links {
        if seen.insert(l.to.as_str()) {
            out.push(l.to.clone());
        }
    }
    out
}

fn fmt_num(x: f64) -> String {
    if (x - x.trunc()).abs() < 1e-12 {
        format!("{}", x as i64)
    } else {
        format!("{x}")
    }
}

/// Pure deterministic DCMA 14-point evaluation matching `app/src/analysis/quality/dcma14.js`.
pub fn check_schedule(input: &DcmaInput) -> DcmaReport {
    let t = &input.thresholds;
    let w = t.warn_pt;

    let pop: Vec<&DcmaAct> = input
        .acts
        .iter()
        .filter(|a| a.incomplete && !a.loe)
        .collect();
    let p_len = pop.len();

    let by_id: HashMap<&str, &DcmaAct> = input.acts.iter().map(|a| (a.id.as_str(), a)).collect();
    let lp: Vec<DcmaLink> = input
        .links
        .iter()
        .filter(|l| by_id.get(l.to.as_str()).is_some_and(|a| a.incomplete))
        .cloned()
        .collect();
    let l_len = lp.len();

    let mut rows: Vec<DcmaRow> = Vec::with_capacity(14);
    let make_act = |no: u8, key: &str, name: String, ids: Vec<String>, lim: f64, thr: String| {
        let v = pct(ids.len(), p_len);
        let result = if p_len == 0 {
            "n/c"
        } else if lim == 0.0 {
            if ids.is_empty() { "pass" } else { "fail" }
        } else {
            band_low(v, lim, w)
        };
        DcmaRow {
            no,
            key: key.into(),
            name,
            num: serde_json::json!(ids.len()),
            den: serde_json::json!(p_len),
            value: serde_json::json!(v),
            fmt: format!("{v:.1}%"),
            thr,
            over: "incomplete normal + milestones".into(),
            result: result.into(),
            ids,
            links: None,
            overridden: None,
            cpt: None,
        }
    };

    // #1 Logic
    let open_ends: Vec<String> = pop
        .iter()
        .filter(|a| a.open_end)
        .map(|a| a.id.clone())
        .collect();
    rows.push(make_act(
        1,
        "logic",
        "Logic · missing predecessor or successor".into(),
        open_ends,
        t.logic_pct,
        format!("≤ {}%", fmt_num(t.logic_pct)),
    ));

    // #2 Leads, #3 Lags, #4 FS share
    let leads: Vec<DcmaLink> = lp.iter().filter(|l| l.lag < 0.0).cloned().collect();
    let lags: Vec<DcmaLink> = lp.iter().filter(|l| l.lag > 0.0).cloned().collect();
    let fs_cnt = lp.iter().filter(|l| l.link_type == "FS").count();
    let non_fs: Vec<DcmaLink> = lp.iter().filter(|l| l.link_type != "FS").cloned().collect();

    let v_leads = pct(leads.len(), l_len);
    rows.push(DcmaRow {
        no: 2,
        key: "leads".into(),
        name: "Leads".into(),
        num: serde_json::json!(leads.len()),
        den: serde_json::json!(l_len),
        value: serde_json::json!(v_leads),
        fmt: format!("{v_leads:.1}%"),
        thr: "= 0%".into(),
        over: "links, successor incomplete".into(),
        result: if leads.is_empty() { "pass" } else { "fail" }.into(),
        ids: unique_targets(&leads),
        links: Some(leads),
        overridden: None,
        cpt: None,
    });

    let v_lags = pct(lags.len(), l_len);
    rows.push(DcmaRow {
        no: 3,
        key: "lags".into(),
        name: "Lags".into(),
        num: serde_json::json!(lags.len()),
        den: serde_json::json!(l_len),
        value: serde_json::json!(v_lags),
        fmt: format!("{v_lags:.1}%"),
        thr: format!("≤ {}%", fmt_num(t.lags_pct)),
        over: "links, successor incomplete".into(),
        result: if l_len == 0 {
            "n/c"
        } else {
            band_low(v_lags, t.lags_pct, w)
        }
        .into(),
        ids: unique_targets(&lags),
        links: Some(lags),
        overridden: Some((t.lags_pct - 5.0).abs() > 1e-12),
        cpt: None,
    });

    let v_fs = pct(fs_cnt, l_len);
    rows.push(DcmaRow {
        no: 4,
        key: "fs".into(),
        name: "Relationship types · FS share".into(),
        num: serde_json::json!(fs_cnt),
        den: serde_json::json!(l_len),
        value: serde_json::json!(v_fs),
        fmt: format!("{v_fs:.1}%"),
        thr: format!("≥ {}%", fmt_num(t.fs_pct)),
        over: "links, successor incomplete".into(),
        result: if l_len == 0 {
            "n/c"
        } else {
            band_high(v_fs, t.fs_pct, w)
        }
        .into(),
        ids: unique_targets(&non_fs),
        links: Some(non_fs),
        overridden: None,
        cpt: None,
    });

    // #5 Hard constraints
    let hard_ids: Vec<String> = pop
        .iter()
        .filter(|a| a.hard)
        .map(|a| a.id.clone())
        .collect();
    rows.push(make_act(
        5,
        "hard",
        "Hard constraints · primary + secondary".into(),
        hard_ids,
        t.hard_pct,
        format!("≤ {}%", fmt_num(t.hard_pct)),
    ));

    // #6 High float
    let high_float: Vec<String> = if input.has_cpm {
        pop.iter()
            .filter(|a| a.tf_wd.is_some_and(|tf| tf > t.float_wd))
            .map(|a| a.id.clone())
            .collect()
    } else {
        Vec::new()
    };
    rows.push(make_act(
        6,
        "float",
        format!(
            "High float · TF > {} wd on own calendar",
            fmt_num(t.float_wd)
        ),
        high_float,
        t.float_pct,
        format!("≤ {}%", fmt_num(t.float_pct)),
    ));

    // #7 Negative float
    let neg_ids: Vec<String> = if input.has_cpm {
        pop.iter()
            .filter(|a| a.tf_wd.is_some_and(|tf| tf < 0.0))
            .map(|a| a.id.clone())
            .collect()
    } else {
        Vec::new()
    };
    let neg_name = if neg_ids.is_empty() {
        "Negative float".to_owned()
    } else {
        let head: Vec<&str> = neg_ids.iter().take(3).map(String::as_str).collect();
        let ell = if neg_ids.len() > 3 { " …" } else { "" };
        format!("Negative float · {}{ell}", head.join(", "))
    };
    rows.push(make_act(7, "neg", neg_name, neg_ids, 0.0, "= 0%".into()));

    // #8 High duration
    let high_dur: Vec<String> = pop
        .iter()
        .filter(|a| a.task && a.rem > t.dur_wd)
        .map(|a| a.id.clone())
        .collect();
    rows.push(make_act(
        8,
        "dur",
        format!("High duration · > {} wd on own calendar", fmt_num(t.dur_wd)),
        high_dur,
        t.dur_pct,
        format!("≤ {}%", fmt_num(t.dur_pct)),
    ));

    // #9 Invalid dates
    let invalid_ids: Vec<String> = pop
        .iter()
        .filter(|a| {
            a.a_s.is_some_and(|s| s > input.dd)
                || a.a_f.is_some_and(|f| f > input.dd)
                || (a.status == "NotStart" && a.es.is_some_and(|es| es < input.dd))
        })
        .map(|a| a.id.clone())
        .collect();
    rows.push(make_act(
        9,
        "invalid",
        "Invalid dates".into(),
        invalid_ids,
        0.0,
        "= 0%".into(),
    ));

    // #10 Resources (informational)
    if input.has_resources {
        let ids: Vec<String> = pop
            .iter()
            .filter(|a| a.task && !a.has_res)
            .map(|a| a.id.clone())
            .collect();
        let v = pct(ids.len(), p_len);
        rows.push(DcmaRow {
            no: 10,
            key: "res".into(),
            name: "Resources · work without resources".into(),
            num: serde_json::json!(ids.len()),
            den: serde_json::json!(p_len),
            value: serde_json::json!(v),
            fmt: format!("{v:.1}%"),
            thr: "informational".into(),
            over: "incomplete normal + milestones · informational".into(),
            result: "info".into(),
            ids,
            links: None,
            overridden: None,
            cpt: None,
        });
    } else {
        rows.push(DcmaRow {
            no: 10,
            key: "res".into(),
            name: "Resources · work without resources".into(),
            num: serde_json::Value::Null,
            den: serde_json::json!(p_len),
            value: serde_json::Value::Null,
            fmt: "—".into(),
            thr: "informational".into(),
            over: "no resources loaded".into(),
            result: "n/c".into(),
            ids: Vec::new(),
            links: None,
            overridden: None,
            cpt: None,
        });
    }

    // #11 Missed tasks & #14 BEI
    let due: Vec<&DcmaAct> = input
        .acts
        .iter()
        .filter(|a| !a.loe && a.bl_f.is_some_and(|f| f <= input.dd))
        .collect();
    if !due.is_empty() {
        let missed: Vec<String> = due
            .iter()
            .filter(|a| !a.done)
            .map(|a| a.id.clone())
            .collect();
        let done_cnt = due.iter().filter(|a| a.done).count();
        let v_missed = pct(missed.len(), due.len());
        rows.push(DcmaRow {
            no: 11,
            key: "missed".into(),
            name: "Missed tasks".into(),
            num: serde_json::json!(missed.len()),
            den: serde_json::json!(due.len()),
            value: serde_json::json!(v_missed),
            fmt: format!("{v_missed:.1}%"),
            thr: format!("≤ {}%", fmt_num(t.missed_pct)),
            over: "baseline finish ≤ data date, not finished".into(),
            result: band_low(v_missed, t.missed_pct, w).into(),
            ids: missed.clone(),
            links: None,
            overridden: None,
            cpt: None,
        });
        let bei = (done_cnt as f64) / (due.len() as f64);
        rows.push(DcmaRow {
            no: 14,
            key: "bei".into(),
            name: "BEI · baseline execution index".into(),
            num: serde_json::json!(done_cnt),
            den: serde_json::json!(due.len()),
            value: serde_json::json!(bei),
            fmt: format!("{bei:.2}"),
            thr: format!("≥ {:.2}", t.bei),
            over: "done ÷ baseline finish ≤ data date".into(),
            result: band_high(bei, t.bei, w / 100.0).into(),
            ids: missed,
            links: None,
            overridden: None,
            cpt: None,
        });
    } else {
        for (no, key, name, thr) in [
            (
                11u8,
                "missed",
                "Missed tasks",
                format!("≤ {}%", fmt_num(t.missed_pct)),
            ),
            (
                14u8,
                "bei",
                "BEI · baseline execution index",
                format!("≥ {:.2}", t.bei),
            ),
        ] {
            rows.push(DcmaRow {
                no,
                key: key.into(),
                name: name.into(),
                num: serde_json::Value::Null,
                den: serde_json::Value::Null,
                value: serde_json::Value::Null,
                fmt: "—".into(),
                thr,
                over: "no baseline dates in the file".into(),
                result: "n/c".into(),
                ids: Vec::new(),
                links: None,
                overridden: None,
                cpt: None,
            });
        }
    }

    // #12 Critical path test
    let cpt = input.cpt.clone();
    let (cpt_num, cpt_val, cpt_fmt, cpt_over, cpt_res, cpt_ids) = match &cpt {
        None => (
            serde_json::Value::Null,
            serde_json::Value::Null,
            "—".to_owned(),
            "no not-started critical activity".to_owned(),
            "n/c".to_owned(),
            Vec::new(),
        ),
        Some(c) => {
            let over = if c.gated {
                format!(
                    "not run · P6 parity {}",
                    c.state.as_deref().unwrap_or("unknown")
                )
            } else if let Some(id) = &c.id {
                let min_s = if c.minute { " · minute CPM" } else { "" };
                format!("wd, +{} wd at {id}{min_s}", fmt_num(c.delay))
            } else {
                "no not-started critical activity".to_owned()
            };
            let res = if c.gated {
                "n/c"
            } else if c.pass {
                "pass"
            } else {
                "fail"
            };
            let ids = match &c.id {
                Some(id) if !c.pass => vec![id.clone()],
                _ => Vec::new(),
            };
            let shift_str = format!("+{}", fmt_num(c.finish_shift));
            (
                serde_json::json!(shift_str),
                serde_json::json!(c.finish_shift),
                shift_str,
                over,
                res.to_owned(),
                ids,
            )
        }
    };
    rows.push(DcmaRow {
        no: 12,
        key: "cpt".into(),
        name: "Critical path test · delay inserted, CPM re-run".into(),
        num: cpt_num,
        den: serde_json::Value::Null,
        value: cpt_val,
        fmt: cpt_fmt,
        thr: "finish moves".into(),
        over: cpt_over,
        result: cpt_res,
        ids: cpt_ids,
        links: None,
        overridden: None,
        cpt,
    });

    // #13 CPLI
    if let Some(c) = &input.cpli {
        rows.push(DcmaRow {
            no: 13,
            key: "cpli".into(),
            name: "CPLI · vs baseline completion".into(),
            num: serde_json::json!(c.cp + c.ff),
            den: serde_json::json!(c.cp),
            value: serde_json::json!(c.value),
            fmt: format!("{:.2}", c.value),
            thr: format!("≥ {:.2}", t.cpli),
            over: "CP wd + finish float ÷ CP wd".into(),
            result: band_high(c.value, t.cpli, w / 100.0).into(),
            ids: Vec::new(),
            links: None,
            overridden: None,
            cpt: None,
        });
    } else {
        let over = if !input.has_baseline {
            "no baseline finish · strict CPLI is against the baseline"
        } else if !input.has_cpm {
            "no CPM result · network did not solve"
        } else {
            "no remaining duration · finish not after data date"
        };
        rows.push(DcmaRow {
            no: 13,
            key: "cpli".into(),
            name: "CPLI · vs baseline completion".into(),
            num: serde_json::Value::Null,
            den: serde_json::Value::Null,
            value: serde_json::Value::Null,
            fmt: "—".into(),
            thr: format!("≥ {:.2}", t.cpli),
            over: over.into(),
            result: "n/c".into(),
            ids: Vec::new(),
            links: None,
            overridden: None,
            cpt: None,
        });
    }

    rows.sort_by_key(|r| r.no);

    let mut counts = DcmaCounts {
        pass: 0,
        warn: 0,
        fail: 0,
        nc: 0,
        info: 0,
    };
    for r in &rows {
        match r.result.as_str() {
            "pass" => counts.pass += 1,
            "warn" => counts.warn += 1,
            "fail" => counts.fail += 1,
            "info" => counts.info += 1,
            _ => counts.nc += 1,
        }
    }

    let incomplete_cnt = input.acts.iter().filter(|a| a.incomplete).count();
    let loe_cnt = input.acts.iter().filter(|a| a.loe && a.incomplete).count();
    let due_part = if due.is_empty() {
        String::new()
    } else {
        format!(" · #11/#14: {} with baseline finish ≤ data date", due.len())
    };
    let denom_note = format!(
        "denominators: {} activities · {incomplete_cnt} incomplete → {p_len} normal + milestones (LOE / WBS summary {loe_cnt} excluded) · #2–4: {l_len} links{due_part}",
        input.acts.len()
    );

    DcmaReport {
        rows,
        counts,
        denom_note,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_all_14_dcma_checks() {
        let input = DcmaInput {
            acts: vec![
                DcmaAct {
                    id: "A1".into(),
                    incomplete: true,
                    done: false,
                    loe: false,
                    task: true,
                    open_end: false,
                    hard: false,
                    has_res: true,
                    status: "NotStart".into(),
                    rem: 10.0,
                    tf_wd: Some(0.0),
                    a_s: None,
                    a_f: None,
                    es: Some(5.0),
                    bl_f: Some(15.0),
                },
                DcmaAct {
                    id: "A2".into(),
                    incomplete: true,
                    done: false,
                    loe: false,
                    task: true,
                    open_end: true,
                    hard: true,
                    has_res: false,
                    status: "NotStart".into(),
                    rem: 50.0,
                    tf_wd: Some(-2.0),
                    a_s: None,
                    a_f: None,
                    es: Some(2.0),
                    bl_f: Some(4.0),
                },
            ],
            links: vec![DcmaLink {
                from: "A1".into(),
                to: "A2".into(),
                link_type: "SS".into(),
                lag: -1.0,
                volume: false,
            }],
            dd: 5.0,
            has_cpm: true,
            has_resources: true,
            has_baseline: true,
            cpt: Some(DcmaCpt {
                id: Some("A1".into()),
                name: Some("Act 1".into()),
                delay: 10.0,
                finish_shift: 10.0,
                act_shift: 10.0,
                pass: true,
                gated: false,
                state: None,
                minute: false,
            }),
            cpli: Some(DcmaCpli {
                cp: 20.0,
                ff: -2.0,
                value: 0.9,
            }),
            thresholds: DcmaThresholds::default(),
        };
        let rep = check_schedule(&input);
        assert_eq!(rep.rows.len(), 14);
        assert_eq!(rep.rows[0].ids, vec!["A2"]);
        assert_eq!(rep.rows[1].result, "fail"); // lead
        assert_eq!(rep.rows[6].ids, vec!["A2"]); // negative float
        assert_eq!(rep.rows[7].ids, vec!["A2"]); // high dur 50 > 44
        assert_eq!(rep.rows[8].ids, vec!["A2"]); // invalid date es 2 < DD 5
        assert_eq!(rep.rows[11].result, "pass"); // cpt
        assert_eq!(rep.rows[12].result, "fail"); // cpli 0.90 < 0.95
    }
}
