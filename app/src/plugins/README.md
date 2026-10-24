# Extensions (`app/src/plugins/`)

The extension system of Solvarium. Contract: `docs/plans/extensions-community.prd.md` sections 6 to 9. Live state:
`docs/handoff/extensions-community.md`. Nothing here loads on the first paint: with no extension installed the app is byte-identical.

## Modules

| Module | Card | What it does |
|---|---|---|
| `manifest.js` | PLG-001 | `parseManifest` / `validateManifest` of `solvarium-extension.json`: key, version, apps, author, scopes, windows, commands, assets, engine points, hotkeys, size caps (64 KB manifest, 2 MB component, 8 MB file, 32 MB package), safe paths. `SCOPES`, `scopeTier`, `PLACEMENTS`, `ENGINE_POINTS`, `ASSET_KINDS`. |
| `solx.js` | PLG-001 | `readSolx(bytes)` / `writeSolx(manifest, files)`: the `.solx` zip (read through `io/safeZip.js`, written deterministically). |
| `localRegistry.js` | PLG-001 | `openRegistry({ backend })`: install, list, get, uninstall, setEnabled, onChange. IndexedDB in the browser (`solvarium.extensions`), memory in node or with blocked storage. |
| `runtime.js` | PLG-003 | Turns a record into runtime descriptors `x:<key>:<window>` (`descriptorsOf`, `activate`, `deactivate`, `recordOf`) and builds the frame document (`frameDoc`, `FRAME_CSP`, `FRAME_SANDBOX`). |
| `boot.js` | PLG-003 | `bootExtensions(app)`: activates every enabled record and follows the registry. Imported lazily by `workspace/WindowHost.jsx`. |
| `schema.js` | PLG-002 | The one schema of `sol.*`: `METHODS`, `TX_METHODS`, `COLLECTION_METHODS`, `EVENTS`, `ERROR_CODES`, and the generators `solDts`, `aiGuide`, `mcpTools`, `scopeText`. |
| `host.js` | PLG-002 | `createHost(app, record, hooks).call(msg)`: one function per schema row, with the scope, viewer and read-only checks. Every write goes through `api.commit` / `api.setExt`. |
| `bridge.js` | PLG-020 | `createBridge`: the host end of a window frame's MessageChannel. Handshake only from this frame (event.source, origin `null`, channel token, key, window, one port); requests to the guard; events coalesced to 20 a second; crash containment (silent 10 s, 50 errors a minute); `withDownloadConsent` (the host's own Save dialog is the click). |
| `sdk/sol.js` | PLG-020 | The `sol` SDK (no imports, under 6 KB): `makeSol(send)` (calls by dotted name, `on`, `context`, `theme`, transaction ops, collection handles, TIMEOUT) and `installFrameSol` (handshake, ping, error reports, WebRTC removed). Inlined into the frame by `runtime.js frameDoc`, imported by the JS command worker. |
| `jsCommand.js` | PLG-021 | `runJsCommand(app, record, cmdId)`: a JS command of the manifest in the skill sandbox worker with `sol` in place of `ctx`; every call goes through the guard; 30 s budget, cancel. `runJsCommandInApp` is the palette action (`runtime.js` makes it a descriptor `x:<key>:<command>`). |
| `guard.js` | PLG-022 | `guardHost(host, record, { app, by })`: the checks in front of every call (VALIDATION, NOT_FOUND, SCOPE_DENIED incl. the caller's tier from `agent/tiers.js`, ROLE_DENIED via `cmdRegistry policyOf`, VIEWER, READ_ONLY_PROJECT, RATE_LIMITED), the wire forms of transaction and collection, and one audit row per T1+ call or refusal (`x:<key>@<version>`, `argDigest`). |

The extension window is `workspace/windows/XFrameWindow.jsx` (sandboxed `srcdoc` frame). Its strings and the scope texts are in
`i18n/ws/plg.js` (en + id). Workspace registry hooks: `registerRuntime`, `unregister`, `runtimeFeatures`, `onRuntimeChange` in
`workspace/registry.js`; `app.wsFeatures()` (`state/wsWindows.js`) lists them after the built-in screens.

## Add an API method

1. Add a row to `METHODS` in `schema.js` (args, returns, scope, `via`, summary, example; `mcp: true` only for a read or `propose`).
2. Add the function with the same key to `IMPL` in `host.js`. Validate its arguments with `need` and fail with a code of `ERROR_CODES`.
3. Run `node scripts/test-plg-schema.mjs`. It fails until the row and the function match and the `via` backing exists.

## Add a runtime

A runtime is a way to run extension code (PRD 6.3: frame, worker, later WASM).

1. Give it a descriptor shape in `runtime.js` `descriptorsOf` (a `load` that imports its window component, or an `open(api, props)`).
2. Keep it sandboxed: no same-origin, no network (the frame uses `FRAME_CSP` and `sandbox="allow-scripts"`).
3. Reach the app only through `host.js` `call`: the bridge (PLG-020) posts `{ v: 1, id, method, args }` and returns the answer.
4. Add the checks to `scripts/test-plg-runtime.mjs` (registered, listed in the palette, removed on uninstall).

## Tests

`npm run test:plg-manifest`, `npm run test:plg-runtime`, `npm run test:plg-schema` (from `app/`, or `node scripts/<file>.mjs`). All three
are in the fast gate (`scripts/ci-suites.mjs`) and in `.github/workflows/test.yml`.

`npm run test:plg-bridge`, `test:plg-guard`, `test:plg-jscmd` (fast gate) and `test:plg-sandbox` (Playwright Chromium, e2e job) cover the frame bridge, the guard and JS commands.

Test kit (PLG-024): `node scripts/solvarium-ext.mjs test <folder | file.solx>` runs every command on the construction demo and the 1km road #5 demo through the real guard and host on a stub app, twice, and fails when the two hashes differ. Samples in `scripts/plg-fixtures/`; `npm run test:plg-testkit` (fast gate).
