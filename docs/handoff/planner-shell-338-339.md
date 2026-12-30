# Planner workflow stages and quick Settings

> **Continue prompt**
>
> In `yravg/Solvarium`, check out `yravg/fix-item-3-shell` and read this handoff. Review the two item commits over landed main `ed8ede3d6`, which contains toolbar PR #308 and the F102 drag fix. Run the Aside shell matrix and the trust-ladder gates below if the code or base changes. Verify the pinned merge parents and tree before using the desk updater, and retain the last-good web build for rollback.

| Item | Status | Evidence |
| --- | --- | --- |
| 338 · Workflow stages | Implemented in `3406923ff` | The shared WorkflowBar renders nothing, including the nav, stage row and toggle. The stage component, command routing, saved collapse state and unit tests remain available. |
| 339 · Quick Settings | Implemented in the following commit | Quick Settings still opens All settings. General owns its existing interface-version control. Old and New UI survive reload with the existing preference key. Aside also exercised the SDPM, P6 Classic and Solvarium display modes. |
| Landed main | Integrated `ed8ede3d6` | Aside passed the ten Option E toolbars, SDPM center restoration and F102 floating drag recovery. The workspace unit suite passed all 268 checks. |
| Private overlay | Isolated verification passed | The desk's installed patch SHA-256 was `211d2d21c0c63941ae0d3b9ae42fe8199d8b86b1ee6d743defd1d86ad931e585`. It applies unchanged to this candidate. Aside passed the full matrix and the private Simple workbench's Full toolbar at 1440 × 900. |
| Gantt View lens | Baseline warning repaired in a separate commit | The previous styles mixed `font` and `fontWeight`. React warned when deselecting a choice and the computed weight drifted. One shorthand now supplies both weights. Aside reproduced the warning on `ed8ede3d6` and verified both directions after repair. |
| Toolbar baseline | Four landed fast-gate failures repaired separately | Optional local storage now defaults to the existing SDPM toolbar. Resource captions use the localization table. Navigation assertions recognize the split toolbar while still checking placement and scroll dependencies. The four affected gates, storage-denied Aside case and ten-menu replay passed after repair. |
| Desk | Guarded rollout | Verify the final merge parents and tree before running the guarded updater. Check the served build and use write-blocked Riverside demo contexts for Aside smoke. |

## Replay

Use Node 24 and an engine WASM package built from the current engine sources. Start the worktree preview on an unused port.

```sh
cd app
npm ci
SOLV_ACCOUNTS_TAILNET=1 npm run dev -- --host 0.0.0.0 --port 41838 --strictPort
```

From a second terminal in `app/`:

```sh
export ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside"
export UI_URL=http://localhost:41838
export SHELL_EVIDENCE_DIR="$HOME/handoffs/solvarium-shell-338-339/public-after"
node scripts/test-core-screens-wf-ui.mjs
node scripts/test-core-screens-wf.mjs
node scripts/test-skin-ui-caption.mjs
node scripts/test-workspace-center-ui.mjs
SOLV_URL="$UI_URL/" SOLV_ASIDE_EXECUTABLE="$ASIDE_EXECUTABLE" node scripts/test-nav-option-e-ui.mjs
node scripts/test-ws-w1.mjs
SHOT_DIR="$SHELL_EVIDENCE_DIR/lens" node scripts/test-gantt-lens-ui.mjs
npm run test:design-tokens
npm run test:rules
npm run typecheck
npm run test:cpm-props
npm run test:engine
npm run build
npm run test:fast
```

Run `npm run test:ui-props` with the same Aside binary and `UI_URL` set to a separate Vite server started with `--config bombadil/property-vite.config.mjs`. Use `--before` on the shell script against a baseline build with both original controls for screenshot pairs. To repeat private verification, export an isolated source tree at the exact candidate, apply the installed overlay patch to that copy, build and serve on its own port. Use only the disposable Riverside demo in this replay. The guarded updater and private patch live under `~/.local/share/solvarium/bin/`.

## Evidence and limits

Aside at 2040 × 945, 1440 × 900 and 390 × 844 checked real Riverside Gantt rows and bars, the Reports Pack control, the absence of the stage nav, row and toggle, and contiguous shell geometry. Removing the strip moved the workspace up 46.94 px on desktop and 55 px on phone. Both regressions failed at the intended assertion before their respective fixes. The browser suite also exercised opening full Settings from quick Settings, toggling both UI versions, reloading and sending synthetic feedback to the local fallback.

Screenshots and logs are in `~/handoffs/solvarium-shell-338-339/`. Compare `public-before/`, `public-before-339/` and `public-after/`, or use `private-before/` and `private-after/`. The supplementary phone Settings detail repositions the popover solely for visibility in the capture. The header clips the ordinary phone popover on both revisions. The regression activates All settings via the keyboard at phone width. Physical phone touch remains unchecked.

Both builds completed with the existing Vite warning for chunks above 800 kB. The Reports and integrated Option E tests use the Analysis label and the menu-arrow interaction from landed PR #308. The Reports test also checks that selecting the Analysis toolbar leaves the Reports content visible.

The original randomized Aside failure is preserved locally as `fail-1798642951493.trace/`. Its trace JSONL SHA-256 is `1a0b31a894c057cfa1093cbf1bb1878fb0e306a723fd92f9f3461d59a723a892`. The focused regression checks WBS → No grouping → WBS, visible group rows, both selection states and the computed 600/500 font weights. The unchanged property runner passed the original trace, both strict scripted replays, and a fresh 45-second randomized run after the repair.

The integrated Warp/OPS check passed 75 assertions. Legacy Wave 2 passed the changed Settings flow, Gantt and Reports checks and duration retention on desktop and phone. Its later phone F209 Add Baseline step timed out after a folded bottom dock intercepted the click. A direct trial click on F209 passed on both the landed base and candidate, so the earlier sequence remains necessary to investigate that timeout.

F102 recovered from `(1784, 783)` to `(784, 233)` after the window crossed the viewport edge at 2040 × 945. The isolated baseline and candidate previews used demo data and disposable browser contexts. The desk rollout requires the existing authorized test account and a fresh Aside context.
