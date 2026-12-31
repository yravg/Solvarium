# Solvarium bug-fix loop

Scheduled maintenance lane (owner directive 31-Dec-2026): an Aside routine picks one open defect from
`~/Documents/AsideReviews/Solvarium-UX-Lab/BACKLOG.md` per cycle, fixes it here in the isolated worktree
(`~/orca/workspaces/Solvarium/bugfix-loop`, branch `feat/solvarium-bugfix-loop`), runs every gate, pushes
fast-forward to `main`, then re-verifies on the live desk after the deploy watcher lands.

## Cycle log

### RAWKEY-01 (P2) internal i18n keys leaked as visible copy, 31-Dec-2026
- Symptom: a favourites/tree entry keyed to a legacy screen id rendered its raw key (`ws.hdr.h_settings`) as the
  button name, tooltip and aria-label, because `tr()` returns the key itself when no locale defines it.
- Fix: new `trSoft(...keys)` in `src/i18n/index.ts` resolves the first candidate that translates and otherwise
  title-cases the de-named tail, so an internal key can never reach the DOM. Rewired the four dynamic
  screen-name sites: `shell/Favs.jsx`, `shell/Ribbon.jsx`, `shell/SpiderTree.tsx`, `logic/ribbon.ts`.
- Regression harness: `scripts/test-i18n-fallback.mjs` (6 cases, all PASS locally, including the exact repro chain).
