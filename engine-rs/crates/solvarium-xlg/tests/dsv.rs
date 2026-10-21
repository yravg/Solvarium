//! Golden test: the DSV book cores (`solvarium_xlg::dsv`) equal the JS on every case of `golden/xlg-dsv.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-dsv.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// The first difference as a path, numbers compared as f64 (JS writes 1 where serde writes 1.0)
fn diff(a: &Value, b: &Value, path: &str) -> Option<String> {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            (x.as_f64() != y.as_f64()).then(|| format!("{path}: {x} != {y}"))
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                return Some(format!("{path}: length {} != {}", x.len(), y.len()));
            }
            x.iter()
                .zip(y)
                .enumerate()
                .find_map(|(i, (p, q))| diff(p, q, &format!("{path}[{i}]")))
        }
        (Value::Object(x), Value::Object(y)) => {
            if x.keys().ne(y.keys()) {
                return Some(format!("{path}: keys {:?} != {:?}", x.keys(), y.keys()));
            }
            x.iter()
                .find_map(|(k, v)| diff(v, &y[k], &format!("{path}.{k}")))
        }
        _ => (a != b).then(|| format!("{path}: {a} != {b}")),
    }
}

#[test]
fn dsv_cores_equal_the_js() {
    let g = golden();
    let list = g["cases"].as_array().expect("cases");
    let mut bad = Vec::new();
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        let fname = c["fn"].as_str().unwrap_or("?");
        let Some(got) = solvarium_xlg::dsv(fname, &c["args"]) else {
            bad.push(format!("{name}: {fname} is not ported"));
            continue;
        };
        match (got, c.get("error")) {
            (Ok(v), None) => bad.extend(diff(&v, &c["out"], name)),
            (Err(e), Some(want)) if Some(e.as_str()) == want.as_str() => {}
            (got, want) => bad.push(format!("{name}: got {got:?}, want error {want:?}")),
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} cases differ:\n{}",
        bad.len(),
        list.len(),
        bad.join("\n")
    );
    assert!(list.len() >= 200);
}

/// Inputs the JS would hang on or coerce: the port refuses them with a message (the JS caller then answers)
#[test]
fn refusals() {
    let err = |name: &str, args: &str| {
        let v: Value = serde_json::from_str(args).expect("args");
        match solvarium_xlg::dsv(name, &v) {
            Some(Err(e)) => e,
            other => panic!("{name} {args}: want a refusal, got {other:?}"),
        }
    };
    let stats = r#"{"tasks":1,"done":0,"finish":5,"fingerprint":"x"}"#;
    let files = format!(
        r#"[{{"files":[{{"name":"a.xlsx","saved":1,"active":"DSV-Sch. 31-Feb","sheets":[{{"name":"DSV-Sch. 31-Feb","stats":{stats}}}]}}],"campaignStart":0}}]"#
    );
    // 31-Feb is no cut-off: a fragment, as in the JS (which looped forever before)
    let v: Value = serde_json::from_str(&files).expect("args");
    let out = solvarium_xlg::dsv("readCutoffs", &v)
        .expect("known fn")
        .expect("ok");
    assert_eq!(out["cutoffs"], json!([]));
    assert_eq!(out["fragments"][0]["sheet"], "DSV-Sch. 31-Feb");
    assert!(
        err(
            "matchSheets",
            r#"[[{"text":"a"}],[{"text":"b"}],{"decisions":null}]"#
        )
        .contains("decisions")
    );
    assert!(
        err(
            "logCharts",
            r#"[[{"type":"a","platform":"pb-01","dur":1},{"type":"a","platform":"PB-02","dur":1}],{"a":"Operational"}]"#
        )
        .contains("locale")
    );
    // bookHealth: a text cacheRows (JS concatenates it), a fractional maxCells, a row that is no list under the activity header
    let book = r#"{"sheets":[],"names":[],"links":[],"pivots":[{"cacheRows":"3"}],"charts":[]}"#;
    assert!(err("bookHealth", &format!("[{book},{{}}]")).contains("cacheRows"));
    assert!(
        err(
            "reportSheet",
            r#"[[{"cells":["a"],"count":1}],{},{"maxCells":1.5}]"#
        )
        .contains("maxCells")
    );
    assert!(
        err(
            "readTemplate",
            r#"[{"sheets":[{"name":"DSV-Sch. 01-Mar","rows":[["Task","Progress"],null]}]}]"#
        )
        .contains("row")
    );
    assert!(solvarium_xlg::dsv("noSuchCore", &Value::Null).is_none());
}
