# Item 335 baseline gates

> **Continue prompt**
>
> In `yravg/Solvarium`, read this handoff on `yravg/repair-registry-and-property-baseline`. Test the baseline against its exact main ancestor, then apply the same commits under PR #307 and verify the integrated head. Use Node 24, a clean Aside.app context, and one build or full suite at a time. Preserve the original traces and the registry checker. Confirm green release gates and the desk's current base before any guarded merge or update.

| Item | State | Evidence |
| --- | --- | --- |
| Registry manifest | Repaired | All 789 stale references map to 530 existing same-stem TS/TSX files. The unchanged registry checker validates all 486 records. Record IDs, statuses, test names, and F-numbers remain unchanged. |
| Toolbar comparison assets | Re-encoded | Both boards embed the same 1024 × 768 Old UI PNG. Its compressed base64 spelling matched the clean-room text scan. The decoded capture is the Riverside Depot demo. One lossless PNG re-encoding per board preserves every RGB pixel, the six native-size captures, the font, and all board markup and behavior. |
| Original replay archives | Historical divergence | Both original trace files retain their hashes and are stored under the local Solvarium item 335 evidence directory, `0b76fcef9/traces`. |
| Refreshed replay | Verification required per revision | Scripted states re-create each missing precondition and use strict Bombadil replay of each freshly captured scripted trace. Separate randomized coverage and console, focus, duration and data-loss assertions remain in the gate. |
| Release | Held pending exact integrated gates | Option A belongs to PR #307. Check the current desk base against `origin/main` before considering the guarded update. |

## Why the original traces diverged

- `fail-1798637164151.trace` contains 263 states. It recorded a Vite WebSocket error at the final state. Strict replay on the earlier baseline could not find Inspector Tags, and the earlier Option A revision could not find the Simple Resources tab.
- `fail-1798637464369.trace` contains 222 states. It recorded the same transport error at the final state. Strict replay on the earlier baseline could not find the Activity Centre overflow toast, and the earlier Option A revision lacked the import file control expected by its next action.
- Those are exploratory traces tied to particular transient panels, notifications and routes. Neither chose New UI. The new script places the demo in the expected view, creates its own notifications, requires the folded toast and Activity Centre contents, visits Simple Resources and Inspector Tags, checks the rejected malformed file and unchanged schedule, and returns to the grid after a real reload. The original exploratory assertions remain active.
- Default Vite in plain Aside accepted a live CSS edit and WebSocket upgrades across reload. Bombadil's CDP document fulfillment failed to establish the dev WebSocket with identical HTML. The local property config removes that WebSocket startup from Vite's development client. It preserves application scripts, the dev-only app handle, page reload, and all console assertions. It does not affect the production build or the ordinary Vite config.

## Verification

Run `npm run test:demo-files` with the existing checker. The board replay is `node docs/design/menu-toolbar-canvas/verify.mjs "$PWD/app/node_modules/playwright/index.mjs" "$HOME/Applications/Aside.app/Contents/MacOS/Aside" <evidence-dir>` from the repository root. The local pixel proof is under the Solvarium item 335 evidence directory, `boards-proof/pixel-proof.json`.

From `app/` with Node 24 and the matching engine WASM generated, run the normal `npm test` gate and `npm run typecheck`. To exercise the property runner with Aside, use `ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" npm run test:ui-props`. The runner starts its own local property server when `UI_URL` is unset. When supplying an isolated accounts server and `UI_URL`, start Vite with `--config bombadil/property-vite.config.mjs`.

Expect the signed-out entry check, the notification-and-navigation scripted case and its strict replay, the existing Undo case and its strict replay, then the 45-second randomized run. Bombadil rejects combining `--exit-on-violation` with `--reproduce`. Replay reports violations and uses a failing exit status for them or for an unavailable recorded action. Keep any new failure trace. The existing hosted test workflow is manually disabled. Hosted browser workflows use Chromium, outside the Aside-only verification scope.
