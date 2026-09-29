# AIRL leveling and ⚙ Search settings
keywords: airl, level, leveling, optimize, search, settings, priority rule, seed, resources

## Level the schedule {#level}
Press **Level · AIRL** in the header. AIRL moves activities so no resource is used beyond its capacity on any day, keeping every logic link. The CPM finish is the lower bound: a leveled finish can match it but never beat it.

## Compare CPM and AIRL {#compare}
The chips next to Level switch the view, and the exports, between the CPM (unleveled) schedule and the AIRL leveled schedule.

## Optimize {#optimize}
**Optimize** searches for a shorter leveled finish (or a lower cost) from the current plan. The chart shows the best result as the search runs.

## ⚙ Search settings {#search}
Open them with the ▾ next to Optimize.
- **Objective**: Time or Cost. ARCL datasets are time only.
- **Search effort**: how long the search runs.
- **Priority rule**: LST, LFT, SLK, ES or MTS (most total successors). The rule re-orders the plan straight away.
- **SA iterations** and **Samples**: leave blank for an automatic budget.
- **Seed**: the same seed gives the same result on the same schedule.
- **Dependency links**: on keeps every logic link while searching.
Changes other than the rule apply on the next Optimize run.
