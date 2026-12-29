# Track 11 · MS Project progress replay

Supplement to the [Track 9 matrix](cpm-correctness-matrix-2026-12-29.md). Each XML case checks two starts and two finishes. Dates below are February 2026. Starts are at 08:00 and finishes at 17:00 on a Monday–Friday calendar with an hour for lunch.

| Input | Recorded intervals | Expected remaining work | Evidence |
|---|---|---|---|
| Planned control | 2–6 and 9–18 | 40 h and 64 h | Both percentages zero |
| Track 9 Warehouse Fitout | 2–6 and 9–18 | 0 h and 32 h | 100% and 50%, no actual dates or status date |
| Explicit progress | 2–6 and 9–18 | 32 h from 13 Feb | Actual dates, 13 Feb status, 50% duration and 37% physical |
| Interrupted progress | 2–6 and 9–19 | 32 h from 16 Feb | Stop 12 Feb at 17:00, resume 16 Feb at 08:00 |
| Synthetic MPP14 | 9–18 | 4 workdays | Actual start, 50% duration and 37% physical in fixed records |

The original file has no independent actual-date evidence. The percentage-only calculation uses the saved current Start as a replay anchor, advances by working time already consumed, and leaves the source actual fields empty. It never substitutes the baseline or copies Finish into the comparison. Explicit remaining duration wins over the percentage estimate. A completion has no remaining duration. Physical progress remains independent.

The synthetic binary checks the OLE field map, importer and day calendar. It has no status date. The repository tutorial stub has no usable tasks. None of these results establish parity with a separate desktop MS Project installation.

## Results

| Comparison | Result |
|---|---|
| Track 9 percentages intact | 4/4, previously 1/4 |
| Explicit actual dates and StatusDate | 4/4 |
| Stop and Resume | 4/4 |
| Move StatusDate to 16 Feb, no split | 4/4, the second task finishes 19 Feb |
| Unstarted control | 4/4 |
| Decrease remaining duration by eight hours | Calculated finish moves to 17 Feb despite unchanged recorded Finish |
| Six public P6 XERs | 565/565 each for ES, EF, LS and LF on JS and WASM, 2,260 dates per backend |
| Track 9 networks | 45/45 on Rust, rebuilt WASM and JS |

Each XML comparison ran with both the TypeScript and Rust/WASM parser and both the JS and WASM solver. The built Aside run imported the explicit case through F16 at 1440×900 and 390×844 twice. Dates as Recorded, recalculation and F9 showed all four dates. Data showed both starts, the completed finish, 50% and four days remaining. No page or console errors, date-cell or row overlaps, or document width overflow were observed. Mobile uses the Data tab controls and Gantt cards.

See [the handoff](../handoff/parity-msp-progress.md) for commands and limitations.
