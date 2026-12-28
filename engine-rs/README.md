# engine-rs: the Solvarium scheduling engine in Rust

A port of `app/src/engine/engine.js`, in small verified slices. The JavaScript engine is the reference:
every Rust result must equal the JavaScript one exactly. The React app runs it by default since RS-WASM.3 (`app/src/engine/engineApi.js`); `?engine=js` in the URL or
`localStorage['airl.engine'] = 'js'` opts out, and the JS engine answers whenever the Rust port refuses or is not loaded yet.
The UI stays React; the desktop app will be a Tauri 2 shell around the same build (RS-DESK); egui was cancelled 2026-10-17.

## Commands

From `app/`:

- `node scripts/test-engine-rs.mjs` (`npm run test:engine-rs`): golden files current, `cargo fmt --check`,
  `cargo clippy -D warnings`, `cargo test`, `cargo doc` with `-D warnings`. Skips (exit 0) when no `cargo` is found on PATH or in `~/.cargo/bin`.
- `node scripts/build-engine-wasm.mjs`: release build of `solvarium-wasm` for `wasm32-unknown-unknown`, then `wasm-bindgen --target web`
  into `app/src/engine/wasm/pkg/` (gitignored, never committed; the app builds and runs the JS engine without it). Needs
  `rustup target add wasm32-unknown-unknown` and `wasm-bindgen` at the crate version (`=0.2.130`): `cargo install wasm-bindgen-cli
  --version 0.2.130 --locked`, or the release binary (Windows-gnu has no `dlltool` for the cargo install).
- `node scripts/test-engine-wasm.mjs` (`npm run test:engine-wasm`): builds the package, then every `golden/cpm.json` case,
  construction, j30 and j12051_2 through `engineApi.cpm` must equal `solveCPM` (values, Sets, Int16Arrays, key order); the
  fallbacks (constraint, solver options, odd calendar, package missing) answer with JS. Skips (exit 0) without the tools.
- `node scripts/gen-engine-golden.mjs`: rewrite `golden/*.json` from the JS engine (`--check` compares only).

From `engine-rs/`: `cargo test`, `cargo run -p solvarium-cli -- rng 42 5`.

### Desktop app (RS-DESK, Windows, macOS, Linux)

Linux bundles are `deb` and `AppImage`, built unsigned on ubuntu-22.04 by `.github/workflows/desktop.yml`. Window frames per OS: `app/src/design/DESIGN.md`.

`crates/solvarium-desktop` is a Tauri 2 window around the same React build (`app/dist`). It is excluded from the workspace, so
`cargo clippy --workspace` and `npm run test:engine-rs` never need WebView2, webkit2gtk or the MSVC toolchain. Needs: the MSVC
toolchain (`rustup override set stable-x86_64-pc-windows-msvc` in the checkout; the GNU one does not build it), VS 2022 Build Tools
with the C++ workload, WebView2 (part of Windows 11) and the Tauri CLI (`cargo install tauri-cli --version "^2" --locked`).

- Build: `node scripts/build-engine-wasm.mjs && npm run build` in `app/` (which also generates `site/docs-dist/` via `postbuild`), then the native Rust sidecar (`node engine-rs/crates/solvarium-desktop/sidecar/build.mjs`), then `cargo tauri build` in `engine-rs/crates/solvarium-desktop/`. Output: `target/release/solvarium-desktop[.exe]` and installers under `target/release/bundle/` (`nsis/`, `msi/`, `macos/Solvarium.app`, `dmg/`, `deb/`, `appimage/`). On macOS, `bash installer/mac/build-desktop-app.sh --install` automates the full build, ad-hoc Hardened Runtime signing, and `/Applications/Solvarium.app` install, and `node installer/mac/test-desktop-app.mjs --app /Applications/Solvarium.app` runs end-to-end verification.
- Run against the dev server: `npm run dev` in `app/` (port 33033), then `cargo tauri dev` in the crate.
- Local API (RS-DESK.2 / RSF-22): the window runs on the native Rust `solvarium-server` sidecar on `127.0.0.1` (port kept in
  `%APPDATA%/com.solvarium.desktop/server-port` on Windows or `~/Library/Application Support/com.solvarium.desktop/server-port` on macOS, log `server.log` there), serving `dist/` and offline `docs/` from the app's resources; keys stay in that data dir. Project folders: put
  `library.json` (`{ "folders": ["..."] }`) there. Without the sidecar the window keeps the bundled start page.
- Updates (RS-DESK.3, signed since RS-DESK.4): build with `SOLVARIUM_UPDATE_FEED=https://<server>/v1/apps/release_info` and
  `SOLVARIUM_UPDATE_PUBKEY=<release public key>`; the app then offers a newer `solvarium` release from that feed (DEPLOY.md section 10) only
  when its entry carries the release key's signature, downloads and checks the Windows installer (size + SHA-256), and on "Close and install"
  runs it and quits. Without both variables the updater is off. Release key: `node sidecar/release-sign.mjs keygen <file outside the repo>`
  prints the public key (repository variable `SOLVARIUM_UPDATE_PUBKEY`); the file's PEM text is the secret `SOLVARIUM_RELEASE_KEY`.
  Losing the private key means every installed app must be updated by hand once; keep a backup offline.
- Start page: the window shows `ui/index.html` until the server answers (after 25 s it names `server.log`); `app/dist` ships once, as the
  server's resources. Tests and support can point the app at another data dir with `SOLVARIUM_DATA_DIR`.
- CI (`.github/workflows/desktop.yml`, manual or a `v*` tag): Rust 1.99.1 pinned, `cargo fmt --check`, `clippy -D warnings`, `cargo test`
  (unit tests in `main.rs`), `cargo audit`, the sidecar binary through `test:desktop-server`, installers for Windows (NSIS, MSI) and macOS
  (dmg), `test:desktop-e2e` on the installed Windows app, Authenticode / Apple signing and notarization when their secrets exist (else
  unsigned with a notice), the signed feed entry when `SOLVARIUM_RELEASE_KEY` and `SOLVARIUM_DOWNLOAD_BASE` exist. Signing identities are
  never committed (`test:desktop-config` checks).
- `npm run test:desktop-config` checks the config without Tauri; `npm run test:desktop-server` runs the sidecar bundle (`DESKTOP_SERVER_EXE=<exe>` the SEA); `npm run test:desktop-update` the updater; `npm run test:desktop-e2e` installs the built NSIS installer silently into a temp folder and runs it (Windows; skips when Solvarium is already installed for this user).

## Crates

| Crate | Holds | Status |
|---|---|---|
| `solvarium-core` | `Mulberry32` (engine RNG), `Calendar` (makeCalendar, addWork, snapStart, minStartForFinish, maxStartForFinish, advanceWork, wdBefore, wdBetween) | done, golden-tested |
| `solvarium-cpm` | `solve_cpm` (solveCPM on plain projects), `topo_order`, `find_cycle`, `Project::from_json` | done, golden-tested |
| `solvarium-airl` | `airl` (serial placement, `opts = {}`), `make_order` (LST, LFT, SLK, ES, MTS, RND), V8's `Array.prototype.sort` for RND, `project_from_json` | done, golden-tested |
| `solvarium-opt` | `compute_costs` (computeCosts), `score_of`, `drag_table` (computeDragTable, CPM and AIRL modes), `from_json` (project + money fields), `Search` (createOptimizer's fast memetic search, `is_fast_project`) | done, golden-tested |
| `solvarium-wasm` | `solve_cpm(json) -> json`, `fields_attrs(json) -> json` (RS-FLD.6), `fields_assign(json) -> json` (RS-FLD.8), `fields_cost` / `fields_finance` / `fields_eva` (RS-FLD.9), `fields_risk(json) -> json` (RS-FLD.10) and the `SearchRun` stepper (RS-WASM.2) through wasm-bindgen (cdylib + rlib; builds on the host too); refusals return `{ error, unsupported: true }` | done, golden-tested |
| `solvarium-sprj` | `read_access`: Spider `.sprj` tables 142 (access rights) and 143 (users) as typed records; passwords and the hash pair are a redacted `Secret`, `User::check_password`; count mismatch = warning | RS-SPRJ.1 |
| `solvarium-fields` | Spider activity fields (Gantt Select fields), one module per family, equal to the JS families: `attrs` (attribute fields, RS-FLD.6), `floats` (float set, RS-FLD.7), `assign` (assignment and team fields, RS-FLD.8), `cost` + `formula` (cost fields and the cost formula evaluator), `finance` (per-activity NPV / IRR / MIRR / payback), `eva` (earned value / earned schedule) (RS-FLD.9), `risk` (Risk analysis fields: three scenarios and Monte Carlo statistics, RS-FLD.10) | RS-FLD.4 (in progress) |
| `solvarium-fuse` | Acumen Fuse metric engine equal to `analysis/quality/fuse.js`: `eval_formula` (Fuse's formula language over a population or one activity), `passes` (metric filters), `eval_metric` (primary, secondary, value, band, highlighted ids), `band_of`; rows from XER, ribbons and display formats stay in JS | RS-FUSE.1 |
| `solvarium-xlg` | Excel Gantt Studio cores equal to their JS: `sequence_check` / `phase_of` / `platform_of` (standard installation order), `remap_names` (defined names follow their bars), `eval_ntp` (the milestone sheet's formulas after a rewrite), `tracks` (`utm_to_lat_lon`, `nmi_between`, `vessel_tracks`: daily vessel positions, transits, SIMOPS), `cd` (CD rules and book import), `dsv` (the DSV book cores by JS name: `dsv_time`, `dsv_gantt` hour Gantt and hour CPM, `dsv_revisions` cut-offs and revision diff, `dsv_log` Logbook and Charter summary, `dsv_registers` spool, punch and deliverable registers, `dsv_dash` Dashboard cells, stale-value check and S-curve, `dsv_health` template reader and workbook health check), `std_core` / `std_dsv` / `std_hlv` / `std_plv` / `std_mom` (report standard v1.0: DPR core, vessel profiles, MOM / POB, `std_core::call` by JS name), `rules` (standards inheritance and rule validation), `rules_apply` (bindings, options, checks, Apply diff / Apply / Unapply, evidence stamp, risk and LD, run over many; `rules_apply::call` by JS name), the HLV book (`field_time`, `field_issue`, `hlv_*`) and the PLV book (`plv_*`); the workbook XML glue and the UTM text parser stay in JS | RS-XLG.5, RS-XLG.11-19, RS-XLG.21-23 |
| `solvarium-field` | Field report cores equal to their JS (rows 10-11): `util` (day and clock helpers), `downtime` (`map_cause`, `downtime_events`, `downtime_summary`: downtime by cause, claims, balance), `gates` (`mws_chain`, `passage_plans`, `handover`, `gate_warnings`, `lookahead`); the file readers, review queue, DPR actuals and POB stay in JS | RS-XLG.9 |
| `solvarium-rule-priority` | PLG-062: a `priority.rule` engine extension in Rust (work content first, key `-(dur x units)`), the twin of the JS sample `RULES.workFirst`; built for `wasm32-unknown-unknown` with a scalar ABI and no imports, fuel-metered by the host (`app/src/plugins/wasmRule.js`); fixture `app/scripts/plg-fixtures/rule-priority.wasm` | PLG-062 |
| `solvarium-cli` | `solvarium rng <seed> [count]`, `solvarium check cpm` / `check floats` (JSON on stdin; the independent check `test:rust-check`) | RS-CLI.2 |
| `solvarium-server` | Rust port of the Node API (`server/`), slice 0: request pipeline of `server/index.mjs`, SQLite layer with the shared `server/db/migrations`, GET /health and GET /api/auth/config; other routes 501 until their slice (docs/roadmap/rust-server.md); `npm run api:rs`, parity gate `npm run test:server-rs` | RS-SVC.2 (slice 0) |
| `solvarium-desktop` | Tauri 2 shell around `app/dist` and offline `docs/` (outside the workspace), native Rust `solvarium-server` sidecar, signed updater | RS-DESK.4 / RSF-22 (CI builds & E2E for Windows + macOS + Linux; ad-hoc macOS signing without Apple cert) |

The memetic search (RS-OPT.3) runs in `solvarium-wasm` too (RS-WASM.2). The Docker image and CI build the package before `vite build` (RS-WASM.3). Planned: `solvarium-wasm` grows with the crates; the legacy
annealing search (`createLegacyOptimizer`) stays in JavaScript while it calls `Math.pow`. Constraints, LOE, splits, ARCL modules and Spider stay in JavaScript.

## Rules of the port

- Golden first: a function is ported only together with the JS output it must reproduce.
- Stable sorts only (`sort_by`, never `sort_unstable`); `Vec` / `BTreeMap`, never `HashMap` iteration order.
- Integer days stay integers; the RNG is `u32` wrapping arithmetic.
- No `unwrap()`, `expect()`, `panic!`, `dbg!` or `todo!` in library code (clippy `deny`, RS-GATE.8), no `unsafe` (`forbid`).
- The whole standard (cards, Rust work, the gate, JS / UI features): `.claude/skills/rust-standard/SKILL.md` and its sub-skills.

## Tracking codes (Hub cards and commit footers)

The scheme follows the rust-lang/rust practice: one long-lived **tracking issue** per area (their `A-*` area
labels and `C-tracking-issue`), and every change references that issue instead of opening a new number.

- **Card = area, never renumbered.** One Hub card per area: `RS-CORE`, `RS-CPM`, `RS-AIRL`, `RS-OPT`, `RS-WASM`,
  `RS-CLI`, `RS-SPRJ` (Spider `.sprj` reader), `RS-FLD` (Spider activity fields), `RS-FUSE` (Acumen Fuse metrics), `RS-GATE` (golden files, fuzz, CI), `RS-SVC` (server services for the desktop app: release feed),
  `RS-DESK` (desktop app, Tauri), `RS-LAUNCH` (launcher). The UI stays React (Rust UI in egui cancelled 2026-10-17).
- **Change = area + running number.** Each landed change gets the next number inside its area:
  `RS-CORE.1`, `RS-CORE.2`, ... The commit body ends with `PRD: RS-CORE.2`. A later fix to calendars is
  `RS-CORE.3`: it continues the same card, it does not open a new one.
- **Changelog per area.** `CHANGELOG.md` has one section per card; each entry starts with its code.
  To find the next number, read the last entry of that section.
