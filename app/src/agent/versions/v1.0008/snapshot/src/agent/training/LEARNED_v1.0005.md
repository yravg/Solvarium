# LEARNED pack v1.0005

**Sources:** PlanLab diagnose / TIA follow-ups (driving path, next-month list, schedule summary)  
**Version:** `v1.0005` · builds on v1.0002 PlanLab UX contract  
**Prior:** v1.0004 was the last shipped snapshot before this pack

## Agent
- After `diagnose_late`, store `lastDiagnoseId`; **yes / show driving path** → `driving_path` via `drivingPath()` (latest-finish predecessor walk)
- `list_month` — “Show me #Piling activities for next month” → activities overlapping day 30–60 from project start
- `summary` — “Show schedule summary” → existing `buildProjectSummary` text
- Accept line uses **Time impact:** (TIA-style) instead of only “Project duration”

## App / UI
- `agent.lastDiagnoseId` in state; `matchQuery(p, msg, { lastDiagnoseId })`
- Examples include driving path, next month, schedule summary

## Verify
`npm run test:agent` · `npm run test:engine` · `node scripts/train-apply.mjs snapshot ...`
