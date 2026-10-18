//! Golden tests: the Rust results must equal the JS engine's exactly.
//! Regenerate the files with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_core::{Calendar, Mulberry32};

fn golden(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../golden")
        .join(name);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

fn ints(v: &Value) -> Vec<i64> {
    v.as_array()
        .expect("array")
        .iter()
        .map(|x| x.as_i64().expect("integer"))
        .collect()
}

fn grid(v: &Value) -> Vec<Vec<i64>> {
    v.as_array().expect("array").iter().map(ints).collect()
}

fn i32s(v: &Value) -> Vec<i32> {
    ints(v)
        .into_iter()
        .map(|x| i32::try_from(x).expect("i32"))
        .collect()
}

fn bools(v: &Value) -> Vec<bool> {
    ints(v).into_iter().map(|x| x != 0).collect()
}

fn opt_i32s(v: &Value) -> Option<Vec<i32>> {
    (!v.is_null()).then(|| i32s(v))
}

#[test]
fn rng_matches_js_bit_for_bit() {
    let g = golden("rng.json");
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 10);
    for c in cases {
        let seed = u32::try_from(c["seedU32"].as_u64().expect("seedU32")).expect("u32");
        let mut rng = Mulberry32::new(seed);
        for (i, want) in c["values"].as_array().expect("values").iter().enumerate() {
            let want = want.as_f64().expect("f64");
            let got = rng.next_f64();
            assert_eq!(
                got.to_bits(),
                want.to_bits(),
                "seed {} ({}) output {i}: {got} vs {want}",
                c["seed"],
                seed
            );
        }
    }
}

#[test]
fn rng_negative_seed_is_js_unsigned_shift() {
    // mulberry32(-1) starts from (-1 >>> 0) = 0xFFFFFFFF
    let mut a = Mulberry32::new(-1_i32 as u32);
    let mut b = Mulberry32::new(u32::MAX);
    for _ in 0..8 {
        assert_eq!(a.next_u32(), b.next_u32());
    }
}

#[test]
fn huge_duration_or_lag_ends_past_the_horizon_like_js() {
    // JS addWork / advanceWork give horizon + 1 for any d or lag past the last working day,
    // including doubles beyond i64 (e.g. 2 ** 63); Rust must not overflow on the saturated value.
    let cal = Calendar::new("x", "x", [true; 7], 0, 10);
    assert_eq!(cal.add_work(5, i64::MAX), 11);
    assert_eq!(cal.advance_work(5, i64::MAX), 11);
    assert_eq!(cal.advance_work(5, i64::MIN), 0);
    assert_eq!(cal.min_start_for_finish(5, i64::MAX), 0);
    assert_eq!(cal.max_start_for_finish(5, i64::MAX), -1);
}

fn build(args: &Value) -> Calendar {
    let week_v = bools(&args["week"]);
    let week: [bool; 7] = week_v.try_into().expect("7 weekdays");
    let id = args["id"].as_str().expect("id");
    let name = args["name"].as_str().expect("name");
    let day0 = usize::try_from(args["day0"].as_u64().expect("day0")).expect("usize");
    let horizon = i32::try_from(args["horizon"].as_i64().expect("horizon")).expect("i32");
    if args["nonWorkDays"].is_null() && args["workDays"].is_null() {
        Calendar::new(id, name, week, day0, horizon)
    } else {
        let nw = opt_i32s(&args["nonWorkDays"]).unwrap_or_default();
        let wx = opt_i32s(&args["workDays"]).unwrap_or_default();
        Calendar::with_exceptions(id, name, week, day0, horizon, &nw, &wx)
    }
}

fn check_grid(
    label: &str,
    fname: &str,
    xs: &[i64],
    ys: &[i64],
    want: &Value,
    f: impl Fn(i64, i64) -> i64,
) {
    let want = grid(want);
    assert_eq!(want.len(), xs.len(), "{label} {fname}: rows");
    for (x, row) in xs.iter().zip(&want) {
        assert_eq!(row.len(), ys.len(), "{label} {fname}: columns");
        for (y, w) in ys.iter().zip(row) {
            assert_eq!(f(*x, *y), *w, "{label} {fname}({x}, {y})");
        }
    }
}

#[test]
fn calendars_match_js() {
    let g = golden("calendar.json");
    let cases = g["cases"].as_array().expect("cases");
    let labels: Vec<&str> = cases
        .iter()
        .map(|c| c["label"].as_str().expect("label"))
        .collect();
    for needed in [
        "construction/wd5",
        "construction/all7",
        "j30/all7",
        "j30/wd5",
        "dragCalendar/wd5",
        "exceptions/holidays+workdays",
    ] {
        assert!(labels.contains(&needed), "golden case {needed} missing");
    }
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let cal = build(&c["args"]);
        let want = &c["cal"];
        assert_eq!(Some(cal.id.as_str()), want["id"].as_str(), "{label} id");
        assert_eq!(
            Some(cal.name.as_str()),
            want["name"].as_str(),
            "{label} name"
        );
        assert_eq!(cal.week.to_vec(), bools(&want["week"]), "{label} week");
        assert_eq!(Some(cal.day0 as u64), want["day0"].as_u64(), "{label} day0");
        assert_eq!(
            Some(i64::from(cal.horizon)),
            want["horizon"].as_i64(),
            "{label} horizon"
        );
        assert_eq!(cal.is_work, bools(&want["isWork"]), "{label} isWork");
        assert_eq!(cal.work_list, i32s(&want["workList"]), "{label} workList");
        assert_eq!(
            cal.idx_before,
            i32s(&want["idxBefore"]),
            "{label} idxBefore"
        );
        assert_eq!(
            cal.first_idx_at_or_after,
            i32s(&want["firstIdxAtOrAfter"]),
            "{label} firstIdxAtOrAfter"
        );
        assert_eq!(
            cal.exceptions,
            opt_i32s(&want["exceptions"]),
            "{label} exceptions"
        );
        assert_eq!(
            cal.work_exceptions,
            opt_i32s(&want["workExceptions"]),
            "{label} workExceptions"
        );
        assert_eq!(
            cal.has_exceptions(),
            want["hasExceptions"].as_bool().expect("bool"),
            "{label} hasExceptions"
        );

        let (t, d, lag, ts) = (
            ints(&c["t"]),
            ints(&c["d"]),
            ints(&c["lag"]),
            ints(&c["tSample"]),
        );
        check_grid(label, "addWork", &t, &d, &c["addWork"], |s, n| {
            cal.add_work(s, n)
        });
        check_grid(label, "snapStart", &t, &d, &c["snapStart"], |s, n| {
            cal.snap_start(s, n)
        });
        check_grid(
            label,
            "minStartForFinish",
            &t,
            &d,
            &c["minStartForFinish"],
            |x, n| cal.min_start_for_finish(x, n),
        );
        check_grid(
            label,
            "maxStartForFinish",
            &t,
            &d,
            &c["maxStartForFinish"],
            |f, n| cal.max_start_for_finish(f, n),
        );
        check_grid(label, "advanceWork", &t, &lag, &c["advanceWork"], |s, l| {
            cal.advance_work(s, l)
        });
        check_grid(label, "wdBetween", &ts, &ts, &c["wdBetween"], |s, f| {
            cal.wd_between(s, f)
        });
        let wd: Vec<i64> = t.iter().map(|&x| cal.wd_before(x)).collect();
        assert_eq!(wd, ints(&c["wdBefore"]), "{label} wdBefore");
    }
}
