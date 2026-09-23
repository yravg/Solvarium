# LEARNED pack v1.0002

**Sources (primary):** PlanLab `heroBanner_admintautomation` screenshots + prior video catalog  
**Secondary:** `e:\Scheduling Agents` was not available on disk this session  
**Version:** `v1.0002` · autoApply default ON

## Docs first
- `training/patterns/HERO_BANNER_v1.0002.md`
- `training/patterns/WORDING.md`
- Updated `training/CAPABILITIES.md` (see execute rows for v1.0002)

## Agent / wording
- PlanLab response templates in `wording.js` (greeting, matches, edits proposed/accepted, created scenario, diagnose driving, compress reduce lines)
- `projectSummary.js` + soft Activity-Codes for `#` column
- `add_multi` supports **each child of the WBS #Root** (+ zone / soft Construction→Groundworks)
- Proposals carry `matches[]` + `scenarioName`
- `compress_to` returns concrete duration-cut **edits** for Accept
- `diagnose_late` uses driving-predecessor wording

## UI (Agent tab)
- Header **AI agents** / Schedule agent greeting + schedule summary link
- `#` button + **3-column** Activity / Wbs / Activity-Code picker
- Placeholder matches PlanLab
- Busy step log (search-edit classification)
- Match bars · Edits proposed/accepted · Created scenario (purple)
- Inline `#` pills in messages

## Verify
`npm run test:agent` · `npm run test:engine` · `node scripts/train-apply.mjs snapshot ...`
