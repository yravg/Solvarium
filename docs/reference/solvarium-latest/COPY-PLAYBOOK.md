# Copy Solvarium shell into another app

Use this when cloning Solvarium chrome (Clausarium, a sold MCP client, a monitoring desk). Structure is authoritative in code; pixels come from captures.

## 1. Pull the atlas

```bash
# Compact layout + feature counts
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section summary --pretty

# Panel behaviours (left / top / right / bottom)
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty

# How navigation works (screens, acts, flows)
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty

# Every feature + how to open it
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section features --pretty

# CSS tokens to paste into :root
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section style --pretty
```

Or open `shell-map.html` / read `shell.json` in this folder.

## 2. Layout skeleton (reuse order)

```
┌ rail(25) ┬ left-nav(210–440) ┬──────── main ────────┬ right-insp(240–520) ┐
│          │                   │                      │                    │
│          │                   ├────── bottom(≥130) ──┴────────────────────┤
└──────────┴───────────────────┴───────────────────────────────────────────┘
 top: header groups + ribbon + menus + KPI  (above main)
```

CSS load order (cascade): `shell-left.css` → `shell-right.css` → `shell-bottom.css` → `shell-top.css` → common. Tokens live in `app/src/styles.css` `:root`.

## 3. Behaviours to port (minimum)

| Region | Must copy | Keys |
|---|---|---|
| **Top** | Header groups → ribbon; last-screen memory; GO_KEYS; F5 maximise | Alt+Shift+1..9, G+letter |
| **Left rail** | nav + `cat:*` flyouts, Alt+1..9, max 16 slots | Alt+1..9 |
| **Left nav** | WBS/OBS/views/recent, pinned, width clamp | Alt+1 / View menu |
| **Right** | 9 panes, tabbed vs side-by-side, fold strips | Ctrl+Alt+P/W/N/A/L, Alt+I |
| **Bottom** | Activity details + snap heights | Ctrl+J, Ctrl+Shift+J |
| **Windows** | float + dock zones left/right/bottom/center/home | Dock menu |

Details: `ux.left`, `ux.top`, `ux.right`, `ux.bottom`, `ux.windows` in the atlas.

## 4. Navigation model

Every UI action is an `act` object (see `navigation.actVocabulary`):

- Screen: `{ do: "tab", tab: "gantt" }` or `{ do: "sub", tab: "risk", sub: "results" }`
- Feature: `{ do: "open", id: "F01" }`
- Panel: `{ do: "panel", sec: "nav"|"insp"|"bottom" }`
- Inspector pane: `{ do: "pane", k: "props" }`
- Calc: `{ do: "calc", cmd: "cpm" }`

Feature open paths are listed on each row of `features.items[].how` (rail / ribbon / palette / menu / hotkey).

## 5. Features list

`features.items` has every registry record (windows + help topics) with:

- `category` / `ribbonGroup` — which rail slot and header group owns it
- `how[]` — copy-paste open routes
- `reach[]` — surface control paths (testid + crawl path)
- `tests` / `code` — proof and source files

Filter in the explorer or: `solv.catalog.search --q …`.

## 6. Style tokens

Paste `ux.copyStyle.defaultTokens` (or `section=style`) as CSS variables:

```css
:root {
  --panel: …; --card: …; --accent: …; --text: …;
  /* …all keys from style.defaultTokens… */
}
```

Keep components on variables only (`b1.css` pattern). Theme seeds are in `style.themeSeeds` for dark/light/HC variants.

## 7. Captures

Drop PNGs from the live desk (:33102) into `captures/` for pixel parity. Structure does not wait on captures.
