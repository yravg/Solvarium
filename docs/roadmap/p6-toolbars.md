# P6-style toolbars in the Solvarium ribbon

Handoff (live state): [docs/handoff/p6-toolbars.md](../handoff/p6-toolbars.md).

## Goal
In the "All toolbars" mode the ribbon shows the same 20 toolbars as Primavera P6: same captions, same order, same buttons in the same order, the same buttons on by default, each with our own hand-drawn full-colour SVG icon that reads as the same picture as the P6 icon in a modern style. Group tabs, Ribbon mode and every existing command keep working.

Source of truth (outside this repo, read-only): `PrimaveraP6/docs/p6-toolbar/commands.json` (20 toolbars, 187 commands). The repo holds a stripped copy, `app/scripts/fixtures/p6-toolbars.json`: id, label, default_visible, toolbar only.

Legal line: every icon is hand-written SVG. No tracing, no embedded or converted Oracle bitmap, no Oracle logo, no resource name in shipped code, no reference PNG in the repo. Shipped text says "P6-style" at most.

## Gap list (before this work)
- `styleBars.js` had 16 approximate `p6` bars with invented contents, not P6's 20.
- All toolbars order was group clusters first, style bars after.
- No per-button default-off state (`rp.off` only hides).
- Stroke-only icons with one hue per key.
- Two old buttons did nothing or the wrong thing (`cmd:wbs-level` does not exist).

## Steps (acceptance)
1. Fixture and failing suite `test:p6-toolbars`: 20 bars in order, button order, default visibility, icon per command, every enabled button has a real action. Suite fails first, passes at the end.
2. `logic/p6Toolbars.js`: the 20 bars as data, each command mapped to an existing action or marked not available. Observable: `styleBars` returns the 20 bars.
3. `logic/p6Icons.js`: one colour SVG per command on a 24 grid. Observable: suite passes "every command has an icon", 18 px screenshot legible on light and dark.
4. Ribbon: P6 bars first in All toolbars, Solvarium-only bars after, default-off buttons through "Add or remove buttons", Toolbars checklist lists the 20. Observable: browser check.
5. i18n: `ws/p6bars.js` (en and id), other locales fall back to English as the rest of the shell does.
6. Old `rb-p6-*` testids stay; old buttons with no P6 command move to Solvarium toolbars after the 20.
7. Gate: `npm test`, `test:shell`, `test:dead`, `test:style-bars`, `test:p6-toolbars`, build.

## Open questions (owner)
- Docked left and right bars stay in the ribbon (the shell's dock takes any toolbar by drag, but not as a default). Dock by default?
- Disabled commands: which of them should be built next?
- Saved toolbar order: a browser with a dragged order keeps it until "Reset all toolbars". Migrate?
