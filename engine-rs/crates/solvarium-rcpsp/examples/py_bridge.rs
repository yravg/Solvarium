//! Persistent stdio line-protocol worker bridging Python (`tools/rl/`) directly
//! to native Rust `solvarium-rcpsp` (`decode_priority_order`, `solve_rl`,
//! `Solver`, `solve_auto`, `bounds`, and `verify`), plus generalized PDM
//! (`FS`/`SS`/`FF`/`SF` + signed `lag`) Serial SGS, 2-pass FBI, and certificate
//! verification.
//!
//! Protocol (one request line -> one response line on stdout):
//!   PING
//!     -> OK solvarium-rcpsp-py-bridge/2
//!   LOAD <id> <m> <k> | <c_0..c_{k-1}> | <d_0..d_{m-1}> | <r_{0,0}..r_{m-1,k-1}> | <u:v ...>
//!     -> OK <cpm_lb> <best_lb> <lft_mk>
//!   LOAD_PDM <id> <m> <k> | <c_0..c_{k-1}> | <d_0..d_{m-1}> | <r_{0,0}..r_{m-1,k-1}> | <u:v:TYPE:lag ...>
//!     -> OK <m> <k>
//!   DECODE <id> <use_fbi:0|1> <ord_0..ord_{m-1}>
//!     -> OK <makespan> <verified:1|0> <s_0..s_{m-1}>
//!   SOLVE_RL <id> <seed> <schedules> <target>
//!     -> OK <makespan> <schedules> <schedules_to_best> <verified:1|0> <s_0..s_{m-1}>
//!   SOLVE_DBGA <id> <seed> <schedules> <target>
//!     -> OK <makespan> <schedules> <schedules_to_best> <verified:1|0> <s_0..s_{m-1}>
//!   SOLVE_AUTO <id> <seed> <schedules> <target>
//!     -> OK <engine> <makespan> <schedules> <schedules_to_best> <verified:1|0> <s_0..s_{m-1}>

use std::cmp::Reverse;
use std::collections::HashMap;
use std::io::{self, BufRead, BufWriter, Write};

use solvarium_rcpsp::{
    Bounds, Instance, Solver, SolverOpts, bounds, decode_priority_order, solve_auto,
    solve_lft_greedy, solve_rl, verify,
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum LinkKind {
    Fs,
    Ss,
    Ff,
    Sf,
}

impl LinkKind {
    fn parse(s: &str) -> Result<Self, String> {
        match s {
            "FS" => Ok(Self::Fs),
            "SS" => Ok(Self::Ss),
            "FF" => Ok(Self::Ff),
            "SF" => Ok(Self::Sf),
            other => Err(format!("unknown link type {other}")),
        }
    }
}

struct CachedUnit {
    m: usize,
    inst: Instance,
    b: Bounds,
}

struct PdmInst {
    m: usize,
    k: usize,
    cap: Vec<i64>,
    dur: Vec<i64>,
    req: Vec<i64>,
    preds: Vec<Vec<(usize, LinkKind, i64)>>,
    succs: Vec<Vec<(usize, LinkKind, i64)>>,
}

enum CachedEntry {
    Unit(CachedUnit),
    Pdm(PdmInst),
}

fn parse_i64_list(s: &str) -> Result<Vec<i64>, String> {
    s.split_whitespace()
        .map(|tok| {
            tok.parse::<i64>()
                .map_err(|e| format!("bad int {tok}: {e}"))
        })
        .collect()
}

fn parse_usize_list(s: &str) -> Result<Vec<usize>, String> {
    s.split_whitespace()
        .map(|tok| {
            tok.parse::<usize>()
                .map_err(|e| format!("bad usize {tok}: {e}"))
        })
        .collect()
}

fn decode_pdm_ssgs(pdm: &PdmInst, ord_raw: &[usize]) -> (Vec<i64>, Vec<i64>, i64) {
    let (m, k) = (pdm.m, pdm.k);
    let mut rank = vec![usize::MAX; m];
    for (pos, &u) in ord_raw.iter().enumerate() {
        if u < m && rank[u] == usize::MAX {
            rank[u] = pos;
        }
    }
    for (u, r) in rank.iter_mut().enumerate() {
        if *r == usize::MAX {
            *r = ord_raw.len().saturating_add(u);
        }
    }

    let sum_dur: i64 = pdm.dur.iter().copied().sum();
    let mut horizon = usize::try_from(sum_dur.max(0)).unwrap_or(0) + 32;
    let mut usage = vec![0i64; horizon.saturating_mul(k)];
    let mut starts = vec![0i64; m];
    let mut finishes = vec![0i64; m];
    let mut scheduled = vec![false; m];
    let mut in_rem: Vec<usize> = pdm.preds.iter().map(Vec::len).collect();

    for _ in 0..m {
        let mut pick = None;
        let mut best_key = (usize::MAX, usize::MAX);
        for u in 0..m {
            if !scheduled[u] && in_rem[u] == 0 {
                let key = (rank[u], u);
                if key < best_key {
                    best_key = key;
                    pick = Some(u);
                }
            }
        }
        let Some(u) = pick else {
            break;
        };
        let d = pdm.dur[u];
        let mut est = 0i64;
        for &(p, ltype, lag) in &pdm.preds[u] {
            let cand = match ltype {
                LinkKind::Fs => finishes[p] + lag,
                LinkKind::Ss => starts[p] + lag,
                LinkKind::Ff => finishes[p] + lag - d,
                LinkKind::Sf => starts[p] + lag - d,
            };
            if cand > est {
                est = cand;
            }
        }
        let rq = &pdm.req[u * k..(u + 1) * k];
        let t = if d == 0 || k == 0 || rq.iter().all(|&x| x == 0) {
            est
        } else {
            let mut cur_t = est;
            'scan: loop {
                let need_h = usize::try_from(cur_t + d + 1).unwrap_or(horizon);
                if need_h >= horizon {
                    let new_h = (need_h + 16).max(horizon.saturating_mul(2));
                    usage.resize(new_h.saturating_mul(k), 0);
                    horizon = new_h;
                }
                let start_tau = usize::try_from(cur_t).unwrap_or(0);
                let end_tau = usize::try_from(cur_t + d).unwrap_or(start_tau);
                for tau in (start_tau..end_tau).rev() {
                    let row = &usage[tau * k..(tau + 1) * k];
                    for r in 0..k {
                        if row[r] + rq[r] > pdm.cap[r] {
                            cur_t = i64::try_from(tau + 1).unwrap_or(cur_t + 1);
                            continue 'scan;
                        }
                    }
                }
                break cur_t;
            }
        };
        if d > 0 && k > 0 && rq.iter().any(|&x| x > 0) {
            let start_tau = usize::try_from(t).unwrap_or(0);
            let end_tau = usize::try_from(t + d).unwrap_or(start_tau);
            for tau in start_tau..end_tau {
                let row = &mut usage[tau * k..(tau + 1) * k];
                for r in 0..k {
                    row[r] += rq[r];
                }
            }
        }
        starts[u] = t;
        finishes[u] = t + d;
        scheduled[u] = true;
        for &(v, _, _) in &pdm.succs[u] {
            in_rem[v] = in_rem[v].saturating_sub(1);
        }
    }

    let mk = finishes.iter().copied().max().unwrap_or(0);
    (starts, finishes, mk)
}

fn improve_pdm_fbi(
    pdm: &PdmInst,
    starts: &[i64],
    finishes: &[i64],
    raw_mk: i64,
) -> (Vec<i64>, Vec<i64>, i64) {
    let (m, k) = (pdm.m, pdm.k);
    let mut best_s = starts.to_vec();
    let mut best_f = finishes.to_vec();
    let mut best_ms = raw_mk;

    for _ in 0..2 {
        let h_i64 = best_ms.max(1);
        let horizon = usize::try_from(h_i64).unwrap_or(1);
        let mut usage_b = vec![0i64; horizon.saturating_mul(k)];
        let mut s_b = vec![0i64; m];
        let mut f_b = vec![0i64; m];

        let mut order_b: Vec<usize> = (0..m).collect();
        order_b.sort_by_key(|&i| Reverse(best_f[i]));
        let mut rank_b = vec![0usize; m];
        for (pos, &u) in order_b.iter().enumerate() {
            rank_b[u] = pos;
        }
        let mut placed = vec![false; m];
        let mut out_rem: Vec<usize> = pdm.succs.iter().map(Vec::len).collect();

        for _ in 0..m {
            let mut pick = None;
            let mut best_rk = (usize::MAX, usize::MAX);
            for u in 0..m {
                if !placed[u] && out_rem[u] == 0 {
                    let key = (rank_b[u], u);
                    if key < best_rk {
                        best_rk = key;
                        pick = Some(u);
                    }
                }
            }
            let Some(u) = pick else {
                break;
            };
            let d = pdm.dur[u];
            let mut lft = h_i64;
            for &(v, ltype, lag) in &pdm.succs[u] {
                let cand = match ltype {
                    LinkKind::Fs => s_b[v] - lag,
                    LinkKind::Ss => s_b[v] - lag + d,
                    LinkKind::Ff => f_b[v] - lag,
                    LinkKind::Sf => f_b[v] - lag + d,
                };
                if cand < lft {
                    lft = cand;
                }
            }
            lft = lft.min(h_i64);
            let rq = &pdm.req[u * k..(u + 1) * k];
            let fin = if d == 0 || k == 0 || rq.iter().all(|&x| x == 0) {
                lft
            } else {
                let mut cur_fin = lft;
                while cur_fin - d >= 0 {
                    let base = usize::try_from(cur_fin - d).unwrap_or(0);
                    let d_usz = usize::try_from(d).unwrap_or(0);
                    let mut bad_off = None;
                    for tau in 0..d_usz {
                        let row = &usage_b[(base + tau) * k..(base + tau + 1) * k];
                        if (0..k).any(|r| row[r] + rq[r] > pdm.cap[r]) {
                            bad_off = Some(tau);
                            break;
                        }
                    }
                    if let Some(off) = bad_off {
                        cur_fin = (cur_fin - d) + i64::try_from(off).unwrap_or(0);
                    } else {
                        break;
                    }
                }
                if cur_fin - d < 0 {
                    return (best_s, best_f, best_ms);
                }
                let start_tau = usize::try_from(cur_fin - d).unwrap_or(0);
                let end_tau = usize::try_from(cur_fin).unwrap_or(start_tau);
                for tau in start_tau..end_tau {
                    let row = &mut usage_b[tau * k..(tau + 1) * k];
                    for r in 0..k {
                        row[r] += rq[r];
                    }
                }
                cur_fin
            };
            f_b[u] = fin;
            s_b[u] = fin - d;
            placed[u] = true;
            for &(p, _, _) in &pdm.preds[u] {
                out_rem[p] = out_rem[p].saturating_sub(1);
            }
        }

        let mut order_f: Vec<usize> = (0..m).collect();
        order_f.sort_by_key(|&i| s_b[i]);
        let (s_new, f_new, ms_new) = decode_pdm_ssgs(pdm, &order_f);
        if ms_new < best_ms {
            best_s = s_new;
            best_f = f_new;
            best_ms = ms_new;
        } else {
            break;
        }
    }

    (best_s, best_f, best_ms)
}

fn verify_pdm(pdm: &PdmInst, starts: &[i64], finishes: &[i64], makespan: i64) -> bool {
    if starts.len() != pdm.m || finishes.len() != pdm.m || makespan < 0 {
        return false;
    }
    for u in 0..pdm.m {
        let (su, fu) = (starts[u], finishes[u]);
        if su < 0 || fu - su != pdm.dur[u] || fu > makespan {
            return false;
        }
        for &(p, ltype, lag) in &pdm.preds[u] {
            let (sp, fp) = (starts[p], finishes[p]);
            let ok = match ltype {
                LinkKind::Fs => su >= fp + lag,
                LinkKind::Ss => su >= sp + lag,
                LinkKind::Ff => fu >= fp + lag,
                LinkKind::Sf => fu >= sp + lag,
            };
            if !ok {
                return false;
            }
        }
    }
    let k = pdm.k;
    if k == 0 {
        return true;
    }
    let horizon = usize::try_from(makespan.max(1)).unwrap_or(1);
    let mut usage = vec![0i64; horizon.saturating_mul(k)];
    for u in 0..pdm.m {
        let d = pdm.dur[u];
        let rq = &pdm.req[u * k..(u + 1) * k];
        if d > 0 && rq.iter().any(|&x| x > 0) {
            let s_u = usize::try_from(starts[u]).unwrap_or(0);
            let f_u = usize::try_from(finishes[u]).unwrap_or(s_u);
            for tau in s_u..f_u {
                let row = &mut usage[tau * k..(tau + 1) * k];
                for r in 0..k {
                    row[r] += rq[r];
                    if row[r] > pdm.cap[r] {
                        return false;
                    }
                }
            }
        }
    }
    true
}

fn handle_load_unit(
    line: &str,
    cache: &mut HashMap<String, CachedEntry>,
) -> Result<String, String> {
    let parts: Vec<&str> = line.split('|').collect();
    if parts.len() != 5 {
        return Err("LOAD requires 5 pipe-separated segments".to_owned());
    }
    let hdr: Vec<&str> = parts[0].split_whitespace().collect();
    if hdr.len() != 4 {
        return Err("LOAD header must be: LOAD <id> <m> <k>".to_owned());
    }
    let key = hdr[1].to_owned();
    let m: usize = hdr[2].parse().map_err(|_| "bad m".to_owned())?;
    let k: usize = hdr[3].parse().map_err(|_| "bad k".to_owned())?;
    if m == 0 {
        return Err("empty activities".to_owned());
    }
    let cap = parse_i64_list(parts[1])?;
    if cap.len() != k || cap.iter().any(|&c| c < 0) {
        return Err("invalid capacities".to_owned());
    }
    let d_act = parse_i64_list(parts[2])?;
    if d_act.len() != m || d_act.iter().any(|&d| d < 0) {
        return Err("invalid durations".to_owned());
    }
    let req_act = parse_i64_list(parts[3])?;
    if req_act.len() != m * k {
        return Err("invalid req matrix length".to_owned());
    }

    let n = m + 2;
    let sink = n - 1;
    let mut dur = vec![0i64; n];
    let mut req = vec![0i64; n * k];
    for i in 0..m {
        let node = i + 1;
        dur[node] = d_act[i];
        for r in 0..k {
            let q = req_act[i * k + r];
            if q < 0 || q > cap[r] {
                return Err(format!("req exceeds cap at act {i} res {r}"));
            }
            req[node * k + r] = q;
        }
    }

    let mut succ = vec![Vec::new(); n];
    let mut pred = vec![Vec::new(); n];
    for tok in parts[4].split_whitespace() {
        let Some((u_s, v_s)) = tok.split_once(':') else {
            return Err(format!("bad edge {tok}"));
        };
        let u_raw: usize = u_s.parse().map_err(|_| format!("bad edge src {u_s}"))?;
        let v_raw: usize = v_s.parse().map_err(|_| format!("bad edge dst {v_s}"))?;
        if u_raw >= m || v_raw >= m || u_raw == v_raw {
            return Err(format!("out-of-range or self edge {tok}"));
        }
        let (u, v) = (u_raw + 1, v_raw + 1);
        if !succ[u].contains(&v) {
            succ[u].push(v);
            pred[v].push(u);
        }
    }
    for node in 1..=m {
        if pred[node].is_empty() {
            succ[0].push(node);
            pred[node].push(0);
        }
        if succ[node].is_empty() {
            succ[node].push(sink);
            pred[sink].push(node);
        }
    }

    let inst = Instance {
        n,
        k,
        dur,
        req,
        cap,
        succ,
        pred,
    };

    let mut in_deg: Vec<usize> = inst.pred.iter().map(Vec::len).collect();
    let mut q: Vec<usize> = (0..n).filter(|&i| in_deg[i] == 0).collect();
    let mut seen = 0usize;
    while let Some(u) = q.pop() {
        seen += 1;
        for &v in &inst.succ[u] {
            in_deg[v] -= 1;
            if in_deg[v] == 0 {
                q.push(v);
            }
        }
    }
    if seen != n {
        return Err("cycle in precedence network".to_owned());
    }

    let b = bounds(&inst);
    let (_, lft_mk) = solve_lft_greedy(&inst);
    let out = format!("OK {} {} {}", b.cpm, b.best, lft_mk);
    cache.insert(key, CachedEntry::Unit(CachedUnit { m, inst, b }));
    Ok(out)
}

fn handle_load_pdm(line: &str, cache: &mut HashMap<String, CachedEntry>) -> Result<String, String> {
    let parts: Vec<&str> = line.split('|').collect();
    if parts.len() != 5 {
        return Err("LOAD_PDM requires 5 pipe-separated segments".to_owned());
    }
    let hdr: Vec<&str> = parts[0].split_whitespace().collect();
    if hdr.len() != 4 {
        return Err("LOAD_PDM header must be: LOAD_PDM <id> <m> <k>".to_owned());
    }
    let key = hdr[1].to_owned();
    let m: usize = hdr[2].parse().map_err(|_| "bad m".to_owned())?;
    let k: usize = hdr[3].parse().map_err(|_| "bad k".to_owned())?;
    if m == 0 {
        return Err("empty activities".to_owned());
    }
    let cap = parse_i64_list(parts[1])?;
    if cap.len() != k || cap.iter().any(|&c| c < 0) {
        return Err("invalid capacities".to_owned());
    }
    let dur = parse_i64_list(parts[2])?;
    if dur.len() != m || dur.iter().any(|&d| d < 0) {
        return Err("invalid durations".to_owned());
    }
    let req = parse_i64_list(parts[3])?;
    if req.len() != m * k {
        return Err("invalid req matrix length".to_owned());
    }
    for i in 0..m {
        for r in 0..k {
            let q = req[i * k + r];
            if q < 0 || q > cap[r] {
                return Err(format!("req exceeds cap at act {i} res {r}"));
            }
        }
    }

    let mut preds = vec![Vec::new(); m];
    let mut succs = vec![Vec::new(); m];
    for tok in parts[4].split_whitespace() {
        let segs: Vec<&str> = tok.split(':').collect();
        if segs.len() != 4 {
            return Err(format!("bad PDM edge {tok}"));
        }
        let u: usize = segs[0]
            .parse()
            .map_err(|_| format!("bad src {}", segs[0]))?;
        let v: usize = segs[1]
            .parse()
            .map_err(|_| format!("bad dst {}", segs[1]))?;
        if u >= m || v >= m || u == v {
            return Err(format!("out-of-range or self edge {tok}"));
        }
        let lk = LinkKind::parse(segs[2])?;
        let lag: i64 = segs[3]
            .parse()
            .map_err(|_| format!("bad lag {}", segs[3]))?;
        preds[v].push((u, lk, lag));
        succs[u].push((v, lk, lag));
    }

    let mut in_deg: Vec<usize> = preds.iter().map(Vec::len).collect();
    let mut q: Vec<usize> = (0..m).filter(|&i| in_deg[i] == 0).collect();
    let mut seen = 0usize;
    while let Some(u) = q.pop() {
        seen += 1;
        for &(v, _, _) in &succs[u] {
            in_deg[v] -= 1;
            if in_deg[v] == 0 {
                q.push(v);
            }
        }
    }
    if seen != m {
        return Err("cycle in PDM precedence network".to_owned());
    }

    let out = format!("OK {m} {k}");
    cache.insert(
        key,
        CachedEntry::Pdm(PdmInst {
            m,
            k,
            cap,
            dur,
            req,
            preds,
            succs,
        }),
    );
    Ok(out)
}

fn fmt_unit_starts(starts: &[i64], m: usize) -> String {
    let mut s = String::with_capacity(m * 4);
    for i in 0..m {
        if i > 0 {
            s.push(' ');
        }
        s.push_str(&starts[i + 1].to_string());
    }
    s
}

fn fmt_raw_starts(starts: &[i64]) -> String {
    let mut s = String::with_capacity(starts.len() * 4);
    for (i, &v) in starts.iter().enumerate() {
        if i > 0 {
            s.push(' ');
        }
        s.push_str(&v.to_string());
    }
    s
}

fn handle_line(line: &str, cache: &mut HashMap<String, CachedEntry>) -> Result<String, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed == "PING" {
        return Ok("OK solvarium-rcpsp-py-bridge/2".to_owned());
    }
    if trimmed.starts_with("LOAD_PDM ") {
        return handle_load_pdm(trimmed, cache);
    }
    if trimmed.starts_with("LOAD ") {
        return handle_load_unit(trimmed, cache);
    }
    let mut toks = trimmed.split_whitespace();
    let cmd = toks.next().unwrap_or("");
    match cmd {
        "DECODE" => {
            let key = toks.next().ok_or("missing key")?;
            let fbi_flag = toks.next().ok_or("missing fbi flag")? == "1";
            let entry = cache
                .get(key)
                .ok_or_else(|| format!("unknown instance {key}"))?;
            let rest: String = toks.collect::<Vec<_>>().join(" ");
            let ord_raw = parse_usize_list(&rest)?;
            match entry {
                CachedEntry::Unit(unit) => {
                    let mut full_ord = Vec::with_capacity(unit.m + 2);
                    full_ord.push(0);
                    for u in ord_raw {
                        if u < unit.m {
                            full_ord.push(u + 1);
                        }
                    }
                    full_ord.push(unit.m + 1);
                    let (starts, mk) = decode_priority_order(&unit.inst, &full_ord, fbi_flag);
                    let ok = u8::from(verify(&unit.inst, &starts) == Ok(mk));
                    Ok(format!("OK {mk} {ok} {}", fmt_unit_starts(&starts, unit.m)))
                }
                CachedEntry::Pdm(pdm) => {
                    let (s_raw, f_raw, mk_raw) = decode_pdm_ssgs(pdm, &ord_raw);
                    let (starts, finishes, mk) = if fbi_flag {
                        improve_pdm_fbi(pdm, &s_raw, &f_raw, mk_raw)
                    } else {
                        (s_raw, f_raw, mk_raw)
                    };
                    let ok = u8::from(verify_pdm(pdm, &starts, &finishes, mk));
                    Ok(format!("OK {mk} {ok} {}", fmt_raw_starts(&starts)))
                }
            }
        }
        "SOLVE_RL" | "SOLVE_DBGA" | "SOLVE_AUTO" => {
            let key = toks.next().ok_or("missing key")?;
            let seed: u32 = toks
                .next()
                .ok_or("missing seed")?
                .parse()
                .map_err(|_| "bad seed")?;
            let schedules: u64 = toks
                .next()
                .ok_or("missing schedules")?
                .parse()
                .map_err(|_| "bad schedules")?;
            let raw_target: i64 = toks
                .next()
                .unwrap_or("-1")
                .parse()
                .map_err(|_| "bad target")?;
            let entry = cache
                .get(key)
                .ok_or_else(|| format!("unknown instance {key}"))?;
            let CachedEntry::Unit(unit) = entry else {
                return Err(format!("{cmd} requires a unit FS lag-0 RCPSP instance"));
            };
            let opts = SolverOpts {
                seed,
                schedules: schedules.clamp(1, 200_000),
                target: if raw_target >= 0 {
                    raw_target
                } else {
                    unit.b.best
                },
            };
            if cmd == "SOLVE_RL" {
                let sol = solve_rl(&unit.inst, &opts);
                let ok = u8::from(verify(&unit.inst, &sol.start) == Ok(sol.makespan));
                Ok(format!(
                    "OK {} {} {} {ok} {}",
                    sol.makespan,
                    sol.schedules,
                    sol.schedules_to_best,
                    fmt_unit_starts(&sol.start, unit.m)
                ))
            } else if cmd == "SOLVE_DBGA" {
                let sol = Solver::new(&unit.inst).solve(&opts);
                let ok = u8::from(verify(&unit.inst, &sol.start) == Ok(sol.makespan));
                Ok(format!(
                    "OK {} {} {} {ok} {}",
                    sol.makespan,
                    sol.schedules,
                    sol.schedules_to_best,
                    fmt_unit_starts(&sol.start, unit.m)
                ))
            } else {
                let auto = solve_auto(&unit.inst, &opts);
                let sol = &auto.solution;
                let ok = u8::from(verify(&unit.inst, &sol.start) == Ok(sol.makespan));
                Ok(format!(
                    "OK {} {} {} {} {ok} {}",
                    auto.engine.as_str(),
                    sol.makespan,
                    sol.schedules,
                    sol.schedules_to_best,
                    fmt_unit_starts(&sol.start, unit.m)
                ))
            }
        }
        other => Err(format!("unknown command {other}")),
    }
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = BufWriter::new(stdout.lock());
    let mut cache: HashMap<String, CachedEntry> = HashMap::new();

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else {
            break;
        };
        if line.trim() == "QUIT" {
            break;
        }
        let resp = match handle_line(&line, &mut cache) {
            Ok(ok_line) => ok_line,
            Err(err_msg) => format!("ERR {}", err_msg.replace('\n', " ")),
        };
        if writeln!(out, "{resp}").is_err() || out.flush().is_err() {
            break;
        }
    }
}
