//! Earned Value Analysis (EVA) matching `app/src/workspace/logic/eva.js`.
//!
//! Computes `BAC`, `BCWS` (`PV`), `BCWP` (`EV`), `ACWP` (`AC`), `SV`, `SV%`, `CV`, `CV%`,
//! `SPI`, `CPI`, `PF`, `EAC`, `ETC`, `VAC`, `VAC%`, `TCPI`, `PSc`, `PSp`, and Earned Schedule
//! (`ES`, `AT`, `SV(t)`, `SPI(t)`) at project, WBS phase, and activity levels.
//!
//! The planned-value curve over `0..=H` is computed in `O(N + H)` using per-calendar
//! working-day difference arrays, matching the `O(N * H)` JS reference to `< 1e-9`.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

use crate::cpm_fast::FastCpmKernel;
use crate::model::{ActivityStatus, AnalysisProject};

#[inline]
fn r6(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

#[inline]
fn div(a: f64, b: f64) -> Option<f64> {
    if a.is_finite() && b.is_finite() && b != 0.0 {
        let q = a / b;
        if q.is_finite() { Some(q) } else { None }
    } else {
        None
    }
}

#[inline]
fn wd_idx(cal: &Calendar, t: i32) -> i32 {
    let h1 = cal.horizon + 1;
    let clamped = t.clamp(0, h1) as usize;
    let base = cal.idx_before.get(clamped).copied().unwrap_or(0);
    if t > h1 { base + (t - h1) } else { base }
}

#[inline]
fn share_of(es: i32, ef: i32, t: i32, w_es: i32, w_ef: i32, w_min: i32) -> f64 {
    if ef <= es {
        return if t >= es { 1.0 } else { 0.0 };
    }
    let total = w_ef - w_es;
    if total <= 0 {
        return if t >= ef { 1.0 } else { 0.0 };
    }
    (f64::from(w_min - w_es) / f64::from(total)).clamp(0.0, 1.0)
}

#[inline]
fn phase_of(wbs: &str) -> &str {
    wbs.split(" / ").next().unwrap_or("")
}

/// EVA request payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaRequest {
    pub project: AnalysisProject,
    #[serde(default)]
    pub baseline: Option<AnalysisProject>,
    #[serde(default)]
    pub dd: Option<i32>,
    #[serde(default)]
    pub pf: Option<f64>,
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(default)]
    pub material_actual_cost: f64,
    #[serde(default = "default_include_curve")]
    pub include_curve: bool,
}

const fn default_include_curve() -> bool {
    true
}

/// Standard EVA indicator set matching `eva.js` `indicators()`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaIndicators {
    pub bac: f64,
    pub bcws: f64,
    pub bcwp: f64,
    pub acwp: Option<f64>,
    pub cv: Option<f64>,
    pub cv_pct: Option<f64>,
    pub sv: f64,
    pub sv_pct: Option<f64>,
    pub cpi: Option<f64>,
    pub spi: Option<f64>,
    pub pf: Option<f64>,
    pub pf_default: Option<f64>,
    pub no_actual: bool,
    pub eac: Option<f64>,
    pub etc: Option<f64>,
    pub vac: Option<f64>,
    pub vac_pct: Option<f64>,
    pub tcpi: Option<f64>,
    pub psc: Option<f64>,
    pub psp: Option<f64>,
    pub es_wd: Option<f64>,
    pub at_wd: Option<f64>,
    pub svt_wd: Option<f64>,
    pub svt_hours: Option<f64>,
    pub spit: Option<f64>,
}

/// Input totals for computing EVA indicators.
#[derive(Debug, Clone, Copy)]
pub struct EvaTotals {
    pub bac: f64,
    pub bcws: f64,
    pub bcwp: f64,
    pub acwp: Option<f64>,
    pub pf: Option<f64>,
    pub at_wd: Option<f64>,
    pub es_wd: Option<f64>,
    pub hpd: f64,
}

/// Compute EVA indicators from totals.
#[must_use]
pub fn indicators(totals: EvaTotals) -> EvaIndicators {
    let EvaTotals {
        bac,
        bcws,
        bcwp,
        acwp,
        pf,
        at_wd,
        es_wd,
        hpd,
    } = totals;
    let bac = if bac.is_finite() { bac } else { 0.0 };
    let bcws = if bcws.is_finite() { bcws } else { 0.0 };
    let bcwp = if bcwp.is_finite() { bcwp } else { 0.0 };
    let acwp = acwp.filter(|a| a.is_finite());
    let pf = pf.filter(|p| p.is_finite() && *p >= 0.0);
    let no_actual = acwp.is_none_or(|a| a <= 0.0);
    let cpi = if no_actual {
        None
    } else {
        acwp.and_then(|a| div(bcwp, a))
    };
    let spi = div(bcwp, bcws);
    let pf_default = cpi.and_then(|c| if c != 0.0 { Some(1.0 / c) } else { None });
    let pf_used = pf.or(pf_default);
    let eac = if !no_actual {
        match (acwp, pf_used) {
            (Some(a), Some(p)) => Some(a + (bac - bcwp) * p),
            _ => None,
        }
    } else {
        None
    };
    let etc = match (eac, acwp) {
        (Some(e), Some(a)) => Some(r6(e - a)),
        _ => None,
    };
    let vac = eac.map(|e| r6(bac - e));
    let vac_pct = eac.and_then(|e| div(bac - e, e));
    let tcpi = match (eac, acwp) {
        (Some(e), Some(a)) if (e - a) != 0.0 => Some((bac - bcwp) / (e - a)),
        _ => None,
    };
    let svt_wd = match (es_wd, at_wd) {
        (Some(es), Some(at)) => Some(es - at),
        _ => None,
    };
    let svt_hours = svt_wd.map(|v| v * hpd);
    let spit = match (es_wd, at_wd) {
        (Some(es), Some(at)) if at != 0.0 => Some(es / at),
        _ => None,
    };

    EvaIndicators {
        bac: r6(bac),
        bcws: r6(bcws),
        bcwp: r6(bcwp),
        acwp: acwp.map(r6),
        cv: if no_actual {
            None
        } else {
            acwp.map(|a| r6(bcwp - a))
        },
        cv_pct: if no_actual {
            None
        } else {
            acwp.and_then(|a| div(bcwp - a, bcwp))
        },
        sv: r6(bcwp - bcws),
        sv_pct: div(bcwp - bcws, bcws),
        cpi,
        spi,
        pf: pf_used,
        pf_default,
        no_actual,
        eac: eac.map(r6),
        etc,
        vac,
        vac_pct,
        tcpi,
        psc: div(bcws, bac),
        psp: div(bcwp, bac),
        es_wd,
        at_wd,
        svt_wd,
        svt_hours,
        spit,
    }
}

/// Per-phase EVA rollup row.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaPhaseRow {
    pub name: String,
    #[serde(flatten)]
    pub ind: EvaIndicators,
}

/// Per-activity EVA row.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaActivityRow {
    pub id: String,
    pub name: String,
    pub phase: String,
    #[serde(flatten)]
    pub ind: EvaIndicators,
}

/// Planned-value curve `{ t, pv }`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvaCurve {
    pub t: Vec<i32>,
    pub pv: Vec<f64>,
}

/// Full EVA result.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvaResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub dd: i32,
    pub at_wd: f64,
    pub unmatched: usize,
    pub project: Option<EvaIndicators>,
    pub phases: Vec<EvaPhaseRow>,
    pub activities: Vec<EvaActivityRow>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub curve: Option<EvaCurve>,
}

struct EvaItem {
    id: String,
    name: String,
    phase: String,
    phase_idx: usize,
    bac: f64,
    cal_idx: usize,
    es: i32,
    ef: i32,
    w0: i32,
    w_es: i32,
    w_ef: i32,
    w_dd: i32,
    w_min: i32,
    hpd: f64,
    earned: f64,
    acwp: f64,
    complete: bool,
    active: bool,
}

/// Build the exact PV curve over `0..=h` in `O(items + cals * h)` using working-day difference arrays.
fn build_pv_curve(items: &[&EvaItem], cals: &[Calendar], h: usize) -> Vec<f64> {
    let mut pv = vec![0.0f64; h + 1];
    // Separate step additions (milestones or zero-working-day spans) from linear-in-working-day spans.
    let mut step_diff = vec![0.0f64; h + 2];
    let n_cals = cals.len();
    let mut cal_diffs: Vec<Vec<f64>> = cals
        .iter()
        .map(|c| vec![0.0f64; c.work_list.len() + 2])
        .collect();
    let mut cal_used = vec![false; n_cals];
    let mut cal_extra_tail: Vec<Vec<(i32, i32, f64)>> = vec![Vec::new(); n_cals];

    for item in items {
        let es = item.es;
        let ef = item.ef;
        if ef <= es {
            let t0 = es.max(0) as usize;
            if t0 <= h {
                step_diff[t0] += item.bac;
            }
            continue;
        }
        let total = item.w_ef - item.w_es;
        if total <= 0 {
            let t0 = ef.max(0) as usize;
            if t0 <= h {
                step_diff[t0] += item.bac;
            }
            continue;
        }
        let rate = item.bac / f64::from(total);
        let c = &cals[item.cal_idx];
        let h1 = c.horizon + 1;
        // If the activity starts before 0 or finishes past calendar horizon+1, fall back to direct loop for this item.
        if es < 0 || ef > h1 {
            cal_extra_tail[item.cal_idx].push((es, ef, item.bac));
            continue;
        }
        let w_es = item.w_es as usize;
        let w_ef = item.w_ef as usize;
        if w_ef <= c.work_list.len() {
            cal_diffs[item.cal_idx][w_es] += rate;
            cal_diffs[item.cal_idx][w_ef] -= rate;
            cal_used[item.cal_idx] = true;
        } else {
            cal_extra_tail[item.cal_idx].push((es, ef, item.bac));
        }
    }

    // Prefix-sum step additions
    let mut running_step = 0.0f64;
    for t in 0..=h {
        running_step += step_diff[t];
        pv[t] = running_step;
    }

    // For each calendar that has linear items, prefix-sum its working-day rate -> cumulative PV by working-day index
    for ci in 0..n_cals {
        if cal_used[ci] {
            let c = &cals[ci];
            let diff = &cal_diffs[ci];
            let wl_len = c.work_list.len();
            let mut cum_by_wd = vec![0.0f64; wl_len + 1];
            let mut active_rate = 0.0f64;
            let mut cum = 0.0f64;
            for w in 0..wl_len {
                active_rate += diff[w];
                cum += active_rate;
                cum_by_wd[w + 1] = cum;
            }
            let h1 = c.horizon + 1;
            for (t, cell) in pv.iter_mut().enumerate().take(h + 1) {
                let ti = t as i32;
                let w = if ti <= h1 {
                    c.idx_before.get(t).copied().unwrap_or(0) as usize
                } else {
                    wl_len
                };
                *cell += cum_by_wd[w.min(wl_len)];
            }
        }
        // Any out-of-horizon edge items
        for &(es, ef, bac) in &cal_extra_tail[ci] {
            let c = &cals[ci];
            let w_es = wd_idx(c, es);
            let w_ef = wd_idx(c, ef);
            for (t, cell) in pv.iter_mut().enumerate().take(h + 1) {
                let ti = t as i32;
                let w_min = wd_idx(c, ti.min(ef));
                *cell += bac * share_of(es, ef, ti, w_es, w_ef, w_min);
            }
        }
    }

    pv
}

fn es_of(bcwp: f64, curve_pv: &[f64], dcal: &Calendar) -> f64 {
    if !bcwp.is_finite() || bcwp <= 0.0 {
        return 0.0;
    }
    for k in 1..curve_pv.len() {
        if curve_pv[k] >= bcwp - 1e-9 {
            let span = curve_pv[k] - curve_pv[k - 1];
            let frac = if span > 0.0 {
                (bcwp - curve_pv[k - 1]) / span
            } else {
                1.0
            };
            return f64::from(wd_idx(dcal, (k - 1) as i32)) + frac;
        }
    }
    f64::from(wd_idx(dcal, curve_pv.len().saturating_sub(1) as i32))
}

/// Run Earned Value Analysis on a project (with optional baseline project).
#[must_use]
pub fn eva_compute(req: &EvaRequest) -> EvaResult {
    let p = &req.project;
    let base = req.baseline.as_ref().unwrap_or(p);
    let dd = req.dd.unwrap_or(p.data_date);

    let mut bcpm = match FastCpmKernel::build(base, None) {
        Ok(k) => k,
        Err(_) => {
            return EvaResult {
                ok: false,
                reason: Some("baseline-unsolved".to_owned()),
                dd,
                at_wd: 0.0,
                unmatched: 0,
                project: None,
                phases: Vec::new(),
                activities: Vec::new(),
                curve: None,
            };
        }
    };
    bcpm.solve_base();

    let brates = base.rates_map();
    let mut base_by_id: HashMap<&str, usize> = HashMap::with_capacity(base.activities.len());
    for (i, a) in base.activities.iter().enumerate() {
        base_by_id.insert(a.id.as_str(), i);
    }

    let cal_hpd: Vec<f64> = if base.calendars.is_empty() {
        vec![8.0]
    } else {
        base.calendars.iter().map(|c| c.hours_per_day).collect()
    };

    let mut phase_order: Vec<String> = Vec::new();
    let mut phase_map: HashMap<String, usize> = HashMap::new();
    let mut items: Vec<EvaItem> = Vec::with_capacity(p.activities.len());
    let mut unmatched = 0usize;

    for a in &p.activities {
        if a.is_loe() {
            continue;
        }
        let Some(&bi) = base_by_id.get(a.id.as_str()) else {
            unmatched += 1;
            continue;
        };
        let ph = phase_of(&a.wbs);
        if let Some(ref sc) = req.scope
            && ph != sc.as_str()
        {
            continue;
        }
        let b = &base.activities[bi];
        let bac = b.bac(&brates);
        if !bac.is_finite() || bac <= 0.0 {
            continue;
        }
        let cal_idx = bcpm.cal_of[bi];
        let cal = &bcpm.cals[cal_idx];
        let es = bcpm.es[bi];
        let ef = bcpm.ef[bi];
        let earned = if a.status == ActivityStatus::Complete {
            1.0
        } else {
            (a.pct_complete / 100.0).clamp(0.0, 1.0)
        };
        let phase_idx = match phase_map.get(ph) {
            Some(&idx) => idx,
            None => {
                let idx = phase_order.len();
                phase_order.push(ph.to_owned());
                phase_map.insert(ph.to_owned(), idx);
                idx
            }
        };
        items.push(EvaItem {
            id: a.id.clone(),
            name: a.name.clone(),
            phase: ph.to_owned(),
            phase_idx,
            bac,
            cal_idx,
            es,
            ef,
            w0: wd_idx(cal, 0),
            w_es: wd_idx(cal, es),
            w_ef: wd_idx(cal, ef),
            w_dd: wd_idx(cal, dd),
            w_min: wd_idx(cal, dd.min(ef)),
            hpd: cal_hpd.get(cal_idx).copied().unwrap_or(8.0),
            earned,
            acwp: a.act_cost.max(0.0),
            complete: a.status == ActivityStatus::Complete,
            active: a.status == ActivityStatus::Active,
        });
    }

    let total_bac: f64 = items.iter().map(|i| i.bac).sum();
    if !total_bac.is_finite() || total_bac <= 0.0 {
        return EvaResult {
            ok: false,
            reason: Some("no-cost".to_owned()),
            dd,
            at_wd: 0.0,
            unmatched,
            project: None,
            phases: Vec::new(),
            activities: Vec::new(),
            curve: None,
        };
    }

    let h = p.horizon.max(base.horizon).max(dd + 2).max(0) as usize;
    let dcal = &bcpm.cals[bcpm.default_cal_idx];
    let hpd = cal_hpd.get(bcpm.default_cal_idx).copied().unwrap_or(8.0);
    let at_wd = f64::from(wd_idx(dcal, dd) - wd_idx(dcal, 0));

    let all_refs: Vec<&EvaItem> = items.iter().collect();
    let proj_pv_curve = build_pv_curve(&all_refs, &bcpm.cals, h);

    let mat_ac = if req.scope.is_none() {
        req.material_actual_cost.max(0.0)
    } else {
        0.0
    };

    let proj_bcws = proj_pv_curve
        .get(dd.max(0) as usize)
        .copied()
        .unwrap_or_else(|| {
            items
                .iter()
                .map(|i| i.bac * share_of(i.es, i.ef, dd, i.w_es, i.w_ef, i.w_min))
                .sum()
        });
    let proj_bcwp: f64 = items.iter().map(|i| i.bac * i.earned).sum();
    let proj_acwp: f64 = items.iter().map(|i| i.acwp).sum::<f64>() + mat_ac;
    let proj_es = es_of(proj_bcwp, &proj_pv_curve, dcal);
    let proj_ind = indicators(EvaTotals {
        bac: total_bac,
        bcws: proj_bcws,
        bcwp: proj_bcwp,
        acwp: Some(proj_acwp),
        pf: req.pf,
        at_wd: Some(at_wd),
        es_wd: Some(proj_es),
        hpd,
    });

    // Phase rollups
    let mut phase_buckets: Vec<Vec<&EvaItem>> = vec![Vec::new(); phase_order.len()];
    for item in &items {
        phase_buckets[item.phase_idx].push(item);
    }
    let mut phases = Vec::with_capacity(phase_order.len());
    for (pi, name) in phase_order.into_iter().enumerate() {
        let bucket = &phase_buckets[pi];
        let bac: f64 = bucket.iter().map(|i| i.bac).sum();
        let bcws: f64 = bucket
            .iter()
            .map(|i| i.bac * share_of(i.es, i.ef, dd, i.w_es, i.w_ef, i.w_min))
            .sum();
        let bcwp: f64 = bucket.iter().map(|i| i.bac * i.earned).sum();
        let acwp: f64 = bucket.iter().map(|i| i.acwp).sum();
        let ph_curve = build_pv_curve(bucket, &bcpm.cals, h);
        let ph_es = es_of(bcwp, &ph_curve, dcal);
        phases.push(EvaPhaseRow {
            name,
            ind: indicators(EvaTotals {
                bac,
                bcws,
                bcwp,
                acwp: Some(acwp),
                pf: req.pf,
                at_wd: Some(at_wd),
                es_wd: Some(ph_es),
                hpd,
            }),
        });
    }

    // Activity rows (matching eva.js evaActivities)
    let mut activities = Vec::with_capacity(items.len());
    for i in &items {
        let bcws = i.bac * share_of(i.es, i.ef, dd, i.w_es, i.w_ef, i.w_min);
        let bcwp = i.bac * i.earned;
        let (a_es, a_at, a_hpd) = if !i.complete && i.earned < 1.0 && (i.earned > 0.0 || i.active) {
            (
                Some(f64::from(i.w_es - i.w0) + i.earned * f64::from(i.w_ef - i.w_es)),
                Some(f64::from(i.w_dd - i.w0)),
                i.hpd,
            )
        } else {
            (None, None, hpd)
        };
        activities.push(EvaActivityRow {
            id: i.id.clone(),
            name: i.name.clone(),
            phase: i.phase.clone(),
            ind: indicators(EvaTotals {
                bac: i.bac,
                bcws,
                bcwp,
                acwp: Some(i.acwp),
                pf: req.pf,
                at_wd: a_at,
                es_wd: a_es,
                hpd: a_hpd,
            }),
        });
    }

    let curve = if req.include_curve {
        Some(EvaCurve {
            t: (0..=h as i32).collect(),
            pv: proj_pv_curve,
        })
    } else {
        None
    };

    EvaResult {
        ok: true,
        reason: None,
        dd,
        at_wd,
        unmatched,
        project: Some(proj_ind),
        phases,
        activities,
        curve,
    }
}

/// Summary rollup helper for quick period / WBS verification.
#[must_use]
pub fn wbs_summary(result: &EvaResult) -> BTreeMap<String, (f64, f64, f64)> {
    let mut out = BTreeMap::new();
    for ph in &result.phases {
        out.insert(
            ph.name.clone(),
            (ph.ind.bcws, ph.ind.bcwp, ph.ind.acwp.unwrap_or(0.0)),
        );
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eva_indicators_exact_and_safe_on_zero_denominators() {
        let ind = indicators(EvaTotals {
            bac: 1000.0,
            bcws: 500.0,
            bcwp: 400.0,
            acwp: Some(500.0),
            pf: None,
            at_wd: Some(10.0),
            es_wd: Some(8.0),
            hpd: 8.0,
        });
        assert_eq!(ind.sv, -100.0);
        assert_eq!(ind.cv, Some(-100.0));
        assert!((ind.spi.expect("spi") - 0.8).abs() < 1e-9);
        assert!((ind.cpi.expect("cpi") - 0.8).abs() < 1e-9);
        assert!((ind.eac.expect("eac") - 1250.0).abs() < 1e-6);
        assert!((ind.etc.expect("etc") - 750.0).abs() < 1e-6);
        assert!((ind.vac.expect("vac") + 250.0).abs() < 1e-6);

        let z = indicators(EvaTotals {
            bac: 1000.0,
            bcws: 0.0,
            bcwp: 0.0,
            acwp: Some(0.0),
            pf: None,
            at_wd: Some(0.0),
            es_wd: Some(0.0),
            hpd: 8.0,
        });
        assert!(z.spi.is_none());
        assert!(z.cpi.is_none());
        assert!(z.eac.is_none());
        assert!(z.etc.is_none());
        assert!(z.vac.is_none());
        assert!(z.spit.is_none());
    }
}
