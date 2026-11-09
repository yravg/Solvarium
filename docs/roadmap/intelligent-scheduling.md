# Roadmap: Intelligent Scheduling (schedule generator from scope, methodology and zones)

Source: PRD rev B "Intelligent Scheduling module for Solvarium" (owner's Drive, PRD-Solvarium-Intelligent-Scheduling-revB.pdf, 3 Nov 2026), written clean-room from the BEXEL Learn Live Day 04 webinar (youtube ZVbCkgO2hOE). No vendor code, assets or text ship. Live state: [docs/handoff/intelligent-scheduling.md](../handoff/intelligent-scheduling.md) (S1-S7 built by 2026-11-09: windows F186, F194-F197). Every item with its screen, status and stage: [docs/requirements/intelligent-scheduling.coverage.md](../requirements/intelligent-scheduling.coverage.md); every screen is drawn in docs/design/is-canvas (boards IS01 to IS20).

## Goal

A planner defines a methodology (order of work types, two levels) and zone sets (where the work happens, in order). A generator builds every activity and link from the scope that exists, as a normal Solvarium schedule, so CPM, Level, Optimize, risk, DCMA and P6 export work on it unchanged. Regeneration after a scope change keeps manual edits.

## Gap list (PRD section 12, P0 and P1)

- P0 missing: methodology editor (SOLIS-020), typed template relations (021), zone sets (030), scope sets by rule (004), creation template + wizard (040, 044), copy to children (022), constructive offset (023, 033), relink around missing items (041), settings with a 40 h default (050).
- P1: % DUR lag (032), library import/export (025), cost versions (010), line of balance by zone (062), task activities and daily output (052, 053), range levelling (070), no-scope methodology items (011, 043), custom task fields (054), look-ahead by field (071), update keeping edits (073), monthly snapshots (074).
- Not overlapping: ALICE parity (src/analysis/alice, recipe matrices, placeholder zones G26) builds elements from recipes; this module expands a methodology graph over zone sets. A later step may let an ALICE recipe act as a methodology item (open question 12).
- ALICE overlap check (src/analysis/alice, 4 Nov). One generator only: this module expands a methodology over zone sets; ALICE expands recipes over model elements. Each stage reuses ALICE where it fits:
  - Reuse: rateDur.rateDurations for daily output / crew durations (053, S2/S3), or its formula in hours before conversion; autoParam.autoParametrize after generation so Optimize has crew modes (S3); recipeEdit.setSequences validation (unknown id, repeat, loop) for the zone "Create relations" FS chain (031, S2); recipeMatrix header matching and the io/xlsxGantt readers for the BoQ import (002, S2); F185 window pattern, test-f185-ui smoke and whatIf.evaluate for the wizard preview (S3); recipeEdit.rebuild progress keeping by stable id, here keyed by gen_key (S4); ifcModel.ifcElements Level and Volume as zone tag and qty (S6); recipeMatrix.recipeProject to splice a recipe per leaf (open question 12).
  - New (no ALICE equivalent): two-level methodology with template rules, cartesian zone-path expansion, relink around missing items, constructive offset i -> i + k (ALICE zones.js has offset 0 only), copy-to-children zone links, % DUR lags, duplicate drop, gen_key, cycle report with rules (all cycles; engine findCycle returns one).
  - Units: gen/units.js toDays rounds up with a 1-day minimum (PRD 8.4a); alice/formula.js hoursToDays has no minimum. Kept apart on purpose: ALICE durations are unchanged.

## Stages

| Stage | What | Observable acceptance |
|---|---|---|
| S1 | Generator core, pure (`app/src/analysis/gen/`): expand (8.1), links incl. copy to children, zone links, constructive offset, relink around gaps, duplicate drop, cycle report (8.2), % DUR lag at generation (8.3), unit conversion (8.4a), gen_key on every row (045) | `test:gen`: PRD acceptance 1 (road 5 x 12, 3 missing = 57 leaves, no open ends but start/finish, relink links marked), 2 (constructive +1), 3 (stairs -1), 4 (30 % DUR lag at generation), 8 (rounding table); output passes `solveCPM` |
| S2 | Scope from BoQ: import xlsx/csv rows as scope items with a saved column mapping (002, reuse io readers); zone sets from a location column, "Create relations" FS chain (030, 031) | a BoQ with building / level columns gives zone sets and the S1 input with no hand editing |
| S3 | Wizard window (new F-number): methodology and zone editors as tables first (graph canvas later), template rule list, preview counts, write a new version through the importer path, one full CPM | the road demo BoQ generates into a version from the UI; counts match S1 |
| S4 | Regeneration (8.5): diff by gen_key, keep ids, progress and manual overrides, never delete started work, % DUR lags recomputed | PRD acceptance 5 (10 rows removed = 10 changes, manual crane task and its SS link kept) |
| S5 | Views: line of balance by zone (062), look-ahead grouped by fields (071), custom task fields (054), zone / methodology as P6 activity codes on export (075) | PRD acceptance 6 (XER round trip keeps count, links, codes) |
| S6 | IFC scope and 4D/period map (003, 064, 065) | an .ifc model gives scope items (volume, level) through the ALICE IFC reader; zones x periods status map with baseline compare; task report per period |
| S7 (owner confirmed 2026-11-09) | Cost versions and snapshots (010, 074), task activities and daily output Sum / Max (052, 053), range levelling (070), library exchange (025), scope update (072), BI tables (076) | boards IS10, IS13, IS15, IS16, IS17, IS19 built as drawn |

Performance (PRD acceptance 7): 5,000 leaves generated and written under 30 s; checked from S1 on with a synthetic 5,000-leaf case.

## Rules this module keeps

- The generator works in working hours and converts once on write (8.4a): Spider minutes exact; engine.js, AIRL and Skedy whole working days, ceil, minimum 1 day, % lag computed in hours first, zero lag stays zero, a lead keeps its sign. `hours_source` stays on each generated row so a later switch re-converts from hours.
- Output goes through the same path as the importers; `engine.js` and the Spider kernel are not changed.
- Cycles found after generation are reported with the rule that made them; nothing is written until the user fixes or accepts.

## Open questions (owner), from PRD section 14

1. Scope source order: BoQ first, IFC in S6 (PRD proposal; S2 assumes it).
2. Road zones: chainage ranges, named sections, or both (S1 accepts both as tag values).
3. A cost-version concept behind BAC, or one cost per activity.
4. Does Spider volume-based duration already cover daily output (SOLIS-053).
5. Where libraries live: per user, per company, or shared.
6. Regeneration never deletes started activities (PRD proposal; S4 assumes it).
7. Line of balance: own view or a Timeline mode.
8. SolvaMods API for look-ahead scripts.
9. Bexel unknowns: multi-gap relink (S1 relinks across any number of gaps, PRD 8.2), how the constructive offset counts (S1: level index + offset), whether a % DUR lag is frozen (S1 computes it at generation; S4 recomputes on regeneration), the leveller's priorities.
10. Paths and owners of this roadmap and its handoff (this file and docs/handoff/intelligent-scheduling.md, owner: the session that runs a stage).
11. Can the day engines use part days (8.4a assumes whole days are a hard limit).
12. Should an ALICE recipe be usable as a methodology item.
