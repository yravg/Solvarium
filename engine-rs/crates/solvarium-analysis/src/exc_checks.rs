pub fn exc_check_summary_typed(outcome_codes: &[u8]) -> Vec<u32> {
    let mut pass = 0_u32;
    let mut warn = 0_u32;
    let mut fail = 0_u32;
    let mut open = 0_u32;
    for &c in outcome_codes {
        match c {
            0 => pass += 1,
            1 => warn += 1,
            2 => fail += 1,
            3 => open += 1,
            _ => {}
        }
    }
    vec![pass, warn, fail, open, outcome_codes.len() as u32]
}

pub fn exc_submission_calendar_typed(
    anchor_days: &[i32],
    offsets: &[i32],
    everys: &[i32],
    has_submitted: &[u8],
    has_approved: &[u8],
    data_date: i32,
) -> Vec<i32> {
    let n = anchor_days.len();
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let a = anchor_days[i];
        let ev = everys[i];
        let due = if ev > 0 {
            a + ev * (data_date - a).div_euclid(ev)
        } else {
            a + offsets[i]
        };
        let (status, days) = if has_approved[i] != 0 {
            (0, i32::MIN)
        } else if has_submitted[i] != 0 {
            (1, i32::MIN)
        } else if due < data_date {
            (2, data_date - due)
        } else {
            (3, due - data_date)
        };
        out.push(due);
        out.push(status);
        out.push(days);
    }
    out
}

pub fn exc_lookahead_typed(
    starts: &[i32],
    finishes: &[i32],
    cats: &[u8],
    done_flags: &[u8],
    early_flags: &[u8],
    from_day: i32,
    days: i32,
) -> Vec<i32> {
    let to_day = from_day + days - 1;
    let mut kept: Vec<(u8, usize, i32)> = Vec::new();
    let mut present_mask = 0_u32;
    let mut overdue = 0_i32;

    for i in 0..starts.len() {
        let s = starts[i];
        let f = finishes[i];
        let done = done_flags[i] != 0;
        let early = early_flags[i] != 0;
        if s <= to_day && (f >= from_day || !done || early) {
            let status = if done {
                0
            } else if f < from_day {
                overdue += 1;
                1
            } else {
                2
            };
            let c = cats[i];
            if c < 11 {
                present_mask |= 1_u32 << c;
            }
            kept.push((c, i, status));
        }
    }
    kept.sort_unstable_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let empty_mask = (!present_mask) & ((1_u32 << 11) - 1);
    let mut out = Vec::with_capacity(3 + kept.len() * 2);
    out.push(kept.len() as i32);
    out.push(overdue);
    out.push(empty_mask as i32);
    for (_, idx, st) in kept {
        out.push(idx as i32);
        out.push(st);
    }
    out
}
