# LEARNED pack v1.0001

**Source:** PlanLab.ai demo videos (Jul 2026 frame extract under `training/_frames/`)  
**Auto-apply default:** ON (`airl.liveTrain.autoApply`)  
**Version id:** `v1.0001` (baseline snapshot retained as `v1.0000`)

## Applied to `agent.js`

1. **Productivity down N%** → `multiply_duration` with `1 + N/100` (longer durations).
2. **`diagnose_late`** query for “why … start … late”.
3. **`compress_to`** query for “accelerate … N weeks/days earlier”.
4. **`add_multi`** structural inserts for “each zone … between A and B”, including flat datasets where zone is in the activity name (e.g. `Bulk excavation — zone A`).
5. **Mention cleanup** — strip trailing punctuation from `#tokens`.
6. Soft root match: PlanLab `#Construction` ≈ AIRL `Groundworks & foundations`.

## Supporting infra

- `liveTrain.js` + `scripts/train-apply.mjs` — semver snapshots + logs under `versions/`
- `trainMeta.js` — browser toggle/version label (default ON)
- Agent tab: “Live train apply” toggle + current version chip
- App answers `diagnose_late` / `compress_to` in chat

## Verification

- `npm run test:agent` (includes productivity, diagnose, compress, add_multi)
- `npm run test:engine`

## Deferred (need more training time / product surface)

Modes.xlsx optioneering, chat file attach, native codes, repeating-pattern reports, CP comparison UI, thumbs feedback.
