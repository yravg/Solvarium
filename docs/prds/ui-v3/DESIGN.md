# Solvarium chrome

Source of truth is `docs/prds/four-panel-layout-mock.html`. Tokens live in `design-tokens.json` and in `app/src/styles.css` `:root`. The preview is `design-preview.html`.

## Color

Ink `#14332C` is the header, the tab row and the status bar. Paper `#FBF7EE` is the work surface and the toolbars. Accent `#0EA5A4` is the one highlight (selected tab rule, primary button, on-state). Warning and bad stay ochre and rust. Indigo is not a token.

## Type

Space Grotesk for labels and buttons. IBM Plex Mono for dates, keys and status. Sizes stay 11 to 13 on chrome. No second sans.

## Buttons

One `.btn` family. Default is a paper control with a sand border. Primary is accent fill, no glow. Ink is for a dark control on paper. Ghost has no border. On the ink header and the status bar, the same classes flip to on-ink text. Hover changes the fill. Hover does not move the button. Focus is a 2px accent outline.

Toolbar commands (`.cmd`) stay flat. Icon mode is a 26px square. Label mode stacks the icon over the word. Both sit on paper, left to right.

## Direction

The frame has four edges and they do not swap.

- Top. A 46px ink header, then a 32px ink tab row, then paper toolbars.
- Left. Navigator.
- Right. Properties and Agent side by side.
- Bottom. Activity details, full width, 24px ink status under it.

A browser that has never stored `airl.ws.frame` = `3` opens that frame once (`app/src/workspace/logic/v3frame.js`). Closing a panel after that stays closed.

## What this is not

No glass, no purple fade, no gradient hero, no rounded floating header. Charts may use a hatch. That hatch is data, not chrome.

The Projects shelf (`.ydcs`) uses these same tokens. It does not keep a second orange accent or a second sans.
