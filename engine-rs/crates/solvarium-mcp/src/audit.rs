//! Structured audit log for MCP tool calls (in-memory ring buffer + optional JSONL persistence).

use std::collections::VecDeque;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::safety::SafetyMode;

/// Decision recorded for a tool invocation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AuditDecision {
    Allowed,
    Blocked,
    Error,
}

/// Single recorded MCP tool invocation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditEntry {
    pub id: String,
    pub timestamp_ms: u64,
    pub tool: String,
    pub safety_mode: SafetyMode,
    pub decision: AuditDecision,
    pub duration_ms: u64,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backup_path: Option<String>,
}

/// Bounded audit log with optional JSONL sink on disk.
#[derive(Debug, Clone)]
pub struct AuditLog {
    entries: VecDeque<AuditEntry>,
    max_entries: usize,
    seq: u64,
    file_path: Option<PathBuf>,
}

impl AuditLog {
    /// Create a new audit log with `max_entries` retained in memory.
    #[must_use]
    pub fn new(max_entries: usize, file_path: Option<PathBuf>) -> Self {
        Self {
            entries: VecDeque::with_capacity(max_entries.min(256)),
            max_entries: max_entries.max(1),
            seq: 0,
            file_path,
        }
    }

    /// Record a tool call and optionally append a JSONL line to disk.
    pub fn record(
        &mut self,
        tool: &str,
        safety_mode: SafetyMode,
        decision: AuditDecision,
        duration_ms: u64,
        summary: impl Into<String>,
        backup_path: Option<String>,
    ) -> AuditEntry {
        self.seq = self.seq.saturating_add(1);
        let timestamp_ms = now_ms();
        let entry = AuditEntry {
            id: format!("mcp-{timestamp_ms}-{}", self.seq),
            timestamp_ms,
            tool: tool.to_owned(),
            safety_mode,
            decision,
            duration_ms,
            summary: summary.into(),
            backup_path,
        };
        if self.entries.len() >= self.max_entries {
            self.entries.pop_front();
        }
        self.entries.push_back(entry.clone());
        if let Some(ref path) = self.file_path {
            let _ = append_jsonl(path, &entry);
        }
        entry
    }

    /// Recent entries in reverse chronological order (newest first).
    #[must_use]
    pub fn recent(&self, limit: usize) -> Vec<AuditEntry> {
        self.entries.iter().rev().take(limit).cloned().collect()
    }

    /// Total recorded entries in the in-memory ring.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Whether the audit log is currently empty.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

/// Current epoch timestamp in milliseconds.
#[must_use]
pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

fn append_jsonl(path: &PathBuf, entry: &AuditEntry) -> Result<(), String> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|e| format!("create audit dir: {e}"))?;
    }
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| format!("open audit log: {e}"))?;
    let line = serde_json::to_string(entry).map_err(|e| format!("serialize audit entry: {e}"))?;
    writeln!(file, "{line}").map_err(|e| format!("write audit entry: {e}"))?;
    Ok(())
}
