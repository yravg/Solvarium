# LEARNED pack v1.0007

**Sources:** PlanLab gap close — scenarios, Change column, impact preview, building/zone scope, DCMA housekeeping/assurance, thumbs  
**Version:** `v1.0007` · builds on v1.0006  
**Prior:** v1.0006 was the last shipped snapshot before this pack

## Agent
- Building/zone disambiguation: `in Building N` → `zone` letter AND-filter; `resolveCompoundName` for diagnose/query targets
- `activity.codes[]` optional soft codes (seeded on construction excavation/piling) in `filterActivities` / `#` resolve
- Harden name AND (WBS₁ OR WBS₂) via existing WBS-OR group + nameContains
- `fix open ends` / `fix housekeeping` → `buildHousekeepingProposal` (link open starts/ends, zero leads)
- `show schedule assurance` → float histogram + DCMA narrative (`buildAssuranceNarrative`)
- `estimateProposalImpact` CPM dry-run for pending proposals
- `scenarioNameFrom` strips “I need a new scenario:” instructional body to a short title

## App / UI
- Real scenario forks on Accept (post-accept snapshot + picker in Agent tab + Header chips)
- Accept only marks `accepted` after CPM succeeds; failure leaves proposal pending
- `changeBaseline` snapshot pre-accept → Gantt **Change** column (+ tint / bar edge)
- ProposalCard: estimated time impact line; edit count excludes warnings; scenario line only on accept message
- Thumbs up/down → `localStorage airl.agent.feedback[]`
- Richer `buildProjectSummary` (parade patterns, code counts, cross-WBS interfaces)

## Verify
`npm run test:agent` · `npm run test:engine` · `node scripts/train-apply.mjs snapshot ...`
