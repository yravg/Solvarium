# Materials

| Piece | Source |
|---|---|
| Resource lanes, bar lengths, 92 / 267 / 226 | `assets/data.js`, written by `../data/make-data.mjs` from the repo engine: `solveCPM` (92 d), `airl` + LST order (267 d), `runBenchSearch` warm-started from `app/public/best-order-227.json`, seed 12, 21,000 evaluations (226 d, audit clean) on `app/public/uploads/j12051_2.sm` (PSPLIB j120, public). Claims C01-C06. |
| 220 best known, 2020 | PSPLIB j120 heuristic results (claim C06), `app/bench/psplib-best-known.json` |
| Mark | `assets/brand/solvarium-mark.svg` (the real file, `brand/logo/`) |
| Type | Inter (`om fonts add Inter`), brand tokens `assets/brand/brand.css` |
| Score | `../data/make-score.mjs` (pulse minimalism, 120 BPM), effects from `OM.sfx` |
No screen capture: no app screen shows j12051_2, and the landing captures are not allowed (claim C51).

Setting line on screen (round 2): "warm start from a saved 227-day schedule" / "seed 12 · 21,000 evaluations". It says C05's "the stored 227 d order" in plain words (the stored order is a saved schedule that replays to 227 days, C04); the numbers are C05's.

Round 3: the three runs in the last scene ("run 1 · 226" to "run 3 · 226") stand for C13's record: the j12051_2 226 search reproduced three times on 2026-11-15 with identical results. The bars are drawn to the same 226 as `assets/data.js`; no new data. Still no product capture: none shows j12051_2.
