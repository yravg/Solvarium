# Right pane: Inspector chrome · Screen Inspector · Session rail · Right dock

Do not merge these. Agents often ship a blank right gutter or put Navigation trees on the right.

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
# Read this file, then:
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
# → atlas.right (+ atlas.home.sessionRail + atlas.windows for dock-right)
```

## Codes (Clausarium, mirrors left C/N)

| Code | Meaning |
|---|---|
| **C\<n\>** | Main page (center) |
| **N\<n\>** | Left Navigation for that main |
| **R\<n\>** | **Screen Inspector** — that main’s own right panel body (details / graph / links / … for C\<n\>) |

Open C73 ⇒ default right body **R73** when the screen declares an inspector. Icon-rail panes can override until the screen changes.

## Four surfaces (do not invent a fifth)

| # | Name | Surface | Behaviour | Solvarium? |
|---|---|---|---|---|
| 1 | **Inspector chrome** | `ws-insp` + `ws-insp-icons` | Always-on icon rail; open column with tabs/side, `insp-split` resize, hide without removing rail | **Yes — copy 100%** (`ux.right.chrome`) |
| 2 | **Screen Inspector** | Body **R\<n\>** inside `ws-insp` | Follows main **C\<n\>** (screen’s own right panel). Clausarium: `insp-tab-screen` / `sp.insp` | Solvarium uses fixed schedule panes driven by **selection**, not per-screen R codes |
| 3 | **Inspector panes** | Icon buttons → pane bodies | Solvarium: filters/display/props/why/notes/agent/loading/tags/expect. Clausarium: details/graph/links/tables/attention/clocks/project (domain swap OK; **chrome identical**) | Yes chrome; pane **ids/content** may differ |
| 4 | **Session rail** | `srail` inside right host on **Home only** | Environment / Context / Connections / History. Icons still in `ws-insp-icons`; picking a pane opens under/beside session | **Yes — copy** (`ux.home.sessionRail`) |
| — | **Right dock** (related) | `ws-dock.right` | Feature **windows** docked right (WindowHost). **Not** the Inspector. Independent zone | Yes (`ux.windows`) |

## One picture

```
┌────────── main C<n> ──────────┬─ right host ─────────────────────────────┐
│                               │  [optional open column]                   │
│                               │    Home: Session rail (srail)             │
│                               │    + Screen Inspector R<n>  OR            │
│                               │    + Inspector pane body (props/…)        │
│                               │  ┌ ws-insp-icons (ALWAYS ON, 25px) ─┐     │
│                               │  │ pane icons · panes menu · help   │     │
│                               │  └──────────────────────────────────┘     │
│  (ws-dock.right is a SEPARATE WindowHost zone — not this column)          │
└───────────────────────────────┴───────────────────────────────────────────┘
```

## Rules

### 1. Inspector chrome = Solvarium 100%
- Closed (`ws-insp-closed`) **still shows** `ws-insp-icons`.
- Open: `ws-insp-col` + `ws-dtabs` (tabbed) or side-by-side + fold strips.
- Resize: `insp-split` (240–520). Hide: icon toggle / pane × / Close all — **rail stays**.
- Coloured `ic p6i` icons. Panes menu: side-by-side, fold all, close all, pin, detach → float U04.
- Alt+I toggles open; Ctrl+Alt+P/W/N/A/L (Solvarium) / Alt+1..n for pane index.

### 2. Screen Inspector R\<n\> (Clausarium)
- When main is C\<n\> and the screen registers a right panel → show **R\<n\>** first (`insp-tab-screen`).
- Picking an icon-rail pane switches to that pane until the **screen** changes (then R returns).
- Body = selection/context for that screen (vault note details, COP clocks, graph, links…) — **support**, not a second main editor, not a Navigation tree.
- Solvarium equivalent: pane *content* follows selection; pane *set* is global (no R-codes).

### 3. Inspector panes
- Copy chrome; swap pane list for product domain if needed.
- Do **not** put WBS/N\<n\> Navigation trees on the right.
- Independent of left Favourite dock-left (opening a ★ Favourite must not redefine the right rail).

### 4. Session rail (Home)
- On Home, right host shows `srail` by default even when insp body closed.
- Non-Home screens: no Session rail (icons + panes / R\<n\> only).

### 5. Right dock ≠ Inspector
- `wsOpen(id, props, "dock-right")` → WindowHost zone right.
- Inspector is U04 panel chrome; do not implement Favourite or feature tools *as* replacing `ws-insp-icons`.

## What agents keep getting wrong

| Wrong | Right |
|---|---|
| Right gutter empty when “closed” | `ws-insp-icons` always visible |
| Navigation tree on the right | Trees are **N\<n\>** left; right is R\<n\> / panes |
| No Session rail on Home | Ship `srail` in `insp-home` |
| Monochrome insp icons | Coloured `p6i` |
| Merge Inspector with `ws-dock.right` | Separate surfaces |
| Forget R follows C | Main C73 ⇒ Screen Inspector R73 by default |

## Acceptance

- [ ] `ws-insp-icons` visible with `ws-insp-closed`
- [ ] Open pane → `insp-split` resize; close → rail remains
- [ ] Main C\<n\> with screen insp → right shows **R\<n\>** (Clausarium)
- [ ] Icon pane pick overrides R until screen change
- [ ] Home shows Session rail in right host
- [ ] Left ★ Favourite does not wipe / replace right icon rail
- [ ] Feature window dock-right uses `ws-dock.right`, not Inspector host

Atlas: `ux.right` (+ `ux.right.threeConcepts`), `ux.home.sessionRail`, `ux.windows`.
Sibling: `LEFT-NAV.md`.
