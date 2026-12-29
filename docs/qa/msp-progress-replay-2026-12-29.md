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
