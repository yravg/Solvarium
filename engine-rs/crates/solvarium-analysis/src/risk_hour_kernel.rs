//! Wave 14 #12: `analysis/risk/hourKernel.ts` — forward-only hour CPM kernel for Monte Carlo risk.

/// Piecewise working-interval calendar for exact P6-parity hour CPM in Rust.
/// Intervals `[seg_start[k], seg_end[k])` are sorted non-overlapping working spans in ms,
/// with cumulative working units `seg_cum[k]` at the start of interval `k` (unit_ms = 3_600_000 for hours or 60_000 for minutes).
struct SegCal<'a> {
    starts: &'a [f64],
    ends: &'a [f64],
    cum: &'a [f64],
    unit_ms: f64,
}

impl<'a> SegCal<'a> {
    #[inline]
    fn idx(&self, ms: f64) -> f64 {
        let n = self.starts.len();
        if n == 0 {
            return ms / self.unit_ms;
        }
        // Binary search last interval with starts[k] <= ms
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if self.starts[mid] <= ms {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo == 0 {
            return 0.0;
        }
        let k = lo - 1;
        if ms >= self.ends[k] {
            self.cum[k + 1]
        } else {
            self.cum[k] + (ms - self.starts[k]) / self.unit_ms
        }
    }

    #[inline]
    fn snap_start(&self, ms: f64) -> f64 {
        let n = self.starts.len();
        if n == 0 {
            return ms;
        }
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if self.ends[mid] <= ms {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo >= n {
            return self.ends[n - 1];
        }
        if ms < self.starts[lo] {
            self.starts[lo]
        } else {
            ms
        }
    }

    #[inline]
    fn snap_finish(&self, ms: f64) -> f64 {
        let n = self.starts.len();
        if n == 0 {
            return ms;
        }
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if self.starts[mid] < ms {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo == 0 {
            return self.starts[0];
        }
        let k = lo - 1;
        if ms <= self.ends[k] { ms } else { self.ends[k] }
    }

    #[inline]
    fn start_at(&self, target_u: f64) -> f64 {
        let n = self.starts.len();
        if n == 0 {
            return target_u * self.unit_ms;
        }
        let u = target_u.max(0.0);
        // Find first interval with cum[k+1] > u
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if self.cum[mid + 1] <= u {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo >= n {
            return self.ends[n - 1];
        }
        self.starts[lo] + (u - self.cum[lo]) * self.unit_ms
    }

    #[inline]
    fn add(&self, ms: f64, delta_u: f64, back: bool) -> f64 {
        if delta_u == 0.0 {
            return ms;
        }
        let n = self.starts.len();
        if n == 0 {
            return ms + delta_u * self.unit_ms;
        }
        let target = (self.idx(ms) + delta_u).max(0.0);
        if back || delta_u < 0.0 {
            return self.start_at(target);
        }
        // Forward finish: find first interval with cum[k+1] >= target
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if self.cum[mid + 1] < target {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if lo >= n {
            return self.ends[n - 1];
        }
        self.starts[lo] + (target - self.cum[lo]) * self.unit_ms
    }
}

/// Run a forward-only hour CPM pass matching `hourKernel.ts` `finish()`.
/// Supports continuous 24h (`seg_offsets` empty) or exact piecewise working intervals per calendar.
/// `cstr_kind`: 0=MSOA/MSO, 1=MANDSTART, 2=MEOA/MEO, 3=MANDFIN.
/// Output: `1 + n * 4` f64s:
///   `[0]` project finish ms
///   for each task i: `[ES[i], EF[i], DRV[i] as f64, DTY[i] as f64]`.
#[allow(clippy::too_many_arguments)]
pub fn risk_hour_kernel_fwd_typed(
    order: &[i32],
    typ: &[u8],
    st: &[u8],
    dur: &[f64],
    a_start: &[f64],
    a_end: &[f64],
    ext_es: &[f64],
    has_cstr: &[u8],
    date_cstr: &[u8],
    task_cal: &[u32],
    p_s: &[i32],
    p_from: &[i32],
    p_type: &[u8],
    p_lag: &[f64],
    p_off: &[u8],
    p_cal: &[u32],
    cstr_off: &[u32],
    cstr_kind: &[u8],
    cstr_t: &[f64],
    cal_seg_off: &[u32],
    seg_starts: &[f64],
    seg_ends: &[f64],
    seg_cum: &[f64],
    unit_ms: f64,
    dd: f64,
    override_flag: u8,
    ext_start: u8,
) -> Vec<f64> {
    let n = typ.len();
    let mut es_arr = vec![f64::NAN; n];
    let mut ef_arr = vec![f64::NAN; n];
    let mut rs_arr = vec![f64::NAN; n];
    let mut pushed = vec![0_u8; n];
    let mut drv = vec![-1_i32; n];
    let mut dty = vec![-1_i8; n];

    let get_cal = |cid: u32| -> SegCal<'_> {
        let idx = cid as usize;
        if idx + 1 < cal_seg_off.len() {
            let s = cal_seg_off[idx] as usize;
            let e = cal_seg_off[idx + 1] as usize;
            SegCal {
                starts: &seg_starts[s..e],
                ends: &seg_ends[s..e],
                cum: &seg_cum[s + idx..e + idx + 1],
                unit_ms,
            }
        } else {
            SegCal {
                starts: &[],
                ends: &[],
                cum: &[],
                unit_ms,
            }
        }
    };

    let mut c_start: Vec<u8> = Vec::with_capacity(16);
    let mut c_m: Vec<f64> = Vec::with_capacity(16);
    let mut c_p: Vec<i32> = Vec::with_capacity(16);
    let mut c_t: Vec<u8> = Vec::with_capacity(16);
    let mut c_r: Vec<f64> = Vec::with_capacity(16);

    for &ord_i in order {
        let i = ord_i as usize;
        let ty = typ[i];
        if ty == 3 || ty == 4 {
            continue;
        }
        let is_done = st[i] == 2;
        let as_v = if a_start[i].is_finite() {
            a_start[i]
        } else {
            dd
        };
        let ae_v = a_end[i];
        let ps = p_s[i] as usize;
        let pe = p_s[i + 1] as usize;
        let n_in = pe - ps;
        if is_done && (override_flag != 0 || n_in == 0) {
            es_arr[i] = as_v;
            ef_arr[i] = if ae_v.is_finite() { ae_v } else { as_v };
            continue;
        }
        let c = get_cal(task_cal[i]);
        let d = if is_done { 0.0 } else { dur[i] };
        let mut es = if is_done {
            f64::NEG_INFINITY
        } else {
            c.snap_start(dd)
        };
        let mut ef_min: Option<f64> = None;

        c_start.clear();
        c_m.clear();
        c_p.clear();
        c_t.clear();
        c_r.clear();

        for q in ps..pe {
            let p = p_from[q] as usize;
            if p_off[q] != 0 || (is_done && st[p] == 2 && pushed[p] == 0) {
                continue;
            }
            let t = p_type[q];
            let start_side = t == 1 || t == 3;
            let mut v = if start_side { es_arr[p] } else { ef_arr[p] };
            let act = if start_side { a_start[p] } else { a_end[p] };
            let lc = get_cal(p_cal[q]);
            let active_ss = st[p] == 1 && start_side;
            let rs_p = if active_ss { Some(rs_arr[p]) } else { None };
            if st[p] == 2 && pushed[p] == 0 {
                v = v.min(dd);
            }
            if let Some(rv) = rs_p {
                v = rv.max(dd);
            }
            let lag0 = if is_done && st[p] == 2 { 0.0 } else { p_lag[q] };
            let lag = if (pushed[p] != 0 || rs_p.is_some()) && lag0 > 0.0 {
                let act_nz = if act.is_finite() { act } else { dd };
                (lag0 - (lc.idx(dd) - lc.idx(act_nz)).max(0.0)).max(0.0)
            } else {
                lag0
            };
            if lag != 0.0 {
                v = lc.add(v, lag, lag < 0.0);
            }
            let raw = if let Some(rv) = rs_p { v.max(rv) } else { v };
            let is_s = if t <= 1 { 1 } else { 0 };
            let mv = if is_s != 0 {
                c.snap_start(raw)
            } else {
                c.snap_finish(raw)
            };
            c_start.push(is_s);
            c_m.push(mv);
            c_r.push(raw);
            c_t.push(t);
            c_p.push(p as i32);
        }

        let nc = c_start.len();
        for k in 0..nc {
            if c_start[k] != 0 {
                if c_m[k] > es {
                    es = c_m[k];
                }
            } else {
                ef_min = Some(match ef_min {
                    None => c_m[k],
                    Some(prev) => prev.max(c_m[k]),
                });
            }
        }
        if ext_start != 0 && ext_es[i].is_finite() && st[i] == 0 {
            es = es.max(c.snap_start(ext_es[i]));
        }

        if !is_done {
            let cs = cstr_off[i] as usize;
            let ce = cstr_off[i + 1] as usize;
            for q in cs..ce {
                let ck = cstr_kind[q];
                let ct = cstr_t[q];
                match ck {
                    0 => es = es.max(c.snap_start(ct)),
                    1 => es = c.snap_start(ct),
                    2 => {
                        let f = c.snap_finish(ct);
                        ef_min = Some(match ef_min {
                            None => f,
                            Some(p) => p.max(f),
                        });
                    }
                    _ => {}
                }
            }
        }

        let mut start_driven = true;
        if let Some(efm) = ef_min {
            let back = c.start_at((c.idx(efm) - d).max(0.0));
            if back > es {
                es = back;
                start_driven = false;
            }
        }
        if !is_done {
            let cs = cstr_off[i] as usize;
            let ce = cstr_off[i + 1] as usize;
            for q in cs..ce {
                if cstr_kind[q] == 3 {
                    es = c.start_at(c.idx(c.snap_finish(cstr_t[q])) - d);
                }
            }
        }

        for k in 0..nc {
            let hit = if c_start[k] != 0 {
                start_driven && c_m[k] == es
            } else {
                !start_driven && ef_min == Some(c_m[k])
            };
            if hit {
                drv[i] = c_p[k];
                dty[i] = c_t[k] as i8;
                break;
            }
        }

        if is_done {
            let ef = if ty == 2 || (ef_min.is_some() && !start_driven) {
                c.snap_finish(es)
            } else {
                es
            };
            let ae_ref = if ae_v.is_finite() { ae_v } else { dd };
            if ef < ae_ref || ef.is_nan() || ae_ref.is_nan() {
                es_arr[i] = as_v;
                ef_arr[i] = if ae_v.is_finite() { ae_v } else { as_v };
            } else {
                es_arr[i] = es;
                ef_arr[i] = ef;
                pushed[i] = 1;
            }
            continue;
        }
        if st[i] == 1 {
            es_arr[i] = as_v;
            rs_arr[i] = es;
            ef_arr[i] = if d > 0.0 {
                c.add(es, d, false)
            } else {
                c.snap_finish(es)
            };
            continue;
        }
        es_arr[i] = es;
        let mut at_dd = ty == 2 && ef_min.is_none() && has_cstr[i] == 0;
        if at_dd {
            for k in 0..nc {
                let driving = if c_start[k] != 0 {
                    c_m[k] == es
                } else {
                    ef_min == Some(c_m[k]) && !start_driven
                };
                if !driving {
                    continue;
                }
                let p = c_p[k] as usize;
                if pushed[p] == 0 {
                    at_dd = false;
                    break;
                }
                for q in ps..pe {
                    if p_from[q] as usize != p {
                        continue;
                    }
                    let lc = get_cal(p_cal[q]);
                    let act = if p_type[q] == 0 || p_type[q] == 2 {
                        a_end[p]
                    } else {
                        a_start[p]
                    };
                    let act_nz = if act.is_finite() { act } else { dd };
                    if p_lag[q] - (lc.idx(dd) - lc.idx(act_nz)).max(0.0) > 0.0 {
                        at_dd = false;
                        break;
                    }
                }
                if !at_dd {
                    break;
                }
            }
        }
        let mut ef = if d > 0.0 {
            c.add(es, d, false)
        } else if ty == 2 && !at_dd {
            c.snap_finish(es)
        } else {
            es
        };
        if ty == 2 && !at_dd && date_cstr[i] == 0 {
            let mut raw = f64::NEG_INFINITY;
            let ef_idx = c.idx(ef);
            for k in 0..nc {
                if c.idx(c_r[k]) != ef_idx {
                    continue;
                }
                let mut drives = false;
                for k2 in 0..nc {
                    if c_p[k2] == c_p[k] {
                        let d2 = if c_start[k2] != 0 {
                            c_m[k2] == es
                        } else {
                            (ef_min == Some(c_m[k2]) && !start_driven) || c_m[k2] == ef
                        };
                        if d2 {
                            drives = true;
                            break;
                        }
                    }
                }
                if drives && c_r[k] > raw {
                    raw = c_r[k];
                }
            }
            if raw > f64::NEG_INFINITY {
                ef = if c.snap_start(raw) == raw || c.snap_finish(raw) == raw {
                    raw
                } else {
                    c.snap_start(raw)
                };
            }
        }
        ef_arr[i] = ef;
        if ty == 2 {
            es_arr[i] = ef;
        }
    }

    let mut fin = f64::NEG_INFINITY;
    for i in 0..n {
        if ef_arr[i].is_finite() && st[i] != 2 && ef_arr[i] > fin {
            fin = ef_arr[i];
        }
    }
    if fin == f64::NEG_INFINITY {
        for &ef in ef_arr.iter().take(n) {
            if ef.is_finite() && ef > fin {
                fin = ef;
            }
        }
    }

    let mut out = vec![0.0_f64; 1 + n * 4];
    out[0] = fin;
    for i in 0..n {
        out[1 + i * 4] = es_arr[i];
        out[1 + i * 4 + 1] = ef_arr[i];
        out[1 + i * 4 + 2] = drv[i] as f64;
        out[1 + i * 4 + 3] = dty[i] as f64;
    }
    out
}
