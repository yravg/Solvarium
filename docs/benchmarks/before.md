# Bench before

Commit `de89deac`. Node v22.23.4. 4 cores. Load 22:12:44 up 15 min,  0 user,  load average: 0.84, 0.75, 0.34.

Each timed row is the median of 5 runs after one warmup, unless the row says otherwise. Generated schedules only.

| Metric | Median | Min | Max | p90 | Errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Recalculate, 100 activities | 0.5 ms | 0.4 ms | 1.1 ms | 1.1 ms | 0 |
| Level, 100 activities | 0.8 ms | 0.6 ms | 1.5 ms | 1.5 ms | 0 |
| Recalculate, 1000 activities | 5.1 ms | 2.6 ms | 7.6 ms | 7.6 ms | 0 |
| Level, 1000 activities | 7.7 ms | 7.2 ms | 36.0 ms | 36.0 ms | 0 |
| Recalculate, 10000 activities | 23.2 ms | 20.7 ms | 30.0 ms | 30.0 ms | 0 |
| Level, 10000 activities | 873 ms | 859 ms | 906 ms | 906 ms | 0 |
| XER export, 100 activities | 0.6 ms | 0.5 ms | 1.2 ms | 1.2 ms | 0 |
| XER import, 100 activities | 1.9 ms | 1.9 ms | 2.2 ms | 2.2 ms | 0 |
| XER export, 1000 activities | 4.9 ms | 4.7 ms | 6.4 ms | 6.4 ms | 0 |
| XER import, 1000 activities | 15.0 ms | 14.5 ms | 15.7 ms | 15.7 ms | 0 |
| npm test:* scripts | 745 | 745 | 745 | 745 | 0 |
| Explicit any annotations | 6 | 6 | 6 | 6 | 0 |
| Rule runner present | no | no | no | no | 0 |
| Strict TypeScript project present | no | no | no | no | 0 |
| Duplicated 12-line windows | 30 | 30 | 30 | 30 | 0 |
| JS and CSS bundle | 27.25 MB | 27.25 MB | 27.25 MB | 27.25 MB | 0 |
| Cold load | 319 ms | 317 ms | 379 ms | 379 ms | 0 |
| First contentful paint | 436 ms | 436 ms | 508 ms | 508 ms | 0 |
| Open the J30 demo | 644 ms | 615 ms | 703 ms | 703 ms | 0 |
| Gantt scroll frame | 16.7 ms | 16.7 ms | 16.7 ms | 16.7 ms | 0 |
| Gantt zoom click | 90.8 ms | 81.2 ms | 91.6 ms | 91.6 ms | 0 |
| Type into a duration cell | 1.3 ms | 1.2 ms | 9.1 ms | 9.1 ms | 0 |
| Switch to the Gantt | 51.3 ms | 50.8 ms | 64.2 ms | 64.2 ms | 0 |
| JS heap after load | 42.10 MB | 42.10 MB | 42.10 MB | 42.10 MB | 0 |

## Notes

- Recalculate, 100 activities. under 20 ms total, shorter than the CPU timer solveCPM on a generated layered network. This is the calculation F9 runs in JS, not the Gantt repaint.
- Level, 100 activities. under 20 ms total, shorter than the CPU timer airl given an LST order from the CPM above. One pass, not the search.
- Recalculate, 1000 activities. one JS thread, cpu/wall 3.30 across 5 runs solveCPM on a generated layered network. This is the calculation F9 runs in JS, not the Gantt repaint.
- Level, 1000 activities. one JS thread, cpu/wall 1.96 across 5 runs airl given an LST order from the CPM above. One pass, not the search.
- Recalculate, 10000 activities. one JS thread, cpu/wall 1.50 across 5 runs solveCPM on a generated layered network. This is the calculation F9 runs in JS, not the Gantt repaint.
- Level, 10000 activities. one JS thread, cpu/wall 1.01 across 3 runs airl given an LST order from the CPM above. One pass, not the search.
- XER export, 100 activities. under 20 ms total, shorter than the CPU timer
- XER import, 100 activities. under 20 ms total, shorter than the CPU timer
- XER export, 1000 activities. one JS thread, cpu/wall 1.24 across 5 runs
- XER import, 1000 activities. one JS thread, cpu/wall 1.36 across 5 runs
- npm test:* scripts. package.json keys
- Explicit any annotations. text scan of src after comments and strings are blanked A JS file has no any type. The count is annotations, not untyped variables.
- Rule runner present. docs/rules/rules.json
- Strict TypeScript project present. app/tsconfig.json
- Duplicated 12-line windows. hash of non-import lines, step 6 Overlapping windows, so the count is a ceiling, not a clone-tool score.
- JS and CSS bundle. sum of dist/assets js and css after vite build
- Cold load. Playwright on vite preview of the production build Navigation loadEventEnd on a fresh context, built-in demo.
- First contentful paint. Playwright on vite preview of the production build PerformancePaintTiming on the same load.
- Open the J30 demo. Playwright on vite preview of the production build Click the catalog card and Just open, until the version picker or the Gantt.
- Gantt scroll frame. Playwright on vite preview of the production build Median frame gap while scrolling gantt-scroll. One number per gesture.
- Gantt zoom click. Playwright on vite preview of the production build Click the enabled zoom control, then two frames. Zoom in starts disabled at the closest step.
- Type into a duration cell. Playwright on vite preview of the production build Median and p90 are on the samples. Includes Playwright key delivery.
- Switch to the Gantt. Playwright on vite preview of the production build Hash change until gantt-scroll is in the document.
- JS heap after load. Playwright on vite preview of the production build performance.memory.usedJSHeapSize when Chromium exposes it.
