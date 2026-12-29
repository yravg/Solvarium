//! Spider Project activity fields (the Gantt "Select fields" catalogue), ported from the JavaScript field families.
//!
//! The JavaScript modules stay the reference: `app/src/analysis/parity/spiderFloats.js` (float set),
//! `app/src/workspace/logic/spiderFields/` (cost, attributes, assignments, risk) and the finance helpers they call.
//! Every module here is golden-tested against the JS output (`app/scripts/gen-engine-golden.mjs`, `golden/fields-*.json`)
//! and must equal it exactly. One module per family (RS-FLD.4).

pub mod assign;
pub mod attrs;
pub mod calendar;
pub mod cashflow;
pub mod cost;
pub mod eva;
pub mod finance;
pub mod floats;
pub mod formula;
pub mod input;
pub mod js;
pub mod risk;
