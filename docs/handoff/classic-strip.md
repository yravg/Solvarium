# Classic header strip

> Continue yravg/Solvarium on fix/classic-strip. Read docs/ops/SYNC-LIVE.md and this file, then app/src/views/header-deck.css. Verify the signed-in Classic header on the private desk in an isolated test account if needed. Run the Aside check below, rules, typecheck, CPM, engine and UI properties before release.

| Status | Evidence |
| --- | --- |
| Done | 34f99539b on ed8ede3d6 removes the forced Classic second row at 1700–2199px. Quick pins use the existing overflow menu. Under 2000 in this band use Settings for Old UI / New UI. Below 1900 the logo and Share use icons. Smaller layouts retain the shared wrap rule. |
| Done | Aside New UI, Classic, Riverside with version picker, 1700/1900/1920/2000/2040/2199/2200px. Level and Optimize centers matched with zero row overflow. Opened Optimize at 2040 and Settings at 1920. Aside UI properties (both strict replays and 45s random run), rules, typecheck, CPM properties and engine passed with Node 24 and a local WASM package from the catfish worktree. |
| Done | Fast-forwarded main ed8ede3d6 to 783d5d608. Guarded Tailscale desk update completed 2026-12-30 22:37 local. /healthz returned ok, accounts, 783d5d6. Live Aside demo passed all seven widths with zero offset and overflow, Optimize and Settings passed. Vite warned about chunks above 800 kB. |
| Open | Signed-in account untested. Check sign-out and a long model name at 2040px. Other locales and skins untested. Keep the shared compact behavior below 1700. |

From app with dependencies and generated WASM available, start Vite on a spare port and run `UI_URL=http://localhost:33176 node scripts/test-classic-strip-ui.mjs` using that port. For UI properties start Vite with `--config bombadil/property-vite.config.mjs` to avoid HMR socket errors and set `ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside"` and run `npm run test:ui-props` with both variables exported.
