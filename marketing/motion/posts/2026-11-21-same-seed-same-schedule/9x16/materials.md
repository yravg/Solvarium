# Materials

| Piece | Source |
|---|---|
| The schedule (120 bars), 227, the order the bars are placed in, the queue | `assets/data.js`, written by `../data/make-data.mjs`: `app/public/uploads/j12051_2.sm` (PSPLIB j120, public) replayed through `airl` with `app/public/best-order-227.json`; 227 days, audit clean (claim C04) |
| The four resource profiles and their capacities (14, 15, 15, 15) | the same replay's daily resource use, from the same script; capacities from the `.sm` file (claim C01); the script stops if any day is over capacity |
| Status lines `PASS · finish 227 d (stored 227 d) · audit clean`, `PASS · audit clean` | the engine test's result in planner words (its output: `PASS  makespan 227 (stored 227) · audit clean`, `npm run test:engine`, 2026-11-15); claim C04 |
| Mark | `assets/brand/solvarium-mark.svg` (the real file) |
| Type | Inter, brand tokens `assets/brand/brand.css` |
| Score | `../data/make-score.mjs` (minimal techno, 120 BPM; `node ../data/apply-score.mjs` writes it into both frames), effects from `OM.sfx` |
No screen capture: the engine test has no screen, and the app's own replay check (Settings > Quality > Solvers) is not in `claims.md` and carries a chip naming a third party.
