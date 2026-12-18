# Clear Import Results & Errors for Planners (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/import-results.md` first. Clear import results, structured Rust XER/MSP warnings, and actionable error guidance are shipped and live-verified. Next step (optional): wire structured warnings into `solvarium-sprj` binary decoder for additional Spider-only constructs (resource skills/crews, multi-calendars) if planners report missing Spider import notes. Checks: `cd engine-rs && cargo test --release -p solvarium-xer -p solvarium-io && cargo clippy --release -p solvarium-xer -p solvarium-io --all-targets -- -D warnings`, `cd app && node scripts/test-import-results.mjs && npm run test:design-tokens && npm run test:rules && npm run build`, and `node scripts/test-import-results-ui.mjs`.

## Status

| Item | State | Evidence |
|---|---|---|
| Rust `solvarium-xer` structured diagnostics (`XER_MISSING_END_MARKER`, `XER_TRUNCATED_ROW`, `XER_MISSING_CALENDAR_TABLE`, `XER_MISSING_CALENDAR_REF`, `XER_UNKNOWN_TABLE_PRESERVED`, `XER_UNKNOWN_COLUMN_PRESERVED`) + `suggestion` field | done | `engine-rs/crates/solvarium-xer/src/lib.rs`, `interchange.rs`; `cargo test --release -p solvarium-xer` + `clippy -D warnings` |
| Rust `solvarium-io` & JS `mspxml.js` unsupported MS Project feature warnings (`Manual`, `Recurring`, `SplitParts`, percent lag, summary links, baselines 1-10, unknown constraints) | done | `engine-rs/crates/solvarium-io/src/mspxml.rs`, `app/src/io/mspxml.js`; `cargo test --release -p solvarium-io` + `test-msp-fields.mjs` |
| XER & XML non-UTF-8 encoding detection (`decodeXERBytesWithInfo`) + Rust `validateXer` wiring | done | `app/src/io/xer.js`, `app/src/io/readSchedule.js` |
| Pure plain-language import summary, skipped/changed list, warning->suggested-fix mapping, import log text, and actionable error guidance | done | `app/src/io/importSummary.js`, `app/scripts/test-import-results.mjs` (7/7 passed) |
| Upgraded `ImportPanel.jsx` (Projects/WBS/Activities/Relationships/Resources/Calendars counts, "What changed or was skipped", warnings with suggested fixes, "View import log" + Copy/Download, "Open in Gantt", and persistent error card for bad files) | done | `app/src/views/ImportPanel.jsx`, `app/src/state/io.js`, `app/src/App.jsx`, `app/src/styles.css` (token-only, responsive 1440×900 & 390×844) |
| Live Playwright E2E proof across clean-room demo XER + all 8 broken variants (truncated XER, wrong encoding, missing calendars, unknown fields, unsupported MSP features, empty file, wrong file type, 51 MB file) at 1440×900 & 390×844 | done | `app/scripts/test-import-results-ui.mjs` |

## What was not changed / boundaries

- Did not touch i18n locale bundles (`app/src/i18n/*`), secondary screen guides (`docs/user-guide/screens/*`), or onboarding/tour files owned by parallel workers.
- Kept Home tab import UX (`state.homeImport` and `WF-T07`) unchanged so `test-home-import.mjs` remains 100% green.
- Kept `readSchedule.js` / `state/io.js` free of message-text branching (`test-import-dispatch.mjs` 22/22 passed); error guidance classification lives purely in `app/src/io/importSummary.js`.
