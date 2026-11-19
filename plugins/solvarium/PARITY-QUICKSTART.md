# SolvariumMCP — UI/UX parity quickstart (token-cheap)

For agents cloning Solvarium chrome into **Clausarium** (or any yravg desk).  
Do **not** scrape the live app. Query the catalog once, then build.

## 60-second pull

```bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
# LEFT NAV is the failure magnet — read this BEFORE ux.left:
#   plugins/solvarium/LEFT-NAV.md
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
node $SOLVARIUM_ROOT/plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty
```

Read only these atlas keys (skip the rest until needed):

| Key | What it gives you |
|---|---|
| **`LEFT-NAV.md` + `ux.clausarium`** | **Clausarium left nav (tricky).** Fav → main+nav auto-appear. **Ignore** `ux.left.navigator` / Solvarium WBS tabs. |
| `ux.alwaysVisible` | Left + right **icon rails always on** (never unmount when panels fold) |
| `ux.windows` + `ux.left.leftDock` | `ws-dock.left` tabbed **feature tool** windows (not Clausarium fav navigation) |
| `ux.right.chrome` + `ux.right.icons` | `ws-insp` / `ws-insp-icons` / `insp-split` resize+hide, coloured `p6i` icons |
| `ux.home.workPane` | Home `ws-dock.hpane` / `ws-dock-home` (Work pane) |
| `ux.home.sessionRail` | Home Session rail (`srail`) inside the right host |
| `ux.settings` | Full Settings page (**Orca pattern**): `#tab=settings`, grouped nav, Ctrl+F row search, Card/Row, `openSettings` / `solv:settings-open`, `updateDecision` |
| `ux.left` | **Solvarium-only** left semantics (warningForClones). Rail chrome ok to copy; nav body + fav click are NOT for Clausarium. |
| `ux.clausarium.parityWithSolvarium` | copy100 vs differOnly + agentRule one-liner |

## Build order (do not invent)

1. **Shell skeleton** — `ws-host`: always-visible `ws-rail2` + center + always-visible `ws-insp-icons` (+ optional open insp body).
2. **WindowHost docks** — left / right / bottom / **home** with Solvarium title chrome.
3. **Inspector** — closed = icons only; open = tabs + `insp-split`; coloured icons.
4. **Home** — Work pane (`hpane`) + Session rail on the right host.
5. **Settings (Orca)** — full page `s-win` / `settings-page`: Back, Ctrl+F search over ROWS, grouped nav + badges, scope bar, Card/Row pages, `openSettings` + update pop-up/Reload banner. Pattern from Orca @153d6d0 — **read, do not copy Orca source** (`NOTICE-ai-capabilities.md`). Swap page bodies for your product; keep the shell.
6. **Clausarium Navigator (do this from LEFT-NAV.md)** — dedicated `ws-nav` host; body = `navCatalog(navScope)`; fav click = `openFavouriteNav` / `setTab` + auto-open nav. **FAIL** if you ship Solvarium WBS/Views/Recent tabs or fav→`dock-left`+`navAside`.

## Acceptance (fail the PR if any miss)

- [ ] Left rail visible with nav folded  
- [ ] Right insp icon rail visible with insp closed (`ws-insp-closed`)  
- [ ] Feature tool opens as `ws-dock.left` tabbed window (not inside Navigator)  
- [ ] Inspector resizes via `insp-split` and hides without removing the icon rail  
- [ ] Home shows Work pane + Session/inspector rail  
- [ ] Favourite opens its main pane **and** its Navigator (Clausarium)  
- [ ] Clausarium `ws-nav-body` has **no** WBS/OBS/views/recent tablist  
- [ ] Clausarium main-pane favs do **not** use `dock-left` + `navAside`  
- [ ] Icons are coloured (`ic p6i`), not monochrome  
- [ ] Settings is a **full page** (`#tab=settings` / `settings-page`), not only a header popover  
- [ ] Settings Ctrl+F searches rows; pick highlights `data-srow`  
- [ ] `openSettings(app, page)` / `solv:settings-open` lands on the right nav item  
- [ ] Updates: desktop popup vs web Reload banner vs nav dot (`updateDecision`)  

## Anti-patterns (token burn)

- Scraping https://solvarium.yraveragehub.io HTML instead of `solv.catalog.shell`
- Reading `ux.left` for Clausarium Navigator (use `LEFT-NAV.md` + `ux.clausarium`)
- Forcing Solvarium WBS/OBS into Clausarium Navigator / porting `NavBody.jsx`
- Fav → `wsOpen(…,"dock-left")` + closing nav for main-pane shortcuts
- Hiding side rails when panels close
- Putting feature editors inside the Navigator host
- Re-deriving dock chrome from memory — use `ux.left.leftDock.chrome`
- Pasting Orca source into the repo — follow `ux.settings` + `NOTICE-ai-capabilities.md`
- Shipping Settings as avatar-menu-only (must be full page + search)

Detail: `LEFT-NAV.md` (left pane), `docs/reference/solvarium-latest/COPY-PLAYBOOK.md`. Skill: `solvarium-mcp`.
