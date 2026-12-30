//! Unified agent/tool/caller safety tier table and gate (port of `app/src/agent/tiers.ts`).
//!
//! Tiers: `T0` (read), `T1` (propose), `T2` (commit), `T3` (export or send).

use serde::{Deserialize, Serialize};

/// Safety approval tier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum ToolTier {
    T0,
    T1,
    T2,
    T3,
}

impl ToolTier {
    /// Canonical string label (`"T0"`..`"T3"`).
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::T0 => "T0",
            Self::T1 => "T1",
            Self::T2 => "T2",
            Self::T3 => "T3",
        }
    }

    /// Human-readable tier description matching `TIER_LABEL`.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::T0 => "read",
            Self::T1 => "propose",
            Self::T2 => "commit",
            Self::T3 => "export or send",
        }
    }

    /// Numeric rank (`0..=3`).
    #[must_use]
    pub const fn rank(self) -> u8 {
        match self {
            Self::T0 => 0,
            Self::T1 => 1,
            Self::T2 => 2,
            Self::T3 => 3,
        }
    }

    /// Parse `"T0"`..`"T3"`.
    #[must_use]
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "T0" => Some(Self::T0),
            "T1" => Some(Self::T1),
            "T2" => Some(Self::T2),
            "T3" => Some(Self::T3),
            _ => None,
        }
    }
}

/// Ordered list of all tiers.
pub const TIERS: [ToolTier; 4] = [ToolTier::T0, ToolTier::T1, ToolTier::T2, ToolTier::T3];

/// Result of [`tool_gate`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolGateResult {
    pub tool: String,
    pub tier: ToolTier,
    pub max: ToolTier,
    pub ok: bool,
}

fn lookup_exact(tool: &str) -> Option<ToolTier> {
    match tool {
        "read" | "cpm" | "query" | "health_check" | "kb_answer" | "q" | "help" | "reject"
        | "dash:explain" => Some(ToolTier::T0),
        "run_skill" | "propose" | "report_draft" | "q:fix_housekeeping" | "q:compress_to"
        | "q:crash_advice" | "q:modes_sample" | "edit" | "struct" | "analysis" | "scenarios"
        | "propose_edits" | "dash" => Some(ToolTier::T1),
        "commit" | "apply_changes" | "q:level" | "q:optimize" | "q:optimize_n" | "accept" => {
            Some(ToolTier::T2)
        }
        "export_xer" | "export_report" | "send_email" | "share_link" | "delete_version"
        | "q:pdf_sample" => Some(ToolTier::T3),
        _ => None,
    }
}

/// Approval tier of a tool name. Unknown tools default to `T3` (most dangerous).
#[must_use]
pub fn tier_of(tool: &str) -> ToolTier {
    if let Some(t) = lookup_exact(tool) {
        return t;
    }
    if let Some(prefix) = tool.split(':').next()
        && let Some(t) = lookup_exact(prefix)
    {
        return t;
    }
    ToolTier::T3
}

/// Numeric rank `0..=3` for a [`ToolTier`].
#[must_use]
pub const fn tier_rank(tier: ToolTier) -> u8 {
    tier.rank()
}

/// Maximum tier allowed for a caller (`planner`, `model`, `ext-hook`, `mod`, `agent:<name>`, etc.).
#[must_use]
pub fn caller_max(by: &str) -> ToolTier {
    match by {
        "planner" => ToolTier::T3,
        "model" | "ext-hook" | "mod" => ToolTier::T1,
        other if other.starts_with("agent:") => ToolTier::T1,
        _ => ToolTier::T0,
    }
}

/// Evaluate whether `by` is permitted to invoke `tool`.
#[must_use]
pub fn tool_gate(tool: &str, by: &str) -> ToolGateResult {
    let tier = tier_of(tool);
    let max = caller_max(by);
    ToolGateResult {
        tool: tool.to_string(),
        tier,
        max,
        ok: tier_rank(tier) <= tier_rank(max),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gates_tools_by_caller_tier() {
        assert_eq!(tier_of("q:critical_path"), ToolTier::T0);
        assert_eq!(tier_of("q:optimize"), ToolTier::T2);
        assert_eq!(tier_of("unknown_tool"), ToolTier::T3);
        assert!(tool_gate("propose", "agent:skedy").ok);
        assert!(!tool_gate("commit", "agent:skedy").ok);
        assert!(tool_gate("export_xer", "planner").ok);
        assert!(!tool_gate("edit", "viewer").ok);
    }
}
