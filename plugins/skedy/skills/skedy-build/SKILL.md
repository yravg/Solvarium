---
name: skedy-build
description: Build a schedule from a scope of work with the Skedy builder and an industry pack - scope questions, WBS by work package, logic with SS and FF lags, calendars, resources, exclusions. Use when turning a brief or scope into a programme, or checking that a built schedule is one a principal planner would sign.
---

# Skedy build

Build in this order. Stop and ask when a step has no answer.

1. Contract and key dates. Read `../skedy-industry/references/contracts.md`.
2. Industry. `node scripts/skedy.mjs packs`; read `../skedy-industry/references/<pack-id>.md` for scopes, concepts, sequences, milestones, calendar.
3. WBS by work package and campaign. Size activities for the method, not for a template.
4. Logic: finish-to-start by default; SS and FF with lags where work overlaps. No dangling ends. One start, one finish.
5. Calendars: the pack's work calendar, with a separate engineering calendar where the pack says so.
6. Resources: exclusive units as linked uses (`../skedy-mode/principles/one-resource-one-place.md`); day-rate units just in time.
7. Exclusions stay out. List them in the reply.
8. Review: `node scripts/skedy.mjs review <file> --industry <id>`; fix through proposals.

The builder is in `app/src/agent/scheduleBuilder.js` and scored by `builderScore.js` and `plannerChecks.js`. The reference build of each pack (`reference` in the pack) scores 100; use it as the model answer.

Never use a constraint to reach a date. Report the gap as negative float.
