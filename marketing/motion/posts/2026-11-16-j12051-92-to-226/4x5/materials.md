# Materials

| Piece | Source |
|---|---|
| Resource lanes, bar lengths, 92 / 267 / 226 | `assets/data.js`, written by `../data/make-data.mjs` from the repo engine: `solveCPM` (92 d), `airl` + LST order (267 d), `runBenchSearch` warm-started from `app/public/best-order-227.json`, seed 12, 21,000 evaluations (226 d, audit clean) on `app/public/uploads/j12051_2.sm` (PSPLIB j120, public). Claims C01-C06. |
| 220 best known, 2020 | PSPLIB j120 heuristic results (claim C06), `app/bench/psplib-best-known.json` |
| Mark | `assets/brand/solvarium-mark.svg` (the real file, `brand/logo/`) |
| Type | Inter (`om fonts add Inter`), brand tokens `assets/brand/brand.css` |
| Score | `../data/make-score.mjs` (pulse minimalism, 120 BPM), effects from `OM.sfx` |
No screen capture: no app screen shows j12051_2, and the landing captures are not allowed (claim C51).
