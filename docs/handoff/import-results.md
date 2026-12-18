# Clear Import Results & Errors for Planners (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/import-results.md` first. Clear import results, structured Rust XER/MSP/P6 XML/Spider `.sprj` diagnostics, and actionable error guidance are shipped and live-verified. Next step (optional): extend the same structured diagnostics + error guidance to Excel/CSV column-mapping edge cases if planners report confusing spreadsheet errors. Checks: `cd engine-rs && cargo test --release -p solvarium-xer -p solvarium-sprj -p solvarium-io && cargo clippy --release -p solvarium-xer -p solvarium-sprj -p solvarium-io --all-targets -- -D warnings`, `cd app && node scripts/test-import-results.mjs && node scripts/test-import-dispatch.mjs && node scripts/test-sprj.mjs && npm run test:design-tokens && npm run test:rules && npm run typecheck && npm run build`, and `node scripts/test-import-results-ui.mjs`.

## Status

| Item | State | Evidence |
|---|---|---|
| Rust `solvarium-xer` structured diagnostics (`XER_MISSING_END_MARKER`, `XER_TRUNCATED_ROW`, `XER_MISSING_CALENDAR_TABLE`, `XER_MISSING_CALENDAR_REF`, `XER_UNKNOWN_TABLE_PRESERVED`, `XER_UNKNOWN_COLUMN_PRESERVED`) + `suggestion` field | done | `engine-rs/crates/solvarium-xer/src/lib.rs`; `cargo test --release -p solvarium-xer` + `clippy -D warnings` |
| Rust `solvarium-xer::interchange` P6 XML structured diagnostics (`P6XML_MULTI_PROJECT`, `P6XML_MISSING_CALENDARS`, `P6XML_MISSING_CALENDAR_REF`, `P6XML_UNSUPPORTED_ACTIVITY_TYPE`, `P6XML_UNSUPPORTED_CONSTRAINT`, `P6XML_UNSUPPORTED_RELATIONSHIP_TYPE`, `P6XML_ORPHAN_RELATIONSHIP`, `P6XML_DUPLICATE_ACTIVITY`, `P6XML_NO_ACTIVITIES`, `P6XML_PRESERVED_ELEMENT`, `P6XML_UNKNOWN_TOP_ELEMENT`) + `suggestion` field | done | `engine-rs/crates/solvarium-xer/src/interchange.rs`, `app/src/io/p6xml.js`, `app/src/io/readSchedule.js`; `cargo test --release -p solvarium-xer` (10/10) + `test-import-results.mjs` |
| Rust `solvarium-sprj` structured diagnostics (`SPRJ_NO_PROJECT_TAGS`, `SPRJ_UNKNOWN_TABLE_PRESERVED`, `SPRJ_COUNT_MISMATCH`, `SPRJ_LAST_RECORD_TRUNCATED`, `SPRJ_DUPLICATE_CODE`, `SPRJ_MISSING_ACTIVITIES`, `SPRJ_MISSING_CALENDARS`, `SPRJ_UNSUPPORTED_FEATURE`, `SPRJ_ENCODING_REPLACEMENT`) + `suggestion` field | done | `engine-rs/crates/solvarium-sprj/src/document.rs`, `app/src/io/readSchedule.js`; `cargo test --release -p solvarium-sprj` (10/10) + `test-sprj.mjs` + `test-import-results.mjs` |
| Rust `solvarium-io` & JS `mspxml.js` unsupported MS Project feature warnings (`Manual`, `Recurring`, `SplitParts`, percent lag, summary links, baselines 1-10, unknown constraints) | done | `engine-rs/crates/solvarium-io/src/mspxml.rs`, `app/src/io/mspxml.js`; `cargo test --release -p solvarium-io` + `test-msp-fields.mjs` |
| XER, P6 XML, MSP XML & Spider `.sprj` non-UTF-8 encoding detection + Rust validator wiring (`validateXer`, `validateXml`, `validateSprj`) | done | `app/src/io/xer.js`, `app/src/io/p6xml.js`, `app/src/io/readSchedule.js` |
| Pure plain-language import summary, skipped/changed list, warning->suggested-fix mapping, import log text, and actionable error guidance across XER, MSP XML, P6 XML, and Spider `.sprj` | done | `app/src/io/importSummary.js`, `app/scripts/test-import-results.mjs` (10/10 passed) |
| Upgraded `ImportPanel.jsx` (Projects/WBS/Activities/Relationships/Resources/Calendars counts, "What changed or was skipped", warnings with suggested fixes, "View import log" + Copy/Download, "Open in Gantt", and persistent error card for bad files) | done | `app/src/views/ImportPanel.jsx`, `app/src/state/io.js`, `app/src/App.jsx`, `app/src/styles.css` (reused unchanged for P6 XML & Spider `.sprj`) |
| Live Playwright E2E proof across XER, MSP XML, P6 XML, and Spider `.sprj` clean + broken variants (truncated, wrong encoding, missing calendars, unknown/unsupported features, empty, wrong type, 51 MB) at 1440×900 & 390×844 | done | `app/scripts/test-import-results-ui.mjs` |

## What was not changed / boundaries

- Did not touch i18n locale bundles (`app/src/i18n/*`), secondary screen guides (`docs/user-guide/screens/*`), or onboarding/tour files owned by parallel workers.
- Kept Home tab import UX (`state.homeImport` and `WF-T07`) unchanged so `test-home-import.mjs` remains 100% green.
- Kept `readSchedule.js` / `state/io.js` free of message-text branching (`test-import-dispatch.mjs` 22/22 passed); error guidance classification lives purely in `app/src/io/importSummary.js`.
