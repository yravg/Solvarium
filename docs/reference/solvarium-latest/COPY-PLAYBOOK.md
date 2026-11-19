# Copy Solvarium shell into another app

Use this when cloning Solvarium chrome (Clausarium, a sold MCP client, a monitoring desk). Structure is authoritative in code; pixels come from captures.

## 1. Pull the atlas

**Agents cloning into another app:** start with `plugins/solvarium/PARITY-QUICKSTART.md` (token-cheap checklist). Then:

```bash
# Panel behaviours (alwaysVisible, left dock, right insp, home, settings/Orca, clausarium)
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty

# How navigation works (screens, acts, flows)
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty

# Compact layout + feature counts
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section summary --pretty

# Every feature + how to open it
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section features --pretty

# CSS tokens to paste into :root
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section style --pretty
```

Or open `shell-map.html` / read `shell.json` in this folder.

## 2. Layout skeleton (reuse order)

```
┌ rail(25)+favs ┬ left-panel* ┬──────── main ────────┬ right-insp(240–520) ┐
│ Nav            │             │                      │                    │
│ ★ templates    │  Navigator  │                      │  pane icons        │
│ fav icons      │  OR docked  │                      │  + open pane(s)    │
│ All / pins     │  feature    │                      │                    │
│ bottom toggle  │  OR names   │ ├────── bottom(≥130) ─┴────────────────────┤
└────────────────┴─────────────┴───────────────────────────────────────────┘
 top: header groups + ribbon + menus + KPI  (above main)

 * left-panel is ONE shared zone (mutex): Navigator (WBS/OBS/views/recent)
   XOR left-docked favourite windows (ws-dock-left) XOR optional ws-favpane.
   Favourites never rewrite Navigator tabs.
```

CSS load order (cascade): `shell-left.css` → `shell-right.css` → `shell-bottom.css` → `shell-top.css` → common (+ `favs.css`). Tokens live in `app/src/styles.css` `:root`.

## 3. Behaviours to port (minimum)

| Region | Must copy | Keys |
|---|---|---|
| **Top** | Header groups → ribbon; last-screen memory; GO_KEYS; F5 maximise | Alt+Shift+1..9, G+letter |
| **Left rail** | nav + favourites under it + `cat:*`/All + pins, Alt+1..9, max 16 slots | Alt+1..9 |
| **Left favourites** | `ws-favs` icons → `wsOpen(…, "dock-left")`; star templates; hover card; nav steps aside | click / Ctrl+click float |
| **Left nav** | Fixed WBS/OBS/views/recent only; pinned; width clamp; not favourite content | Alt+1 / View menu |
| **Right** | 9 panes, tabbed vs side-by-side, fold strips; selection chrome only | Ctrl+Alt+P/W/N/A/L, Alt+I |
| **Bottom** | Activity details + snap heights | Ctrl+J, Ctrl+Shift+J |
| **Windows** | float + dock zones left/right/bottom/center/home | Dock menu |

Details: `ux.left` (incl. `rule`, `favourites`, `navigator`, `leftDock`), `ux.top`, `ux.right`, `ux.bottom`, `ux.windows`, and `navigation.clausariumNotes` in the atlas.

### Clausarium vs Solvarium (agent rule)

| Area | Clausarium | Solvarium |
|---|---|---|
| **Navigator** | Dedicated host; body = main-pane catalog (`ux.clausarium`) | Fixed WBS/OBS/views/recent |
| **Favourites strip** | Open main pane + **auto-appear** that Navigator | `wsOpen(…, "dock-left")` feature tools |
| **Left feature dock** `ws-dock.left` | **Copy Solvarium 100%** (`ux.windows`, `ux.left.leftDock`) | Tabbed windows, title chrome, resize |
| **Right inspector** `ws-insp` | **Copy Solvarium 100%** (`ux.right.chrome`) | Icon rail, coloured icons, resize/hide |
| **Icons** | Coloured `ic p6i` like Solvarium | Coloured P6-style glyphs |

Live Solvarium references agents must not invent around:

1. **Always-visible rails** — `ws-rail2` + `ws-insp-icons` stay mounted when panels fold (`ux.alwaysVisible`). Clausarium must not blank the gutters.
2. **`div.ws-dock.left`** — tabbed feature windows: `ws-title`, `ws-tabs`, FavStar, Dock / Float / Max / Close, `.ws-split`. Atlas: `ux.left.leftDock` + `ux.windows`.
3. **`div.ws-dock.hpane`** (`ws-dock-home`) — Home Work pane (e.g. Project folders F181); hide via `ws-home-hide` / Ctrl+\\. Atlas: `ux.home.workPane`.
4. **`div.ws-insp-icons` + Home `srail`** — right rail always on; on Home the Session rail fills the right host even when insp panes are closed. Atlas: `ux.right.chrome` + `ux.home.sessionRail`.
5. **`aside.ws-insp`** — open column with `ws-dtabs`, **`insp-split`** resize; hide without removing icons. Full right model: `plugins/solvarium/RIGHT-PANE.md` / `ux.right.threeConcepts` (chrome, Screen Inspector **R\<n\>**, panes, Session rail, vs `ws-dock.right`).
6. **Coloured icons** — `ic p6i`, never monochrome.
7. **Settings (Orca pattern)** — full page `#tab=settings` / `settings-page`: Back, grouped nav + badges, Ctrl+F over ROWS, scope bar, Card/Row, `openSettings` + `solv:settings-open`, `updateDecision` (desktop popup / web Reload banner / nav dot). Atlas: `ux.settings`. Pattern from Orca @153d6d0 — **do not paste Orca source** (`NOTICE-ai-capabilities.md`). Clone the shell; swap page bodies for the product.

Clausarium left pane — **read `plugins/solvarium/LEFT-NAV.md` first** (`ux.clausarium.threeConcepts`):

| Concept | Behaviour |
|---|---|
| **Navigation** | Main **C\<n\>** ⇒ left body **N\<n\>** (`ws-nav`). Follows menu/ribbon main changes. |
| **Navigation Favourite** | Clausarium-only: open **N\<m\>** in `ws-nav` from any main. Not a dock window. |
| **Favourite** | **Solvarium 100%:** keep main; `wsOpen(…,"dock-left")`; nav steps aside. Mockup **Option B**. |

**Hard fails:** ★ Favourite jumps main page (wrong Option A); merging Navigation Favourite into Favourite; forgetting C/N pairing.

`ux.clausarium.parityWithSolvarium.agentRule` is the one-liner for agents.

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
