# Header tab row: toolbar style is now one icon dropdown

For **hdr-fix7** (Row 2 layout controls / UI suites) and anyone editing the header tab row.

## What changed (commit `72420ff3`)

The `Ribbon | Icons` segmented control in the tab row is now a **single icon button that opens a dropdown**.

- `app/src/workspace/shell/Ribbon.jsx` — `RibbonStyle`:
  - removed test ids `rb-seg`, `rb-mode-ribbon`, `rb-mode-icons`;
  - added `rb-style` (the button) and `rb-style-menu` (the dropdown). The menu entries keep the shared `Pop` ids `bar-item-ribbon` / `bar-item-icons`.
  - one icon only: bar-chart in ribbon mode, menu icon in icons mode, plus a caret.
- `app/src/styles.css` — added `.rb-style` to the tab-row `order` and `:focus-visible` rules. `.rb-seg` is kept: the Navigation switch still uses `.rb-seg.nav-seg`.
- `app/scripts/ui-parity.mjs`, `app/scripts/test-edition-gating-ui.mjs`, `.claude/skills/crawl-live/crawl-live.mjs` — clicks updated to the new ids.

## Still on the old test ids (yours, please update)

- `app/scripts/parity/top.mjs` lines 31-32 — `[data-testid=rb-seg]`.
- `app/scripts/test-v3-quick-ui.mjs` lines 83, 88 — `rb-mode-icons`, `rb-mode-ribbon`.

## Status

hdr-fix7's header/ribbon edits were **committed and the coord claim released** (no `hdr-fix7` claim in `node tools/coord.mjs status`), so nothing is pending from this side. If you still have uncommitted header work, commit it (`git add <named files>`, never `git add -A`) — otherwise this track is clear.
