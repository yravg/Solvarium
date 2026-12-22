# engine-rs changelog

One section per tracking card (see README.md, "Tracking codes"). Newest entry last in each section.

## RS-CORE: RNG, calendars, shared types

- RS-CORE.1 (2026-10-17): Cargo workspace with `solvarium-core` and `solvarium-cli`. `Mulberry32` and `Calendar`
  ported from engine.js; bit-exact against the JS engine on 13 seeds x 64 outputs and 43 calendars (construction,
  j30, drag-calendar datasets, exception and edge cases, 30 seeded random calendars).

## RS-GATE: golden files, fuzz, CI

- RS-GATE.1 (2026-10-17): `app/scripts/gen-engine-golden.mjs` writes `golden/*.json` (`--check` fails on drift);
  `npm run test:engine-rs` runs it plus fmt, clippy and `cargo test`, skips without cargo; step in `test.yml`.
- RS-GATE.2 (2026-10-17): `golden/cpm.json` (full `solveCPM` output, 68 cases incl. a seeded fuzz of plain networks:
  four link types, negative lags, milestones, unknown predecessors, mixed calendars with exceptions and short / long horizons).
- RS-GATE.3 (2026-10-17): `npm run test:engine-wasm` in `npm test` (FAST) and a `test.yml` step (wasm32 target + the wasm-bindgen
  0.2.129 release binary); skips without cargo, the target or wasm-bindgen.
- RS-GATE.4 (2026-10-17): `golden/airl.json`: `makeOrder` per rule and `airl` runs on 61 cases (construction, j30, j120, the three
  drag datasets, j12051_2 with the stored 227-day order, a cycle, grid edges, 10 sort-size cases, 40 seeded random resource-constrained
  networks: 118 placed runs, 22 refused ones), plus 12 `v8sort` cases (V8's sort under a mostly consistent comparator, galloping merges).
- RS-GATE.5 (2026-10-17): `golden/opt.json`: costs (CPM plan and AIRL plan on LST or the case's order, both scores) and drag tables in both modes on 50 cases
  (construction, j30, j120, the three drag datasets, j12051_2 with the stored 227-day order, a cycle, an id refusal, a resource
  anomaly whose AIRL re-solve runs off the grid, 40 seeded random networks with mixed-case and punctuated ids, fractional money,
  deadlines and tight horizons: 1,822 drag rows, 90 cost results), plus 400 `localeCompare` pairs. The other golden files are
  byte-identical.
- RS-GATE.6 (2026-10-17): `golden/search.json`: the fast `createOptimizer` path run to `total` on 43 cases / 110 runs (j30 on six seed /
  iters / samples settings, five PSPLIB instances from j30, j60 and j120, j12051_2 cold and warm-started from the 227-day order, a cycle,
  five projects the fast path leaves to the legacy optimiser, 30 seeded random FS networks with milestones, unknown and repeated links,
  demands above capacity, horizons shorter than the plan, samples / iters edges and skipped warm starts): final state, best and last order,
  the sum of step makespans, and 64 full step traces (4,926 steps). The other golden files are byte-identical.
- RS-GATE.7 (2026-10-18): `test:engine-rs` also runs `cargo doc --workspace --no-deps` with `RUSTDOCFLAGS=-D warnings`; a broken intra-doc link in `solvarium-fields` attrs fixed.
- RS-GATE.8 (2026-10-18): workspace clippy lints `expect_used`, `panic`, `dbg_macro`, `todo` = deny (library code had none; `clippy.toml` allows expect / panic in `#[test]`, the 12 golden test crates allow them at their root for the golden-file helpers). Project skills `.claude/skills/` `rust-standard`, `card-labelling`, `rust-dev`, `rust-test-compile`, `feature-standard`: the standard for cards, Rust work, the gate and JS / UI features, with a benchmark against uv, ripgrep, tokio, bevy and zed.

## RS-SPRJ: Spider .sprj reader

- RS-SPRJ.1 (2026-10-17): crate `solvarium-sprj`: `read_access(bytes)` decodes table kind 142 (access rights: Code, Name, Folder,
  Notes, ContentNames / ContentCodes, colours, f_UniId; the rights body after the tags kept as raw bytes, not decoded) and kind 143
  (users: every dictionary field, plain password, `Password` hash). A header count that differs from the records read is a warning
  (`SprjAccess::warnings`), never an error. Passwords and hashes are `Secret` (no `Display`, `Debug` / serde print `<redacted>`,
  `expose()` is the opt-in); any other hidden string (type 0x105) is a `Value::Hidden` secret too. `User::check_password` ->
  Accepted / Refused / Unverifiable. Findings on the owner's 353 files with users (counts only, no values printed): the plain
  password is tag 6 or, in other files, tag 0xA (equal for the same hash in 89 of 89 records; `sprj.js` reads only tag 6); a rights
  record's length field is not 12 x its tags, so records are found by their header + Code tag (all 353 files now read the header's
  count, `sprj.js` reads fewer); the hash pair (two decimal `i32`) depends on the password only, but none of MD5 / SHA-1 / SHA-256 /
  MD4 / RIPEMD-160 / CRC32 / CRC32C / CRC64 / FNV / djb2 / sdbm / ELF / Murmur3 and their framings reproduces it: opaque, so a
  hash-only user (4 files) is Unverifiable. Users per file equal `sprj.js` on all 353. Synthetic tests only; `SPRJ_LOGIN_FILE`
  runs a real file and prints counts.
- RS-SPRJ.2 (2026-12-16): Wave 2A (`RSF-W2A`, `RSF-29`, `RSF-31`, `RSF-32`): upgraded `solvarium-sprj` in place with full lossless binary layout parser (`parse_sprj_layout`, cp1252 + cp1251), tag writer (`write_tag_raw`), round-trip preserver (`preserve_sprj_roundtrip` keeping extra tags on matching `(kind, Code)` records), and structured validator (`validate_sprj`), exposed via `solvarium-wasm` and wired into `sprj.js` / `sprjWrite.js` with `?engine=js` oracle fallback (real demo `1km_road.005.sprj` deep-equal to JS oracle).

## RS-CLI: command line

- RS-CLI.1 (2026-10-17): `solvarium rng <seed> [count]`.
- RS-CLI.2 (2026-10-18): `solvarium check cpm` (plain project JSON on stdin -> CPM dates, TF, critical set, `computeCosts`, CPM drag table) and `solvarium check floats` (the RS-FLD.7 float request -> the Spider float set): the Rust engine as an independent calculator. `app/scripts/test-rust-check.mjs` (`test:rust-check`) runs it on Riverside Depot and 1km road #5 against the JS engine and the values Spider stored in the demo file (audit v2 W8). No engine maths changed.

## RS-CPM: critical path method

- Open (2026-10-18, audit v2 W8): progress / data date and the progressOverride option (solveCPM outOfSequence) are JS only; `Project::from_json` refuses them, so every progressed project falls back to the JS engine.
- RS-CPM.1 (2026-10-17): crate `solvarium-cpm`: `Project::from_json` (the JS project, calendars as constructor arguments),
  `topo_order`, `find_cycle`, `cycle_message`, `solve_cpm` (ES / EF / S / F / LS / LF / TF / RS / REM, critical, makespan,
  makespanWd, usage as `Int16Array`, overloads). Plain projects only: progress, a data date, date constraints, LOE, continuous
  work and solver options are `CpmError::Unsupported` (stay in JS); calendar exceptions are allowed. Equal to `solveCPM` on
  `golden/cpm.json`: construction, j30 (CPM 38), j120, the three drag datasets, j12051_2, a cycle and 60 seeded random networks.

## RS-WASM: the engine in the browser

- RS-WASM.1 (2026-10-17): crate `solvarium-wasm` (`solve_cpm(json) -> json` via wasm-bindgen 0.2.129, on `solvarium-cpm`; refusals
  `{ error, unsupported: true }` tell the caller to use the JS engine), `app/scripts/build-engine-wasm.mjs` (output
  `app/src/engine/wasm/pkg/`, gitignored), `app/src/engine/engineApi.js` (`engineApi.cpm`: JS unless `?engine=wasm` /
  `localStorage airl.engine = wasm`; falls back to JS on a refusal, solver options, a calendar it cannot rebuild, a missing
  package or any error; `lastEngine` / `lastFallbackReason`), wired into the open project's baseline CPM (`state/schedule.js`
  `initDataset`). `npm run test:engine-wasm`: 68 golden cases + construction, j30, j12051_2 equal to `solveCPM`.
- RS-WASM.2 (2026-10-17): `SearchRun` in `solvarium-wasm` (`new SearchRun(projectJson, optsJson)` on `solvarium_opt::Search`;
  `step()` as a number array, `iter`, `total`, `generation`, `stall`, `phase`, `best_makespan`, `best_order`, `cur_order`; a refusal or
  a cycle throws). `engineApi.createOptimizer(project, opts)`: with the flag on, a time search on the fast path (`isFastProject`, no
  `domain`, whole-number seed / iters / samples) steps in Rust behind the JS optimizer's surface (step record, `best` / `cur` with
  `res` = JS `airl` of the order, `phase`, `gen`, `T`); anything else, the package not loaded, or a Rust refusal / error is
  `E.createOptimizer`. Wired into Optimize (`state/schedule.js` `runOptimize`) and the engine worker search (`engineJob.js`
  `runSearch`, the page passes the flag as `job.wasm`); `vite.config.js` builds workers as ES modules (the worker now has a lazy
  import). `test:engine-wasm`: 31,104 steps equal to `createOptimizer` (j30 seeds 1 / 7 / 12, j30 to 43, j12051_2 warm from the 227
  order, 6 golden search cases), fallbacks; j12051_2 8,000 iterations about 0.85 s WASM vs 1.4 s JS under Node (not asserted).
- RS-WASM.3 (2026-10-17): the Rust engine is the default. `engineApi` is on unless `?engine=js` or `localStorage airl.engine = js`
  (the URL wins; `?engine=wasm` still forces it on); Node and Web Workers have neither, so they are on too: Node solves in JS until
  `engineApi.load(mod)`, the worker search takes the page's choice, an opt-out included (`engineJob.js` `runSearch`). Results are
  unchanged: the first solves before the package loads, and every refusal, run on JS. `deploy/Dockerfile` has a `wasm` stage
  (`rust:1.99.1-slim-bookworm`, target wasm32-unknown-unknown, wasm-bindgen 0.2.129 release tarball checked against its sha256,
  `cargo build --locked`) copied into `src/engine/wasm/pkg` before `npm run build`; the image build fails without a `.wasm` in
  `dist/assets`. CI's test and e2e jobs build the package before `npm run build` and check the `.wasm`. The single-file build
  does not embed the package (its lazy chunk cannot load from file://): it runs the JS engine. `test:engine-wasm` 196 checks (default
  on, opt-outs); `test:deploy` checks the wasm stage, the pinned versions and, with Docker, that the container serves the `.wasm` as
  `application/wasm`.
- RS-WASM.4 (2026-12-16): Wave 2A (`RSF-W2A`, `RSF-06`, `RSF-29`..`RSF-32`): upgraded `solvarium-xer` in place with full ordered XER parse/serialize (`xer_to_js_value`, `write_xer_from_js_value`), structured XER validation diagnostics (`validate_xer`), and `interchange.rs` (zero-dependency `parse_xml`, P6 XML / MSPDI XML unknown-element `preserve_xml_roundtrip`, `validate_xml`, `.mpp` `inspect_mpp_bytes`); exposed all `.sprj`, `.xer`, P6 XML, MSPDI XML, and `.mpp` doors in `solvarium-wasm` (11 new `#[wasm_bindgen]` exports) and wired into `engineApi.js` + `app/src/io/{xer,p6xml,sprj,sprjWrite,mpp}.js` with 100% `?engine=js` oracle parity (`test-rsf-w2a-parsers.mjs` 6/6 PASS).
- RS-WASM.5 (2026-12-16): Wave 2B (`RSF-W2B`, `RSF-07`..`RSF-16`): folded deterministic DCMA-14 `check_schedule` into `solvarium-fuse` (`dcma14.rs`), folded Baseline Diff, Global Change AST evaluator, and standalone 21-point resource curve weights/proration/spreading into `solvarium-p6-cpm` (`analysis.rs`), exported `solve_airl`, `compute_costs_wasm`, `compute_drag_table_wasm`, `field_core`, and `solvarium-xlg` (`book:`, `rates:`, `rulesApply:`, `std:`) through `solvarium-wasm` + `engineApi.js` (routing `wasmOptimizer` replay through WASM `airl`), and upgraded `engineJob.js` / `engineJob.worker.js` with dedicated WASM Web Worker offload, `AbortController` cancellation, and progress callbacks (`test-rsf-w2b-compute.mjs` 7/7 PASS, 0 numeric mismatches).
- RS-WASM.6 (2026-12-21): Exposed `solve_auto` across `solvarium-wasm` (sharing core certificate-verified implementation with `solve_rcpsp_auto`, adding topological `order` and `zeroDemand` fields), `engineApi.solveAuto`, `sol.engine.solveAuto` (`sol_engine_solve_auto`), and the MCP/CLI bridge (`solv.schedule.solve_auto` + `solv.plan.solve` `options.engine`); added O(V + E) zero-demand short-circuit (`has_resource_demand` / `solve_zero_demand` in `solvarium-rcpsp`, `hasResourceDemand` in `engine.js`) across Optimize entry points (`runOptimize`, `runSearch`, `solv.schedule.optimize`, `solveAuto`, `airlOptimize`, `sequenceAnnealer`, `F192Window`).

## RS-SVC: server services for the desktop app and launcher

- RS-SVC.1 (2026-10-17): `GET /v1/apps/release_info` on the Node API (`server/releases.mjs`): public release feed read from
  `releases.json` in `SCHEDMATE_DATA_DIR`, every entry validated, empty list without a file; `npm run test:server-releases`.
  Format and writer: docs/ops/DEPLOY.md section 10. No GitHub releases mirror.
- RS-SVC.2 (2026-11-28): `solvarium-server`, slice 0 of the Rust port of the Node API (plan docs/roadmap/rust-server.md): the
  request pipeline of `server/index.mjs` (rate limits, 404 / 405, tenant host, CSRF, per-e-mail limit, session extraction, 8 MiB
  body, JSON errors verbatim, `no-store`, security headers, gzip), the SQLite layer and the same migration files and
  `schema_migrations` bookkeeping, GET /health and GET /api/auth/config; the other 202 of 204 Node routes answer 501 `Not ported to
  Rust yet.`; `test:server-rs` runs Node and Rust side by side: 47 of 47 compared steps equal (5 GAP), route table 204 / 204 rows
  equal, 127 schema objects equal, 0 of 39 migrations re-applied Node -> Rust and Rust -> Node; 30 Rust tests.
- RS-SVC.3 (2026-11-28): slice 1 of the Rust API: the 22 auth and organisation routes of `server/index.mjs` on a port of
  `server/auth.mjs` (sessions table with expiry, cookie and Bearer, link, 6-digit code, password sign-up / login / reset, sign-out,
  me, gate with x-solv-admin, Google start and callback up to the token exchange, organisations, members, roles, invites, resend,
  accept, deactivate / reactivate, sign-off with its audit row), `passwordRule.mjs`, the console / unset mailers of `mail.mjs`,
  `systemAdd` of `audit.mjs`, `usage.track` after every signed-in route and the demo users of `demoUsers.mjs` with the same
  refusals. Password hashes (scrypt N=16384 r=8 p=1, `<salt>:<hex>`), session / link / code / invite hashes (SHA-256 hex), tokens
  (32 bytes base64url), codes and user ids (UUID v4) in Node's formats: an account and a session made by either server work on
  the other (gate cross check both ways). `test:server-rs` (scenario `01-auth.mjs`): 190 of 190 compared steps equal, 0 GAP, also
  under `SERVER_RS_STRICT=1`; not ported 180 of 204; 37 Rust tests.
- RS-SVC.3b (2026-11-28): outbound HTTPS for the Rust API (`outbound.rs`): one request per call over tokio + rustls (ring, the
  Mozilla roots of webpki-roots) + hyper's HTTP/1.1 client, in two flavours: global fetch (undici's wire headers and order,
  gzip / deflate decoding, redirects followed as fetch does, connect 10 s / head 300 s / body 300 s and an optional total) and
  `pinnedFetch` (node:http to the address the guard checked, no redirect followed); `publicUrlGuard` and `isPrivateAddress` of
  `server/guard.mjs` for the later AI / link / connector slices. With it: the Google token exchange of GET
  /api/auth/google/callback (10 s, the id_token read like `Buffer.from(.., 'base64url')`, the same claim checks, then
  `signInWithEmail`) and the resend / postmark mail providers (`callJson` request, `mail: POST /emails answered <n>` and a 500 on
  a refusal). Node hardcodes the three provider URLs with no override, so the proof is a shared fixture
  (`app/scripts/server-rs/outbound.json`): the gate runs Node's real code in-process against a local fake and checks it, `cargo
  test --test outbound` checks Rust's wire requests and 13 callback outcomes against the same file; plus TLS to a local private-CA
  server (verified, pinned, SNI, refused with the Mozilla roots or a wrong name) and the timeouts. 47 Rust tests.
- RS-SVC.4 (2026-11-28): slice 3 of the Rust API: account export ZIP and member deletion, usage report and ops usage JSON / CSV,
  audit list and add (`account.rs`, `usage.rs`, `audit.rs`, `zip.rs`); test:server-rs 277 of 277 compared, 0 FAIL, crossRead 4 PASS.
- RS-SVC.5 (2026-11-28): slice 5: operator read, support access, licence status / check (ed25519-dalek), release feed, ops security and
  GET /ops through `ops::html_reply`; 403 of 403 compared, 0 FAIL; cargo test 62.
- RS-SVC.6 (2026-11-28): slice 2: records, project access and folders (13 routes); refusals no longer counted in usage_daily
  (`Fail::Refused`); 544 steps, 599 PASS, 0 FAIL; not ported 152 of 204.
- RS-SVC.7 (2026-11-28): one order-keeping JSON value (`jsvalue.rs`) in place of three copies; gate unchanged, cargo test 67.
- RS-SVC.8 (2026-12-16): Wave 1 (`RSF-W1`, `RSF-01`..`RSF-05`): closed the final 2 community sync routes (`POST /api/community/sync`, `POST /api/community/release-notes/sync`) in `solvarium-server` (`community.rs`, `routes.rs`, `handlers.rs`) using `data/releases.json` exported from `app/src/workspace/logic/whatsNew.js` via `app/scripts/gen-server-rs-data.mjs`; `SERVER_RS_STRICT=1 npm run test:server-rs` 1,507/1,507 compared, 0 GAP, 0 FAIL, not ported: 0 of 228 routes; `test-bridge-rs.mjs` 21/21 PASS; `cargo test --release -p solvarium-server` 145 passed (127 unit + 18 integration), clippy `-D warnings` and fmt clean.
- RS-SVC.9 (2026-12-16): Wave 3 (`RSF-W3`, `RSF-17`..`RSF-23`): added pure-Rust static `app/dist` serving (`static_serve.rs` with `.br`/`.gz` precompressed lookup, on-the-fly gzip, weak `ETag` + `304`, `Last-Modified`, immutable `/assets/*`, SPA fallback, `/healthz`, `--healthcheck`, exact per-path CSP including `'wasm-unsafe-eval'`), local planner endpoints (`local_planner.rs`: `/api/model-setup`, `/api/library`, `/api/storage-targets`, `/api/web-viewer`, `/view/*`, `LOCAL_ONLY`), desktop sidecar mode (loopback-only exit 2, DNS-rebinding `Host` 403, stdin-EOF exit 0), and Ed25519 signed updater (`desktop_update.rs`: `/api/desktop/update*`, exit 75); swapped `solvarium-desktop/sidecar/build.mjs`, `.github/workflows/desktop.yml`, and `deploy/Dockerfile` `run` stage to native Rust `solvarium-server` while keeping `deploy/serve.mjs` as rollback fallback.
- RS-SVC.10 (2026-12-22): Synced native Rust `solvarium-bridge` crate tool catalog (`COMMITTED_MANIFEST_JSON`, `committed_manifest`, `CatalogRegistry::verify_committed_manifest`, `catalog_manifest` / `committedMatch` in `solvarium-bridge-cli`, and `golden/bridge-catalog.json` `totalTools: 160`) and `solvarium-server::bridge` (`unknown_tool` `-32602` Prometheus counter parity + stdio `notifications/progress` forwarding) with `bridge.manifest.json` `1.8.0` (`160` tools including `solv.schedule.solve_auto` and `solv.plan.solve` `options.engine`); expanded `app/scripts/test-bridge-rs.mjs` and `app/scripts/test-rust-bridge-parity.mjs` and wired `test:bridge-rs` into `FAST` and `.github/workflows/test.yml`.

## RS-AIRL: serial placement and priority rules

- RS-AIRL.1 (2026-10-17): crate `solvarium-airl`: `airl` (S / F, makespan, makespanWd, usage as `Int16Array`, overloads, events,
  order; errors: cycle, deadlock, `gridError` never fits / off the horizon), `make_order` (LST, LFT, SLK, ES, MTS, RND; unknown rule = LST),
  `project_from_json`. RND draws its key per comparison, so `timsort.rs` ports V8's `Array.prototype.sort` comparison for comparison.
  Plain projects and `opts = {}` only: everything `Project::from_json` refuses, plus an interruption option (F69) with a split activity,
  is `AirlError::Unsupported` (stay in JS). Priorities are activity indices; an index outside the project is refused (JS throws a TypeError
  when it reaches an unknown id). Known difference: `gridError` names the first over-capacity resource in sorted key order, JS in insertion
  order (differs only when two or more demands exceed capacity). `solvarium-cpm` now exports `pred_index`, `occupied_days`, `check`,
  `cal_index` and `find_overloads`. Equal to `airl` / `makeOrder` on `golden/airl.json`; j301_1 CPM 38, j12051_2 stored order 227 d.

## RS-OPT: costs, drag, ordering search

- Open (2026-10-18, audit v2 D1): `computeDragTable` and `createOptimizer` take `opts.cpm` (the solver options of calcEngineOptions, e.g. `outOfSequence: 'progressOverride'`) on every re-solve; `drag_table` and `Search` have no solver options. Equal anyway: the option only changes an Active activity, and `project_from_json` refuses progress, so a progressed project never reaches Rust (the app runs drag in JS; the fast search path excludes progress). The default path (no options) is unchanged and golden-equal.
- RS-OPT.1 (2026-10-17): crate `solvarium-opt`: `compute_costs` (time, idle per resource, deadline penalty, total; f64 in JS's
  operation order), `score_of` (time / cost), `drag_table` (removal drag in CPM and AIRL modes: with / without duration in
  elapsed and working days, drag cost, critical, float; rows by drag, then id as `localeCompare` sorts it), `from_json` (the
  project plus `dayCost`, `deadlineWd`, `penaltyPerDay`, resource `rate`; serde_json `float_roundtrip`). Refused (JS engine):
  everything `project_from_json` refuses, a money field that is not a number (JS would coerce it), an activity id outside
  ASCII letters, digits, space, `_`, `-`, `.` (the tie sort is ICU collation; the port models it for those characters, verified
  on 400k pairs against Node en-US), and an AIRL re-solve without an activity that fails (JS writes NaN into that row).
  Known difference: JS `localeCompare` follows the runtime locale; the port is the root / en order. Equal to the JS engine on
  `golden/opt.json`; drag fig1 A=3 B=3 C=2 D=0, reverse B=-5, calendar L=3 > dur 2.
  Not ported (RS-OPT.2): the memetic search (`createFastOptimizer`) and the annealing one (`createLegacyOptimizer`), and
  `crashWhatIf`. The memetic sampler weighs picks with `Math.pow`, which Node 24 takes from the platform C library (V8 flag
  `--use-std-math-pow`, on by default): on 3M (base, alpha) samples Rust `powf` differs from Node/Windows in 7,530, the fdlibm
  pow in about 290,000, the correctly rounded value in 28 of 60,000. So the JS search itself can differ between operating
  systems; matching it bit for bit needs a decision first (a JS-side pow both engines share, or integer weights).
- RS-OPT.2 (2026-10-17, owner decision (a)): `engine.js` `sampleOrder` no longer calls `Math.pow`. The weight is regret^alpha
  with alpha rounded to quarter steps (`Math.round(alpha * 4)` = 4..16), built as regret^int * sqrt(regret) * sqrt(sqrt(regret)):
  only `*` and `Math.sqrt`, both correctly rounded by IEEE 754, so the memetic search gives the same orders on every OS and a
  Rust port can match it bit for bit. Failing test first: `test:engine` counts `Math.pow` calls during a j30 search (31,151
  before, 0 after). Search quality unchanged: j30 reaches 43 on seeds 1..10 (3,000 iters), j12051_2 cold search averages
  231.9 d over seeds 1..10 (8,000 iters; 232.1 d before); the stored 227 d order and the warm starts are untouched. The OPT-021 gate (`bench-optim.mjs`, seed 12, 1,500 evaluations)
  was re-based (`--update`): seed 12 now walks another path, 5 of 37 instances end 1-3.5 % worse, 6 better, set sums j30 890 vs
  889, j60 and j120 equal. Over seeds 1..10 on all 37 instances the new sampler totals 36,973 against 37,008 (-0.095 %), better
  in 83 runs, worse in 60. Still on
  `Math.pow`: the annealing search (`createLegacyOptimizer`, cooling factor, general projects only). Next: RS-OPT.3 ports the
  memetic search.
- RS-OPT.3 (2026-10-17): `solvarium-opt` `Search` (`createOptimizer` on its fast path: `isFastProject`, `compileFast`,
  `createFastOptimizer`): regret-biased sampling, randomized double justification, order crossover, precedence-safe swaps, generation
  merges with (makespan, sum of finishes) dedup, stall restocking, warm starts; `step()` gives iter, T, moveType, a, makespan, accepted,
  isBest, bestMakespan, acceptRate; `best()`, `cur_order()`, `phase()`, `generation()`. One `Mulberry32` in the JS draw order, every sort
  through V8's sort (`solvarium_airl::timsort`, now public) with the JS comparators, usage as `Int16Array` (reads past the grid never
  clash, writes are dropped). Equal to the JS engine step for step on `golden/search.json`, GNU and MSVC toolchains; the best order
  replays through `airl` (JS `buildRes` is that replay; not ported). Refused (JS engine): a project off the fast path (the legacy
  annealing search, still on `Math.pow`), an empty project, days that could leave the `Int32Array` range, and a usable warm start that
  repeats an id (JS then searches on a short order and can throw). No wasm or CLI entry yet (RS-WASM).
- RS-OPT.4 (2026-10-17): `engine.js` `createLegacyOptimizer` no longer calls `Math.pow`. The cooling factor (0.02 / T)^(1 / iters)
  is now `nthRoot`: bisection on c in (0, 1] with c^n by squaring (`*` and `/` only, correctly rounded by IEEE 754) until the
  interval cannot shrink; iters is rounded to an integer (every caller passes one). T = max(2, span0 * 0.06) >= 2, so r <= 0.01 < 1;
  iters = 1 gives r exactly. Against Node/Windows `Math.pow` over 2,320 (T, iters) pairs (T 2..1,200, iters 1..200,000): within
  2 ulp, max relative difference 3.1e-16. `Math.exp` (the acceptance test) stays: V8 runs its own fdlibm port
  (`src/base/ieee754.cc` `exp`, line 1447, no platform switch; only pow (`n_ieee754.cc` `--use-std-math-pow`) and sin / cos
  (`V8_USE_LIBM_TRIG_FUNCTIONS`) can come from a C library). No other transcendental or locale call on the path (`airl`,
  `airlCritical`, `scoreOf`, `computeCosts`, `makeOrder`, `mulberry32`). Failing test first: `test:engine` counts `Math.pow`
  calls during a construction-demo search (1 before, 0 after). Search unchanged in practice: over seeds 1..10 the step-by-step
  scores are identical old vs new on construction (time, cost; 900 iters), j30 (cost; 900) and j12051_2 (cost; 600). Not ported:
  the legacy search itself (a later RS-OPT slice).

## RS-UI

Cancelled 2026-10-17 (owner): the UI stays React; egui stays a prototype on branch `rs/egui-gantt`, never merged. Desktop is
RS-DESK (Tauri 2 shell around the same React build), then RS-SVC and RS-LAUNCH.

## RS-DESK: desktop app (Tauri)

- RS-DESK.1 (2026-10-17): crate `solvarium-desktop` (outside the workspace: `exclude` in `Cargo.toml`): Tauri 2 window that loads
  `app/dist` (dev: `http://localhost:33033`), product Solvarium, identifier `com.solvarium.desktop` (not `.app`: clashes with the macOS bundle extension), unsigned bundles nsis / msi (dmg configured,
  built on macOS later), icons from `app/public/favicon.svg`. No commands, plugins or `/api` (static-build behaviour). `npm run test:desktop-config`.
  No desktop build job in CI yet (RS-DESK.4, with signing).
- RS-DESK.2 (2026-10-17): the desktop app gets the web build's local API (Models setup, the agent's LLM calls, Project folders) by reusing
  `deploy/serve.mjs`, not a Rust copy: `sidecar/server.mjs` mounts it with the same API modules, `sidecar/build.mjs` bundles it (esbuild) into a
  Node 24 single executable (`--experimental-sea-config` + postject, ~88 MB, gitignored `binaries/`), the `externalBin` `solvarium-server`.
  `src/main.rs` starts it with std `Command` (no shell plugin, so the page has no process permission) on 127.0.0.1 and a port kept in the app
  data dir (localStorage is per origin, port included), `SCHEDMATE_DATA_DIR` = the app data dir (keys, `library.json` turns the library on),
  dist from the bundle resources; waits for `/healthz`, then moves the window to `http://127.0.0.1:<port>/`; kills it on exit, and it exits by
  itself when its stdin pipe closes (crash). No sidecar = the RS-DESK.1 window. Server: loopback bind only (else exit 2) and a Host check
  (`createApp({ hostPattern })`, against DNS rebinding); cross-site 403 unchanged. `npm run test:desktop-server` (bundle on a free port, temp data
  dir; `DESKTOP_SERVER_EXE` runs the built SEA), `test:desktop-config` extended.
- RS-DESK.3 (2026-10-17): in-app updater on the RS-SVC.1 release feed. `sidecar/update.mjs` (in the sidecar, so Node's fetch and TLS, no new
  Rust or npm dependency) under `/api/desktop/update`: reads the feed baked in at build time (`SOLVARIUM_UPDATE_FEED` env of `cargo tauri build`,
  `option_env!` in `main.rs`; none = updater off), re-checks entries with the server's own `cleanApp`, offers app `solvarium` when its version is
  newer than the app's (semver precedence; `main.rs` passes `package_info().version`), downloads the `windows-x86_64` installer (.exe / .msi only)
  to `<data dir>/updates/` and keeps it only when size and SHA-256 match, then on the user's click starts it and exits 75; `main.rs` watches
  the sidecar and quits the app on 75 so the installer can replace it. POSTs need a same-origin JSON request (403 otherwise). Page:
  `app/src/desktop/UpdateNotice.jsx` (lazy chunk, loaded only on 127.0.0.1; strings in `i18n/ws/desk.js`, en + id). Windows only; integrity
  is TLS + the feed's hash until signing (RS-DESK.4) adds a signature check. `npm run test:desktop-update` (36 checks against a local feed),
  `test:desktop-server` checks the route is mounted.
- RS-DESK.4 (2026-10-17): signed updates, one copy of the app, and a CI build. Release key: Ed25519 (Node crypto),
  `sidecar/release-sign.mjs` (`keygen`, `entry`); the feed's platform entry carries `sig` over app, version, platform and SHA-256
  (`server/releases.mjs` passes a well-formed one through), and the updater needs the public key baked in (`SOLVARIUM_UPDATE_PUBKEY`) and
  offers nothing unsigned, signed by another key or relabelled from another version. The window starts on `ui/index.html` instead of the
  whole build, so `app/dist` ships once (the sidecar's resources). `SOLVARIUM_DATA_DIR` overrides the data dir (tests). Unit tests in
  `main.rs` (port reuse, busy / garbled port, health check). `sidecar/build.mjs` builds on macOS too (codesign around postject).
  `rust-version = "1.99"` in every manifest; test.yml installs 1.99.1. `.github/workflows/desktop.yml` (manual or `v*` tag): Windows and
  macOS installers, fmt / clippy / test / audit, the built sidecar through `test:desktop-server`, `test:desktop-e2e` on the installed Windows
  app, Authenticode and Apple signing / notarization when their secrets exist. `.github/workflows/image.yml` builds the Docker image and
  runs the Docker layer of `test:deploy` (`DEPLOY_TEST_DOCKER=1` now fails instead of skipping without Docker).

## RS-FLD: Spider activity fields

- RS-FLD.4 (2026-10-17): crate `solvarium-fields` (empty): one module per field family follows, each golden-tested against the JS family.
- RS-FLD.6 (2026-10-17): `attrs` = the attribute fields of attrs.js (`attrsRows` over `attrsInput`: 31 fields of Spider's Other / Primary groups, Finish [Latest] on the minute calendar `input::WorkCal`), JavaScript semantics in `js` (number text, `===`, `Math.round`, `toISOString`); `fields_attrs` in solvarium-wasm, `engineApi.fieldsAttrs` (JS fallback) in blocks of 1,024 activities; golden `fields-attrs.json` (9 synthetic / demo cases) and JS = Rust on every cell of the owner's 49 exports (37,169 cells).
- RS-FLD.7 (2026-10-17): `floats` = the Spider float set of spiderFloats.js (`float_set` = `spiderFloatSet` without the incremental path, `summary` = `spiderSummary`, `wbs_summaries` = `wbsSummaries`, `export_fields` = `spiderExportFields`, JS key order kept), `calendar::FloatCal` = `input::WorkCal` with the `workDays` prefix and `segmentsIn`; solvarium-wasm `FloatCals` (a calendar store per `net.cals`, so the segments cross once per network), `engineApi.spiderFloats` / `spiderWbs` / `spiderExportFields` (JS fallback; the incremental float set stays JS) behind `solveTimeCpm` (profile spider) and `spiderAnalysis`; golden `fields-floats.json` (192 synthetic cases, 34,168 cells) and JS = Rust on the owner's 49 exports (76,566 cells, 0 mismatches).
- RS-FLD.8 (2026-10-17): `assign` = the assignment and team fields of assign.js (`assignRows` over `assignInput`: Workload, Quantity, Productivity and their Minimal / Scheduled / Current, Variable, the four team fields per Gantt assignment row, Duration of teams total per activity), `js::to_number` (JavaScript ToNumber of decimal texts) and UTF-16 `slice16`; `fields_assign` in solvarium-wasm, `engineApi.fieldsAssign` (JS fallback): Duration of teams total in blocks of 1,024 activities, an activity's assignment rows in one call when its first cell is read; golden `fields-assign.json` (9 synthetic / demo cases) and JS = Rust on every assignment, crew, pool and team row of the owner's 49 exports (5,224 rows, 70,310 cells).
- RS-FLD.9 (2026-10-17): `cost` (cost.js `spiderCostRows`: CostPlan / CostFact / CostTotal per component from the Spider cost tables), `formula` (costFormula.js `parseFormula` / `evaluate`: same grammar, same error texts and positions), `finance` (financeCommands.js `activityFinance` over `activityCashFlows`: per-activity NPV / IRR / MIRR / payback with npvIrr.js `irrSolve` / `mirrSolve` / `paybackSolve` / `periodRate` and finance.js `periodFlows`), `eva` (eva.js `evaActivities`: BCWS / BCWP / ACWP / BAC, f_ES, f_SPI, f_DeviationD/H); `js` gains `parseFloat` / `Number(v)` / `String(v)` of a cell and V8's fdlibm `Math.exp` / `Math.log`. npvIrr.js now uses `dpow` (whole exponent by squaring, else `exp(y log x)`) instead of `Math.pow`, which is the platform's C pow and not bit-identical across Windows / Linux / macOS (the last digit of an IRR or NPV can move). `fields_cost` / `fields_finance` / `fields_eva` in solvarium-wasm, `engineApi.fieldsCost` / `fieldsFinance` / `fieldsEva` (JS fallback), called once per project by tableEngine.js; golden `fields-cost.json` (64 cost cases, 46 formulas), `fields-finance.json` (16 activity cases, 226 solver cases, 2,011 pow samples), `fields-eva.json` (5 cases, 71 activities); JS = Rust on the owner's 49 exports (cost 1,199, finance 805, EVA 795 activity rows: 8,505 / 1,610 / 5,613 numbers).
- RS-FLD.10 (2026-10-18): `risk` = the Risk analysis fields of risk.js (`riskRows` over `riskInput`: Target, Probability 3 Scenarios, Critical, Buffer and Probability Monte Carlo of duration, finish, total cost, resource-hours, NPV and IRR) with the per-activity three-scenario rules of threeScenarios.js (`scenarioRow` over `threeScenarioFacts`: the CPM of each version, the critical schedule and the NPV / IRR stay JS facts), riskCurves.js 'spider' / 'tri' / 'uniform' / 'pert' (incomplete beta on `js::exp` / `js::log`), the Monte Carlo share on or below the target (`probBy`), `inputCdf` over sample.js `inverse` (uniform, triangle, lognormal with `normInv`; a PERT input is refused, sample.js tabulates it with `Math.pow`) and the NPV / IRR share per iteration; the sampling stays in JS (mcPool.js); `js::min` / `js::max` (Math.min / Math.max); `fields_risk` in solvarium-wasm, `engineApi.fieldsRisk` (JS fallback) in blocks of 64 activities (a project with neither scenarios nor a run: per activity, nothing to batch), NPV / IRR [Probability Monte Carlo] per activity with its flows; the attrs and assign blocks go from 1,024 to 64 activities too (a scrolled window reads activities scattered over the project: 40 rows of 100,000 cost up to 40 blocks, test-ws-c01's 50 ms frame); golden `fields-risk.json` (18 synthetic / demo cases, 6,208 cells) and JS = Rust on the owner's 49 exports as exported, with synthetic three versions and with the PERT curve and a seeded run (115,104 cells).
- RS-FLD.11 (2026-10-18): NPV / IRR [Probability Monte Carlo]: the analysis of each distinct (start, finish) of a tracked activity goes through `engineApi.fieldsFinance` (solvarium-fields `finance`, JS fallback) over `activityCashFlows`, instead of JS `analyseActivities`; the cash flows (cost model) stay JS. JS = Rust on 402 such cash flows of the owner's 49 exports (seeded run). attrs.rs doc: `\[Latest\]` escaped (cargo doc link warning).

## RS-FUSE: Acumen Fuse metrics

- RS-FUSE.1 (2026-10-18): crate `solvarium-fuse`, a port of `app/src/analysis/quality/fuse.js`: the formula language (lexer, parser,
  population arrays, every function and V8's error texts), metric filters, `evalMetric` and `bandOf`. `golden/fuse.json`
  (`app/scripts/golden-fuse.mjs`, synthetic rows only): every built-in Schedule Quality and DCMA 14 Point metric plus 19 extra metrics on
  three row sets (132 cases), 84 formulas over the population and three single rows (336 cases), 7 filters over 60 rows. All equal.
  Not ported yet: `fuseRowsFromXer`, `fuseRibbons`, `fuseFormat`; the app still runs the JS (WASM routing is the next step).
- ACC-FUSE.12 (2026-10-18): `eval_metric` follows fuse.js on two Fuse rules read from the Acumen help and the training material: the
  `ids` are the tripwire exceptions (tab off = none, Auto Calculated by Primary Formula = the primary population, Advanced = the
  tripwire filter's population where the tripwire formula is true), and a primary formula over no records is N/A (a count stays 0).
  `golden/fuse.json`: 5 more extra metrics (147 metric cases). The phase analyzer (`evalMetric(..., phase)`) and `fuseScore` stay in JS.

## RS-XLG: Excel Gantt Studio

- RS-XLG.1 (2026-10-19): crate `solvarium-xlg`, `sequence` = `app/src/analysis/xlg/sequence.js`: `phase_of` (bar label to installation
  phase), `platform_of` (platform code or donor, longest token first, UTF-16 length order) and `sequence_check` (the last-ending `before`
  bar vs the first-starting `after` bar per platform and rule, same error texts). `golden/xlg.json` (`app/scripts/golden-xlg.mjs`,
  synthetic platform codes only): 184 labels, 30 seeded sequence cases plus the two refusals. All equal.
- RS-XLG.2 (2026-10-19): `names` = `io/xlsxNames.js` `remapNames`: a defined name inside an old bar span moves to the new span's top-left
  cell, `$` and the sheet prefix kept as written (quoted names with `''` and `!` inside); 20 golden cases. All equal. xlsxNames.js now
  takes the prefix from the end of the matched cell (a `!` inside a quoted sheet name cut it before) and lowers ASCII only.
- RS-XLG.3 (2026-10-19): `ntp` = `io/xlsxNtp.js` `evalNtp`: tokenizer, parser and evaluator of the milestone sheet's covered formulas
  (MAX / MIN / SUM / IF / IFERROR / IFNA / ADDRESS / INDIRECT / GetFirst- / GetLastColumnOfMerge, `&`, arithmetic, comparisons), a
  formula outside that set or inside a cycle keeps its cached value. xlsxNtp.js: every cell of a cycle now keeps its cached value
  (before, the cell met first could compute from a kept neighbour). Golden: one sheet of 110 formulas (89 computed, 21 kept) plus a
  same-sheet case. All equal. The workbook XML glue (shared formulas, cached values, workbook.xml) stays in JS.
- RS-XLG.5 (2026-10-19): `xlg(name, json)` in solvarium-wasm (one export for `sequenceCheck` / `remapNames` / `evalNtp`), `engineApi.xlg`
  (JS fallback; a refused input falls back to the JS function, which throws its own error) behind xlsxGantt.js `followBars` (names and
  the NTP sheets after a rewrite). `test:engine-wasm`: every golden/xlg.json case through the door equals the JS (52 cases).
- RS-XLG.4 (2026-10-19): crate `solvarium-xlg`, module `tracks`, equal to `app/src/analysis/xlg/tracks.js` (`utmToLatLon`, `nmiBetween`,
  `vesselTracks`). `golden/xlg-tracks.json` (`app/scripts/golden-xlg-tracks.mjs`, synthetic PF-xx platforms only): 9 UTM points and 44 cases
  (14 hand-made incl. 4 refusals, 30 seeded synthetic campaigns, seed 4711). All equal. WASM `xlg_tracks` + `engineApi.xlgTracks` (JS fallback);
  `parseUtmText` and the workbook reader stay in JS. A bar's platform is `sequence::platform_of` (coords may carry a `donor`).
- RS-XLG.6 (2026-10-19): `tracks` SIMOPS follows the owner decision on standby: a platform-day with a working vessel and another vessel
  working or standing by (idle) there; `Simop` gains `kind` (`work` = two or more work, `standby` = one works) and `standby` (the idle ids).
  `golden/xlg-tracks.json` regenerated from the JS (the campaign now has a d4 standby entry); the other golden files are byte-identical.
- RS-XLG.7 (2026-10-21): `ntp` evaluates EDATE(serial, months) like `io/xlsxNtp.js` (month-end clamp through `cd`, months truncated, a
  non-number argument #VALUE!, a serial below 1, a date past 9999 or a result before serial 1 #NUM!; the JS now returns #NUM! there instead
  of throwing). `golden/xlg.json` gains `ntp/edate` (28 formulas: 31 Jan + 1 m, leap years, negative and fractional months, errors). All equal.
- RS-XLG.8 (2026-10-21): module `cd` = `analysis/xlg/cdRules.js` (`edate`, `cdFromNtp`, `ntpChain`, `timeToCd`, `DEFAULT_ADJ`) and the pure
  part of `io/xlsxCdBook.js` `readCdBook` (cells in, NTP groups out: term split, named constants, borrowed refs, recompute and match), same
  JSON and error texts. `golden/xlg-cd.json` (`app/scripts/golden-xlg-cd.mjs`, synthetic PC-nn only): 58 edate, 41 cdFromNtp, 5 chain,
  10 timeToCd, 24 book cases (20 seeded books). All equal. edate now refuses a result outside 0000-9999; readCdBook lists a CD the rule
  engine refuses (a fractional constant) as an issue instead of failing the import. The workbook XML glue stays in JS.
- RS-XLG.9 (2026-10-21): crate `solvarium-field` (field reports, rows 10-11, PRD `docs/plans/xlg-field.prd.md`): `util` = `analysis/xlg/fieldUtil.js`
  (`dayNo`, `isoOf`, `clock`, `span`, `momentIso`, `atMoment`, `h2`, `r1`), `downtime` = `fieldDowntime.js` (`mapCause`, `downtimeEvents`,
  `downtimeSummary`), `gates` = `fieldGates.js` (`mwsChain`, `passagePlans`, `handover`, `gateWarnings`, `lookahead`); `run(name, json)` calls
  one by its JS name. `golden/xlg-field.json` (`app/scripts/golden-xlg-field.mjs`, synthetic vessels and platforms, seed 1011): 249 cases over
  16 functions (9 refusals). All equal. Limit: two or more dates to sort where one is not text are refused (`Unsortable`). The readers, inbox,
  review queue, DPR actuals, POB and action register stay in JS; no WASM export yet.
- RS-XLG.10 (2026-10-21): module `contract` = `analysis/xlg/cdRegister.js` (cdBook, cdRegister, ntpRegister, keyDates, scopeTree,
  strikeEffect, basesTable, cdTerms, cdHistory, addHistory, defaultDriver, forecastOf), `cdMonitor.js` (monitorRows, sourceSpread, drivingPath,
  interfaces), `cdRisk.js` (pDates, ldExposure, disputeReadings, eotTracker, paymentShifts) and `excChecks.js` (autoChecks, manualChecks,
  manualResult, attachEvidence, markPass, checkSummary, submissionCalendar, lookAhead), same JSON and error texts. `golden/xlg-contract.json`
  (`app/scripts/golden-xlg-contract.mjs`, synthetic PFCC / PFDD models stored once): 94 register, 28 monitor, 33 risk, 39 exc cases. All equal.
- RS-XLG.11 (2026-10-21): module `dsv_time` = `analysis/xlg/dsvTime.js` (`tmin`, `fmtMin`: UTC minute stamps of the DSV book), and
  `solvarium_xlg::dsv(name, args)`, one DSV book core by its JS name over its argument list as JSON (a Map as `[key, value]` entries, a Set
  as a list); the WASM `xlg(name, input)` falls through to it. `golden/xlg-dsv.json` (`app/scripts/golden-xlg-dsv.mjs`, the synthetic book
  of `xlg-dsv-synth.mjs`, seed 2026): 25 cases (9 refusals). All equal.
- RS-XLG.12 (2026-10-21): module `dsv_gantt` = `analysis/xlg/dsvGantt.js` (`parseDuration`, `fmtDuration`, `openView`, `timescale`,
  `scrollView`, `dataDateCheck`, `printSetup`, `decodeRows`, `summaryPct`, `locationColor`, `wbsColor`, `parseFormula`, `formulaLinks`,
  `placeHours`: the hour CPM, Kahn order, same cycle / unknown task errors). 127 cases over 14 functions (19 refusals, 6 seeded
  networks). All equal. A timescale over 1,000,000 columns is refused.
- RS-XLG.13 (2026-10-21): module `dsv_revisions` = `analysis/xlg/dsvRevisions.js` (`parseSheetName`, `fileStamp`, `fnv`, `sheetStats`,
  `readCutoffs`, `exportSheetName`, `finishTrend`, `similarity`, `pairKey`, `matchSheets`, `chainIds`, `revDiff`, `pickBaseline`; V8 sort
  through `solvarium_airl::timsort`). 66 cases over 13 functions. All equal. Refused where the JS hangs or coerces: `decisions: null`, more than
  25,000,000 match cells. A sheet named with a day its month never has (`DSV-Sch. 31-Feb`) looped forever in the JS `readCutoffs`; since
  2026-10-21 `parseSheetName` returns null for it in both, so it is a fragment, not a cut-off.
- RS-XLG.14 (2026-10-21): module `dsv_log` = `analysis/xlg/dsvLog.js` (`deriveLog`, `lastDays`, `dayCheck`, `fixDays`, `breakdowns`,
  `typePicker`, `pickLists`, `logToSchedule`, `hoursBy`, `mapTypes`, `greyArea`, `charterTable`, `allowances`, `charterPeriod`,
  `charterSheet`). Callbacks as data: `catOf` = a `{ type: category }` table, `hoursBy` key = a field name, `pickLists` takes the sealine
  of `spools(sl)`, `charterTable` `perDay` = `[[month, rows], ...]`. 60 cases over 15 functions (4 refusals) on windows of the synthetic
  1,880-row Logbook. All equal. Refused: a text where a number is read, an `endRef` that points to no row, more than 10,000,000 days.
- RS-XLG.15 (2026-10-21): module `dsv_registers` = `analysis/xlg/dsvRegisters.js` (`spoolStatus`, `gasketOf`, `register`, `tieInCounts`,
  `removalLog`, `mergeVariants`, `spoolChain`, `liftCheck`, `punchSummary`, `closePunch`, `certificates`, `fragnet` through the hour pass of
  `dsv_gantt`, `deliverables`, `archiveSheet`; Maps as `[key, value]` entries, V8 sort for the removal events). 58 cases over 14 functions
  (5 refusals) on the synthetic registers plus spool-name, gasket-text and fragnet edges. All equal. Refused: a text where a number is read,
  a gasket rule named `bySealine`. A spool with no export / receiving side (a book without the Side column) counts in the scope only,
  in both (it was a JS TypeError).
- RS-XLG.19 (2026-10-21): modules `std_core`, `std_dsv`, `std_hlv`, `std_plv`, `std_mom` = the report standard v1.0 cores
  `analysis/xlg/stdCore.js`, `stdDsv.js`, `stdHlv.js`, `stdPlv.js`, `stdMomPob.js` (DPR core, file names and revisions, coded time log,
  DSV / HLV / PLV profile blocks and KPI cards, MOM and POB checks, New book), same JSON, refusal values and error texts; `std_core::call`
  runs any of the 42 functions by its JS name. `golden/xlg-std.json` (`app/scripts/golden-xlg-std.mjs`, synthetic boards 56-60 data,
  seed 1212): 249 cases. All equal. `readPob` stays in JS (it wraps row 11's `pobRoster`).
- RS-XLG.20 (2026-10-21): module `rates` = the numeric cores of `analysis/xlg/rateProfile.js` (`curveStats` Hyndman-Fan type 9,
  `seriesCurve`, `learning`, `powerFit` on the deterministic `lnDet` / `expDet`, `convertRate` with the basis rule), `rateImport.js`
  `kmFromJoints`, `rateCurves.js` (line table, S-curve, pearson, downtime split, repairs, histogram, Pareto), `rateFeeds.js` (rate to
  duration, Spider, AIRL, risk), `rateForecast.js` (earned vs planned, rate alarm, forecast finish through `cd::time_to_cd`, weekly report)
  and `rateBench.js` (month rate, tender estimate); one dispatcher `rates::run(fn, input)`, same JSON and error texts.
  `golden/xlg-rates.json` (`app/scripts/golden-xlg-rates.mjs`, synthetic library, seed 1515): 203 cases. All equal. The string helpers
  (template detection, one report per day, taxonomy, synthetic export, profile questions) stay in JS.
- RS-XLG.18 (2026-10-21): module `rules` = the pure library core of `analysis/xlg/rulesStd.js` (`semverCmp`, `effectiveRules`,
  `sectionCounts`, `ruleState`, `validate`, `kmQty`): inheritance company > client > project, override and origin marks, rule state and
  validation, ADJ-01 km units; same JSON and error texts. `golden/xlg-rules.json` (`app/scripts/golden-xlg-rules.mjs`, the synthetic
  library of `rulesDemo.js` once plus 25 seeded chains, seed 1407): 14 semver, 44 effectiveRules, 36 ruleState / validate, 48 kmQty
  cases. All equal. `ruleState` now reads a range as [lo, hi] only when both bounds are numbers (else a list of options). Refused where
  the JS would go on: `rules` not a list, a rule not an object, a rule id not text. Test vectors, edits, `.solstd` and Apply stay in JS.
- RS-XLG.16 (2026-10-21): module `dsv_dash` = `analysis/xlg/dsvDash.js` (`weighted` by field name, `stepTable`, `dprNo`, `dashKpis`,
  `dprBlock`, `dprText`, `dashboardCells`, `staleCheck`, `writePlan`, `periodEnds`, `plannedCurve`, `actualCurve`, `forecastCurve`, `spoolCurve`,
  `logCharts`, `scurveSheet`, `scurveWrite`; `catOf` as its table, Maps as entries, V8 sort for the mover, the snapshots and the platforms).
  62 cases over 17 functions (5 refusals) on the synthetic Dashboard and S-curve plus stale-check, curve and sheet edges; the 1,880-row log
  is compacted (adjacent rows of one type and platform merged) so the golden stays at 1.8 MB. All equal. Refused: a text where a number is
  read, a `logCharts` platform outside A-Z, 0-9, space and hyphen (byte order = `localeCompare` only there), more than 12,000 period ends.
- RS-XLG.21 (2026-10-21): modules `field_time`, `field_issue`, `hlv_gantt`, `hlv_lifts`, `hlv_hookup`, `hlv_simops`, `hlv_dash` = the HLV book
  cores `analysis/xlg/{fieldTime,fieldIssue,hlvGantt,hlvLifts,hlvHookup,hlvSimops,hlvDash}.js` (52 functions), same JSON and error texts.
  `golden/xlg-hlv.json` (`app/scripts/golden-xlg-hlv.mjs`, synthetic HLV Aurora book only): 1076 cases (356 sample and edge cases incl. 91
  refusals, 720 seeded synthetic calls, seed 9091). All equal. `localeCompare` ported for printable ASCII only; a text where the JS adds
  (string concatenation) is refused.
- RS-XLG.22 (2026-10-21): modules `plv_kp`, `plv_lay_log`, `plv_tally`, `plv_cross`, `plv_dash` = the PLV book cores
  `analysis/xlg/{plvKp,plvLayLog,plvTally,plvCross,plvDash}.js` (34 functions), same JSON and error texts. `golden/xlg-plv.json`
  (`app/scripts/golden-xlg-plv.mjs`, synthetic PLB Kestrel book only): 891 cases (131 sample and edge cases, 760 seeded synthetic calls,
  seed 4243; 17 refusals). All equal.
- RS-XLG.23 (2026-10-24): module `rules_apply` = the pure Apply core of `analysis/xlg/rulesApply.js` (`resolveBindings`, `resolveDriver`,
  `optionsOf`, `evalChecks`, `diffStates`, `stampOf`, `applyStandard`, `unapply`, `riskRun` with .NET `Random` and the triangular sampler, `ldTotal`,
  `runRows`, `bindsRow`; `call` by JS name), same JSON and error texts. `golden/xlg-rules-apply.json` (`app/scripts/golden-xlg-rules-apply.mjs`):
  428 cases over 12 functions (12 refusals): the synthetic library and contract through the app state builder, hand-made edges, 30 seeded
  rounds (seed 2303). All equal. Inputs are key-sorted (serde_json reads objects sorted; `preserve_order` if a caller needs insertion order).
  Refused where the JS throws a TypeError or goes on with NaN: non-object items, missing core engines / schemes, a value-less option binding,
  a date that is no text, a seed outside 32 bits, a spread or P-value that is no number. `releaseGate` stays in JS (it runs the test vectors).
- RS-XLG.24 (2026-10-24): module `book` = `analysis/xlg/xlgBook.js` (`ripplePreview`, `writebackDiff`, `revisionCompare`) and
  `ntp::trace_ntp` / `ntp::ntp_dependents` = `io/xlsxNtp.js` `traceNtp` / `ntpDependents` (the evaluator now keeps an optional step log
  in Excel's Evaluate order); `book::call` runs any of the five by its JS name. `sequence_check` takes rule `gap` and per-platform
  `exceptions` (skip or own gap) and reports `gap`, as `sequence.js` does (golden `xlg.json` gains 15 cases). `golden/xlg-book.json`
  (`app/scripts/golden-xlg-book.mjs`, the hand-computed cases of test-xlg-book.mjs, the synthetic vessel book, seed 2330): 283 cases
  (5 refusals). All equal. Refused where the JS goes on: a merge label, a name or the sheet that is not text in `writebackDiff`.
- RS-XLG.25 (2026-10-24): modules `weather` = `analysis/xlg/weather.js` (`weatherDowntime`: workable / lost days per act, vessel-row
  carry, moved finish) and `vessels` = `analysis/xlg/vesselUse.js` (`vesselUtilisation`, `simopsWindows`), plus `tracks::transit_leg` /
  `distance_table` = `tracks.js` `transitLeg` / `distanceTable` (XLG-234, F155-F158). `golden/xlg-vessels.json`
  (`app/scripts/golden-xlg-vessels.mjs`, synthetic PF-01.. codes only): 175 cases (hand-computed campaign, edges, 30 seeded synthetic
  campaigns per function, seed 5150; 9 refusals). All equal.
- RS-XLG.26 (2026-10-24): module `std_reports` = `analysis/xlg/stdReports.js` (XLG-160..164: `reportSet`, `reprint`, `recordFinal`,
  `changedSince`, `spreadOn`, `assetField`, `momHse`, `momCarry`, `dprNumber`, `nextDpr`, `onBoard`), run through `std_core::call`. 56 cases
  added to `golden/xlg-std.json` (the synthetic stdDemo.js report set, spread, asset table, HSE, carry-over and equipment register, hand-made
  edges, 12 seeded report rows on seed 1212). All equal. Not matched where the JS coerces: a text use or stock count (string concatenation),
  key order inside an object value in `changedSince` (JSON.stringify is order-sensitive, the port compares values), a non-text date.
- RS-XLG.27 (2026-10-24): `std_reports` adds `momHealth`, `readForecast`, `momWeather`, `signTable`, `momCargo`, `momBullets`, `momAob`
  (XLG-160, 162, 163); `std_core::sign` takes the role set (`roles`, default prepared / reviewed / acknowledged; HLV prepared / OIM / CSR)
  and adds signatures to the ones already on the revision (a role signed again is replaced). 32 cases added to `golden/xlg-std.json`
  (29 new, 3 more `sign`; synthetic stdDemo.js health, forecast, limits, cargo, subcontractor and AOB data plus hand-made edges). All equal.
  Not matched where the JS coerces: a text quantity or tonnage in the cargo sums (string concatenation).
- RS-XLG.28 (2026-10-24): module `ocr` in `solvarium-field` = `io/fieldPdf.js` `inkOf` (share of dark pixels in a rect, clipped) and
  `ocrPlan` (XLG-108: OCR zones with text, confidence and ink; blank pages dropped, signature zones counted by ink and never read, CoA number
  from the file name). 62 cases added to `golden/xlg-field.json` (hand-made pages, rects, greys, see-through and short buffers, CoA name edges,
  12 seeded pages and plans on seed 1011 after the gate cases). All equal. Not ported: page rendering and text recognition (pdf.js and
  tesseract.js in the browser), `rectOf`, `zonesFor`, `ocrScan`. Limit: `clean` splits on Rust whitespace, which lacks the JS-only U+FEFF.
- RS-XLG.17 (2026-10-21): module `dsv_health` = `analysis/xlg/bookHealth.js` (`readTemplate`, `bookHealth`, `fixOps`, `decide`,
  `reportSheet`; reuses `dsv_log::day_check`, `dsv_revisions` sheet names and `dsv_registers::merge_variants`). 25 cases in
  `golden/xlg-dsv.json` (1 refusal): `readTemplate` on the full synthetic book once, the other cases on a slim copy (Logbook cut to
  250 rows; moved tables, missing sentinel) and two small hand-made books (anchors, cell kinds, CF references, shapes, unchecked and
  dead links); the golden grows to 3.2 MB. All equal. Refused where the JS coerces or throws: a list or an object where a text is read,
  a row that is no list, a pivot `cacheRows` that is no number, a non-number log `end` on a non-empty log, a fractional column or
  `maxCells`, a non-number End row in `fixOps`. An End formula that reads its own row or one above gives `endRef` 0 and joins the
  `end` finding (renamed 'End formula not on the next Start') in both; it made the JS `dayCheck` throw before.
- RS-XLG.17 follow-up (2026-10-24): `readTemplate(book, { sheet })` reads the activity table of the sheet named (any name, hidden or
  not; XLG-24 folder import reads every sheet of every book this way); 5 more cases in `golden/xlg-dsv.json` (a bracketed cut-off, a
  sheet with no header, a hidden one, an unknown name, `sheet: null` = the default). All equal; the other golden files are byte-identical.

## PLG: engine extensions in Rust

- PLG-062 (2026-10-25): `solvarium-rule-priority`, a WebAssembly `priority.rule` (scalar ABI `rule_reset / rule_set / rule_run /
  rule_key`, no imports). `golden/rule-priority.json`: keys equal the JS `RULES.workFirst` on 3 cases (j30 32, j120 122,
  construction 30); `npm run test:plg-wasm-rule` runs the built module in the app's fuel-metered host.
