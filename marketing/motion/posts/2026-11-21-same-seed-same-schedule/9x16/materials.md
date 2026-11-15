# Materials

| Piece | Source |
|---|---|
| The schedule (120 bars), 227, the order the bars are placed in | `assets/data.js`, written by `../data/make-data.mjs`: `app/public/uploads/j12051_2.sm` (PSPLIB j120, public) replayed through `airl` with `app/public/best-order-227.json`; 227 days, audit clean (claim C04) |
| Status line `PASS · finish 227 d (stored 227 d) · audit clean` | the engine test's result in planner words (its output: `PASS  makespan 227 (stored 227) · audit clean`, `npm run test:engine`, 2026-11-15); claim C04 |
| `PASS · Math.pow calls during the search: 0` | the engine test's Math.pow check (C14), in C14's words |
| seed 12, one seed / fixed evaluation budget / no time limit (the search in the tests), Math.pow | claims C08, C13, C14 (`app/scripts/test-engine.mjs`); the slot grid is an illustration (176 slots filled in an order drawn from seed 12) |
| Mark | `assets/brand/solvarium-mark.svg` (the real file) |
| Type | Inter, brand tokens `assets/brand/brand.css` |
| Score | `../data/make-score.mjs` (minimal techno, 120 BPM), effects from `OM.sfx` |
No screen capture: the engine tests have no screen.
