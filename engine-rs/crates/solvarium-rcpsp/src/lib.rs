//! Single-mode RCPSP (makespan) on PSPLIB `.sm` files, kept apart from the day-grid engine.
//!
//! - [`parse_sm`]: a PSPLIB instance.
//! - [`verify`]: an independent certificate (precedence and an event-sweep resource profile), so no search result is
//!   trusted without it.
//! - [`bounds`]: lower bounds; a makespan equal to one of them is proven optimal.
//! - [`Solver`]: serial schedule generation, forward-backward improvement and a genetic search whose budget is the
//!   number of schedules generated, the unit the RCPSP literature reports.

#![allow(
    clippy::needless_range_loop,
    reason = "index loops over activity and resource numbers read as the formulas"
)]

mod bounds;
mod check;
mod jsp;
mod rl;
mod select;
mod sm;
mod solve;

pub use bounds::{Bounds, bounds};
pub use check::{Violation, verify};
pub use jsp::{is_disjunctive, solve_jsp};
pub use rl::{decode_priority_order, solve_lft_greedy, solve_rl};
pub use select::{
    AutoSolution, EngineKind, Features, extract_features, has_resource_demand, select_engine,
    solve_auto, solve_zero_demand,
};
pub use sm::{Instance, SmError, parse_rcp, parse_sm};
pub use solve::{Solution, Solver, SolverOpts};
