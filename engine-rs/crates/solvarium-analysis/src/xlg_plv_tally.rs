//! PLV book Pipe Tally & Cargo balance (Wave 16: `analysis/xlg/plvTally.ts`).
//!
//! Zero-JSON typed-array kernels for cumulative pipe tally and shipment balance/utilisation.

#[inline]
fn round_n(v: f64, d: i32) -> f64 {
    let k = 10f64.powi(d);
    (v * k).round() / k
}

/// Compute cumulative measured km and nominal KP for pipe tally rows (sorted by `(line_rank, joint)`).
///
/// Returns `n * 3` `f64`s in sorted order: `[orig_idx, cum_km, nominal_kp]`.
pub fn xlg_plv_tally_cum_typed(
    line_rank: &[u32],
    joints: &[f64],
    lens: &[f64],
    joint_len: f64,
) -> Vec<f64> {
    let n = line_rank.len();
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        line_rank[a]
            .cmp(&line_rank[b])
            .then_with(|| joints[a].total_cmp(&joints[b]))
    });

    let mut max_line = 0usize;
    for &lr in line_rank {
        if lr as usize > max_line {
            max_line = lr as usize;
        }
    }
    let mut cum_by_line = vec![0.0f64; max_line + 1];
    let mut out = Vec::with_capacity(n * 3);
    for idx in order {
        let lr = line_rank[idx] as usize;
        cum_by_line[lr] += lens[idx];
        let cum_km = round_n(cum_by_line[lr] / 1000.0, 3);
        let kp = round_n(joints[idx] * joint_len / 1000.0, 3);
        out.extend_from_slice(&[idx as f64, cum_km, kp]);
    }
    out
}

/// Compute per-shipment cargo balance, state, and overall utilisation.
///
/// - `ship_shipped`, `ship_rejected`, `ship_returned`: counts per shipment
/// - `ship_arrived`: 1 if arrived != null, 0 otherwise
/// - `ship_late`: 1 if `eta.length > 1 && eta[last] > eta[0]`, 0 otherwise
/// - `ship_laid`, `ship_deck`: tally counts per shipment
/// - `line_joints`: total planned line joints
///
/// Returns `n_ships * 2 + 8` `f64`s:
/// - Per shipment: `[balanced (0|1), state_code]` where state is `0=due, 1=late, 2=in use, 3=closed, 4=used`
/// - Trailing 8 totals: `[shipped, arrived, laid, rejected, returned, deck, toDate, planned]`.
#[allow(clippy::too_many_arguments)]
pub fn xlg_plv_cargo_balance_typed(
    ship_shipped: &[f64],
    ship_rejected: &[f64],
    ship_returned: &[f64],
    ship_arrived: &[u8],
    ship_late: &[u8],
    ship_laid: &[f64],
    ship_deck: &[f64],
    line_joints: f64,
) -> Vec<f64> {
    let n = ship_shipped.len();
    let mut out = Vec::with_capacity(n * 2 + 8);
    let mut tot_shipped = 0.0;
    let mut tot_arrived = 0.0;
    let mut tot_laid = 0.0;
    let mut tot_rejected = 0.0;
    let mut tot_returned = 0.0;
    let mut tot_deck = 0.0;

    for i in 0..n {
        let bal = ship_laid[i] + ship_rejected[i] + ship_returned[i] + ship_deck[i];
        let arrived = ship_arrived[i] != 0;
        let balanced = if !arrived || bal == ship_shipped[i] {
            1.0
        } else {
            0.0
        };
        let state = if !arrived {
            if ship_late[i] != 0 { 1.0 } else { 0.0 }
        } else if ship_deck[i] != 0.0 {
            2.0
        } else if ship_returned[i] != 0.0 {
            3.0
        } else {
            4.0
        };
        out.push(balanced);
        out.push(state);
        tot_shipped += ship_shipped[i];
        if arrived {
            tot_arrived += ship_shipped[i];
        }
        tot_laid += ship_laid[i];
        tot_rejected += ship_rejected[i];
        tot_returned += ship_returned[i];
        tot_deck += ship_deck[i];
    }

    let to_date = round_n(100.0 * tot_laid / tot_arrived, 1);
    let planned = round_n(100.0 * line_joints / tot_shipped, 1);
    out.extend_from_slice(&[
        tot_shipped,
        tot_arrived,
        tot_laid,
        tot_rejected,
        tot_returned,
        tot_deck,
        to_date,
        planned,
    ]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tally_cum_and_cargo_balance() {
        let t = xlg_plv_tally_cum_typed(&[0, 0], &[2.0, 1.0], &[12.1, 12.2], 12.2);
        assert_eq!(t, vec![1.0, 0.012, 0.012, 0.0, 0.024, 0.024]);
        let c = xlg_plv_cargo_balance_typed(
            &[100.0],
            &[2.0],
            &[0.0],
            &[1],
            &[0],
            &[80.0],
            &[18.0],
            100.0,
        );
        assert_eq!(&c[0..2], &[1.0, 2.0]);
        assert_eq!(c[8], 80.0); // toDate
        assert_eq!(c[9], 100.0); // planned
    }
}
