//! Excel Gantt Studio cores (PRD `docs/plans/excel-gantt-studio.prd.md`), each a port of its JavaScript module, which stays the
//! reference and the fallback (`app/src/engine/engineApi.js`). Golden-tested against the JS output (`engine-rs/golden/xlg-*.json`).

pub mod tracks;
