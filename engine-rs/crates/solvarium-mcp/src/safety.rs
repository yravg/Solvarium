//! Safety-mode policy enforced at the Rust MCP server boundary.

use std::fmt;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

/// Three-tier execution safety mode for the desktop MCP server.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum SafetyMode {
    /// Inspect schedule data only; blocks all propose and apply calls.
    #[default]
    #[serde(rename = "read-only")]
    ReadOnly,
    /// Allows read calls and dry-run `propose_schedule_edit`; blocks all disk mutations.
    #[serde(rename = "propose-only")]
    ProposeOnly,
    /// Allows validated mutations with automatic pre-edit backup snapshots.
    #[serde(rename = "apply")]
    Apply,
}

impl SafetyMode {
    /// Wire string representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ReadOnly => "read-only",
            Self::ProposeOnly => "propose-only",
            Self::Apply => "apply",
        }
    }

    /// Parse from CLI flag, env var, or JSON string.
    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "read-only" | "readonly" | "read_only" | "ro" => Ok(Self::ReadOnly),
            "propose-only" | "proposeonly" | "propose_only" | "propose" => Ok(Self::ProposeOnly),
            "apply" | "edit" | "write" => Ok(Self::Apply),
            other => Err(format!(
                "invalid safety mode '{other}' (expected read-only, propose-only, or apply)"
            )),
        }
    }
}

impl fmt::Display for SafetyMode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Capability tier required by an MCP tool invocation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ToolTier {
    Read,
    Propose,
    Apply,
}

/// Outcome of checking a tool invocation against the active safety mode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PolicyCheck {
    Allowed,
    Blocked { message: String },
}

/// Check whether `tool_name` requiring `tier` is permitted under `mode`.
#[must_use]
pub fn check_tool_policy(mode: SafetyMode, tool_name: &str, tier: ToolTier) -> PolicyCheck {
    match (mode, tier) {
        (_, ToolTier::Read) => PolicyCheck::Allowed,
        (SafetyMode::ReadOnly, ToolTier::Propose) => PolicyCheck::Blocked {
            message: format!(
                "Safety mode 'read-only' blocks '{tool_name}'. Switch Desktop MCP Safety Mode to 'propose-only' or 'apply' in Solvarium Settings > Developers / CLI & MCP (F215)."
            ),
        },
        (SafetyMode::ReadOnly, ToolTier::Apply) => PolicyCheck::Blocked {
            message: format!(
                "Safety mode 'read-only' blocks mutating tool '{tool_name}'. Switch Desktop MCP Safety Mode to 'apply' in Solvarium Settings > Developers / CLI & MCP (F215)."
            ),
        },
        (SafetyMode::ProposeOnly, ToolTier::Propose) => PolicyCheck::Allowed,
        (SafetyMode::ProposeOnly, ToolTier::Apply) => PolicyCheck::Blocked {
            message: format!(
                "Safety mode 'propose-only' blocks mutating tool '{tool_name}'. Use 'propose_schedule_edit' to preview diffs, or switch Desktop MCP Safety Mode to 'apply' in Solvarium Settings (F215)."
            ),
        },
        (SafetyMode::Apply, ToolTier::Propose | ToolTier::Apply) => PolicyCheck::Allowed,
    }
}

/// Optional JSON file written by Solvarium Desktop (`mcp-safety.json`) to allow live mode toggles.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SafetyConfigFile {
    #[serde(default, alias = "safety_mode", alias = "safetyMode")]
    mode: Option<String>,
}

/// Read an updated safety mode from a config JSON file when present and valid.
#[must_use]
pub fn load_mode_override(config_path: &Path) -> Option<SafetyMode> {
    let raw = fs::read_to_string(config_path).ok()?;
    let parsed: SafetyConfigFile = serde_json::from_str(&raw).ok()?;
    parsed
        .mode
        .as_deref()
        .and_then(|m| SafetyMode::parse(m).ok())
}
