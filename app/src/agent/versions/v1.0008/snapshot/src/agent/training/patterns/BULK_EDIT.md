# BULK_EDIT pattern

## Example prompts
- Add 20% to the duration of all 'Clear ground' activities.
- Add 50% to duration of all #Concrete repair in #S13-14 and #S1-2
- Productivity of all #Piling is down 20%.

## Expected behavior
1. Filter by exact/soft name or `#code` (incl. optional `activity.codes[]`).
2. Multiple WBS mentions → OR group; name/code remains AND.
3. Propose N duration edits with match bars.
4. Pre-accept: estimated CPM time impact on the card.
5. Accept → named scenario + Change baseline for Gantt Δ.

## Acceptance tests
- `resolveEditIntent` returns `matches` + `scenarioName`
- `estimateProposalImpact` returns `{ before, after, delta }`
