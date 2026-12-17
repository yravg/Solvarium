//! Single-use write confirmation token store matching `server/bridge/confirm.mjs`.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::{canon_json, sha256_hex};

pub const TOKEN_TTL_MS: u64 = 5 * 60 * 1000;
pub const CONFIRM_NOTE: &str = "Nothing was changed. Re-call with the same arguments plus confirm_token within 5 minutes to apply.";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfirmationPlan {
    pub confirmation_required: bool,
    pub confirm_token: String,
    pub expires_in: u64,
    pub tool: String,
    pub note: String,
}

#[derive(Debug, Clone)]
struct PendingEntry {
    tool: String,
    args_hash: String,
    expires_at: u64,
}

/// Canonical SHA-256 hash of `args` with `confirm_token` stripped.
pub fn args_hash(args: &Value) -> String {
    let mut src = match args.as_object() {
        Some(m) => m.clone(),
        None => Map::new(),
    };
    src.remove("confirm_token");
    sha256_hex(canon_json(&Value::Object(src)).as_bytes())
}

#[derive(Debug, Clone)]
pub struct ConfirmStore {
    ttl_ms: u64,
    pending: HashMap<String, PendingEntry>,
}

impl Default for ConfirmStore {
    fn default() -> Self {
        Self::new(TOKEN_TTL_MS)
    }
}

impl ConfirmStore {
    pub fn new(ttl_ms: u64) -> Self {
        Self {
            ttl_ms,
            pending: HashMap::new(),
        }
    }

    fn purge(&mut self, now_ms: u64) {
        self.pending.retain(|_, v| v.expires_at > now_ms);
    }

    pub fn issue(
        &mut self,
        tool: &str,
        args: &Value,
        now_ms: u64,
        token: String,
    ) -> ConfirmationPlan {
        self.purge(now_ms);
        self.pending.insert(
            token.clone(),
            PendingEntry {
                tool: tool.to_string(),
                args_hash: args_hash(args),
                expires_at: now_ms.saturating_add(self.ttl_ms),
            },
        );
        ConfirmationPlan {
            confirmation_required: true,
            confirm_token: token,
            expires_in: (self.ttl_ms + 500) / 1000,
            tool: tool.to_string(),
            note: CONFIRM_NOTE.to_string(),
        }
    }

    /// Consume a token. Returns `None` on success, or `Some(refusal_message)` on failure.
    /// A presented token is always spent.
    pub fn consume(
        &mut self,
        token: &str,
        tool: &str,
        args: &Value,
        now_ms: u64,
    ) -> Option<String> {
        let entry = match self.pending.remove(token) {
            Some(e) => e,
            None => {
                return Some(
                    "invalid, expired, or already-used confirm_token; call the tool without confirm_token to request a fresh plan"
                        .to_string(),
                );
            }
        };
        if now_ms > entry.expires_at {
            return Some(
                "confirm_token expired (>5 min); request a fresh confirmation plan".to_string(),
            );
        }
        if entry.tool != tool || entry.args_hash != args_hash(args) {
            return Some("confirm_token does not match this tool or arguments".to_string());
        }
        None
    }

    pub fn pending_count(&self) -> usize {
        self.pending.len()
    }
}
