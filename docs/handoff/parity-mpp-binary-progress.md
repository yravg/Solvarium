# Track 13 · Binary MS Project progress

> Continue prompt
>
> Open yravg/Solvarium on `yravg/parity-mpp-binary-progress`. Read `AGENTS.md`, this file, and `docs/handoff/parity-msp-progress.md`. Rebuild WASM before Vite or the interchange tests. Re-run the MPP unit and Aside scripts below on Node 24. Use a Project file with a nonstandard assignment calendar to extend binary split coverage. Preserve the three exact timestamps in the synthetic fixture, both recorded and F9 dates, 45/45 CPM networks per engine, and all 2,260 P6 recorded date comparisons per engine.

| State | Change | Evidence |
| --- | --- | --- |
| Done | Read MPP14 Status Date and task Stop/Resume using the OLE property stream and task field map | Rust CFB regression plus WASM field and timestamp assertions. The public `mpp14header.mpp` status date is 2006-08-01 17:35. |
| Done | Recover split parts from assignment timephased actual and remaining work | The synthetic binary has three periods on a progressed activity. The public `mpp14splittask.mpp` has five periods across two activities, and an unset Status Date. |
| Done | Replay binary actuals, interruptions and remaining work through the minute CPM | Both backends returned actual start Feb 9 at 08:00, restart Feb 13 at 08:00, and finish Feb 19 at 17:00 for the synthetic activity. |
| Done | Wire binary MPP into the F16 import wizard and keep recorded dates relative to the file origin | F16 reads the original binary with the WASM decoder loaded, including when the CPM engine is set to JavaScript. |
| Done | Keep the Gantt responsive with imported split bars | Aside reproduced a renderer stall when the split overlay reacted to its own child changes. The observer now ignores those mutations. |
| Done | Verify desktop and phone import | Aside passed at 1440×900 and 390×844 with matching recorded and F9 dates, correct progress, all three parts, and zero console errors, page errors, overlap, or page overflow. The phone verifies dates in the full Gantt and split geometry in Simple Gantt. |
| Part open | Calendar and format coverage | The binary adapter still uses the Standard Monday–Friday calendar. Timephased profiles whose endpoints disagree with that calendar fall back to the stored assignment span. Custom working weeks, exceptional resource hours, earlier binary formats, and native Project authoring were outside the verified coverage. |

The base task reader remains responsible for names, IDs, dependencies, and core progress. The Rust side supplies the Status Date, task Stop/Resume, and work-part dates. It treats overlaps and regular nonworking breaks as continuous work and leaves interruptions in a dedicated minute calendar for F9. The activity also retains the source part timestamps and day-grid `segments`. Binary imports used through synchronous callers without WASM can still read base fields and need a loaded WASM module for native dates and parts.

The base tested was `4f3e436a2`. Rust release tests reported 418 passed and two ignored. Rust formatting and Clippy, the WASM build, all requested Node gates, and the 48 IO suites passed. The MPP suite passed 23 assertions with the public fixtures available. The CPM matrix passed 45 networks on each of Rust, WASM, and JavaScript. The P6 golden run matched 2,260 dates in each of WASM and JavaScript. The build still emits the existing Vite mixed-import warnings. macOS still emits the existing `rust-objcopy` missing-`libLLVM` warning when stripping release artifacts.

## Fixtures and checks

`app/scripts/fixtures/mpp-split-progress.mpp` is generated from a clean-room CFB fixture. Its Status Date is Feb 12, Stop is Feb 10, Resume is Feb 13, and duration and physical progress are 40% and 37%. Three days remain. The fixture is reproducible from `mpp_tests.rs`. The two separate desktop-saved samples are from [MPXJ's public test data](https://github.com/joniles/mpxj/tree/92faa9a8697b1e47f92c7e1cb59920b776b74266/junit/data). Set `SOLV_MPXJ_DATA` to that directory for the optional real-file assertions.

Run from the repo root with Node 24 and the pinned wasm-bindgen CLI.

```sh
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release)
node app/scripts/build-engine-wasm.mjs
node app/scripts/test-mpp.mjs
node app/scripts/test-parity-cpm-engine.mjs
AIRL_P6_DIR="$PWD/app/public/uploads/demo-files/solvarium-p6" node app/scripts/test-p6-golden.mjs
AIRL_P6_DIR="$PWD/app/public/uploads/demo-files/solvarium-p6" node app/scripts/test-p6-golden.mjs --js
(cd app && npm run test:engine && npm run test:cpm-props && npm run test:g:io && npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run build)
node app/scripts/test-parity-mpp-binary-ui.mjs
```
