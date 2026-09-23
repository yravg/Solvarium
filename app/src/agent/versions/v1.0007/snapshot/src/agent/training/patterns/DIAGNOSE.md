# Diagnose + driving path

PlanLab flow (`chat1_adminautomation`):

1. User asks why an activity **starts / finishes late**.
2. Agent names the **driving predecessor** (incoming link whose pred has the latest finish on the solved schedule).
3. Offer: *Would you like to see the driving path?*
4. On **yes** / *Show the driving path*, walk predecessors by latest finish and list the chain.

## AIRL implementation

- `diagnoseLate(project, q, schedule)` — picks target from chips / name text; ranks preds by `schedule.F`.
- App stores `agent.lastDiagnoseId` after a diagnose answer.
- `matchQuery(..., { lastDiagnoseId })` maps short affirmatives and “show driving path” → `driving_path`.
- `drivingPath(project, targetId, schedule)` — loop: append current, pick pred with max `F`, stop at source / cycle.

Wording: `diagnoseDrivingWording(target, driver)` in `wording.js`.
