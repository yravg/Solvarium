# Solvarium chrome

Source of truth is `docs/prds/four-panel-layout-mock.html`. Tokens live in `design-tokens.json` and in `app/src/styles.css` `:root`. The preview is `design-preview.html`.

## Color

Ink `#14332C` is the header, the tab row and the status bar. Paper `#FBF7EE` is the work surface and the toolbars. Accent `#0EA5A4` is the one highlight (selected tab rule, primary button, on-state). Warning and bad stay ochre and rust. Indigo is not a token.

## Type

Families. Space Grotesk for labels, buttons and prose. IBM Plex Mono for ids, dates, floats, durations, counts, badges and the status bar. No second sans. The stacks are `--font-sans` = `'Space Grotesk', system-ui, 'Segoe UI', sans-serif` and `--font-mono` = `'IBM Plex Mono', ui-monospace, Consolas, monospace` (the mock's `--sans` and `--mono`). The app serves both faces self-hosted (inlined in the single-file build), so it never loads a network font. The mock loads none, so on a machine without them it renders the fallbacks.

Base. `html, body` are `12px/1.35` in `--font-sans`, colour `--text`. `button`, `input` and `select` inherit the size; inputs and selects use `--font-mono`. Nothing sets 16px or 13.33px by inheritance.

Scale (px). 9.5 ribbon captions, the QUICK label. 10 kbd, tags, badges, table heads, KPI labels, avatar initials. 10.5 popover headers, tile labels. 11 chips, scope labels, segmented controls, mono data cells, section headers, the status bar. 11.5 form inputs. 12 everything else: rows, buttons, tabs, panel titles, chat. 12.5 header KPI values. 15 wordmark and tile values. 17 to 18 screen headings.

Weight by role. 400 for buttons, rows and labels. 500 for mono counts next to a title. 600 for the primary button, the selected tab, panel titles, section headers, table heads, tags, badges, and critical floats. 700 for the wordmark and the project name.

Case and tracking. Panel title `.02em`. Section headers 600, 11px, uppercase, `.04em`. Navigator and properties group captions uppercase, `.05em`. Popover headers and table heads uppercase, `.06em`. QUICK label `.07em`. Vertical strip label `.12em`. Nothing else is tracked.

Numerics. Mono carries alignment, so the mock sets no `font-variant-numeric`. The app keeps `tabular-nums` on the sans KPI and analysis numbers it already has; new cells use mono instead.

Floor. The mock goes down to 9.5px for ribbon captions and 10px for labels. `npm run test:a11y-i18n` still asserts no size under 11px in `styles.css`, `workspace/ws.css` and `projects/projects.css`; that conflict is open for the owner.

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
