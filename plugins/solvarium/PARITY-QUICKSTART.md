# SolvariumMCP — UI/UX parity quickstart (token-cheap)

For agents cloning Solvarium chrome into **Clausarium** (or any yravg desk).  
Do **not** scrape the live app. Query the catalog once, then build.

## 60-second pull

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
# LEFT PANE — three concepts (do not merge):
#   plugins/solvarium/LEFT-NAV.md
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty
```

Read only these atlas keys:

| Key | What it gives you |
|---|---|
| **`LEFT-NAV.md` + `ux.clausarium.threeConcepts`** | **Navigation** (C→N), **Navigation Favourite** (Clausarium-only), **Favourite** (Solvarium dock-left 100%) |
| `ux.left.favourites` | Solvarium Favourite detail — Clausarium ★ strip copies this |
| `ux.alwaysVisible` | Left + right **icon rails always on** |
| `ux.windows` + `ux.left.leftDock` | `ws-dock.left` tabbed windows (Favourite lands here) |
| `ux.right.chrome` + `ux.right.icons` | Inspector chrome |
| `ux.home.workPane` / `ux.home.sessionRail` | Home Work pane + Session rail |
| `ux.settings` | Full Settings page (Orca pattern) |

## Left pane (memorize)

| Concept | Code / surface | Behaviour |
|---|---|---|
| **Navigation** | `ws-nav`, body **N\<n\>** | Follows main **C\<n\>** (menu/ribbon/history) |
| **Navigation Favourite** | still `ws-nav` | Open **N\<m\>** from any main — Clausarium-only |
| **Favourite** | ★ → `ws-dock.left` | **Keep main.** Solvarium `Favs.runItem`. Mockup **Option B** |

**FAIL:** ★ Favourite changes main page (wrong Option A).  
**FAIL:** Navigation Favourite implemented as dock-left.

## Build order

1. Shell skeleton — always-visible rails  
2. WindowHost docks (left/right/bottom/home)  
3. Inspector  
4. Home work pane + session rail  
5. Settings (Orca)  
6. Left: C/N Navigation + Solvarium Favourite + optional Navigation Favourite  

## Acceptance

- [ ] Main C73 → Navigation N73; switch main → N follows  
- [ ] ★ Favourite → main unchanged; `ws-dock.left` opens; nav may step aside  
- [ ] Second ★ click closes that dock tab  
- [ ] Navigation Favourite (if any) fills `ws-nav` with N\<m\>, not dock-left  
- [ ] Rails visible when panels fold  
- [ ] Settings full page + Ctrl+F  
- [ ] Coloured `ic p6i` icons  

Detail: `LEFT-NAV.md`, `COPY-PLAYBOOK.md`. Skill: `solvarium-mcp`.
