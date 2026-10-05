# autoresearch-perf — make SchedMate load and respond fast (Hub T-08-11)

Human-edited brief. Same pattern as `app/autoresearch/` and https://github.com/karpathy/autoresearch:
one fixed evaluator, one agent-edited file, keep-or-discard, every experiment logged.

## Goal
The hosted web edition should show the Gantt and answer the first click as soon as possible on an ordinary laptop,
and nothing should freeze the page on a 2,000-activity schedule (NFR-003).

## The fixed metric (`prepare.mjs`, do not edit during a run)
1. `vite build` of the web edition into `autoresearch-perf/.dist` (knobs from `perf.config.mjs`).
2. **initial JS** = the entry `<script>` of `index.html` + every `<link rel=modulepreload>`, gzip -9, in KB.
3. `vite preview`, 3 fresh-context loads at 1440x900 with **CPU throttled 4x** (Chrome DevTools Protocol): median
   **LCP** (largest-contentful-paint observer) and median **TBT** (long tasks after FCP, sum of the part over 50 ms),
   measured until the App is ready and no long task started for 1 s.
4. `score = initialGzipKB + LCP_ms / 10 + TBT_ms / 10` — lower is better.
5. Guard: `npm run test:engine`, `test:agent`, `test:shell` must all pass, or the experiment is discarded whatever the score.

## The one agent-edited file
`app/perf.config.mjs` (imported by `vite.config.js`):
- `lazyModules` — which screen-group loaders (`x.lazy.js`, each with an `x.eager.js` twin of the same exports) stay lazy.
  A loader not listed resolves to its eager twin, so adding a loader file changes nothing until the knob file lists it.
- `lazyScriptFonts`, `uiFonts`, `modulePreloadPolyfill`, `manualChunks`.

New loader modules (and the small call-site change to use them) are written once, outside the loop, and must be
behaviour-neutral when not listed. The single-file edition (`SM_SINGLE=1`, used by `scripts/build-singlefile.mjs`)
always resolves every loader to its eager twin: it must stay one entry chunk.

## Rules
- Keep only what improves the score by more than `NOISE` (60 points; identical builds spread 1270-1403, measured) with green suites.
  A knob that moves no bytes (e.g. the modulepreload polyfill) is judged by repeated `--once` runs, not one step.
- One idea per experiment; log every one in `results.tsv` (append-only, committed), keep or discard.
- Discard = restore `perf.config.mjs` from `best.snapshot.mjs` (a file copy; never `git stash`, worktrees share it).
- Never trade correctness for speed: every screen must still open (journey.mjs opens every window), no page errors.
- After the loop: commit each kept improvement on its own, update `scripts/test-perf-budget.mjs` to the new initial-JS budget.

## Commands
```
node autoresearch-perf/loop.mjs --baseline            # once, on the starting tree
node autoresearch-perf/loop.mjs --step --note "..."   # after each edit of perf.config.mjs
node autoresearch-perf/journey.mjs --url http://localhost:<port> --xer <2000.xer>   # the slowness UI test (every screen, timings)
node autoresearch-perf/analyze.mjs [--why <path part>] # what the entry chunk holds, and why a module is in it
node autoresearch-perf/gen-xer.mjs <out.xer> 2000     # seeded synthetic P6 file
```
