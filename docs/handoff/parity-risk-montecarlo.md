# Continue prompt

Paste this into any agent to resume:

```
Repo: Solvarium. Branch: yravg/parity-risk-montecarlo. Worktree: parity-risk-montecarlo.
Read docs/handoff/parity-risk-montecarlo.md first.
Track 5 owns Risk / Monte Carlo / Tornado / Criticality Index / Schedule Contingency.
Do not touch Gantt Spider view files (app/src/views/GanttTab*, app/src/views/gantt/*, SimpleGanttTab*).
Claim: node tools/coord.mjs heartbeat --as parity-risk-mc
Next: if the PR is open, land CI; if not, push and gh pr create against main.
Gates: cd app && node scripts/test-parity-risk-montecarlo.mjs && node scripts/test-parity-risk-montecarlo-ui.mjs
(Aside.app executable; vite preview on 33199; 1440×900 and 390×844).
```

## Status

| Item | State | Evidence |
|---|---|---|
| 3-point O/ML/P + persist | done | `riskPersist.ts`, `runState.js` localStorage + store |
| Risk register threat/opportunity + enabled | done | `Register.tsx`, `register.js` CSV/XLSX kind+enabled |
| Seeded Monte Carlo P10–P90 + CI | done | `mc.js` timeCorr/swingWd; unit test |
| Tornado SSI / r / swing | done | `contingency.ts` `driverTornado`; Results switcher |
| P80−det contingency Apply/Undo | done | `ContingencyPanel.tsx` via `ctx.commit`/`ctx.undo` |
| Export MD/SVG no NaN | done | `confidenceMd` + `riskHtml` unit assertion |
| Rust MC opportunity/disabled/swing | done | `engine-rs/crates/solvarium-analysis/src/risk.rs` |
| Unit test | done | `app/scripts/test-parity-risk-montecarlo.mjs` |
| Aside E2E | done | `PASS test-parity-risk-montecarlo-ui: desktop=7 checks, mobile=6 checks, 0 page errors, 0 console errors, 0 overlap, 0 overflow` (Aside, 1440×900 + 390×844) |
| PR | part open | push `yravg/parity-risk-montecarlo` and `gh pr create` vs `main` |

## Next step

Land CI on the PR. Claim `parity-risk-mc` should be released after the PR is opened.

## Open decisions

None. Contingency apply inserts `CONT-BUF` (buffer activity) by default; P-level durations is the other mode.

## Known failures

None recorded yet; E2E must be re-run on the built preview.

## Not checked

Live Tailscale desk. Sibling tracks 1–3, 6. Gantt Spider files.
