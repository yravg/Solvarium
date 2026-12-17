//! 5-tier effective-dated `RSRCRATE` resolution & multi-component cost/EVM rollup (`SLV-32`).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use solvarium_core::{SlvProject, SlvRateTier};

/// Resolve the active rate at `at_min` for tier `0..5` (Price/Unit 1..5 / Rate Tables A..E).
pub fn resolve_effective_rate(
    tiers: &[SlvRateTier],
    at_min: i64,
    tier_idx: u8,
    overtime_factor: f64,
) -> f64 {
    let idx = usize::from(tier_idx.min(4));
    let mut best: Option<&SlvRateTier> = None;
    for t in tiers {
        if t.effective_from_min <= at_min {
            match best {
                None => best = Some(t),
                Some(b) if t.effective_from_min >= b.effective_from_min => best = Some(t),
                _ => {}
            }
        }
    }
    let chosen = best.or_else(|| tiers.first());
    let mult = if overtime_factor > 0.0 {
        overtime_factor
    } else {
        1.0
    };
    match chosen {
        Some(t) => t.prices[idx] * mult,
        None => 0.0,
    }
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvCostRollup {
    pub bac: f64,
    pub bcws: f64,
    pub bcwp: f64,
    pub acwp: f64,
    pub remaining_cost: f64,
    pub expense_budget: f64,
    pub expense_actual: f64,
    pub cpi: f64,
    pub spi: f64,
}

/// Compute project-wide 5-tier effective-dated resource + Spider cost-component + expense EVM rollup.
pub fn compute_slv_cost_rollup(project: &SlvProject, as_of_min: i64) -> SlvCostRollup {
    let res_by_id: HashMap<&str, _> = project
        .resources
        .iter()
        .map(|r| (r.id.as_str(), r))
        .collect();
    let role_by_id: HashMap<&str, _> = project.roles.iter().map(|r| (r.id.as_str(), r)).collect();
    let act_by_id: HashMap<&str, _> = project
        .activities
        .iter()
        .map(|a| (a.id.as_str(), a))
        .collect();

    let mut bac = 0.0;
    let mut bcws = 0.0;
    let mut bcwp = 0.0;
    let mut acwp = 0.0;
    let mut remaining_cost = 0.0;

    for asgn in &project.assignments {
        let rate = if asgn.rate_source == "role"
            && let Some(rid) = asgn.role_id.as_deref()
            && let Some(role) = role_by_id.get(rid)
        {
            resolve_effective_rate(
                &role.rate_tiers,
                as_of_min,
                asgn.rate_tier,
                asgn.overtime_factor,
            )
        } else if let Some(res) = res_by_id.get(asgn.resource_id.as_str()) {
            let tier_rate = resolve_effective_rate(
                &res.rate_tiers,
                as_of_min,
                asgn.rate_tier,
                asgn.overtime_factor,
            );
            let comp_rate: f64 = res.cost_components.iter().map(|c| c.unit_cost).sum();
            if tier_rate > 0.0 {
                tier_rate
            } else {
                comp_rate
            }
        } else {
            0.0
        };

        let target_c = if asgn.target_cost > 0.0 {
            asgn.target_cost
        } else {
            asgn.target_units * rate
        };
        let actual_c = if asgn.actual_cost > 0.0 {
            asgn.actual_cost
        } else {
            asgn.actual_units * rate
        };
        let rem_c = if asgn.remaining_cost > 0.0 {
            asgn.remaining_cost
        } else {
            asgn.remaining_units * rate
        };

        let pct = act_by_id
            .get(asgn.activity_id.as_str())
            .map_or(0.0, |a| (a.phys_pct / 100.0).clamp(0.0, 1.0));
        let planned_pct =
            act_by_id
                .get(asgn.activity_id.as_str())
                .map_or(0.0, |a| match (a.es_min, a.ef_min) {
                    (Some(es), Some(ef)) if ef > es => {
                        ((as_of_min - es) as f64 / (ef - es) as f64).clamp(0.0, 1.0)
                    }
                    (Some(es), _) if as_of_min >= es => 1.0,
                    _ => pct,
                });

        bac += target_c;
        bcws += target_c * planned_pct;
        bcwp += target_c * pct;
        acwp += actual_c;
        remaining_cost += rem_c;
    }

    let mut expense_budget = 0.0;
    let mut expense_actual = 0.0;
    for exp in &project.expenses {
        expense_budget += exp.budgeted_cost;
        expense_actual += exp.actual_cost;
        bac += exp.budgeted_cost;
        acwp += exp.actual_cost;
        remaining_cost += exp.remaining_cost;
        let pct = act_by_id
            .get(exp.activity_id.as_str())
            .map_or(0.0, |a| (a.phys_pct / 100.0).clamp(0.0, 1.0));
        bcwp += exp.budgeted_cost * pct;
        bcws += exp.budgeted_cost * pct;
    }

    let cpi = if acwp > 0.0 { bcwp / acwp } else { 1.0 };
    let spi = if bcws > 0.0 { bcwp / bcws } else { 1.0 };

    SlvCostRollup {
        bac,
        bcws,
        bcwp,
        acwp,
        remaining_cost,
        expense_budget,
        expense_actual,
        cpi,
        spi,
    }
}
