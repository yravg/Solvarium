//! Typed-array batch CPM kernel for Monte Carlo simulation
//! (`app/src/analysis/risk/cpmKernel.ts` `solveBatch`).
//!
//! Runs `n_iters` complete forward + backward passes over the same CSR network and calendar
//! tables in a single zero-JSON WASM call, matching `cpmKernel.ts` `solve(D, REM)` bit-for-bit.

struct FlatCal<'a> {
    wl_off: &'a [u32],
    wl: &'a [i32],
    fi_off: &'a [u32],
    fi: &'a [i32],
    ib_off: &'a [u32],
    ib: &'a [i32],
    hz: &'a [i32],
}

impl<'a> FlatCal<'a> {
    #[inline]
    fn wl_slice(&self, c: usize) -> &[i32] {
        &self.wl[self.wl_off[c] as usize..self.wl_off[c + 1] as usize]
    }

    #[inline]
    fn fi_slice(&self, c: usize) -> &[i32] {
        &self.fi[self.fi_off[c] as usize..self.fi_off[c + 1] as usize]
    }

    #[inline]
    fn ib_slice(&self, c: usize) -> &[i32] {
        &self.ib[self.ib_off[c] as usize..self.ib_off[c + 1] as usize]
    }

    #[inline]
    fn add_work(&self, c: usize, s: i32, d: i32) -> i32 {
        if d <= 0 {
            return s;
        }
        let h = self.hz[c];
        let i = self.fi_slice(c)[s.clamp(0, h) as usize];
        let k = i + d - 1;
        let wl = self.wl_slice(c);
        if k < 0 || (k as usize) >= wl.len() {
            h + 1
        } else {
            wl[k as usize] + 1
        }
    }

    #[inline]
    fn snap_start(&self, c: usize, s: i32, d: i32) -> i32 {
        if d <= 0 {
            return s;
        }
        let h = self.hz[c];
        let i = self.fi_slice(c)[s.clamp(0, h) as usize];
        let wl = self.wl_slice(c);
        if i >= 0 && (i as usize) < wl.len() {
            wl[i as usize]
        } else {
            h + 1
        }
    }

    #[inline]
    fn min_start_for_finish(&self, c: usize, x: i32, d: i32) -> i32 {
        if d <= 0 {
            return x;
        }
        let wl = self.wl_slice(c);
        if wl.is_empty() {
            return self.hz[c] + 1;
        }
        let mut lo: i32 = 0;
        let mut hi: i32 = (wl.len() as i32) - 1;
        let mut j: i32 = -1;
        while lo <= hi {
            let m = (lo + hi) >> 1;
            if wl[m as usize] + 1 >= x {
                j = m;
                hi = m - 1;
            } else {
                lo = m + 1;
            }
        }
        if j < 0 {
            return self.hz[c] + 1;
        }
        wl[(j - d + 1).max(0) as usize]
    }

    #[inline]
    fn max_start_for_finish(&self, c: usize, f: i32, d: i32) -> i32 {
        if d <= 0 {
            return f;
        }
        let wl = self.wl_slice(c);
        if wl.is_empty() {
            return -1;
        }
        let mut lo: i32 = 0;
        let mut hi: i32 = (wl.len() as i32) - 1;
        let mut j: i32 = -1;
        while lo <= hi {
            let m = (lo + hi) >> 1;
            if wl[m as usize] < f {
                j = m;
                lo = m + 1;
            } else {
                hi = m - 1;
            }
        }
        if j < 0 || j - d + 1 < 0 {
            return -1;
        }
        wl[(j - d + 1) as usize]
    }

    #[inline]
    fn advance_work(&self, c: usize, t: i32, lag: i32) -> i32 {
        if lag == 0 {
            return t;
        }
        let h = self.hz[c];
        let wl = self.wl_slice(c);
        if lag > 0 {
            let i = self.fi_slice(c)[t.clamp(0, h) as usize];
            let k = i + lag - 1;
            if k < 0 || (k as usize) >= wl.len() {
                h + 1
            } else {
                wl[k as usize] + 1
            }
        } else {
            let i = self.ib_slice(c)[t.clamp(0, h + 1) as usize];
            let k = i + lag;
            if k < 0 {
                0
            } else {
                wl[k as usize]
            }
        }
    }

    #[inline]
    fn advance_work_neg(&self, c: usize, t: i32, lag: i32) -> i32 {
        if lag == 0 {
            return t;
        }
        if t >= 0 && lag > 0 {
            return self.advance_work(c, t, lag);
        }
        let h = self.hz[c];
        let wl = self.wl_slice(c);
        let i = if t < 0 {
            t
        } else {
            self.ib_slice(c)[t.min(h + 1) as usize]
        };
        if lag > 0 {
            let k = i + lag - 1;
            if k < 0 {
                k + 1
            } else if (k as usize) >= wl.len() {
                h + 1
            } else {
                wl[k as usize] + 1
            }
        } else {
            let k = i + lag;
            if k < 0 {
                k
            } else {
                wl[k as usize]
            }
        }
    }

    #[inline]
    fn add_work_neg(&self, c: usize, s: i32, d: i32) -> i32 {
        if d <= 0 || s >= 0 {
            return self.add_work(c, s, d);
        }
        let k = s + d - 1;
        let wl = self.wl_slice(c);
        if k < 0 {
            k + 1
        } else if (k as usize) >= wl.len() {
            self.hz[c] + 1
        } else {
            wl[k as usize] + 1
        }
    }

    #[inline]
    fn wd_at(&self, c: usize, t: i32) -> i32 {
        if t < 0 {
            return t;
        }
        let h = self.hz[c] + 1;
        let ib = self.ib_slice(c);
        if t > h {
            ib[h as usize] + (t - h)
        } else {
            ib[t as usize]
        }
    }

    #[inline]
    fn ls_from_lf(&self, c: usize, lf: i32, d: i32) -> i32 {
        if d <= 0 {
            return lf;
        }
        let r = self.max_start_for_finish(c, lf, d);
        if r < 0 { lf - d } else { r }
    }
}

/// Run `n_iters` complete Monte Carlo CPM solves on the pre-built CSR network.
///
/// Output layout: flat `Vec<i32>` of length `n_iters + 9 * n`:
/// - `[0..n_iters]`: `makespans[iter]`
/// - `[n_iters..n_iters + n]`: `crit_counts[i]` across all iterations
/// - followed by 8 final-iteration arrays of length `n`:
///   `ES`, `EF`, `S`, `F`, `LS`, `LF`, `RLS`, `crit` (0/1).
#[allow(clippy::too_many_arguments)]
pub fn cpm_kernel_solve_batch_typed(
    ord: &[i32],
    p_s: &[i32],
    p_a: &[i32],
    p_t: &[i8],
    p_l: &[i32],
    s_s: &[i32],
    s_a: &[i32],
    s_t: &[i8],
    s_l: &[i32],
    cal: &[i32],
    status: &[u8],
    s0: &[i32],
    has_fin: &[u8],
    act_fin: &[i32],
    c_off: &[i32],
    c_type: &[i8],
    c_day: &[i32],
    wl_off: &[u32],
    wl_data: &[i32],
    fi_off: &[u32],
    fi_data: &[i32],
    ib_off: &[u32],
    ib_data: &[i32],
    hz: &[i32],
    data_date: i32,
    allow_neg: u8,
    n_iters: u32,
    d_batch: &[i32],
    rem_batch: &[i32],
) -> Vec<i32> {
    let n = ord.len();
    let k_iters = n_iters as usize;
    if n == 0
        || k_iters == 0
        || d_batch.len() != k_iters * n
        || rem_batch.len() != k_iters * n
        || p_s.len() != n + 1
        || s_s.len() != n + 1
        || c_off.len() != n + 1
    {
        return Vec::new();
    }

    let cals = FlatCal {
        wl_off,
        wl: wl_data,
        fi_off,
        fi: fi_data,
        ib_off,
        ib: ib_data,
        hz,
    };
    let neg = allow_neg != 0;

    let mut out = vec![0i32; k_iters + 9 * n];
    let mut es = vec![0i32; n];
    let mut ef = vec![0i32; n];
    let mut s_arr = vec![0i32; n];
    let mut f_arr = vec![0i32; n];
    let mut ls = vec![0i32; n];
    let mut lf = vec![0i32; n];
    let mut rls = vec![0i32; n];
    let mut remd = vec![0i32; n];
    let mut crit = vec![0i32; n];
    let mut crit_counts = vec![0i32; n];

    for (it, slot) in out.iter_mut().enumerate().take(k_iters) {
        let off = it * n;
        let d_cur = &d_batch[off..off + n];
        let rem_cur = &rem_batch[off..off + n];

        let mut makespan = 0i32;

        // Forward pass
        for &i_i32 in ord {
            let i = i_i32 as usize;
            let st = status[i];
            let c = cal[i] as usize;
            let d = d_cur[i];

            if st == 2 {
                let s = s0[i];
                let mut f = if has_fin[i] != 0 {
                    act_fin[i]
                } else {
                    cals.add_work(c, s, d)
                };
                if f < s {
                    f = s;
                }
                es[i] = s;
                ef[i] = f;
                s_arr[i] = s;
                f_arr[i] = f;
                remd[i] = 0;
                if f > makespan {
                    makespan = f;
                }
                continue;
            }

            let rem = if st == 1 {
                let r = if rem_cur[i] >= 0 { rem_cur[i] } else { d };
                r.max(0)
            } else {
                d
            };

            let mut logic = 0i32;
            let ps0 = p_s[i] as usize;
            let ps1 = p_s[i + 1] as usize;
            for k in ps0..ps1 {
                let p = p_a[k] as usize;
                let t = p_t[k];
                let lag = p_l[k];
                let cp = cal[p] as usize;
                let v = match t {
                    0 => cals.advance_work(cp, ef[p], lag),
                    1 => cals.advance_work(cp, es[p], lag),
                    2 => cals.min_start_for_finish(c, cals.advance_work(cp, ef[p], lag), rem),
                    _ => cals.min_start_for_finish(c, cals.advance_work(cp, es[p], lag), rem),
                };
                if v > logic {
                    logic = v;
                }
            }

            if st == 1 {
                let s = s0[i];
                let rs = data_date.max(logic).max(s);
                let ef_i = if rem > 0 {
                    cals.add_work(c, rs, rem)
                } else {
                    rs
                };
                es[i] = s;
                s_arr[i] = s;
                remd[i] = rem;
                ef[i] = ef_i;
                f_arr[i] = ef_i;
                if ef_i > makespan {
                    makespan = ef_i;
                }
                continue;
            }

            let mut es_i = data_date.max(logic);
            let mut fixed = false;
            let mut ef_fixed = 0i32;
            let cs0 = c_off[i] as usize;
            let cs1 = c_off[i + 1] as usize;
            for k in cs0..cs1 {
                let day = c_day[k];
                match c_type[k] {
                    1 | 2 => {
                        if day > es_i {
                            es_i = day;
                        }
                    }
                    3 | 4 => {
                        let v = if d > 0 {
                            cals.min_start_for_finish(c, day, d)
                        } else {
                            day
                        };
                        if v > es_i {
                            es_i = v;
                        }
                    }
                    5 => {
                        es_i = day;
                    }
                    6 => {
                        es_i = if d > 0 {
                            cals.min_start_for_finish(c, day, d)
                        } else {
                            day
                        };
                        fixed = true;
                        ef_fixed = day;
                    }
                    _ => {}
                }
            }
            let ef_i = if fixed {
                ef_fixed
            } else {
                cals.add_work(c, es_i, d)
            };
            es[i] = es_i;
            ef[i] = ef_i;
            s_arr[i] = if d > 0 {
                cals.snap_start(c, es_i, d)
            } else {
                es_i
            };
            f_arr[i] = ef_i;
            remd[i] = d;
            if ef_i > makespan {
                makespan = ef_i;
            }
        }

        *slot = makespan;

        // Backward pass
        for &i_i32 in ord.iter().rev() {
            let i = i_i32 as usize;
            let st = status[i];
            if st == 2 {
                crit[i] = 0;
                continue;
            }
            let c = cal[i] as usize;
            let d = if st == 1 { remd[i] } else { d_cur[i] };
            let mut lf_i = makespan;

            let ss0 = s_s[i] as usize;
            let ss1 = s_s[i + 1] as usize;
            for k in ss0..ss1 {
                let s = s_a[k] as usize;
                let t = s_t[k];
                let lag = -s_l[k];
                let v = match t {
                    0 => {
                        let target = if status[s] == 1 { rls[s] } else { ls[s] };
                        if neg {
                            cals.advance_work_neg(c, target, lag)
                        } else {
                            cals.advance_work(c, target, lag)
                        }
                    }
                    1 => {
                        let target = if status[s] == 1 { rls[s] } else { ls[s] };
                        let adv = if neg {
                            cals.advance_work_neg(c, target, lag)
                        } else {
                            cals.advance_work(c, target, lag)
                        };
                        if neg {
                            cals.add_work_neg(c, adv, d)
                        } else {
                            cals.add_work(c, adv, d)
                        }
                    }
                    2 => {
                        if neg {
                            cals.advance_work_neg(c, lf[s], lag)
                        } else {
                            cals.advance_work(c, lf[s], lag)
                        }
                    }
                    _ => {
                        let adv = if neg {
                            cals.advance_work_neg(c, lf[s], lag)
                        } else {
                            cals.advance_work(c, lf[s], lag)
                        };
                        if neg {
                            cals.add_work_neg(c, adv, d)
                        } else {
                            cals.add_work(c, adv, d)
                        }
                    }
                };
                if v < lf_i {
                    lf_i = v;
                }
            }

            if st == 1 {
                lf[i] = lf_i;
                rls[i] = cals.ls_from_lf(c, lf_i, d);
                ls[i] = s_arr[i];
                let is_c = i32::from(cals.wd_at(c, lf_i) - cals.wd_at(c, ef[i]) <= 0);
                crit[i] = is_c;
                crit_counts[i] += is_c;
                continue;
            }

            let mut ls_i = cals.ls_from_lf(c, lf_i, d);
            let cs0 = c_off[i] as usize;
            let cs1 = c_off[i + 1] as usize;
            for k in cs0..cs1 {
                let day = c_day[k];
                match c_type[k] {
                    7 | 2 => {
                        if day < ls_i {
                            ls_i = day;
                            lf_i = if d > 0 {
                                cals.add_work(c, ls_i, d)
                            } else {
                                ls_i
                            };
                        }
                    }
                    8 | 4 => {
                        if day < lf_i {
                            lf_i = day;
                            ls_i = cals.ls_from_lf(c, lf_i, d);
                        }
                    }
                    5 => {
                        ls_i = day;
                        lf_i = if d > 0 { cals.add_work(c, day, d) } else { day };
                    }
                    6 => {
                        lf_i = day;
                        ls_i = cals.ls_from_lf(c, day, d);
                    }
                    _ => {}
                }
            }
            if ls_i < 0 && !neg {
                ls_i = 0;
            }
            lf[i] = lf_i;
            ls[i] = ls_i;
            rls[i] = ls_i;
            let is_c = i32::from(cals.wd_at(c, ls_i) - cals.wd_at(c, es[i]) <= 0);
            crit[i] = is_c;
            crit_counts[i] += is_c;
        }
    }

    let mut pos = k_iters;
    out[pos..pos + n].copy_from_slice(&crit_counts);
    pos += n;
    out[pos..pos + n].copy_from_slice(&es);
    pos += n;
    out[pos..pos + n].copy_from_slice(&ef);
    pos += n;
    out[pos..pos + n].copy_from_slice(&s_arr);
    pos += n;
    out[pos..pos + n].copy_from_slice(&f_arr);
    pos += n;
    out[pos..pos + n].copy_from_slice(&ls);
    pos += n;
    out[pos..pos + n].copy_from_slice(&lf);
    pos += n;
    out[pos..pos + n].copy_from_slice(&rls);
    pos += n;
    out[pos..pos + n].copy_from_slice(&crit);

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_two_iterations_and_accumulates_criticality() {
        let wl: Vec<i32> = (0..=40).collect();
        let fi: Vec<i32> = (0..=40).collect();
        let ib: Vec<i32> = (0..=41).collect();
        // 0 -> 1, 0 -> 2, 1 -> 3, 2 -> 3
        let ord = [0, 1, 2, 3];
        let p_s = [0, 0, 1, 2, 4];
        let p_a = [0, 0, 1, 2];
        let p_t = [0i8, 0, 0, 0];
        let p_l = [0, 0, 0, 0];
        let s_s = [0, 2, 3, 4, 4];
        let s_a = [1, 2, 3, 3];
        let s_t = [0i8, 0, 0, 0];
        let s_l = [0, 0, 0, 0];
        let cal = [0, 0, 0, 0];
        let status = [0u8; 4];
        let s0 = [0; 4];
        let has_fin = [0u8; 4];
        let act_fin = [0; 4];
        let c_off = [0, 0, 0, 0, 0];

        // iter 0: branch 1 longer (dur 10 vs 4) -> makespan 2+10+3 = 15, crit=[1,1,0,1]
        // iter 1: branch 2 longer (dur 3 vs 12) -> makespan 2+12+3 = 17, crit=[1,0,1,1]
        let d_batch = [2, 10, 4, 3, 2, 3, 12, 3];
        let rem_batch = [-1; 8];

        let out = cpm_kernel_solve_batch_typed(
            &ord,
            &p_s,
            &p_a,
            &p_t,
            &p_l,
            &s_s,
            &s_a,
            &s_t,
            &s_l,
            &cal,
            &status,
            &s0,
            &has_fin,
            &act_fin,
            &c_off,
            &[],
            &[],
            &[0, wl.len() as u32],
            &wl,
            &[0, fi.len() as u32],
            &fi,
            &[0, ib.len() as u32],
            &ib,
            &[40],
            0,
            0,
            2,
            &d_batch,
            &rem_batch,
        );
        assert_eq!(&out[0..2], &[15, 17]);
        assert_eq!(&out[2..6], &[2, 1, 1, 2]);
    }
}
