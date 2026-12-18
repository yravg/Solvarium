# Half-Baked Features Sweep Handoff (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/half-baked-sweep.md` and `docs/qa/half-baked-backlog-2026-12-18.md` first. Next step: if desired, address item #9 (signed-in desk console noise: 501 on `/api/agents/cli` and 404 on missing `/api/orgs/1/records/session/u.<id>`) in `engine-rs/crates/solvarium-server/`. Checks: `node app/scripts/test-half-baked-p1.mjs`, `node app/scripts/test-half-baked-p2.mjs`, `node app/scripts/test-half-baked-p3.mjs`, `npm run test:design-tokens`, `npm run test:rules`, `npm run typecheck`, `npm run build` (and `cargo test --release` + `cargo clippy --release --all-targets -- -D warnings` if Rust touched).

## Status

| Item | State | PR / Commit | Evidence |
|---|---|---|---|
| Full live crawl (209 `F`/`U` screens, 22 tabs, Simple/P6, mobile `390×844`) | done | `#114` (`636875ce5`) | `docs/qa/half-baked-backlog-2026-12-18.md` — 0 pageerrors, 0 console/HTTP errors in `/demo/`, 0 overflow, 0 unclosable dialogs |
| P1 #1: `F212` Benchmark 61 raw `ws.bench.*` keys | done | `#114` (`636875ce5`) | `benchmark.json` converted to `{en, id}`; `test-half-baked-p1.mjs` PASS; live Playwright verified `hasRawKey: false`, `Engine Benchmark` + `Run all suites` rendered |
| P1 #2: `U02` Windows & Layouts raw `ws.wm.zone_home` key | done | `#114` (`636875ce5`) | Added `ws.wm.zone_home` (`home` / `beranda`) to `w1.json`; live Playwright verified `hasRawKey: false` |
| P1 #3: Header Layout `Auto` (`ws-glayout-auto`) no-op button | done | `#114` (`636875ce5`) | Wired to `gApply('')` in `ShellChrome.jsx:209`; live Playwright verified Planner -> Auto toggle restores check mark |
| P2 #4: Model ribbon unwired buttons (`skedy`, `ingantt`, `bimzones`) | done | `#116` (`2b4e52b05`) | Wired to `F217`, `F194:generate`, `F187:viewer` (`50/50` Model views built); `test-ribbon-model.mjs` + `test-half-baked-p2.mjs` PASS |
| P2 #5: `Teams` (`teamchat`) empty "Coming soon" dead-end | done | `#116` (`2b4e52b05`) | Upgraded to `Preview` badge + working `Open Schedule Chat (Skedy)` (`F217`) and `Open Community` buttons; live Playwright verified click opens `F217` |
| P2 #6: `F171` Add-ins `Research` card "Coming soon" label | done | `#116` (`2b4e52b05`) | Updated `ws.plgstore.coming_soon` to `Preview` / `Pratinjau`; `test-plg-store.mjs` 97/97 PASS |
| P2 #7 & P3 #8: Reports `track R3` & BIM Studio `stage B3 (row BIM-xxx)` tooltip jargon | done | PR 3 | Replaced internal codes in `rpt.json` and `bim.json` with plain-English `Preview — planned for a future release`; `test-half-baked-p3.mjs` PASS |
| P3 #9: Signed-in desk console noise (401 `/api/auth/me` on `/login`, 501 `/api/agents/cli`, 404 missing `session/u.<id>` / `setting/u.<id>` / `scenario/live.<cid>`) | done | `docs/handoff/desk-api-noise.md` | Rust + Node optional probe support (`x-solv-optional-auth: 1`, `?optional=1`), Node `/healthz` `localCli`, `account.js` & `remoteStorage.js` quiet probes; 0 console errors on `/login` and signed-in desk |

## Live Deployment Proof
- Deployed to `https://solvarium.tail314bf8.ts.net/` via `/Users/ricodmarlon/.local/share/solvarium/bin/desk-update.sh`.
- Verified HTTP `200`, `0` `pageerror`, `0` console errors, `0` horizontal overflow at both `1440×900` and `390×844`.
- What was not checked: signed-in admin-only `F177` (Community moderation, `minRole: 'admin'`) was skipped by the guest `/demo/` crawl by design.
