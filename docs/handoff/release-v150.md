# Solvarium v1.5.0 release preparation

> Continue in `yravg/Solvarium` on `yravg/release-v1-5-0`. Read `AGENTS.md`, this handoff, and `docs/qa/v150-readiness-2026-12-29.md`. Home coordinates the final revision. Confirm PR 211 is merged, bring its integrated base into the release branch, and verify that Spider and the Neon quota fallback remain present. Build the exact release head with Node 24 and Rust 1.99.1, replay the affected Node, Rust, Aside and installer checks below, and keep the PR in draft pending Home’s decision.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Release base | `030c808f4` includes Spider PR 301. Its ancestor `8b6293c86` includes Neon quota fallback PR 297. |
| Open | Planner Journeys PR 211 | GitHub reported an open PR with merge conflicts at `e44941b34`. The F23 boot-storage repair `86013444b` is already in the base. The full PR remains a release dependency. |
| Done | Version and catalog | `e59d3eb44` synchronizes app, Tauri, report and installer versions. The Node 24 release-note gate and Rust server catalog sync check passed. Generator inputs for the Rust catalog matched the checked-in data. |
| Done | Workflow audit | Desktop, web installer and GHCR recipes parsed, accepted `v1.5.0` and rejected a mismatched tag. All three build paths now stage CadCraft before Vite and require the pinned output in `app/dist`. |
| Done | Node and Rust gates | Node 24 rules, typecheck, CPM properties, engine, workspace (21,482 checks), shell, clean-room demos (10,736 tracked files), CadCraft (39 checks) and desktop config/server/updater (29/19/50) passed. Rust 1.99.1 built WASM and the server and MCP sidecars. Their locked release tests passed 193 tests. Desktop format and locked package metadata checks passed. |
| Done | Clean staged Aside smoke | Bundle stamped `e59d3eb44`. The 1440×900 and 390×844 runs each rendered 30 Riverside activities, with 28 desktop and 30 phone bars. F9 produced a completion notice at both sizes. Zero page errors, counted console errors, overflow or measured overlap. The isolated server served 128 docs pages, engine WASM and exact bytes for the CadCraft pin manifest, IFC API and manifold WASM. MCP stdio initialize, tools, health and activities passed. SIGTERM left no running server. |
| Done | Private overlay | Checked and applied a copy of the installed private patch only to a standalone archive checkout. Its distinct bundle built successfully. The Aside held-storage F23 replay created one saved version after boot on remote and local fallback at 1440×900 and 390×844, with zero console/page errors, overlap or overflow. |
| Done | macOS browser launcher | The arm64 DMG passed image checksum validation, ad-hoc signature verification, 1.5.0 plist inspection, CadCraft byte comparison and a separate 1440×900 Aside smoke of the unpacked app. |
| Part open | Local Universal and container build | Universal macOS sidecar binaries built for both architectures. The Tauri bundle build, Aside property replay and container validation were in progress when the review packet was prepared. See the final checkpoint below for outcomes. |
| Part open | Full platform matrix | Windows NSIS/MSI, Inno Setup and portable ZIP, and Linux DEB, AppImage and tarball packaging require matching runners. The local host is macOS. |

## Workflow artifacts

| Workflow | Expected outputs | Release inputs |
| --- | --- | --- |
| `desktop.yml` | Windows NSIS and MSI, macOS universal app and DMG, Linux DEB and AppImage. All carry the app, offline docs and server/MCP sidecars. | Manual build defaults to no publication. A matching tag enables publication into the desktop aliases, `desktop-latest.json` and `SHA256SUMS-desktop.txt`. |
| `release-web.yml` | Windows Inno Setup and portable ZIP, macOS arm64 browser-launcher DMG and tarball, Linux x86_64 tarball and AppImage. | Manual build defaults to no publication. A matching tag enables publication into the browser-launcher aliases, `latest.json` and `SHA256SUMS.txt`. |
| `docker-publish.yml` | GHCR Rust server image with pinned WASM, CadCraft, docs and an unprivileged runtime. The release workflow passes the package version to the Rust server. | Both entry points publish. Use a local Docker build for review. A matching tag adds the version and `latest` aliases. |

Both installer workflows can attach assets to the same release. Verify both manifests and every expected platform asset after both jobs complete. Actions currently lists no repository secrets for Windows code signing, Apple signing/notarization or the signed updater feed, and no Actions repository variables. Confirm signing coverage with Home before release. The historically successful v1.4.0 jobs were [desktop](https://github.com/yravg/Solvarium/actions/runs/52287179031), [web installers](https://github.com/yravg/Solvarium/actions/runs/52287179087) and [GHCR](https://github.com/yravg/Solvarium/actions/runs/52287179073).

## Final candidate checks

1. Verify the merged form of PR 211 is an ancestor of the final candidate. Confirm the actual PR merge SHA and re-run the production build, Aside staged E2E and held-storage F23 replay. Reuse the feature evidence when the tested code and inputs match. Obtain a fresh private-overlay apply and build result against the integrated candidate.
2. In `app/`, use Node 24, run `npm ci`, `node scripts/build-engine-wasm.mjs`, `npm run build:cadcraft` and build with `SCHEDMATE_COMMIT` set to the candidate SHA. Run `node scripts/build-cadcraft.mjs --check-dist` and `node scripts/gen-server-rs-data.mjs --check`. Build both sidecars with `cargo build --locked --release -p solvarium-server -p solvarium-mcp` from `engine-rs/`, then run `node scripts/test-v150-readiness-e2e.mjs` from `app/`.
3. Run native macOS build and lifecycle checks on the staged bundle through `installer/mac/build-desktop-app.sh --universal --skip-web`. Verify Intel and arm64 on the app and both sidecars and inspect the DMG. Use the two nonpublishing installer jobs if Home authorizes hosted runner use. Run the container gate with `DEPLOY_TEST_DOCKER=1 npm run test:deploy` on the candidate.
4. Before the release decision, resolve Windows and Linux packaging, review the prerelease version date and PR 211 notes, and confirm signing requirements. Leave tags, publication, merging, the installed app and the desk for Home.

Local transcripts are under `$HOME/.local/share/solvarium/v150-leviathan/`. The overlay input is the existing desk patch at `$HOME/.local/share/solvarium/bin/simple-private.patch`. Read `private-build-location` in the transcripts directory for the isolated overlay checkout. Its sources, bundle and test data stay outside git.

Vite reported existing mixed imports and large chunks. The local Rust toolchain warned that `rust-objcopy` could not load `libLLVM.dylib` while stripping debug information. The release server/MCP build and tests completed. One auxiliary installer smoke defaulted to Playwright Chromium before the browser choice was confirmed. It was excluded from browser evidence and repeated with an Aside-only temporary runner.
