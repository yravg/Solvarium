# Track 11 · MS Project progress

> Continue prompt
>
> Resume yravg/Solvarium on yravg/parity-msp-progress. Read AGENTS.md, this handoff and docs/qa/msp-progress-replay-2026-12-29.md. Obtain a public desktop-saved MPP/XML pair with explicit actuals, a status date and an interruption. Compare field-map decoding and exact minute endpoints, then run the checks below on Node 24 and Aside. Respect coord claims and leave Spider Gantt files alone.

| Status | Change | Evidence |
|---|---|---|
| Done | Rust test prerequisite f303fc7dc (#212) | Forensics fixture now initializes out_of_sequence. |
| Done | 33d101794, 110ac0dec, e46490469, c52c080de | Separate duration and physical percentages, preserve actuals and Stop/Resume, project the worked portion through the calendar when needed. Both Rust regression tests passed. |
| Done | 347687891, 9089a7446, 3994b9c7a | Synthetic MPP14 fixed fields reach the active task and four remaining days. |
| Done | 6481e8190, 0abe15f03, 5341f5da9 | F9 used a numeric data-day index as an ISO date and counted the exclusive finish as the last worked date. The imported origin and finish label now agree with the Gantt. Two clean Aside runs per width. |
| Part open | Native binary coverage | The binary reader exposes actual dates, duration and physical progress and remaining duration. Its upstream project output lacks StatusDate and task Stop/Resume. The mapper accepts a supplied statusDate. Use XML for those fields until a native fixture verifies the binary mapping. |
| Open | Multiple interruptions and vendor verification | A single Stop/Resume is supported. Arbitrary SplitParts and native Project installation checks remain open. |

The [matrix supplement](../qa/msp-progress-replay-2026-12-29.md) is separate during the Spider integration window. AGENTS.md was claimed by another worker. No deployment. Track 3 commit 5a62a2da7 merges cleanly in both MSP files. Its independent run-tests.mjs conflict with main belongs to #214.

Run from the repo root with Node 24 and a matching wasm-bindgen CLI.

```sh
(cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release)
cd app
npm ci
node scripts/build-engine-wasm.mjs
node scripts/test-parity-msp-progress.mjs
node scripts/test-parity-cpm-engine.mjs
AIRL_P6_DIR="$PWD/public/uploads/demo-files/solvarium-p6" node scripts/test-p6-golden.mjs
AIRL_P6_DIR="$PWD/public/uploads/demo-files/solvarium-p6" node scripts/test-p6-golden.mjs --js
npm run test:engine && npm run test:cpm-props && npm run test:g:io
npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules
npm run build && node scripts/test-parity-msp-progress-ui.mjs
```

All passed locally. Rust reported 410 passed and two ignored. IO passed 47 suites. Existing rust-objcopy libLLVM stripping warnings and Vite mixed-import warnings remain. Finish the build before starting the UI test because replacing chunks during preview caused 404s on the second page.

The vendor input is [tsmpp](https://github.com/Tensor-Estate/tsmpp) at 4065afd0fa2cd4eeaeeb8e8efd6e631b6d4f71c3. In a clean checkout apply app/vendor/tsmpp/progress.patch from Solvarium using git apply. From that checkout run Solvarium's app/node_modules/.bin/esbuild src/parse-mpp.ts --bundle --platform=neutral --outfile=/path/to/Solvarium/app/vendor/tsmpp/parse-mpp.js. The synthetic fixture uses the upstream test builder with a 52-byte first block. Low IDs 41, 42, 31, 32 and 1119 at offsets 32, 36, 40, 44 and 46 carry the start, absent finish, 19200 tenths of a minute, 50 and 37.
