# Left pane: Navigation · Navigation Favourite · Favourite

Three different things. Agents fail when they merge them.

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
# Read this file, then:
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
# → atlas.clausarium.threeConcepts  (+ atlas.left for Favourite = Solvarium 100%)
```

## Codes (Clausarium)

| Code | Meaning |
|---|---|
| **C\<n\>** | Main page / screen (center). Example: C73 |
| **N\<n\>** | **Navigation** left pane for that same screen. Example: main C73 → nav host body is **N73** |
| **R\<n\>** | **Screen Inspector** right body for that screen (see `RIGHT-PANE.md`) |

Always pair them: open C73 ⇒ Navigation shows N73 (and Screen Inspector R73 when the screen declares insp). Never invent a floating “generic” nav body.

## The three concepts

| # | Name | What it is | Click / change does | Exists in Solvarium? |
|---|---|---|---|---|
| 1 | **Navigation** | Left `ws-nav` tree/list for the **current** main page | Follows main: menu / ribbon / button changes main C\<n\> ⇒ Navigation becomes N\<n\> | Yes (fixed WBS/OBS there; Clausarium body is pane catalog N\<n\>) |
| 2 | **Navigation Favourite** | Shortcut to open **another screen’s Navigation** (N\<m\>) while staying able to work from any main | Opens / pins Navigation catalog N\<m\> (may keep or switch main — product rule); host stays `ws-nav` | **No** — Clausarium-only |
| 3 | **Favourite** | Rail ★ strip item = **simplified screen as left dock window** | **Keep main page.** `wsOpen(…, "dock-left")`. Nav steps aside if needed. Same fav again closes that dock tab | **Yes — copy Solvarium 100%** (`ux.left.favourites`) |

## One picture

```
┌ rail (always on) ─────────┐  ┌ wide left (mutex-ish) ──────────────────────────┐
│ [Nav toggle]              │  │ Navigation host = always ws-nav                  │
│ ★ Favourites strip  ──┐   │  │   body = N<activeMain>   e.g. C73 → N73          │
│   (Favourite #3)      │   │  │   Navigation Favourite #2 can show N<other>      │
│ pins / All            │   │  │                                                  │
└───────────────────────┼───┘  │ Favourite #3 → ws-dock.left (blue tool window)   │
                        │      │   main page UNCHANGED (Solvarium Option B)         │
                        └──────│   NOT a main-page jump                             │
                               └──────────────────────────────────────────────────┘
```

## Rules (do not invent)

### 1. Navigation
- Host class always `ws-nav`.
- Body id / catalog key = **N\<n\>** where **C\<n\>** is the open main page (unless a Navigation Favourite or pin holds another N).
- When user changes main via **menu bar, ribbon, rail pin that means “open main”, Back/Forward, deep link** → set `activeTab=C\<n\>` and `navScope=N\<n\>` (default follow).
- Body = that screen’s tree/list (COP tree, Letters tree, …). **Not** a second copy of the full main editor.
- Clausarium must **not** ship Solvarium WBS/OBS/views/recent as the Navigation body (Solvarium’s body content differs; host chrome can still match).

### 2. Navigation Favourite (Clausarium-only)
- A list / strip entry that means “open Navigation N\<m\>” (another screen’s nav catalog).
- Use when you need another pane’s tree **as navigation**, not as a docked Favourite window.
- Does **not** replace Favourite (#3). Different control, different intent.
- Optional: pin so N\<m\> stays while main is C\<n\> (cross-pane). `navScope` may then ≠ `N(activeTab)`.

### 3. Favourite = Solvarium 100%
Verified in Solvarium `Favs.jsx` `runItem`:
1. Main page **stays** (except rare `tab:*` items that only switch tab).
2. Feature/screen opens with `wsOpen(id, props, "dock-left")`.
3. If Navigator was open → it **steps aside** (`navAside`); left room goes to the dock window.
4. Second click on the active fav closes that dock; when left dock empties, nav may restore.

Clausarium Favourite strip must do the same. Mockup Option B on `/mockups/favourites-options.html` is this rule.  
**Option A (fav → jump main + swap nav) is NOT Favourite** — that conflates Favourite with Navigation / Navigation Favourite.

## What agents keep getting wrong

| Wrong | Right |
|---|---|
| Fav click changes main page to COP/Letters | That’s Navigation change, not Favourite |
| Fav click = “auto-appear Navigator for that screen” as the ★ behaviour | That’s **Navigation Favourite** or plain Navigation follow — not Favourite |
| Port Solvarium WBS NavBody into Clausarium | Navigation body = N\<n\> catalog for Clausarium screens |
| No dock-left for ★ strip | Favourite **must** dock-left like Solvarium |
| One “left panel” mode that morphs | Keep Navigation host vs Favourite dock as separate surfaces |

## Acceptance

- [ ] Open main C73 (menu/ribbon) → left Navigation shows **N73**
- [ ] Switch main C73 → C1 → Navigation becomes **N1**
- [ ] ★ Favourite click → main still C73; left shows `ws-dock.left` window for that screen; nav may step aside
- [ ] Second click same Favourite closes that dock tab
- [ ] Navigation Favourite (if shipped) can open N\<m\> without pretending to be a Favourite dock window
- [ ] No WBS/OBS/views/recent tablist required in Clausarium Navigation body
- [ ] Left rail always visible when nav folded (`ux.alwaysVisible`)

Atlas: `ux.clausarium.threeConcepts`. Solvarium Favourite detail: `ux.left.favourites`.
