# Floating window drag

> Continue yravg/Solvarium on fix/f102-drag. Read this file, app/src/workspace/WindowHost.jsx and logic/dock.js under that workspace directory. Review c54111478 before landing. Run Node 24 in app with node scripts/test-ws-w1.mjs and the AGENTS trust ladder. Repeat the Aside drag below after integration.

| Status | Evidence |
| --- | --- |
| Done | c54111478 on 315aa9cdc. Drag preview and floating drop keep enough title bar visible to recover the window. Opening, resizing and fitting retain full containment. |
| Done | 268 workspace checks, rules, typecheck, CPM properties and engine passed using local dependencies and an existing generated WASM package. |
| Open | Merge and deployment. Signed-in desk and touch remain unchecked. |

In an isolated Aside session at 2040×945 open /demo?r=102. Drag the F102 grip to (200,150), then (1800,800). Before the fix its top left stopped at (1492,535.5). After release it reached (1796,793.5). Drag back to (800,250) and expect (796,243.5). Allow one pixel for rounding.

Recommend keeping the top edge visible and reserving more title space on the controls side than the grip side. Dock hints still accept drops. Reload or viewport fitting can bring a window fully back onscreen.

Aside test:ui-props passed with a dedicated property Vite server on 127.0.0.1:33184 after the default port timed out waiting for auth. Set UI_URL to that server and ASIDE_EXECUTABLE to the Aside binary. Both strict replays and the 45-second randomized run passed.
