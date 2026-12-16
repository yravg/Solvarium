# Fix Live Production WASM CSP (`deploy/serve.mjs`) & Desk WASM Build (`desk-update.sh`)

## Continue prompt

```text
Repo: yravgSolvarium, branch: fix/wasm-csp-desk-build (off origin/main 3f2209ee1).
Read docs/handoff/wasm-csp-desk-build.md first.
All repo CSP fixes, regression tests, and live deploy/serve.mjs Playwright E2E checks are complete.
Next step (host-only, outside git): apply the one-line build-engine-wasm.mjs addition to /Users/ricodmarlon/.local/share/solvarium/bin/desk-update.sh after merging the PR, then confirm https://solvarium.tail314bf8.ts.net/ serves dist/assets/solvarium_wasm_bg-*.wasm and runs F9 / F44 with [wasm].
```

## Summary of Findings & Changes

| Area | Status | Evidence / Details |
|---|---|---|
| `deploy/serve.mjs` page CSP (`script-src`) | done | Added `'wasm-unsafe-eval'` to `contentSecurityPolicy()` `script-src` (line 60); `'unsafe-eval'` and `'unsafe-inline'` remain excluded; `FRAME_PAGE_CSP` remains without `'wasm-unsafe-eval'`. |
| Other HTTP entrypoints (`deploy/caddy/*`, `deploy/netlify/*`, `engine-rs/crates/solvarium-server/**`) | done | Audited: Caddyfiles and Netlify auth edge function emit no CSP headers; `solvarium-server/src/routes/chat.rs:2930` only scopes an isolated chat HTML snippet (`nonce`). No `engine-rs/` changes required. |
| Regression test (`app/scripts/test-deploy-wasm-csp.mjs`) | done | Added focused regression test (`npm run test:deploy-wasm-csp`, auto-discovered into `test:fast` `server` group): 8/8 checks passed against both `contentSecurityPolicy('')` and live `createApp()` HTTP responses. |
| Existing CSP tests updated (`test-security.mjs`, `test-gridcraft.mjs`, `test-bim-engine.mjs`, `test-pdfcraft.mjs`) | done | Updated assertions so `script-src` explicitly allows `'wasm-unsafe-eval'` while still forbidding `'unsafe-eval'` and `'unsafe-inline'` (and `FRAME_PAGE_CSP` still forbids `'wasm-unsafe-eval'`). |
| Live `deploy/serve.mjs` Playwright E2E (`1440x900`) | done | Built WASM (`node scripts/build-engine-wasm.mjs`) + production `dist/` (`solvarium_wasm_bg-DWv_mBaD.wasm`, 3.1M). Confirmed HTTP 200, `0` CSP violations, `0` `pageerror`, `0` console errors, `0` horizontal overflow (`1440/1440`), `F9` stamp `P6 minute CPM [wasm] 1.2.0`, `F44` stamp `Minute Resource Leveling [wasm] 1.2.0`. |
| Host `desk-update.sh` (outside repo, read-only audit) | open (host-only) | See exact one-line host addition below; intentionally not mutated by this PR. |

## Exact Host `desk-update.sh` Finding (`/Users/ricodmarlon/.local/share/solvarium/bin/desk-update.sh`)

Lines 24–26 currently run:
```zsh
if [ $ok = 1 ] && ch app server; then
  (cd app && nice -n 15 node scripts/ocr-assets.mjs --soft >$S/logs/build.log 2>&1; nice -n 15 ./node_modules/.bin/vite build --outDir dist.next --emptyOutDir >>$S/logs/build.log 2>&1 && nice -n 15 node ../deploy/serve.mjs --precompress dist.next >>$S/logs/build.log 2>&1) && ...
fi
```

Two gaps cause the Tailscale desk build to omit `solvarium_wasm_bg-*.wasm` (since `app/src/engine/wasm/pkg` is gitignored):
1. Line 24 only triggers on `ch app server` — it does not rebuild `app/dist` when `engine-rs` changes.
2. Line 25 runs `vite build` directly without running `node scripts/build-engine-wasm.mjs` first (`~/.cargo/bin` is already on `PATH` on line 6).

Recommended host update to lines 24–25:
```zsh
if [ $ok = 1 ] && ch app server engine-rs; then
  (cd app && nice -n 15 node scripts/build-engine-wasm.mjs >$S/logs/build.log 2>&1 && nice -n 15 node scripts/ocr-assets.mjs --soft >>$S/logs/build.log 2>&1; nice -n 15 ./node_modules/.bin/vite build --outDir dist.next --emptyOutDir >>$S/logs/build.log 2>&1 && nice -n 15 node ../deploy/serve.mjs --precompress dist.next >>$S/logs/build.log 2>&1) && ...
```

## Proof Screenshots (`1440x900`, served by `deploy/serve.mjs`)

- `~/Documents/AsideReviews/solvarium-p6-wasm-csp/01-serve-f9-wasm.png` (`P6 minute CPM [wasm] 1.2.0`)
- `~/Documents/AsideReviews/solvarium-p6-wasm-csp/02-serve-f44-wasm.png` (`Minute Resource Leveling [wasm] 1.2.0`)

## Known Unrelated Note

- Full `npm run test:fast` passed 502/715 suites before hanging for >10 min in an unrelated Rust debug check subprocess (`engine-rs/target/debug/solvarium check floats`, 0.0% CPU), which was cancelled per coordinator direction. All CSP, security, rules, design-tokens, typecheck, prd-record, server-group, and `test:engine-wasm` (867/867) gates passed 100%.
