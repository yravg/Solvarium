//! Pure Rust port of `app/src/agent/simplePlaybooks.ts`.
//!
//! Exports the canonical Simple, Cadence, and SDPM Value playbook catalogues plus
//! deterministic offline question routing (`route_offline_playbook`).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlaybookSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub desc: &'static str,
    pub mutates: bool,
}

pub const SIMPLE_PLAYBOOKS: &[PlaybookSpec] = &[
    PlaybookSpec {
        id: "pb-logic",
        label: "Check & Fix Logic",
        desc: "Scan dangling activities & lags, propose safe links",
        mutates: true,
    },
    PlaybookSpec {
        id: "pb-level",
        label: "Level Overloads",
        desc: "Run WASM leveling & open Now vs Levelled diff",
        mutates: true,
    },
    PlaybookSpec {
        id: "pb-prog",
        label: "Update Progress to DD",
        desc: "Roll % Complete to Data Date for in-window work",
        mutates: true,
    },
    PlaybookSpec {
        id: "pb-tia",
        label: "What-If Delay / TIA",
        desc: "Test +10d slip on top critical driver",
        mutates: true,
    },
    PlaybookSpec {
        id: "pb-brief",
        label: "Weekly Status Brief",
        desc: "Generate executive summary from live schedule",
        mutates: false,
    },
    PlaybookSpec {
        id: "pb-bl",
        label: "Baseline Variance",
        desc: "Compare forecast vs baseline finish & drivers",
        mutates: false,
    },
];

pub const CADENCE_PLAYBOOKS: &[PlaybookSpec] = &[
    PlaybookSpec {
        id: "cadence-daily",
        label: "Daily Field Planner",
        desc: "48h/14d work-front lookahead, vessel spread check & field shorthand triage",
        mutates: false,
    },
    PlaybookSpec {
        id: "cadence-weekly",
        label: "Weekly Lead Planner",
        desc: "Cut-off progress roll-up, float erosion, WASM leveling & Pareto what-ifs",
        mutates: false,
    },
    PlaybookSpec {
        id: "cadence-monthly",
        label: "Monthly Project Controls",
        desc: "EVA/Cashflow, MIP 3.4/3.7 Forensics, 1,000-iter Monte Carlo & F37/Starter report pack",
        mutates: false,
    },
];

pub const SDPM_VALUE_PLAYBOOKS: &[PlaybookSpec] = &[
    PlaybookSpec {
        id: "vbp-tender",
        label: "Tender VBP Bid",
        desc: "3-scenario reserve & Client/Contractor E[V]",
        mutates: false,
    },
    PlaybookSpec {
        id: "vbp-targets",
        label: "Lock SDPM Targets",
        desc: "Propose P75 target finish & Vd lock",
        mutates: true,
    },
    PlaybookSpec {
        id: "vbp-fever",
        label: "Fever & Value Audit",
        desc: "Check buffer burn & NPV probability curve",
        mutates: false,
    },
    PlaybookSpec {
        id: "vbp-pdrag",
        label: "Rank Top pDRAG x Vd",
        desc: "Rank activities by expected value impact",
        mutates: false,
    },
    PlaybookSpec {
        id: "vbp-whatif",
        label: "Maximize Value What-If",
        desc: "Compare Crash vs rcpsp-rl recovery branches",
        mutates: true,
    },
    PlaybookSpec {
        id: "vbp-handover",
        label: "Cited Handover Dossier",
        desc: "Generate cited lifecycle close-out report",
        mutates: false,
    },
];

/// Route an offline user question to its exact playbook ID (`answerOfflineQuestion` order).
#[must_use]
pub fn route_offline_playbook(q: &str, has_engine: bool) -> &'static str {
    let lc = q.to_ascii_lowercase();
    if has_engine
        && (lc.contains("daily")
            || lc.contains("day-to-day")
            || lc.contains("day to day")
            || lc.contains("48h")
            || lc.contains("workfront")
            || lc.contains("work-front")
            || lc.contains("work front")
            || lc.contains("shorthand"))
    {
        return "cadence-daily";
    }
    if has_engine
        && lc.contains("weekly ")
        && (lc.contains("cadence")
            || lc.contains("planner")
            || lc.contains("scheduler")
            || lc.contains("cut-off")
            || lc.contains("cutoff")
            || lc.contains("cut off"))
    {
        return "cadence-weekly";
    }
    if has_engine
        && (lc.contains("monthly")
            || lc.contains("earned value")
            || lc.contains("cut-off package")
            || lc.contains("cutoff package")
            || lc
                .split(|c: char| !c.is_ascii_alphanumeric())
                .any(|w| w == "eva"))
    {
        return "cadence-monthly";
    }
    if lc.contains("handover")
        || lc.contains("closeout")
        || lc.contains("entitlement")
        || lc.contains("dossier")
    {
        return "vbp-handover";
    }
    if lc.contains("pdrag")
        || lc.contains("drag")
        || lc.contains("value-critical")
        || lc.contains("value critical")
    {
        return "vbp-pdrag";
    }
    if lc.contains("lock target") || lc.contains("sdpm target") || lc.contains("fix target") {
        return "vbp-targets";
    }
    if lc.contains("tender") || lc.contains("bid reserve") {
        return "vbp-tender";
    }
    if lc.contains("npv")
        || lc.contains("value")
        || lc.contains("sdpm")
        || lc.contains("fever")
        || lc.contains("buffer")
        || lc.contains("cod")
        || lc.contains("rfsu")
    {
        return "vbp-whatif";
    }
    if lc.contains("level")
        || lc.contains("overload")
        || lc.contains("resource")
        || lc.contains("crew")
        || lc.contains("crane")
    {
        return "pb-level";
    }
    if lc.contains("logic")
        || lc.contains("dcma")
        || lc.contains("dangling")
        || lc.contains("check")
        || lc.contains("audit")
        || lc.contains("fix")
    {
        return "pb-logic";
    }
    if lc.contains("progress")
        || lc.contains("status")
        || lc.contains("data date")
        || lc.contains("update")
    {
        return "pb-prog";
    }
    if lc.contains("delay")
        || lc.contains("what-if")
        || lc.contains("what if")
        || lc.contains("tia")
        || lc.contains("slip")
        || lc.contains("impact")
    {
        return "pb-tia";
    }
    if lc.contains("baseline") || lc.contains("variance") || lc.contains("behind") {
        return "pb-bl";
    }
    "pb-brief"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_offline_playbooks_in_exact_precedence() {
        assert_eq!(
            route_offline_playbook("Run daily 48h work-front", true),
            "cadence-daily"
        );
        assert_eq!(route_offline_playbook("Rank top pDRAG", true), "vbp-pdrag");
        assert_eq!(
            route_offline_playbook("Level resource overloads", false),
            "pb-level"
        );
        assert_eq!(
            route_offline_playbook("Check DCMA logic", false),
            "pb-logic"
        );
        assert_eq!(
            route_offline_playbook("Give me a summary", false),
            "pb-brief"
        );
    }
}
