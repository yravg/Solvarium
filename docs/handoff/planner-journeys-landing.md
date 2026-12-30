# Planner journeys and Spider landing

> Continue prompt
>
> In yravg/Solvarium on `yravg/parity-planner-journeys` (PR #211), read AGENTS.md and this handoff. Fetch current main. Keep only main and the existing planner commits in the PR. Recreate the prospective combined tree in isolation if either head changes. When the Spider refactor lands, keep the `bootProjectStorage` call in App.tsx, its readiness provider in bootStorage.ts, and the F23 await in createProject.ts. Preserve both work pointers in AGENTS.md. Check the alternate overlay with Git, then rerun the focused F23, predecessor, and project cases below. Use Aside and a disposable local database.

| State | Revision | Evidence |
| --- | --- | --- |
| Done | `d07c0ace3` | PR #211 integrates main through `8b6293c86` and retains its existing inline F23 readiness provider pending the Spider refactor. |
| Done | `4e2a3e170` | Isolated merge of `d07c0ace3` and Spider `86013444b`. The three F23 source files match Spider byte for byte. App.tsx delegates to bootProjectStorage. bootStorage.ts exposes the selected storage promise and createProject.ts awaits it before writing. Keep both work pointers when resolving AGENTS.md. |
| Done | `4e2a3e170` | The alternate private patch passed `git apply --check` on both the PR and combined trees. Apply and Node 24 Vite build passed on the isolated combined tree. The build emitted the existing large-chunk warning. |
| Done | `4e2a3e170` | Aside F23 at 1440 × 900 and 390 × 844 on the combined private build. Create waited while project storage was pending, then persisted exactly one project and labeled version to the selected remote store or the local fallback after reload. Zero console/page errors, measured overlap, or overflow. |
| Done | `4e2a3e170` | Node 24 `npm run test:pred-text` passed 9/9 and `npm run test:projects` passed on the combined private tree. On the public combined tree, Aside verified SS +2 and FF −1 in the Simple Gantt predecessor cell, tooltip, and editor. The private overlay routes Gantt through a different view, where the public cell probe timed out. |
| Done | `4e2a3e170` | On the alternate private build, Aside selected A2 in the native Gantt table and opened Links (F15) via the Simple command palette. At 1440 × 900 and 390 × 844, A1 → A2 displayed SS +2, then FF −3 after editing type and lag. The isolated server's live record contained FF −3 and the reopened F15 row and editor retained it after reload. No console or page errors. |
| Open | Actual landing revision | Recheck the resolved tree against the landing Spider revision and selected alternate patch. The full journey suite was outside this focused replay. |

The installed common patch still rejects the PR's SimpleChatPane and SimpleWorkbench hunks. The alternate patch is stored outside Git at `~/handoffs/spider-214/desk-updater-transition/live-cutover-active/pr211/pr211-private.patch`. Its SHA-256 is `211d2d21c0c63941ae0d3b9ae42fe8199d8b86b1ee6d743defd1d86ad931e585`. The adjacent `combined-4e2a3e170-codex/` contains the build and test logs, bundle hashes, and the targeted predecessor runner extracted from `app/scripts/test-simple-schedule-theme.mjs`.

For F23, build the combined app and run `SOLV_SERVER=/path/to/matched/solvarium-server SOLV_RECOVERY_CASE=storage-ready node scripts/test-parity-persistence-recovery-ui.mjs` from `app/`. For private Gantt, copy `local-pj-private-gantt.mjs` from the evidence folder into the isolated private build's `app/scripts/` and run it with `SOLV_SERVER` set to the matching binary. For public Gantt, run the public predecessor runner from the public checkout's `app/scripts/` with `PW_EXE` set to the Aside executable. Copy the matching WASM package into the isolated tree so Vite can serve it from that tree. The root work pointer and original journey handoff were held by other agents during this pass.

The Git remote reported main at `8b6293c86` and PR #211 at `749532dc1` when the private Gantt replay started. The merge base equals `8b6293c86`. GitHub's PR base metadata still reported `6a6e18654` during the original integration check.
