//! Spider activity cost fields (CostPlan = remaining, CostFact = actual, CostTotal = both), the port of
//! `app/src/workspace/logic/spiderFields/cost.js` `spiderCostRows`: the rule and its evidence are stated there.
//!
//! Input = `{ tables, acts }`: the Spider tables the rule reads (`COST_TABLES` of the JS module, rows as the file holds them)
//! and per activity its code and the hours the Spider CPM schedules. Cells are coerced as JS does (`parseFloat`, `String`).

use std::collections::BTreeMap;

use serde_json::Value;

use crate::formula::{self, Component};
use crate::js::{self, InputError, key_str, num, refuse};

/// One activity's cost fields (serialised as `spiderCostRows` writes a row, `comps` as `[[id, amount]]`).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct CostRow {
    /// CostPlan: the remaining cost (sum of component x unit cost).
    pub plan: f64,
    /// CostFact: the actual of the performance table.
    pub fact: f64,
    /// CostTotal = plan + fact.
    pub total: f64,
    /// Every component (table order, a repeated code repeated) with its remaining amount.
    pub comps: Vec<(String, f64)>,
}

struct Comp {
    id: String,
    unit: f64,
    formula: Option<String>,
}

type Rows<'a> = BTreeMap<String, Vec<&'a Value>>;

fn table<'a>(tables: &'a Value, name: &str) -> Result<&'a [Value], InputError> {
    match tables.get(name) {
        None | Some(Value::Null) => Ok(&[]),
        Some(Value::Array(rows)) if rows.iter().all(Value::is_object) => Ok(rows),
        Some(_) => refuse(format!("cost table {name} is not a list of rows")),
    }
}

fn by<'a>(rows: impl Iterator<Item = &'a Value>, key: impl Fn(&Value) -> String) -> Rows<'a> {
    let mut m: Rows<'a> = BTreeMap::new();
    for r in rows {
        m.entry(key(r)).or_default().push(r);
    }
    m
}

fn get<'a>(m: &'a Rows<'_>, k: &str) -> &'a [&'a Value] {
    m.get(k).map_or(&[], Vec::as_slice)
}

/// `spiderLoad` of `io/spider.js`: the Load in %, a blank Load (or LoadPlan 0) books nothing, none = 100.
pub fn spider_load(r: &Value) -> f64 {
    let l = r.get("Load").map_or(f64::NAN, js::parse_float);
    if l.is_finite() {
        return l;
    }
    let blank = r.get("Load").is_some_and(|v| v.as_str() == Some(""));
    if blank || r.get("LoadPlan").map_or(f64::NAN, js::parse_float) == 0.0 {
        0.0
    } else {
        100.0
    }
}

/// `spiderCostRows({ tables, acts })`: one row per activity in `acts` order, `None` without cost components.
pub fn spider_cost_rows(input: &Value) -> Result<Option<Vec<CostRow>>, InputError> {
    let t = input
        .get("tables")
        .ok_or_else(|| InputError("no tables".into()))?;
    let costs = table(t, "costs")?;
    if costs.is_empty() {
        return Ok(None);
    }
    let comps: Vec<Comp> = costs
        .iter()
        .map(|c| Comp {
            id: key_str(c, "Code"),
            unit: match c.get("Cost") {
                None | Some(Value::Null) => 1.0,
                Some(Value::String(s)) if s.is_empty() => 1.0,
                v => num(v),
            },
            formula: (c.get("ByFormula").and_then(Value::as_str) == Some("Yes")
                && js::truthy(c.get("Formula")))
            .then(|| c.get("Formula").map(js::to_str).unwrap_or_default()),
        })
        .collect();
    let refs: Vec<Component> = costs
        .iter()
        .zip(&comps)
        .map(|(c, k)| Component {
            id: k.id.clone(),
            code: k.id.clone(),
            name: if js::truthy(c.get("Name")) {
                c.get("Name").map(js::to_str).unwrap_or_default()
            } else {
                k.id.clone()
            },
        })
        .collect();
    let pair = |r: &Value, a: &str, b: &str| format!("{}|{}", key_str(r, a), key_str(r, b));
    let mut price = BTreeMap::new();
    for r in table(t, "materialsCosts")? {
        price.insert(pair(r, "MatCode", "CostCode"), num(r.get("Fix")));
    }
    let res_cost = by(table(t, "resourcesCosts")?.iter(), |r| {
        key_str(r, "ResCode")
    });
    let res_mat = by(table(t, "resourcesMaterials")?.iter(), |r| {
        key_str(r, "ResCode")
    });
    let act_cost = by(table(t, "activitiesCosts")?.iter(), |r| {
        key_str(r, "OperCode")
    });
    let act_mat = by(table(t, "activitiesMaterials")?.iter(), |r| {
        key_str(r, "OperCode")
    });
    let asg = by(table(t, "assigns")?.iter(), |r| key_str(r, "OperCode"));
    let asg_cost = by(table(t, "assignsCosts")?.iter(), |r| {
        pair(r, "OperCode", "ResCode")
    });
    let asg_mat = by(table(t, "assignsMaterials")?.iter(), |r| {
        pair(r, "OperCode", "ResCode")
    });
    let fact = by(
        table(t, "performance")?
            .iter()
            .filter(|r| !js::truthy(r.get("ResCode"))),
        |r| key_str(r, "OperCode"),
    );
    let mut vol = BTreeMap::new();
    for r in table(t, "activities")? {
        vol.insert(key_str(r, "Code"), num(r.get("VolPlan")));
    }
    let Some(acts) = input.get("acts").and_then(Value::as_array) else {
        return refuse("acts is not a list");
    };
    let entry = |r: &Value, hours: f64, volume: f64| {
        num(r.get("Fix")) + num(r.get("PerVolume")) * volume + num(r.get("Hour")) * hours
    };
    let mut out = Vec::with_capacity(acts.len());
    for a in acts {
        let (Some(code), Some(h)) = (
            a.get("code").and_then(Value::as_str),
            a.get("hours").and_then(Value::as_f64),
        ) else {
            return refuse("an activity without a code or hours");
        };
        let v0 = js::or0(vol.get(code).copied().unwrap_or(0.0));
        let mut val: BTreeMap<&str, f64> = comps.iter().map(|c| (c.id.as_str(), 0.0)).collect();
        let add = |val: &mut BTreeMap<&str, f64>, c: &str, v: f64| {
            if let Some(x) = val.get_mut(c) {
                *x += v;
            }
        };
        let material = |val: &mut BTreeMap<&str, f64>, mat: &str, qty: f64| {
            for c in &comps {
                let p = js::or0(
                    price
                        .get(&format!("{mat}|{}", c.id))
                        .copied()
                        .unwrap_or(0.0),
                );
                add(val, &c.id, qty * p);
            }
        };
        for r in get(&act_cost, code) {
            add(&mut val, &key_str(r, "CostCode"), entry(r, h, v0));
        }
        for r in get(&act_mat, code) {
            material(&mut val, &key_str(r, "MatCode"), entry(r, h, v0));
        }
        for r in get(&asg, code) {
            let n = num(r.get("Number"));
            if n == 0.0 {
                continue; // a pool or crew placeholder row: its members carry the work
            }
            let rh = n * spider_load(r) / 100.0 * h;
            let av = match r.get("VolPlan") {
                None | Some(Value::Null) => v0,
                Some(Value::String(s)) if s.is_empty() => v0,
                v => num(v),
            };
            let res = key_str(r, "ResCode");
            let k = format!("{code}|{res}");
            for q in get(&res_cost, &res) {
                add(&mut val, &key_str(q, "CostCode"), num(q.get("Hour")) * rh);
            }
            for q in get(&res_mat, &res) {
                material(&mut val, &key_str(q, "MatCode"), num(q.get("Hour")) * rh);
            }
            for q in get(&asg_cost, &k) {
                add(&mut val, &key_str(q, "CostCode"), entry(q, rh, av));
            }
            for q in get(&asg_mat, &k) {
                material(&mut val, &key_str(q, "MatCode"), entry(q, rh, av));
            }
        }
        for c in &comps {
            if let Some(f) = &c.formula {
                let total_of = |id: &str| js::or0(val.get(id).copied().unwrap_or(0.0));
                let e = formula::evaluate(f, &refs, &total_of, &BTreeMap::new())?;
                val.insert(c.id.as_str(), e.unwrap_or(0.0));
            }
        }
        let value = |id: &str| val.get(id).copied().unwrap_or(0.0);
        let plan = comps.iter().fold(0.0, |s, c| s + value(&c.id) * c.unit);
        let fact = get(&fact, code)
            .iter()
            .fold(0.0, |s, r| s + num(r.get("CostFact")));
        let row = CostRow {
            plan,
            fact,
            total: plan + fact,
            comps: comps.iter().map(|c| (c.id.clone(), value(&c.id))).collect(),
        };
        if ![row.plan, row.fact, row.total]
            .iter()
            .chain(row.comps.iter().map(|(_, v)| v))
            .all(|x| x.is_finite())
        {
            return refuse(format!(
                "activity {code}: a cost that is not a finite number"
            ));
        }
        out.push(row);
    }
    Ok(Some(out))
}
