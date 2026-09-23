# LEARNED pack v1.0008 — PlanLab UX + #drainage codes

## What landed

1. **`#drainage` soft-code / activity-code add-after** — `resolveMention` prefers seeded `activity.codes[]` and soft codes before ambiguous name fragments. `parseStructural` expands code/name scopes into `add_multi` (mode `after`/`before`) so “add inspection activity 5 days after #drainage activities” inserts after every match (A6, A11), not “No activity matches drainage”.
2. **Gantt + Agent sidebar** — Gantt tab is PlanLab-style split (~68% schedule / ~32% compact AgentTab). Accept updates Change column in place.
3. **# mention pills** — `splitHashPills` + `InlineHashes` on chat, Try Examples, and composer preview (gray rounded pills).
4. **Codes column** — construction demo seeds CNC-ish shorts (CON, DRN, EXC, PIL, …) on `activity.codes[]`; Gantt table shows CODE pills; # autocomplete Activity-Code column lists soft+seeded codes.
5. **Sample stubs (honest, not production)**  
   - Modes: `modesSample.js` / JSON — “apply modes sample” / “optimise with modes” → set_duration proposal.  
   - Critical path comparison: baseline `criticalIds` vs current TF=0.  
   - PDF: HTML download labeled SAMPLE (print → Save as PDF).

## Honest gaps vs PlanLab

- Composer is still a textarea + pill *preview*, not contentEditable inline pills with ZWSP multi-word commits.
- No real Modes.xlsx / CNC schema / PDF engine — samples only.
- No ESC scaffolding legend colors on Gantt bars (codes are table pills only).

## Verification

- `npm run test:agent` — includes behavior matrix §13 (#drainage, pills, modes/CPC/PDF, UI wiring).
- `npm run test:engine` — green.
