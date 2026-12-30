use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Charge {
    account: String,
    wbs: String,
    rate: f64,
    qty: f64,
    actual: f64,
    curve: String,
    remaining: Option<f64>,
    #[serde(default)]
    parents: Vec<String>,
    days: Vec<String>,
}
#[derive(Deserialize)]
struct Scheduled {
    wbs: String,
    budget: f64,
    actual: f64,
    remaining: f64,
    daily: Vec<(String, f64)>,
}
#[derive(Deserialize)]
struct Input {
    charges: Vec<Charge>,
    scheduled: Vec<Scheduled>,
    baseline: BTreeMap<String, f64>,
    periods: BTreeMap<String, String>,
    caps: BTreeMap<String, f64>,
}
#[derive(Default, Serialize)]
struct Totals {
    budget: f64,
    actual: f64,
    remaining: f64,
    eac: f64,
}
impl Totals {
    fn add(&mut self, budget: f64, actual: f64, remaining: f64) {
        self.budget += budget;
        self.actual += actual;
        self.remaining += remaining;
        self.eac = self.actual + self.remaining;
    }
}
#[derive(Default, Serialize)]
struct Period {
    cost: f64,
    cumulative: f64,
    baseline: f64,
    cap: Option<f64>,
    gap: f64,
}
fn amount(qty: f64, rate: f64) -> f64 {
    (qty * rate * 100.).round() / 100.
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn expense_amount(input: &str) -> String {
    let Ok([qty, rate]) = serde_json::from_str::<[f64; 2]>(input) else {
        return json!({"rows":[]}).to_string();
    };
    json!({"rows":[amount(qty,rate)]}).to_string()
}

fn report(input: Input) -> Result<serde_json::Value, String> {
    let mut project = Totals::default();
    let mut wbs = BTreeMap::<String, Totals>::new();
    let mut accounts = BTreeMap::<String, Totals>::new();
    let mut daily = BTreeMap::<String, f64>::new();
    for s in input.scheduled {
        project.add(s.budget, s.actual, s.remaining);
        wbs.entry(s.wbs)
            .or_default()
            .add(s.budget, s.actual, s.remaining);
        for (day, value) in s.daily {
            *daily.entry(day).or_default() += value;
        }
    }
    for c in input.charges {
        let n = c.days.len() as f64;
        if n == 0.0 {
            return Err("A charged activity is missing or unscheduled".into());
        }
        let budget = amount(c.qty, c.rate);
        let remaining = c.remaining.unwrap_or_else(|| (budget - c.actual).max(0.0));
        project.add(budget, c.actual, remaining);
        wbs.entry(c.wbs)
            .or_default()
            .add(budget, c.actual, remaining);
        for account in std::iter::once(c.account).chain(c.parents) {
            accounts
                .entry(account)
                .or_default()
                .add(budget, c.actual, remaining);
        }
        let mut allocated = 0.0;
        for (i, day) in c.days.into_iter().enumerate() {
            let x = (i + 1) as f64 / n;
            let share = match c.curve.as_str() {
                "Start" => 1.,
                "End" => {
                    if x == 1. {
                        1.
                    } else {
                        0.
                    }
                }
                "Front" => x * (2.0 - x),
                "Back" => x * x,
                _ => x,
            };
            let target = ((remaining + c.actual) * share * 100.0).round() / 100.0;
            *daily.entry(day).or_default() += target - allocated;
            allocated = target;
        }
    }
    let mut rows = BTreeMap::<String, Period>::new();
    for (date, key) in input.periods {
        let row = rows.entry(key).or_default();
        row.cost += daily.get(&date).copied().unwrap_or_default();
        row.baseline += input.baseline.get(&date).copied().unwrap_or_default();
    }
    let (mut cumulative, mut base) = (0., 0.);
    for (key, row) in &mut rows {
        cumulative += row.cost;
        base += row.baseline;
        row.cumulative = cumulative;
        row.baseline = base;
        row.cap = input.caps.get(key).copied();
        row.gap = row.cap.map_or(0., |cap| (row.cost - cap).max(0.));
    }
    Ok(json!({"project":project,"wbs":wbs,"accounts":accounts,"daily":daily,"periods":rows}))
}
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn cost_cashflow(input: &str) -> String {
    match serde_json::from_str(input)
        .map_err(|e| e.to_string())
        .and_then(report)
    {
        Ok(row) => json!({"rows":[row]}),
        Err(error) => json!({"rows":[{"error":error}]}),
    }
    .to_string()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn curves_caps_and_calendar() {
        for (curve, first) in [("Linear", 50.), ("Front", 75.), ("Back", 25.)] {
            let data = json!({"charges":[{"account":"A","wbs":"1","qty":2,"rate":50,"actual":10,"curve":curve,"days":["Fri","Mon"]}],"scheduled":[],"baseline":{"Fri":42},"periods":{"Fri":"1","Mon":"2"},"caps":{"1":5}});
            let r = report(serde_json::from_value(data).unwrap()).unwrap();
            assert_eq!(r["periods"]["1"]["gap"], first - 5.);
            assert_eq!(r["periods"]["2"]["baseline"], 42.);
            assert_eq!(r["periods"]["2"]["cumulative"], 100.);
            assert_eq!(r["wbs"]["1"]["remaining"], 90.);
            assert_eq!(r["project"], r["accounts"]["A"]);
        }
    }
    #[test]
    fn accrual_and_parent_account() {
        for (curve, first) in [("Start", 12.), ("End", 0.)] {
            let data = json!({"charges":[{"account":"A","parents":["P"],"wbs":"1","qty":0.3333,"rate":30,"actual":5,"remaining":7,"curve":curve,"days":["Fri","Mon"]}],"scheduled":[],"baseline":{},"periods":{"Fri":"1","Mon":"2"},"caps":{}});
            let r = report(serde_json::from_value(data).unwrap()).unwrap();
            assert_eq!(r["accounts"]["P"]["budget"], 10.);
            assert_eq!(r["accounts"]["P"]["eac"], 12.);
            assert_eq!(r["periods"]["1"]["cost"], first);
            assert_eq!(r["periods"]["2"]["cumulative"], 12.);
        }
    }
    #[test]
    fn overrun_and_missing_activity() {
        let mut data = json!({"charges":[{"account":"A","wbs":"1","qty":1,"rate":0,"actual":15,"curve":"Front","days":["Mon"]}],"scheduled":[],"baseline":{},"periods":{"Mon":"1"},"caps":{"1":0}});
        let r = report(serde_json::from_value(data.clone()).unwrap()).unwrap();
        assert_eq!(r["project"]["remaining"], 0.);
        assert_eq!(r["periods"]["1"]["gap"], 15.);
        data["charges"][0]["days"] = json!([]);
        assert!(report(serde_json::from_value(data).unwrap()).is_err());
    }
}
