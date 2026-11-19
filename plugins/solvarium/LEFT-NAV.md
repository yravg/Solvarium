# Left Navigation pane — the hard part (read this first)

Agents fail here when they copy **Solvarium** `ux.left` into **Clausarium**.  
Those two products share the **rail chrome**, but **Navigator body + favourites click** are different.

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
# Then ONLY this key for Clausarium left nav behaviour:
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
# → read atlas.clausarium  (NOT atlas.left.navigator / NOT atlas.left.favourites.onClick)
```

## One picture

```
┌─ ALWAYS ON (both products) ─┐   ┌─ WIDE LEFT PANEL ─────────────────────────────┐
│ ws-rail2 (25px)              │   │ Clausarium: ALWAYS host class = ws-nav         │
│  [Navigator toggle]          │   │   body = navCatalog(navScope)                  │
│  [★ fav icons]  ← strip      │   │   e.g. COP tree / Letters / Assist presets     │
│  [pins / All]                │   │                                                │
└──────────────────────────────┘   │ Solvarium ONLY mutex (do not copy for Clau):   │
                                   │   ws-nav (WBS/OBS)  XOR  ws-dock.left (tools)   │
                                   └────────────────────────────────────────────────┘
```

## Decision (30 seconds)

| If you are building… | Read | Favourites click does | Navigator body is |
|---|---|---|---|
| **Clausarium** | `ux.clausarium` | `setTab(main)` + **open that main’s Navigator** | Catalog for `navScope` (COP / Letters / …) |
| **Solvarium** | `ux.left` | `wsOpen(…, "dock-left")` tool window | Fixed **WBS / OBS / views / recent** |

**Rule:** On Clausarium, **never** implement Solvarium `NavBody` tabs (WBS/OBS/views/recent).  
If you see those tabs in Clausarium, the left pane is wrong.

## Minimal state (Clausarium)

```js
{
  activeTab: 'cop',   // center main pane
  navOpen: true,      // ws-nav host visible
  navScope: 'cop',    // which catalog fills the host (may ≠ activeTab if pinned / cross-pane)
}
```

Favourite click (default hard open):

```js
// Pure helper contract (ux.clausarium.favouriteNavApi)
openFavouriteNav('letter')
// → { tab: 'letter', navOpen: true, navScope: 'letter' }

openFavouriteNav('home', { homeKey: 'home' })
// → { tab: 'home', navOpen: false, navScope: null, skipNav: true }
```

Wire:

1. `setTab(tab)`
2. if not `skipNav`: `setNavOpen(true)` + `setNavScope(navScope)`
3. Render `<aside class="ws-nav">` body from `navCatalog(navScope)` — screen `<NavPanel>` or SharedNav fallback

## What Antigravity / clone agents keep getting wrong

| Fail mode | Why it happens | Fix |
|---|---|---|
| Nav shows **WBS / Sections / Views / Recent** | Ported Solvarium `NavBody.jsx` | Delete those tabs. Body = main-pane catalog only |
| Fav click docks a **tool window** left and **closes** nav (`navAside`) | Copied Solvarium `Favs.runItem` → `dock-left` | Favs that name a **main pane** use `openFavouriteNav` — do not `wsOpen(…,'dock-left')` for those |
| Fav icons do nothing | Fav handler missing / only Solvarium feature ids | Map each fav → main key; call `setTab` + auto-appear nav |
| Nav empty / wrong tree after fav | `navScope` not set / still bound to old screen | Set `navScope = main` on fav open |
| “Navigator morphs” treated as bug | Confused with Solvarium fixed nav | On Clausarium, body **should** change with `navScope` |
| Feature editors inside `ws-nav` | Put register UI in nav host | Editors stay in **center** or `ws-dock.left`; nav is catalog only |
| Hide left **rail** when nav folds | Treated nav host and rail as one | Rail (`ws-rail2`) always visible (`ux.alwaysVisible`) |

## Solvarium left (reference only — do not copy into Clausarium nav)

- Navigator = fixed WBS/OBS/views/recent (`ux.left.navigator.contentFixed = true`)
- Favourites = feature tools → `ws-dock.left`; Navigator **steps aside** (closes), content unchanged
- Mutex: one of `ws-nav` | `ws-dock.left` | `ws-favpane`

Clausarium **may** still have `ws-dock.left` for real feature tools (parity with Solvarium docks) — but **favourite strip items that mean “go to COP / Letters / …” are navigation, not dock-left tools**.

## Acceptance (Clausarium)

- [ ] Click COP favourite → center = COP Register **and** left `ws-nav` = COP tree (auto-appear)
- [ ] Click Letters favourite → center + nav both switch to Letters (not stuck on COP)
- [ ] Navigator toggle alone opens/closes host; body still a pane catalog (never WBS tabs)
- [ ] Left rail still visible when nav folded
- [ ] No Solvarium WBS/OBS/views/recent tablist in `ws-nav-body`
- [ ] Feature tool windows (if any) use `ws-dock.left`, not the Navigator host

Atlas detail: `ux.clausarium` (eli5, traps, stateMachine, favouriteNavApi, acceptance).  
Shell chrome copy100: `ux.alwaysVisible`, `ux.windows`, `ux.right`, `ux.home` — separate from this doc.
