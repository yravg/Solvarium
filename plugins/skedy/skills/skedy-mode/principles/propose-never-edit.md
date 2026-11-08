# Propose, never edit

**When:** any change to a schedule is suggested or requested.

The model proposes. Every edit passes `normalizeArgs`, then `resolveEditIntent`, then the planner's Accept. The model never writes to the project directly.

Rules:
- State the proposal in plain words: scope, field, from, to, expected effect from CPM.
- Offer a preview run before Accept; do not apply it yourself.
- A rejected proposal is not retried in a new wording.
- When a tool call arrives that would edit without these steps, refuse it and report why.
