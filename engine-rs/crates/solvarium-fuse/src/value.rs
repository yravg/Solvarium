//! Values of the Fuse engine as JavaScript holds them: a number, a text, a boolean, blank (null / undefined) or, from a
//! formula over a population, a list of those.

use std::collections::BTreeMap;

use serde_json::{Map, Value};
use solvarium_fields::js::{InputError, num_string, refuse};

/// A JavaScript value of a Fuse field or formula result.
#[derive(Clone, Debug, PartialEq)]
pub enum V {
    /// `null` or `undefined` (Fuse never tells them apart)
    Null,
    Num(f64),
    Str(String),
    Bool(bool),
    /// a formula over a population: one value per activity
    Arr(Vec<V>),
}

/// One activity row: Fuse field key -> value.
pub type Row = BTreeMap<String, V>;

/// `fieldKey`: lower case, then only `a-z`, `0-9` and `_` kept.
pub fn field_key(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '_')
        .collect()
}

impl V {
    /// A JSON scalar as the JS reads it; a list or an object in a row is refused (the JS answers instead).
    pub fn from_json(v: &Value) -> Result<V, InputError> {
        Ok(match v {
            Value::Null => V::Null,
            Value::Bool(b) => V::Bool(*b),
            Value::Number(n) => V::Num(n.as_f64().unwrap_or(f64::NAN)),
            Value::String(s) => V::Str(s.clone()),
            _ => return refuse("a list or an object in an activity field"),
        })
    }

    /// `JSON.stringify` of the value: a non-finite number is `null`.
    pub fn to_json(&self) -> Value {
        match self {
            V::Null => Value::Null,
            V::Num(x) => serde_json::Number::from_f64(*x).map_or(Value::Null, Value::Number),
            V::Str(s) => Value::String(s.clone()),
            V::Bool(b) => Value::Bool(*b),
            V::Arr(a) => Value::Array(a.iter().map(V::to_json).collect()),
        }
    }

    /// `v == null || v === ''`
    pub fn blank(&self) -> bool {
        matches!(self, V::Null) || matches!(self, V::Str(s) if s.is_empty())
    }

    /// fuse.js `toNum`: blank 0, a boolean 0 / 1, a number itself, anything else NaN.
    pub fn to_num(&self) -> f64 {
        match self {
            V::Null => 0.0,
            V::Str(s) if s.is_empty() => 0.0,
            V::Bool(b) => f64::from(u8::from(*b)),
            V::Num(x) => *x,
            _ => f64::NAN,
        }
    }

    /// `!!toNum(v)`: non-zero and not NaN.
    pub fn truthy_num(&self) -> bool {
        let x = self.to_num();
        x != 0.0 && !x.is_nan()
    }

    /// `String(v ?? '')`
    pub fn js_string(&self) -> String {
        match self {
            V::Null => String::new(),
            V::Num(x) => num_string(*x),
            V::Str(s) => s.clone(),
            V::Bool(b) => b.to_string(),
            V::Arr(a) => a
                .iter()
                .map(|v| v.js_string())
                .collect::<Vec<_>>()
                .join(","),
        }
    }
}

/// Activity rows from JSON objects (keys are already field keys, as `fuseRowsFromXer` writes them).
pub fn rows_from_json(v: &Value) -> Result<Vec<Row>, InputError> {
    let Some(list) = v.as_array() else {
        return refuse("rows: not a list");
    };
    list.iter()
        .map(|r| {
            r.as_object()
                .map_or_else(|| refuse("row: not an object"), map_row)
        })
        .collect()
}

/// One JSON object as a row (project and vars use the same shape).
pub fn map_row(m: &Map<String, Value>) -> Result<Row, InputError> {
    m.iter()
        .map(|(k, v)| Ok((k.clone(), V::from_json(v)?)))
        .collect()
}
