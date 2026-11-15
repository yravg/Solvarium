# Materials

| Piece | Source |
|---|---|
| The schedule (120 bars), 227, the order the bars are placed in | `assets/data.js`, written by `../data/make-data.mjs`: `app/public/uploads/j12051_2.sm` (PSPLIB j120, public) replayed through `airl` with `app/public/best-order-227.json`; 227 days, audit clean (claim C04) |
| Receipt line `PASS  makespan 227 (stored 227) · audit clean` | the output of `npm run test:engine` (app/scripts/test-engine.mjs), run 2026-11-15 |
| seed 12, fixed evaluations, no time limit, Math.pow 0 | claims C08, C13, C14 (`app/scripts/test-engine.mjs`) |
| Mark | `assets/brand/solvarium-mark.svg` (the real file) |
| Type | Inter, brand tokens `assets/brand/brand.css` |
| Score | `../data/make-score.mjs` (minimal techno, 120 BPM), effects from `OM.sfx` |
No screen capture: the engine tests have no screen.
