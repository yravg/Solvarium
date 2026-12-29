pub fn cd_source_spread_typed(row_offsets: &[u32], fc_days: &[i32]) -> Vec<i32> {
    let n = row_offsets.len().saturating_sub(1);
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let lo = row_offsets[i] as usize;
        let hi = row_offsets[i + 1] as usize;
        if lo >= hi {
            out.push(i32::MIN);
            out.push(i32::MIN);
            out.push(i32::MIN);
            continue;
        }
        let mut mn = fc_days[lo];
        let mut mx = fc_days[lo];
        for &d in &fc_days[(lo + 1)..hi] {
            if d < mn {
                mn = d;
            }
            if d > mx {
                mx = d;
            }
        }
        out.push(mn);
        out.push(mx);
        out.push(mx - mn);
    }
    out
}

pub fn cd_driving_path_typed(
    finishes: &[f64],
    pred_offsets: &[u32],
    pred_targets: &[u32],
    target_idx: u32,
) -> Vec<i32> {
    let n = finishes.len();
    if (target_idx as usize) >= n {
        return vec![-2];
    }
    let mut seen = vec![false; n];
    let mut out = Vec::new();
    let mut cur = target_idx as usize;
    loop {
        if seen[cur] {
            return vec![-1, cur as i32];
        }
        seen[cur] = true;
        out.push(cur as i32);
        let lo = pred_offsets[cur] as usize;
        let hi = pred_offsets[cur + 1] as usize;
        let mut best: Option<usize> = None;
        for &p in &pred_targets[lo..hi] {
            let pi = p as usize;
            if pi >= n {
                continue;
            }
            match best {
                None => best = Some(pi),
                Some(bi) => {
                    if finishes[pi] > finishes[bi] {
                        best = Some(pi);
                    }
                }
            }
        }
        match best {
            Some(next) => cur = next,
            None => break,
        }
    }
    out
}

pub fn cd_seasonal_inside_typed(req_mmdd: &[u32], from_mmdd: u32, to_mmdd: u32) -> Vec<u8> {
    let mut out = Vec::with_capacity(req_mmdd.len());
    for &md in req_mmdd {
        let inside = if from_mmdd <= to_mmdd {
            md >= from_mmdd && md <= to_mmdd
        } else {
            md >= from_mmdd || md <= to_mmdd
        };
        out.push(if inside { 1 } else { 0 });
    }
    out
}
