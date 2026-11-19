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
| **`LEFT-NAV.md` + `ux.clausarium.threeConcepts`** | **Navigation** (C→N), **Navigation Favourite**, **Favourite** (dock-left) |
| **`RIGHT-PANE.md` + `ux.right.threeConcepts`** | **Inspector chrome**, **Screen Inspector R\<n\>**, panes, **Session rail**, vs **ws-dock.right** |
| `ux.left.favourites` | Solvarium Favourite — Clausarium ★ copies this |
| `ux.alwaysVisible` | Left + right **icon rails always on** |
| `ux.windows` + docks | `ws-dock.left` / `.right` / `.home` (Favourite → left; tools may → right) |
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

## Right pane (memorize)

| Concept | Code / surface | Behaviour |
|---|---|---|
| **Inspector chrome** | `ws-insp` + `ws-insp-icons` | Rail **always on**; resize/hide body only |
| **Screen Inspector** | body **R\<n\>** | Follows main **C\<n\>** (Clausarium screen insp) |
| **Inspector panes** | icon → pane body | Chrome Solvarium 100%; pane ids may be domain |
| **Session rail** | `srail` | **Home only** inside right host |
| **Right dock** | `ws-dock.right` | Feature windows — **not** Inspector |

**FAIL:** empty right when closed; Navigation tree on the right; no Home session rail.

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
- [ ] `ws-insp-icons` visible when insp closed; Home has `srail`  
- [ ] Main C\<n\> → Screen Inspector R\<n\> when screen declares insp  
- [ ] Settings full page + Ctrl+F  
- [ ] Coloured `ic p6i` icons  

Detail: `LEFT-NAV.md`, `RIGHT-PANE.md`, `COPY-PLAYBOOK.md`. Skill: `solvarium-mcp`.
