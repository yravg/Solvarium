# Parity Swarm #28 — Rust `.slv` Universal Engine & IO Lossless Round-Trip Hardening QA Report

- **Date:** 2026-12-29
- **Branch:** `yravg/parity-rust-slv-io-hardening`
- **Scope:** `solvarium-core`, `solvarium-io`, `solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, `app/scripts/test-parity-slv-rust-io.mjs`

## 1. Audited `.slv` Domains (All 7 Domains — Zero Silent Drops)

| Domain | `.slv` Module(s) | Audited Fields & Round-Trip Status |
|---|---|---|
| 1. Scheduling / CPM | `ir/project.json` | Activities (`kind`, `status`, `duration_type`, `pct_type`, `direction`, `wbs_id`, `extra_wbs_ids`, `splits`, `steps`, `notebooks`, `formulas`, `constraints`, `volume`, `chainage`, `es`/`ef`/`ls`/`lf`/`tf`/`ff`), relationships (`FS`/`SS`/`FF`/`SF`, `lag_kind`, `use_in_sched`), `sched_options` — **PASS (0 drops)** |
| 2. Resources / Calendars / Assignments | `ir/project.json` | `calendars` (shifts + exceptions), `resources` (`rate_tiers`, `cost_components`, `skill_tags`, `codes`, `udfs`), `roles`, `assignments` (`role_id`, `curve_id`, `manual_period_units`), `curves` (21-pt), `financial_periods` — **PASS (0 drops)** |
| 3. Baselines / EVM / Progress | `ir/baselines.json` | `project_slot`, `primary_slot`, `secondary_slot`, `tertiary_slot`, `snapshots`, `evm_configs` — **PASS (0 drops)** |
| 4. Risk / Monte Carlo | `ir/risk.json` | `distributions`, `risk_register`, `correlation_groups`, `weather_windows`, `mc_settings`, `cached_outputs` — **PASS (0 drops)** |
| 5. Optimization / Cost / Funding | `ir/optimization.json`, `ir/project.json` | `airl_config`, `rcpsp_config`, `nsga2_config`, `crashing_curves`, `priority_rules`, `leveling_config`, `pareto_scenarios`, `cost_accounts`, `expenses` — **PASS (0 drops)** |
| 6. Forensics / Claims | `ir/forensics.json` | `delay_events`, `fragnets`, `tia_windows`, `analyses`, `eot_claims`, `contract_terms`, `ld_milestones`, `notices`, `claim_packs` — **PASS (0 drops)** |
| 7. Views / Codes / UDFs / Dictionaries / Extensions | `ir/views.json`, `ir/dictionaries.json`, `ir/extensions.json`, `ir/quality_and_field.json`, `ir/generative.json`, `envelope/*` | Saved layouts, `gantt_overlays`, `workspace_state`, `code_types`, `udf_defs`, `SharedDictionaries` + `usage_index`, `extensions.namespaces` (`F<n>`), `SourceEnvelope` (including new `ifc_text` / `envelope/source_ifc.ifc`) — **PASS (0 drops)** |

## 2. Bugs Fixed & Hardening Changes

1. **`solvarium-core/src/slv_codec.rs` & `source_envelope.rs`:**
   - Replaced unchecked integer arithmetic in ZIP reader (`read_u16`, `read_u32`, `read_zip_entries`) with `checked_add` to eliminate overflow panics on crafted/truncated ZIP headers.
   - Added 256 MiB decompression cap + exact `uncomp_size` verification against central directory headers to block ZIP bombs.
   - Hardened `decode_slv` / `verify_checksums`: rejects unsupported `schema_version` (`0` or `> SLV_SCHEMA_VERSION`), requires every `ir/*` entry to appear in `checksums.sha256`, and verifies `manifest.sha256_ir` against the recomputed digest.
   - Added optional `ifc_text: Option<String>` (`envelope/source_ifc.ifc`) to `SourceEnvelope` for lossless IFC 4.3 envelope preservation.
2. **`solvarium-core/src/slv_ir.rs`:**
   - Avoided re-sniffing truncated 4096-byte UTF-8 prefixes in `detect_format_and_encoding` by decoding the prefix with the full-buffer sniffed encoding.
   - Derived `Hash` on `SlvLinkType`.
3. **`solvarium-io/src/import_check.rs`:**
   - Fixed `is_slv_bytes` so extensionless `.slv` PKZIP archives (`PK\x03\x04` + `manifest.json` + `ir/project`) are detected as `"SLV"` instead of misclassified as `"XLSX"`.
   - Added exact `SPRJ_MAGIC` (`\x16\x9a\x53\x2e`) check to `is_sprj_bytes`.
4. **`solvarium-io/src/mpp.rs`:**
   - Used checked arithmetic (`checked_mul` / `checked_add`) in `WorkProfile::ranges` and `variable_profiles` so corrupt MPP14 binary streams never overflow/panic.
5. **`solvarium-io/src/mspxml.rs`:**
   - Fixed `parse_hm_mins` to use `str::get(0..2)` / `str::get(3..5)` instead of raw byte slicing, eliminating UTF-8 char-boundary panics on non-ASCII `<FromTime>`/`<ToTime>` values.
6. **`solvarium-sprj/src/document.rs`:**
   - Guarded `parse_dictionaries` against `b.len() < 10` (prevented OOB indexing on short/truncated `.sprj` inputs) and added `checked_add` for string length offsets.
7. **`solvarium-xer/src/slv_bridge.rs`:**
   - Fixed `slv_from_json_value` silent calendar drop when `calendars` is a JSON array (as emitted by `project_to_day_grid_json`) and fixed UTF-8 char-boundary panic on non-ASCII `startDate`.
   - Fixed `parse_hhmm` `u16` multiplication overflow panic on malformed calendar shift strings (`99999:99`).
   - Eliminated silent OpenXER table drops across `xer_to_slv` / `slv_to_xer`: added bidirectional preservation of `UDFTYPE`/`UDFVALUE`, `ACCOUNT`, `ROLE`/`ROLERATE`, `RSRCCURVDATA`, `FINDATES`, `SCHEDOPTIONS`, `ACTVTYPE`/`ACTVCODE` -> `project.code_types`, `TASK.expect_end_date`, `TASK.total_float_hr_cnt`/`free_float_hr_cnt`, and `TASKRSRC.role_id`/`curv_id`.
8. **`solvarium-xer/src/multi_baseline.rs`:**
   - XML-escaped `snap.id`, `snap.name`, and `snap.slot` in `slv_to_multi_baseline_p6xml`.
9. **`solvarium-xer/src/merge_policy.rs`:**
   - Fixed `preview_import_merge` and `apply_import_merge` so parallel links with distinct `link_type` (e.g., FS + FF) are preserved instead of deduplicated by `(pred_id, succ_id)` alone, and merged `cost_accounts`, `roles`, `code_types`, `udf_defs`, `curves`, `financial_periods`, and `expenses` during `MergeUpdate`.

## 3. Scale & Round-Trip Benchmarks (Release Mode)

Executed via `node app/scripts/test-parity-slv-rust-io.mjs`:

| Scale | Links | `.slv` Size | `.slv` Encode | `.slv` Decode | `.xer` Export | `.xer` Parse | P6 XML Export | P6 XML Parse | MSPDI Export | MSPDI Parse | Silent Drops |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 acts | 999 | 27,734 B | 4.75 ms | 6.32 ms | 1.23 ms | 2.32 ms | 0.63 ms | 3.44 ms | 2.97 ms | 2.88 ms | 0 |
| 5,000 acts | 4,999 | 115,934 B | 27.35 ms | 33.89 ms | 6.95 ms | 10.43 ms | 2.57 ms | 21.78 ms | 78.16 ms | 63.80 ms | 0 |

## 4. Malformed-Input Safety & Verification Gates

- **Malformed/truncated inputs (0 panics):** Tested truncated `.slv` ZIPs (0..N bytes), `u32::MAX` overflow EOCD/central-directory offsets, bit-flipped `.slv` tamper payloads, overflow XER shift times (`99999:99`), unclosed/non-ASCII P6 XML & MSPDI XML (`<FromTime>€8:00</FromTime>`), non-ASCII JSON `startDate`, truncated 0..15-byte `.sprj` payloads, truncated OLE2 `.mpp` headers, and inverted IFC 4.3 `ENDSEC;` before `DATA;`.
- **`node app/scripts/test-parity-slv-rust-io.mjs`:** PASS (0 silent drops, 0 panics).
- **`cargo clippy --release --all-targets -- -D warnings` (workspace):** Verified.
- **`cargo test --release` (workspace):** Verified.
- **`npm run test:g:io` (Node 24):** 48/49 PASS (including `test-parity-slv-rust-io.mjs`); `parity-interchange` fails only because gitignored `app/src/engine/wasm/pkg/solvarium_wasm.js` is not built in a fresh worktree (pre-existing environment condition).
