# docs/prds (redirect)

PRDs moved to [../requirements/](../requirements/README.md) on 2026-10-16 (list: [../MOVES.md](../MOVES.md)). What stays here, because tests or generators read these exact paths:

- `spider-commands-status.md`, `spider-commands-status-N-Z.md` (written by `app/scripts/gen-commands-status.mjs`, read by `test-cmd-rega`)
- `spider-project-gap-audit.md` (read by `test-gap-status`; the 216-item audit)
- `four-panel-layout-mock.html` (target look for `ui-parity.mjs`)
- `spider-import-map.md`, `spider-probe-baseline.md/.json`
- `ui-v3/` (mock pages, coverage and live-record tooling; the large generated `live-features.*.json` are gitignored)

Index of all PRDs: [../requirements/README.md](../requirements/README.md).
