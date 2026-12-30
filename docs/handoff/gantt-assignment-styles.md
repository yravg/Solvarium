# Gantt assignment row styles

> Continue in Solvarium on yravg/gantt-assignment-styles. Read this file, AGENTS.md, app/src/state/ganttView.js and app/scripts/test-gantt-assign-ui.mjs. Check node tools/coord.mjs status before claiming any files. Once the older browser test is free, update its expansion and style assertions as described below. Run the new Aside regression on the local demo and the existing synthetic Spider suite with Aside. Run npm run test:rules, typecheck, test:cpm-props, test:engine and test:ui-props from app on Node 24. Keep main and deployment subject to docs/ops/SYNC-LIVE.md.

| Status | Work | Evidence |
| --- | --- | --- |
| Done | 864ec96a6 | The toolbar people button toggles visible assignments. Inspector expansion opens the filtered activities. Both use gtSetAssignmentsExpanded, which clears per-row exceptions and preserves the style. |
| Done | 864ec96a6 | Compact and Detailed are available beside the people button and in F07 Rows and table. The existing asgShow layout flag retains its saved meaning. Both styles now respect asgShut when a parent is closed. |
| Done | 864ec96a6 | Aside at 2040×1000 on local development and production preview matched the rows and individual collapse in both styles. F07 style changes updated the toolbar and the open rows in Aside. The construction demo rendered 45 rows in each style in a separate Node render check, including LAB · Laborers · 4 u. |
| Open | Legacy suite | codex-report-gate holds app/scripts/test-gantt-assign-ui.mjs. The old suite expects a style toggle and separate plus and minus buttons. |
| Open | Root handoff pointer | codex-center-tab-335 holds AGENTS.md. Add the link to this file when the claim is released. |

## Verification

Use Node 24 and install the app dependencies. From app, run node scripts/build-engine-wasm.mjs and npm run dev. In a second terminal from app run

```sh
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" UI_URL=http://localhost:33033 node scripts/test-gantt-assignment-styles.mjs
```

The Gantt assignment tree, ws-c03 (774 checks), pl5-gantt (64 checks) and dashboard-panes (1,679 checks) suites passed. The UI test also works with npm run preview after npm run build. Rules, typecheck, CPM properties, engine and build passed. Vite reported mixed static and dynamic imports in existing modules. The first UI properties attempt used the default port and timed out on auth. On port 33047 the property run using 127.0.0.1 flagged a Vite websocket error. The preview property entry requires the development-only window.__wsApp. For a development build without live reload, use NODE_ENV=development npm run build -- --mode development --outDir /tmp/solv-asg-dev-build, then npm run preview -- --outDir /tmp/solv-asg-dev-build. Run the UI properties with ASIDE_EXECUTABLE and UI_URL set as above. The complete UI properties suite passed on that build, including the reload trace, scripted undo and 45-second random run. The local trace is in /tmp/solv-asg-vite-reload-1798637189340.trace. Copy it into app/bombadil/regressions with the .trace suffix to replay.

## Next step

Once the claim clears, update the older test to expect an initially unpressed toolbar and a Detailed selector. Use the toolbar to collapse and expand, and select compact or detailed through gantt-asg-style. Retain the Spider assertions for dates, hierarchy and expense totals. Use the Aside executable for the test. The local demo covers the two entry points and style switching. The live desk and physical devices were outside this verification.
