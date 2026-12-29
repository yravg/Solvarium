//! Wave 14 #14: `analysis/progress/status.ts` — batch progress statusing conflict detection.

/// Batch conflict detection matching `conflictOf(a, row, statusDay, mode)`.
/// `act_status`: 0=NotStart/none, 1=Active, 2=Complete.
/// `act_start`, `act_finish`, `row_pct`, `row_start`, `row_finish`: NaN when null/absent.
/// Output: `n` u8 conflict codes:
///   0 = ok (no conflict)
///   1 = unknown activity
///   2 = percent outside 0 to 100
///   3 = actStart after the status date
///   4 = actFinish after the status date
///   5 = finish before start
///   6 = 0% reported against a start entered by a person
///   7 = <100% reported against an activity a person finished
///   8 = actual start differs from the one entered
///   9 = actual finish differs from the one entered.
#[allow(clippy::too_many_arguments)]
pub fn progress_status_conflicts_typed(
    act_exists: &[u8],
    act_status: &[u8],
    act_start: &[f64],
    act_finish: &[f64],
    prot_status: &[u8],
    prot_start: &[u8],
    prot_finish: &[u8],
    row_pct: &[f64],
    row_start: &[f64],
    row_finish: &[f64],
    row_as_of: &[f64],
    is_partial: u8,
) -> Vec<u8> {
    let n = act_exists.len();
    let mut out = vec![0_u8; n];
    for i in 0..n {
        if act_exists[i] == 0 {
            out[i] = 1;
            continue;
        }
        let pct = row_pct[i];
        let has_pct = !pct.is_nan();
        if has_pct && !(0.0..=100.0).contains(&pct) {
            out[i] = 2;
            continue;
        }
        let as_of = row_as_of[i];
        let rs = row_start[i];
        let rf = row_finish[i];
        if is_partial == 0 {
            if !rs.is_nan() && rs > as_of {
                out[i] = 3;
                continue;
            }
            if !rf.is_nan() && rf > as_of {
                out[i] = 4;
                continue;
            }
        }
        let a_s = act_start[i];
        let a_f = act_finish[i];
        let s = if !rs.is_nan() { rs } else { a_s };
        let f = if !rf.is_nan() { rf } else { a_f };
        if !s.is_nan() && !f.is_nan() && f < s {
            out[i] = 5;
            continue;
        }
        let started_by_person =
            (!a_s.is_nan() && prot_start[i] != 0) || (act_status[i] == 1 && prot_status[i] != 0);
        let done_by_person = act_status[i] == 2 && prot_status[i] != 0;
        if has_pct && pct == 0.0 && (started_by_person || done_by_person) {
            out[i] = 6;
            continue;
        }
        if has_pct && pct < 100.0 && done_by_person {
            out[i] = 7;
            continue;
        }
        if !rs.is_nan() && !a_s.is_nan() && prot_start[i] != 0 && rs != a_s {
            out[i] = 8;
            continue;
        }
        if !rf.is_nan() && !a_f.is_nan() && prot_finish[i] != 0 && rf != a_f {
            out[i] = 9;
            continue;
        }
        out[i] = 0;
    }
    out
}
