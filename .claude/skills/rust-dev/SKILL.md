---
name: rust-dev
description: Use when writing or changing Rust in engine-rs/ (a new crate or module, porting a JS function, the solvarium-wasm wrapper, wiring engineApi.js). Covers toolchain, lints, typed errors, determinism, crate layout, docs, golden-first porting and the JS fallback.
---

# Rust development

## Toolchain and workspace

- Rust 1.99.1, edition 2024, `rust-version = "1.99"` in `engine-rs/Cargo.toml` `[workspace.package]`. The same pin is in
  `test.yml`, `desktop.yml` and `deploy/Dockerfile`: change all four together, in its own `RS-GATE` commit.
- Every crate: `version.workspace = true`, `edition.workspace = true`, `rust-version.workspace = true`, `publish.workspace = true`
  and `[lints] workspace = true`. Add the crate to `members` (the Tauri crate `solvarium-desktop` stays in `exclude`).
- Dependencies: the fewest possible. serde / serde_json (`float_roundtrip`) are the norm; a new one needs a reason in the
  commit body and must build for `wasm32-unknown-unknown`. `Cargo.lock` is committed; CI builds `--locked`.

## Lints (workspace, never relaxed)

- `unsafe_code = "forbid"`.
- clippy `unwrap_used`, `expect_used`, `panic`, `dbg_macro`, `todo` = `deny`. `clippy.toml` allows unwrap / expect / panic
  inside `#[test]`; an integration-test crate whose helpers fail the test carries one crate-root
  `#![allow(clippy::expect_used, clippy::panic, reason = "golden test helpers fail the test")]`.
- `#[allow(...)]` only with `reason = "..."`, never for unwrap / expect / panic / unsafe in library code.
- `cargo clippy --workspace --all-targets -- -D warnings` is the bar: a warning is a failure.

## Errors

- Library functions return `Result<T, CrateError>`. The error is an `enum` with one variant per refusal, `impl fmt::Display`
  (a short English sentence, the same text the JS throws when there is one) and `impl std::error::Error`. Pattern:
  `solvarium-cpm/src/lib.rs` `CpmError`. No `thiserror`, no `anyhow` in libraries.
- Never index with a value from input without a check: `.get(i)` and a typed error. No `as` casts that can truncate input
  silently; use `try_from` and an error.
- Input the port does not cover is a refusal, not a guess: return the error, the wasm wrapper turns it into
  `{ error, unsupported: true }` and the JS answers.

## Determinism (the result must be byte-identical to the JS)

- `Vec` and `BTreeMap` / `BTreeSet` only. A `HashMap` is allowed for lookups, never iterated.
- Stable sorts only: `sort_by` / `sort_by_key`, never `sort_unstable*`. Where the JS sorts with V8's `Array.prototype.sort`
  under an inconsistent comparator, port V8's algorithm (see `v8sort` in the golden files).
- f64 maths in the JS operation order (`a + b + c` stays left to right; no algebraic rewrites, no `mul_add`).
  `Math.round(x)` = `(x + 0.5).floor()`; read the JS file's own rounding helpers and port them, not Rust's `round()`.
- No `powf` / `Math.pow` where results must match across OSes: use the repo's `dpow` / fdlibm `js::exp` / `js::log`
  (solvarium-fields `js`). JS text semantics (`Number(v)`, `parseFloat`, `String(n)`, UTF-16 `slice`) live in `js.rs`: reuse.
- RNG: the ported `Mulberry32` (u32 wrapping arithmetic). No time, no thread order, no `rand`.

## Crate layout

- One crate per engine area (`solvarium-core`, `-cpm`, `-airl`, `-opt`, `-fields`, `-fuse`, `-sprj`); one module per
  family inside it (`src/<family>.rs` + `tests/<family>.rs`), `lib.rs` holds `pub mod` lines and the shared error.
- Shared input types go in the crate's `input.rs` only when two families need them; reuse before adding.
- `//!` header on every file: what it ports (JS file and function names) and what it does not cover.
- `///` doc on every `pub` item: what it returns, its units (working days, minutes, hours), and each error. Intra-doc links
  must resolve (`cargo doc -D warnings`); escape brackets in field names (`\[Latest\]`).

## Porting a JS function (golden first)

1. Read the JS function and every helper it calls. List what it reads from input; that is the Rust input struct (serde).
2. Extend `app/scripts/gen-engine-golden.mjs` (or a `golden-<family>.mjs` module it imports) so it writes
   `engine-rs/golden/<family>.json` from the JS function: hand-made cases, demo projects, seeded synthetic fuzz.
   Never the owner's exports, never client data. Run it, commit the file with the port.
3. Write `tests/<family>.rs` that loads the golden file and compares every field (numbers as f64, `-0` = `0`).
   Watch it fail, then port until it passes.
4. Refuse what you did not port (typed error) and add a golden case for each refusal.

## Wiring into the app

- `solvarium-wasm`: one `#[wasm_bindgen]` function per family, JSON text in / JSON text out (`fields_<family>(json)`),
  errors as `{ "error": "...", "unsupported": true }`. Never a panic across the boundary.
- `app/src/engine/engineApi.js`: one function per family with the fallback rule: wasm not loaded, opted out
  (`?engine=js`, `localStorage['airl.engine'] = 'js'`), refusal or error = the JS function answers; set `lastEngine` /
  `lastFallbackReason`. Call it once per project / CPM run in blocks (64 activities is the current block), never per cell.
- Switch the call site to the engineApi function. The JS function stays as the reference and the fallback.

## Client data

Activity codes, WBS / risk / milestone codes, project and client names and file names are client data: never in Rust
sources, comments, golden files, test names or commits. Exports are compared in gates that read env vars at run time.

## Done means

- `node scripts/test-engine-rs.mjs` from `app/` prints `engine-rs: all green` (see `rust-test-compile`).
- Golden file committed, generated from JS, `--check` clean; Rust equals it on every case.
- No new lint allow without a reason; every pub item documented; no `HashMap` iteration, no unstable sort.
- Wired: wasm function, engineApi fallback, `test-engine-wasm.mjs` covers the family; JS = Rust on the owner's exports
  where they exist (cells compared, mismatches = 0).
- CHANGELOG line and README crate cell (`card-labelling`).
