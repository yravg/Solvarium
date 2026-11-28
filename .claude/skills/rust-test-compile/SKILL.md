---
name: rust-test-compile
description: Use when running, adding or wiring a test gate in this repo - the engine-rs gate (fmt, clippy, cargo test, cargo doc, golden --check, wasm build), golden files, gates against the owner's real exports, mismatch certificates, benchmarks and perf budgets, or a new test:* suite in CI.
---

# Test and compile

## The Rust gate (before every push that touches engine-rs, golden files or a JS function a golden file reads)

From `app/`:

```bash
node scripts/test-engine-rs.mjs     # golden --check, cargo fmt --check, clippy --workspace --all-targets -D warnings,
                                    # cargo test --workspace, cargo doc --no-deps (RUSTDOCFLAGS=-D warnings)
node scripts/test-engine-wasm.mjs   # builds solvarium-wasm (wasm32 + wasm-bindgen 0.2.129), every golden case through
                                    # engineApi equals the JS, fallbacks answer with JS
```

Pass = `engine-rs: all green` and no `FAIL` line. Both SKIP (exit 0) without cargo / the wasm target / wasm-bindgen; a SKIP
is not a pass for a Rust change: install the tool or say so in the report. Cargo is `~/.cargo/bin/cargo` here.
A second worktree compiles from scratch; `CARGO_TARGET_DIR=<your worktree>/.cargo-target` keeps it out of other checkouts.
By hand from `engine-rs/`: `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test -p <crate>`.

Then the JS side of the change: `node scripts/test-engine.mjs`, the area's suites, `node scripts/test-ci-suites.mjs`,
`node scripts/check-dead.mjs`. Rust field families also: `test-gantt-selfields`, `test-spider-fields-golden`, `test-ws-c01`,
`test-fin-fin`, `test-table-generic`.

## Golden files

- Written only by `node scripts/gen-engine-golden.mjs` from the JS reference; `--check` fails on drift. Never edit by hand.
- Inputs: hand-made cases, the demo projects, PSPLIB instances, seeded synthetic fuzz (state the seed). Never the owner's
  exports or anything copied from them.
- Each case has a `label`; the Rust test names the label in every failure message.
- A JS change that moves a golden file is a behaviour change: regenerate, read the diff, and say why in the commit.
- Count what the file holds (cases, cells) and put the numbers in the CHANGELOG line.

## Gates against the owner's real files

- Read paths only from env vars: `AIRL_SPIDER_DIR` + `AIRL_SPIDER_MAP` (Spider), `AIRL_P6_DIR` (P6), resolved through
  `scripts/fixtures.mjs` and the gitignored `fixtures.local.json`. Without them: print `SKIP <reason>` and exit 0.
- Print per field: compared / equal / certified / mismatch, and the score `equal / (compared - certified)`.
- Exit 1 on any uncertified mismatch once the field reached 100 %. Print no client codes in CI output that gets committed.

## Certificates (a mismatch is fixed or proven, nothing else)

1. FIXED: the rule comes from the evidence, with a synthetic hand-computed test (runs in CI) that fails before and passes after.
2. PROVEN UNREPRODUCIBLE: the gate computes a certificate from the original tool's own stored data showing no deterministic
   rule over the inputs gives that value: the stored value contradicts another stored value of the same item, two items with
   identical inputs carry different outputs, the file is a byte copy of another run, the field is blank in every export.
   The certificate is code in the gate (never a list of IDs), printed per class with its count.
A guess that fits is not a proof. `ASSUMED:` rules stay only where the evidence fits 100 %, with the support count in the comment.
Examples: `test-p6-golden.mjs`, `test-spider-fields-golden.mjs`, `test-acumen-risk-golden.mjs`.

## Hand-computed tests (every suite)

A plain node script `app/scripts/test-<topic>.mjs`: build a tiny synthetic project, compute the expected numbers by hand in a
comment, assert, print `PASS` / `FAIL` lines, exit 1 on any failure. No framework. It must fail before the fix.

## Benchmarks and budgets

- Optimiser quality: `bench.yml` (PSPLIB j30 / j60 / j120 vs `bench-optim.best.json`, fails when 1 % worse).
- Wall-clock and size: `test:nfr-gates` (budgets, `NFR_SLACK=3` on shared runners, `NFR_BUDGETS=off` to skip timing),
  `test:nfr-capacity` (100,000 activities), `test:singlefile-size` (prints the size; no byte limit). CI only, not in `npm test`.
- A Rust port must not be slower than the JS it replaces on the capacity case; measure both and put the numbers in the commit.
- A new budget: a number with a reason, slack for shared runners, a switch to skip timing.

## CI wiring rule

A new `test:<topic>` script goes, in the same commit, into:
1. `app/package.json` `scripts` (`"test:<topic>": "node scripts/test-<topic>.mjs"`),
2. `app/scripts/ci-suites.mjs`: `FAST` (deterministic, no browser, must stay green) or `NOT_IN_CI` with the reason,
3. `.github/workflows/test.yml` as a step `npm run test:<topic>` (unless NOT_IN_CI).
`node scripts/test-ci-suites.mjs` fails otherwise. Keep-both on merge conflicts in these three files.
Rust toolchain changes touch test.yml, desktop.yml, `deploy/Dockerfile` and `rust-version` together.

## Done means

- `engine-rs: all green` printed on this machine (not SKIP) for any Rust change; `test-engine-wasm` green when wasm is touched.
- Golden files regenerated by the script, `--check` clean, counts in the CHANGELOG.
- Every owner-export mismatch fixed or certified by code; score printed; SKIP without env vars.
- New suites wired in package.json + ci-suites.mjs + test.yml; `test-ci-suites` and `check-dead` green.
- Nothing left running (dev servers, browsers, watchers) that you started.
