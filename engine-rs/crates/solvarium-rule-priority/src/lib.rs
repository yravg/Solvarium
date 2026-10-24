//! PLG-062: the `priority.rule` "work content first" as a WebAssembly engine rule, the twin of the JS sample rule
//! `RULES.workFirst` (`app/scripts/lib-plg-rules.mjs`): the key of an activity is `-(dur * units)`, units = the sum of its
//! resource demands; the host (`app/src/plugins/wasmRule.js`) sorts keys low first and breaks ties by latest start, then
//! earliest start, then id (`rulePoints.js` `orderOf`), so the most work goes first.
//!
//! The guest ABI has scalar arguments only, so the module needs no memory sharing and no imports (the host refuses any import):
//! `rule_reset(n)`, `rule_set(i, dur, es, ls, units)` per activity, `rule_run() -> status` (0 ok), `rule_key(i) -> f64`.
//! The host adds fuel metering to the module before it runs; this crate knows nothing of it.
//! Not covered: other rule points (their inputs are not scalar rows).

use std::sync::Mutex;

/// One activity as the host hands it over: duration and CPM starts in working days, units = sum of the demands.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Row {
    /// Duration in working days.
    pub dur: f64,
    /// Early start (CPM), working days.
    pub es: f64,
    /// Late start (CPM), working days.
    pub ls: f64,
    /// Sum of the resource demands of the activity.
    pub units: f64,
}

/// The key of every row, in input order: `-(dur * units)`, lower goes first.
#[must_use]
pub fn keys(rows: &[Row]) -> Vec<f64> {
    rows.iter().map(|r| -(r.dur * r.units)).collect()
}

struct State {
    rows: Vec<Row>,
    keys: Vec<f64>,
}

static STATE: Mutex<State> = Mutex::new(State {
    rows: Vec::new(),
    keys: Vec::new(),
});

fn with<T>(f: impl FnOnce(&mut State) -> T, fallback: T) -> T {
    STATE.lock().map_or(fallback, |mut s| f(&mut s))
}

/// Starts a run of `n` activities (a negative `n` is taken as 0).
#[allow(unsafe_code, reason = "wasm export symbol; no unsafe block")]
#[unsafe(no_mangle)]
pub extern "C" fn rule_reset(n: i32) {
    let n = usize::try_from(n).unwrap_or(0);
    with(
        |s| {
            s.rows = vec![Row::default(); n];
            s.keys.clear();
        },
        (),
    );
}

/// Sets activity `i`; returns 0, or 1 when `i` is outside the run.
#[allow(unsafe_code, reason = "wasm export symbol; no unsafe block")]
#[unsafe(no_mangle)]
pub extern "C" fn rule_set(i: i32, dur: f64, es: f64, ls: f64, units: f64) -> i32 {
    with(
        |s| match usize::try_from(i).ok().and_then(|i| s.rows.get_mut(i)) {
            Some(r) => {
                *r = Row { dur, es, ls, units };
                0
            }
            None => 1,
        },
        1,
    )
}

/// Computes the keys; returns 0 (ok) or 1 (the state could not be read).
#[allow(unsafe_code, reason = "wasm export symbol; no unsafe block")]
#[unsafe(no_mangle)]
pub extern "C" fn rule_run() -> i32 {
    with(
        |s| {
            s.keys = keys(&s.rows);
            0
        },
        1,
    )
}

/// The key of activity `i` after `rule_run`; NaN when `i` is outside the run (the host refuses a non-finite key).
#[allow(unsafe_code, reason = "wasm export symbol; no unsafe block")]
#[unsafe(no_mangle)]
pub extern "C" fn rule_key(i: i32) -> f64 {
    with(
        |s| {
            usize::try_from(i)
                .ok()
                .and_then(|i| s.keys.get(i).copied())
                .unwrap_or(f64::NAN)
        },
        f64::NAN,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn most_work_has_the_lowest_key() {
        let k = keys(&[
            Row {
                dur: 2.0,
                es: 0.0,
                ls: 0.0,
                units: 3.0,
            },
            Row {
                dur: 4.0,
                es: 0.0,
                ls: 1.0,
                units: 1.0,
            },
        ]);
        assert!((k[0] - -6.0).abs() < f64::EPSILON && (k[1] - -4.0).abs() < f64::EPSILON);
    }

    #[test]
    fn the_abi_round_trips() {
        rule_reset(2);
        assert_eq!(rule_set(0, 3.0, 0.0, 0.0, 2.0), 0);
        assert_eq!(rule_set(1, 1.0, 0.0, 0.0, 1.0), 0);
        assert_eq!(rule_set(2, 1.0, 0.0, 0.0, 1.0), 1);
        assert_eq!(rule_run(), 0);
        assert!((rule_key(0) - -6.0).abs() < f64::EPSILON);
        assert!(rule_key(5).is_nan());
    }
}
