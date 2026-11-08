### Risk analysis

**Give confidence dates and the drivers behind them.**

1. Read the pack for weather windows, productivity risks and calendar. Confirm the schedule passes `skedy.mjs review` first.
2. Set duration ranges (min, likely, max) only where a source supports them; label each range with its source.
3. Add weather as a calendar or a seasonal window, not as padding.
4. Run the Monte Carlo from the Solvarium risk module; fix the seed and the iteration count.
5. Read P50, P80 and the sensitivity ranking. Check the ranking against the critical path.
6. Run the `skedy` QA gate.

**Reply:** P50 and P80 finish, the top drivers, the ranges and sources, the seed, what the analysis does not cover.
