# Connected 4D planner workflow

> Continue in Solvarium on `yravg/feat-neon-quota-planner`. Read this handoff first, then `docs/handoff/rulebook-model4d.md`. Fetch main and confirm PRs 293 and 296 are both merged. Check `node tools/coord.mjs status` before claiming F187 and AGENTS.md. Rebase onto main and apply `docs/handoff/rulebook-planner-f187.patch` after its apply check passes. Run the Node 24 trust ladder, the Aside planner and reschedule suites, the IFC/IFCX archive suite and the private overlay apply check. Keep the PR open for review. Merge and deployment remain with the coordinator.

| Status | Area | Evidence |
| --- | --- | --- |
| Done | Engine dependency | PR 295 merged at `647e273d0`. |
| Done | Planner adapter and scene layer | Node tests use Model4D Rust/WASM. Exercises scope reconciliation, six schedule evidence inputs, exact and ambiguous ID matches, late and critical states, schedule mutation, and playback translucency with a colour overlay. |
| Done in preview | All five demos on Aside | Ten runs at 1440×900 and 390×844. All 76 model elements were linked. Both sizes preserved the original IFC payload, model snapshot, link map and planner settings across offline reopen. A real F66 run coloured the FPU demo and its result remained available on reopen. |
| Done in preview | Camera and reschedule | PR 293's five-demo Aside suite passed on the combined build, with camera motion, selection, start/middle/finish, play/pause, restart and edited predecessor boundaries. |
| Open | F187 host on main | PR 293 `7594526a` remains open and its worker claims F187. The tested host patch is in this directory. |
| Open | IFC/IFCX archive dependency | PR 296 `c82e9334` is still a draft. The preview combined its `37738008` code with PR 293. The follow-up commit changed its handoff only. |
| Open | Root handoff pointer | Item 214 claims `AGENTS.md`. Add the link to this handoff after that claim is released. |

## Integration sequence

1. After the dependency merges and claim release, run `git apply --check docs/handoff/rulebook-planner-f187.patch` and apply it to F187. The patch is against PR 293's checkout and imports PR 296's exchange helpers. Verify it against the merged source, then remove the reference patch from the working tree within the same PR.
2. Build with Node 24. In `app/`, run `npm ci`, `node scripts/build-engine-wasm.mjs` and `npm run build:cadcraft`. The development build used for property tests needs `NODE_ENV=development npx --no-install vite build --mode development`.
3. Run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine` and `npm run test:ui-props` in that order. Check the Node planner and scene tests and the full Aside feature runs below.
4. Run `git apply --check "$HOME/.local/share/solvarium/bin/simple-private.patch"` from the repo root. It passed on the base and temporary integration. Keep the private patch outside git.

For the browser checks, set `ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside"` and point `UI_URL` at a dedicated preview of the development bundle. The source import and archive checks run with the preview origin allowed and external network requests blocked.

```sh
node scripts/test-bim-planner-flow.mjs
node scripts/test-bim-scene.mjs
node scripts/test-model4d-flow-engine.mjs
node scripts/test-bim-planner-flow-ui.mjs
node scripts/test-rulebook-4d-ui.mjs
SOLV_IFC_UI_URL="$UI_URL" node scripts/test-ifc-ifcx-slv-ui.mjs
```

Private logs and screenshots are under `$HOME/handoffs/solvarium-rulebook/evidence/pr5-planner/`. The verified preview combines PR 293, PR 295, PR 296 and the F187 host patch. It used an isolated route to the patched F187 copy so the claimed source files stayed untouched. It was built with Node 24 and the matching combined Rust/WASM exports. Vite reported the existing mixed-import and large-chunk warnings. There is no deployment evidence for this PR.
