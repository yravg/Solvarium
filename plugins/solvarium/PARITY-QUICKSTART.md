# SolvariumMCP — UI/UX parity quickstart (token-cheap)

For agents cloning Solvarium chrome into **Clausarium** (or any yravg desk).  
Do **not** scrape the live app. Query the catalog once, then build.

## 60-second pull

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty
```

Read only these atlas keys (skip the rest until needed):

| Key | What it gives you |
|---|---|
| `ux.alwaysVisible` | Left + right **icon rails always on** (never unmount when panels fold) |
| `ux.windows` + `ux.left.leftDock` | `ws-dock.left` tabbed feature windows (title, tabs, FavStar, Dock/Float/Max/Close, split) |
| `ux.right.chrome` + `ux.right.icons` | `ws-insp` / `ws-insp-icons` / `insp-split` resize+hide, coloured `p6i` icons |
| `ux.home.workPane` | Home `ws-dock.hpane` / `ws-dock-home` (Work pane) |
| `ux.home.sessionRail` | Home Session rail (`srail`) inside the right host |
| `ux.clausarium` | **Only** place Clausarium differs: main-pane Navigator + favourite auto-appear |
| `ux.clausarium.parityWithSolvarium` | copy100 vs differOnly + agentRule one-liner |

## Build order (do not invent)

1. **Shell skeleton** — `ws-host`: always-visible `ws-rail2` + center + always-visible `ws-insp-icons` (+ optional open insp body).
2. **WindowHost docks** — left / right / bottom / **home** with Solvarium title chrome.
3. **Inspector** — closed = icons only; open = tabs + `insp-split`; coloured icons.
4. **Home** — Work pane (`hpane`) + Session rail on the right host.
5. **Clausarium Navigator** — dedicated `ws-nav` host; body = `navCatalog(navScope)`; fav click = `setTab` + auto-open nav.

## Acceptance (fail the PR if any miss)

- [ ] Left rail visible with nav folded  
- [ ] Right insp icon rail visible with insp closed (`ws-insp-closed`)  
- [ ] Feature tool opens as `ws-dock.left` tabbed window (not inside Navigator)  
- [ ] Inspector resizes via `insp-split` and hides without removing the icon rail  
- [ ] Home shows Work pane + Session/inspector rail  
- [ ] Favourite opens its main pane **and** its Navigator (Clausarium)  
- [ ] Icons are coloured (`ic p6i`), not monochrome  

## Anti-patterns (token burn)

- Scraping https://solvarium.yraveragehub.io HTML instead of `solv.catalog.shell`
- Forcing Solvarium WBS/OBS into Clausarium Navigator
- Hiding side rails when panels close
- Putting feature editors inside the Navigator host
- Re-deriving dock chrome from memory — use `ux.left.leftDock.chrome`

Detail: `docs/reference/solvarium-latest/COPY-PLAYBOOK.md`. Skill: `solvarium-mcp`.
