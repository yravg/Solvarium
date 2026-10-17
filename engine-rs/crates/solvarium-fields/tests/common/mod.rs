//! Shared by the golden tests of the cost / finance / EVA families: the golden file and an equality where numbers compare by value.

use std::path::PathBuf;

use serde_json::Value;

/// `golden/<name>` as JSON.
pub fn golden(name: &str) -> Value {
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

/// The first difference between two JSON values (numbers equal when their f64 values are, 0 == 0.0), or None.
pub fn diff(a: &Value, b: &Value, at: &str) -> Option<String> {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            (x.as_f64() != y.as_f64()).then(|| format!("{at}: {x} != {y}"))
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                return Some(format!("{at}: length {} != {}", x.len(), y.len()));
            }
            x.iter()
                .zip(y)
                .enumerate()
                .find_map(|(i, (p, q))| diff(p, q, &format!("{at}[{i}]")))
        }
        (Value::Object(x), Value::Object(y)) => {
            if x.len() != y.len() {
                return Some(format!(
                    "{at}: keys {:?} != {:?}",
                    x.keys().collect::<Vec<_>>(),
                    y.keys().collect::<Vec<_>>()
                ));
            }
            x.iter().find_map(|(k, p)| {
                y.get(k).map_or_else(
                    || Some(format!("{at}.{k} missing")),
                    |q| diff(p, q, &format!("{at}.{k}")),
                )
            })
        }
        _ => (a != b).then(|| format!("{at}: {a} != {b}")),
    }
}

/// Panics with the first difference.
pub fn assert_same(got: &Value, want: &Value, label: &str) {
    if let Some(d) = diff(got, want, label) {
        panic!("{d}");
    }
}
