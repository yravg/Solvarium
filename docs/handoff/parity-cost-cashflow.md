# F64 cost accounts and cashflow

## Continue prompt

> Open yravg/Solvarium on yravg/parity-cost-cashflow. Read this file, app/src/workspace/windows/CostLedger.tsx and engine-rs/crates/solvarium-fields/src/cashflow.rs. Rebuild WASM before Vite. Run the checks below with Node 24 and Aside.app only. Review a real multi-calendar schedule against an independent source when available. Keep protected project data outside git and leave Gantt, interchange and EVM implementation files alone.

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 16755e0 | F64 Cost accounts & cashflow uses the F213 expense register, reads P6 expenses and F32 scheduled costs and includes activity expenses in the existing F64 funding and cash reports. |
| Done | 16755e0 | Weekly and monthly totals, saved daily baseline, caps and highlighted gaps, CSV and Excel table downloads and A4 through A1 chart and table previews passed on the built app. |
| Done | 16755e0 | Monthly spend uses calendar and curve weights. Cost allocations now use Track 2 progress precision. A5 at 28.57% gives earned value 23,339.814 across the fixture and remaining spend 199,530.186. |
| Part open | 16755e0 | Independent source reconciliation, physical printing, hosted accounts, physical devices and translations of the new English panel remain unchecked. |

## Repeat

From the repository root with Node 24, wasm32-unknown-unknown and wasm-bindgen 0.2.130 installed, run

```sh
(cd engine-rs && cargo clippy --release -p solvarium-fields --all-targets -- -D warnings && CARGO_PROFILE_RELEASE_STRIP=none cargo test --release -p solvarium-fields)
cd app
npm ci
node scripts/build-engine-wasm.mjs
npm run typecheck && npm run test:ts-ratchet && npm run test:design-tokens && npm run test:rules && npm run test:dead
npm run test:cost-actuals && npm run test:cost-control && npm run test:cost-tables && npm run test:funding-cashflow
npm run test:cpm-props && npm run test:engine
npm run build && node scripts/test-parity-cost-cashflow-ui.mjs
```

21 release tests, 47 actuals, 78 cost control, 89 cost table and 80 funding checks passed. The optional Spider probe pack was absent. Release stripping was disabled for the native test rerun because local rust-objcopy lacked libLLVM. Vite reported large chunks and mixed dynamic/static imports.

Aside at 1440×900 and 390×844 used standalone mode via a health capability response. Both verified 19 weeks, A4 splits 50/50, 45/15, 25/75, a 60,019 gap on 29 July 2024, project budget 1,013,630, actual 30, remaining 1,013,600, EAC 1,013,630 and F213 budget 260. Both saved, reloaded, edited and undid a cap. Zero measured ledger control overlaps, horizontal overflow, nonfinite values or page/console errors. Aside canceled default Playwright downloads. Setting Page.setDownloadBehavior to an isolated directory allowed direct inspection of 689-byte CSV and 2,219-byte XLSX downloads on both runs.

The extra test:ui-props command launched default Playwright Chromium before timing out on auth. Avoid that launcher under Aside-only instructions. The entry check requires the development server for window.__wsApp. Its isolated Aside rerun passed against Vite dev with the following command while the server was running on port 33188. The rest of Bombadil was not run.

```sh
sed "s@chromium.launch()@chromium.launch({executablePath:process.env.HOME+'/Applications/Aside.app/Contents/MacOS/Aside'})@" scripts/test-property-entry.mjs | UI_URL=http://127.0.0.1:33188 node --input-type=module
```

## Decisions

Use a saved F64 cost snapshot for the dashed baseline. F209 and EVM math remain independent. Caps are reporting thresholds by ISO Monday or calendar month. Resource charges are additional expenses at a captured unit rate and quantity, so avoid entering costs already included by F32. The new ledger requires the Rust WASM build. Keep this report separate from schedule constraints unless the owner requests automatic rescheduling. Root AGENTS.md was under another active claim.
