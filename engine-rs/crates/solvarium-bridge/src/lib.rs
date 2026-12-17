//! Deterministic domain, transaction, catalog/schema, envelope, CRUD, and scenario
//! comparison engine for the Solvarium bridge (`server/bridge/`).

pub mod catalog;
pub mod confirm;
pub mod crud;
pub mod envelope;
pub mod scenarios;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

pub const APP: &str = "solvarium";
pub const BRIDGE_VERSION: &str = "1.8.0";
pub const CHANGES_SCHEMA: &str = "solvarium-changes/1";

pub const ERROR_CODES: &[&str] = &[
    "invalid_input",
    "forbidden",
    "not_found",
    "unknown_tool",
    "unavailable",
    "quota_exceeded",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BridgeError {
    pub code: String,
    pub message: String,
}

impl BridgeError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        let normalized = if ERROR_CODES.contains(&code) {
            code.to_string()
        } else {
            "unavailable".to_string()
        };
        Self {
            code: normalized,
            message: message.into(),
        }
    }

    pub fn invalid_input(message: impl Into<String>) -> Self {
        Self::new("invalid_input", message)
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new("forbidden", message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not_found", message)
    }

    pub fn unknown_tool(message: impl Into<String>) -> Self {
        Self::new("unknown_tool", message)
    }
}

impl std::fmt::Display for BridgeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for BridgeError {}

pub type BridgeResult<T> = Result<T, BridgeError>;

/// Canonical JSON string with recursively sorted object keys (matching `core.mjs::canon`).
pub fn canon_json(value: &Value) -> String {
    let mut out = String::new();
    write_canon(value, &mut out);
    out
}

fn write_canon(value: &Value, out: &mut String) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => {
            if let Ok(s) = serde_json::to_string(n) {
                out.push_str(&s);
            } else {
                out.push('0');
            }
        }
        Value::String(s) => {
            if let Ok(enc) = serde_json::to_string(s) {
                out.push_str(&enc);
            } else {
                out.push_str("\"\"");
            }
        }
        Value::Array(arr) => {
            out.push('[');
            for (i, item) in arr.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_canon(item, out);
            }
            out.push(']');
        }
        Value::Object(map) => {
            out.push('{');
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                if let Ok(enc) = serde_json::to_string(k) {
                    out.push_str(&enc);
                }
                out.push(':');
                if let Some(v) = map.get(*k) {
                    write_canon(v, out);
                }
            }
            out.push('}');
        }
    }
}

/// Lowercase hex SHA-256 digest of bytes.
pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

/// Convert a serde_json::Value into a sorted-key Value (useful for deterministic comparisons).
pub fn sort_value_keys(value: &Value) -> Value {
    match value {
        Value::Array(arr) => Value::Array(arr.iter().map(sort_value_keys).collect()),
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut sorted = Map::new();
            for k in keys {
                if let Some(v) = map.get(k) {
                    sorted.insert(k.clone(), sort_value_keys(v));
                }
            }
            Value::Object(sorted)
        }
        other => other.clone(),
    }
}
