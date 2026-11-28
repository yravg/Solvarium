---
name: rust-standard
description: Use before any work in this repo that adds or changes a feature, a Rust crate, a test gate, a card code, a commit or a release (engine-rs, JS logic, React UI). Says which sub-skill applies (card-labelling, rust-dev, rust-test-compile, feature-standard) and the rules every change keeps.
---

# The Solvarium Rust standard

One standard for every change, Rust or JavaScript, engine or UI, so that any feature can move to Rust later without changing
its behaviour. It is the engine-rs practice (RS-* cards, golden files from the JS reference, strict lints) applied to the whole repo.

## Which skill when

| You are about to | Load |
|---|---|
| pick a card code, write a CHANGELOG / What's new entry, write a commit footer | `card-labelling` |
| write or change Rust in `engine-rs/` (a crate, a port, the wasm wrapper, engineApi wiring) | `rust-dev` |
| run, add or wire a gate (cargo, golden, owner-export gate, certificate, benchmark, CI step) | `rust-test-compile` |
| build a JS / React feature, a pure logic module, or UI / UX work | `feature-standard` |

Most units need two: `card-labelling` plus one of the others. Also follow `coordinate` (claims) and the repo `CLAUDE.md`
"Working discipline" (failing test first, smallest diff, review your own diff for bloat).

## Rules every change keeps

1. **Reference first.** The JS function is the oracle. Rust equals it exactly (numbers, blanks, strings, rounding, key order).
   A new feature gets its reference as a pure function with hand-computed tests before any view.
2. **Deterministic.** Same input = same output, byte for byte, on Windows, Linux and macOS: no `HashMap` iteration, no
   unstable sorts, no `Math.pow` / platform `pow` in maths that must match across OSes, a seeded RNG only.
3. **Typed results at the boundary.** Errors are values (`Result<T, TypedError>` in Rust; `{ error, unsupported: true }` across
   the wasm / JSON boundary; the JS fallback answers). Never panic or throw on user input.
4. **Evidence beats a guess.** A rule read from the owner's real exports beats one you think fits. A guess is marked
   `ASSUMED:` in a code comment with its support count. A mismatch is fixed or certified (see `rust-test-compile`).
5. **Client data never enters tracked files.** Activity codes, risk / milestone / WBS codes, project and client names and
   file names from the owner's files: never in code, comments, tests, docs, golden JSON or commit messages. Use generic
   labels ("activity X1", "run a"). Real-file gates read `AIRL_SPIDER_DIR` / `AIRL_P6_DIR` and SKIP without them.
6. **Gate green before push.** The suites of the area plus the gate of `rust-test-compile`. A new `test:*` script goes into
   `app/package.json`, `app/scripts/ci-suites.mjs` and `.github/workflows/test.yml` in the same commit.
7. **Land early.** Commit each finished unit with its card footer, `git fetch && git rebase origin/main`, re-run the gate,
   `git push origin HEAD:main`. Never force push. Stage named files only.

## The Windows desk (E:\devSchedule)

- There the `npm` shim is broken: run `node scripts/<file>.mjs` from `app/` (each `test:<x>` script maps to `scripts/test-<x>.mjs`).
- Rust: `~/.cargo/bin/cargo` (1.99.1, GNU host, default), MSVC toolchain only for the desktop crate. `cargo-miri` is
  installed; `cargo-deny`, `cargo-audit`, `cargo-nextest`, `cargo-semver-checks` are not.
- Work in your own worktree (`git -C E:/devSchedule/Solvarium worktree add -b <branch> E:/devSchedule/wt-<name> origin/main`),
  junction `app/node_modules` to the main checkout, keep `.checkpoints/<agent>.md` with your current step and next step.

## Benchmark (2026-10-18): where we stand against the best Rust repos

| Practice | Who does it | Us |
|---|---|---|
| Workspace lints, `unsafe_code` forbid / deny | uv, bevy, zed | yes (`forbid`), plus `unwrap_used`, `expect_used`, `panic`, `dbg_macro`, `todo` deny |
| clippy with `-D warnings` in CI | tokio, uv, bevy | yes (`test:engine-rs`) |
| `cargo doc` with `RUSTDOCFLAGS=-D warnings` | ripgrep, tokio | yes (RS-GATE.7) |
| `missing_docs` lint | bevy | no: 66 undocumented items in core / fuse / sprj (next card) |
| Pinned compiler, MSRV in `rust-version` | uv, bevy, ripgrep (pinned job) | yes, 1.99.1 in Cargo.toml, test.yml, desktop.yml, deploy/Dockerfile |
| Golden / snapshot tests | ruff, uv (insta) | yes, `engine-rs/golden/*.json` from the JS reference, `--check` on drift |
| `cargo audit` / `cargo-deny` (advisories, licences) | tauri, uv, bevy | `cargo audit` on the desktop crate only (desktop.yml) |
| Miri for UB | tokio | not needed: no `unsafe` anywhere (forbid) |
| Fuzzing (cargo-fuzz / proptest) | ripgrep, tokio | seeded fuzz cases inside the golden files; no coverage-guided fuzzing |
| cargo-nextest | tokio | skip: `cargo test` is fast enough at our size |
| cargo-semver-checks | tokio, serde | skip: `publish = false`, no external API consumers |
| Benchmarks (criterion) with a regression bar | polars, ruff (codspeed) | JS-level only (`bench.yml`, NFR budgets); no Rust benches yet |
| Release tooling (cargo-dist, release notes from changelog) | uv, ruff | Tauri updater + signed feed (RS-DESK.4); changelog by card, not by version |
| Cross-OS test matrix | ripgrep, tokio | determinism job (6 cells) for JS; Rust runs on ubuntu + Windows desktop only |

Next cards from this table: `missing_docs` warn (document core / fuse / sprj), `cargo deny check advisories` over
`engine-rs/Cargo.lock` in test.yml, a Rust benchmark with a budget on the CPM / search hot paths, the Rust gate on the
`determinism` OS matrix.
