# src/workspace — feature screens (F01..F102, U01..U12) (area rules)

Purpose: one descriptor plus one lazy window per screen. Contract and builder rules: docs/WORKSPACE.md (read it before building a feature). Feature registry: docs/registry/README.md.

Invariants
- One descriptor per ID in `features/<ID>.js`, collected by `import.meta.glob` and `scripts/lib-workspace.mjs`; no shared file lists the features.
- Windows are lazy; no new heavy dependency (no byte limit; speed is the gate: `test:nfr-gates`, `test:perf-budget`).
- A schedule change goes through `api.commit(editedProject, label)` (same path as Data Apply and agent Accept), never by writing `app.project`. Non-schedule feature data goes to `api.setExt(featureId, data)`.
- Reuse existing views; build only what the screen adds. Say in the commit which stories are covered, built, open.
- Strings: `app/src/i18n/ws/<cluster>.js`, keys `ws.<area>.<slug>`, the same keys in every language (`test:jsx-literals`, `test:i18n-parity-rows`).
- No client data (names, codes, file names) in code or tests; synthetic or the demo only. No emoji in UI text.
- UI from the design mock: match its font families and sizes exactly.

Tests to run (from app/): `npm run test:workspace`, the `test:ws-<cluster>` of the cluster you touch, `test:whatsnew`, `test:registry`, `npm run build`, `test:singlefile-size`. UI smoke `scripts/test-ws-<cluster>-ui.mjs` needs a dev server (`UI_URL`).

Gotchas
- Finishing a feature: add or update its record in docs/registry/features.json; for a user-visible item run `node scripts/whatsnew-add.mjs` then `node scripts/test-whatsnew.mjs`.
- Every build-status board needs a What's new entry; no dead window / tab / testid.
- Shell tests cap file length (App/state 800 lines); split before you hit it.
- A control removed or renamed must leave the surface map on purpose: `npm run test:surface`, and move it to `removed` in docs/registry/surface.json with the reason (docs/registry/README.md).
