//! Pure Rust port of `app/src/agent/industryScheme.ts`.
//!
//! Applies industry-pack DCMA threshold overrides (`criticalDensityMax`, `highFloatDays`,
//! `longDurationDays`) to a base DCMA quality scheme (`EX2`, `FL1`, `DU1`).

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndustryDcmaOverrides {
    pub critical_density_max: Option<f64>,
    pub high_float_days: Option<u64>,
    pub long_duration_days: Option<u64>,
}

fn replace_after_prefix_digits(haystack: &str, prefix: &str, replacement: u64) -> String {
    let Some(pos) = haystack.find(prefix) else {
        return haystack.to_string();
    };
    let after = pos + prefix.len();
    let bytes = haystack.as_bytes();
    let mut end = after;
    while end < bytes.len() && bytes[end].is_ascii_digit() {
        end += 1;
    }
    if end == after {
        return haystack.to_string();
    }
    let mut out = String::with_capacity(haystack.len() + 8);
    out.push_str(&haystack[..after]);
    out.push_str(&replacement.to_string());
    out.push_str(&haystack[end..]);
    out
}

/// Apply an industry pack's DCMA overrides to `base` scheme JSON.
///
/// Mirrors `industryScheme(packId, base)` where `pack_label` and `overrides` are resolved
/// from the industry pack catalog, and `metric_defs` maps metric code -> `{ filter, bands }`.
/// Returns `base` unchanged when no override is active.
#[must_use]
pub fn industry_scheme(
    pack_label: Option<&str>,
    overrides: Option<&IndustryDcmaOverrides>,
    base: &Value,
    metric_defs: &Value,
) -> Value {
    let Some(o) = overrides else {
        return base.clone();
    };
    let has_ex2 = o
        .critical_density_max
        .is_some_and(|v| v > 0.0 && v.is_finite());
    let has_fl1 = o.high_float_days.is_some_and(|v| v > 0);
    let has_du1 = o.long_duration_days.is_some_and(|v| v > 0);
    if !(has_ex2 || has_fl1 || has_du1) {
        return base.clone();
    }

    let mut out = base.clone();
    let Some(obj) = out.as_object_mut() else {
        return base.clone();
    };

    let base_name = base
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("DCMA 14");
    let short_pack = pack_label.unwrap_or("").split(" (").next().unwrap_or("");
    obj.insert(
        "name".to_string(),
        Value::String(format!("{base_name} · {short_pack}")),
    );

    if let Some(metrics) = obj.get_mut("metrics").and_then(Value::as_array_mut) {
        for entry in metrics.iter_mut() {
            let code = entry
                .get("code")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let def = metric_defs.get(&code);
            if code == "EX2" && has_ex2 {
                let crit = o.critical_density_max.unwrap_or(0.0);
                let base_bands = entry
                    .get("bands")
                    .or_else(|| def.and_then(|d| d.get("bands")))
                    .cloned()
                    .unwrap_or_else(|| serde_json::json!({}));
                let mut bands = base_bands.as_object().cloned().unwrap_or_default();
                let prev_warn = bands.get("warn").and_then(Value::as_f64).unwrap_or(0.0);
                let new_warn = prev_warn.max(crit);
                bands.insert("pass".to_string(), serde_json::json!(crit));
                bands.insert("warn".to_string(), serde_json::json!(new_warn));
                if let Some(eobj) = entry.as_object_mut() {
                    eobj.insert("bands".to_string(), Value::Object(bands));
                }
            } else if code == "FL1" && has_fl1 {
                let days = o.high_float_days.unwrap_or(0);
                let flt = entry
                    .get("filter")
                    .and_then(Value::as_str)
                    .or_else(|| def.and_then(|d| d.get("filter")).and_then(Value::as_str))
                    .unwrap_or("");
                let updated = replace_after_prefix_digits(flt, "tf_wd > ", days);
                if let Some(eobj) = entry.as_object_mut() {
                    eobj.insert("filter".to_string(), Value::String(updated));
                }
            } else if code == "DU1" && has_du1 {
                let days = o.long_duration_days.unwrap_or(0);
                let flt = entry
                    .get("filter")
                    .and_then(Value::as_str)
                    .or_else(|| def.and_then(|d| d.get("filter")).and_then(Value::as_str))
                    .unwrap_or("");
                let updated = replace_after_prefix_digits(flt, "rem > ", days);
                if let Some(eobj) = entry.as_object_mut() {
                    eobj.insert("filter".to_string(), Value::String(updated));
                }
            }
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn overrides_ex2_fl1_du1_and_label() {
        let base = json!({
            "name": "DCMA 14",
            "metrics": [
                { "code": "EX2" },
                { "code": "FL1" },
                { "code": "DU1" },
                { "code": "LG1" }
            ]
        });
        let defs = json!({
            "EX2": { "bands": { "pass": 15, "warn": 25 } },
            "FL1": { "filter": "tf_wd > 44" },
            "DU1": { "filter": "rem > 44" }
        });
        let ov = IndustryDcmaOverrides {
            critical_density_max: Some(30.0),
            high_float_days: Some(60),
            long_duration_days: Some(20),
        };
        let out = industry_scheme(Some("Offshore Oil & Gas (EPCI)"), Some(&ov), &base, &defs);
        assert_eq!(out["name"], "DCMA 14 · Offshore Oil & Gas");
        assert_eq!(out["metrics"][0]["bands"]["pass"], 30.0);
        assert_eq!(out["metrics"][0]["bands"]["warn"], 30.0);
        assert_eq!(out["metrics"][1]["filter"], "tf_wd > 60");
        assert_eq!(out["metrics"][2]["filter"], "rem > 20");
    }

    #[test]
    fn no_override_returns_base_unchanged() {
        let base = json!({ "name": "DCMA 14", "metrics": [] });
        let out = industry_scheme(None, None, &base, &json!({}));
        assert_eq!(out, base);
    }
}
