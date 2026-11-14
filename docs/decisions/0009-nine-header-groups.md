# 0009 Nine header groups; Mode, Assure, Model and New stop being groups

- Status: accepted (owner sign-off 2026-11-14 on the navigation canvas and prototype)
- Source: docs/requirements/nav-merge.prd.md; canvas https://claude.ai/artifact/7deJsY5bLmGrBNEkWCDTCS

## Context
The grouped ribbon (ADR 0002) had grown from 7 to 14 groups. Four owned no screen; Assure forced a jump to Projects; health checks were reachable from two groups under five names; at 1440 px six groups were folded into More.

## Decision
Nine groups: Home, Plan, Schedule, Analyse, Report, Assist, Add-ins, Community, Learn. Resources merges into Schedule and Risk into Analyse. Mode becomes a top-bar switch. Assure becomes a Guided review stepper inside Analyse. Model becomes the Generate screen in Schedule. New becomes the What's new screen in Learn. Plain names in the navigation; Solva names stay product names. One Health screen with a metric-set picker.

## Replaces
- P6 mode PRD requirement M1 (Mode as a ribbon tab right after Home): Mode is now a top-bar switch.
- Owner choice of 4 Nov 2026 (Model as a header tab beside Assure): Model is now a screen.
- The rule "every group shows from 1600 px" (2026-11-11): nine groups show from 1280 px.
Kept: ADR 0002 (the grouped ribbon is the default), board decision CP06 (Community as its own top tab), Add-ins as its own tab, "no group for one window" except those two by owner choice.

## Consequences
No control is removed; internal tab keys and old routes keep working. About 19 suites pin the old structure and change with stage 1 (list in docs/plans/nav-merge-blueprint.md).
