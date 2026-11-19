---
name: solvarium-mcp
description: >-
  Wire and call the Solvarium bridge MCP (stdio, HTTP, toolsets, catalog). Use
  when installing Solvarium as an MCP server in Cursor, Claude, ChatGPT, or
  another yravg app, or when debugging tools/list and tools/call. For Clausarium
  left chrome, always pull solv.catalog.shell ux.clausarium (dedicated Navigator
  scoped by main pane; favourite navigation auto-appears).
---

# Solvarium MCP

## Transports

| Transport | Command / URL | Who |
|---|---|---|
| stdio | `node server/bridge/stdio.mjs` (or `./solv mcp`) | Cursor `.mcp.json`, Claude Desktop |
| HTTP | `./solv serve --port 55190` then `POST /mcp` with `Authorization: Bearer solv_…` | Remote apps, connectors |
| CLI | `./solv <tool> …` or `node plugins/solvarium/scripts/solvarium.mjs call …` | Agents in a shell |

## Cursor

Repo `.mcp.json` already registers:

```json
"solvarium": {
  "command": "node",
  "args": ["server/bridge/stdio.mjs"],
  "env": { "SOLV_BRIDGE_WRITE": "0" }
}
```

Reload MCP servers after a pull. Prefer toolset-scoped keys for sold access: `./solv key add app --plan free --toolsets catalog,plan`.

## Catalog tools (product knowledge)

- `solv.catalog.summary`
- `solv.catalog.regions` (shell layout + UI regions)
- `solv.catalog.shell` (rail, menus, ribbon, panels, docks, **ux**, **navigation**, **features**, **style**)
- `solv.catalog.search`
- `solv.catalog.get`

Sources: `docs/registry/features.json`, `docs/registry/surface.json`, `docs/reference/solvarium-latest/shell.json`. Suites: `npm run test:bridge-catalog` and `npm run test:shell-map` from `app/`.

### Left / right panes — two products

```bash
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty
```

| Product | Atlas | Favourites do | Navigator body |
|---|---|---|---|
| **Solvarium** | `ux.left` | `wsOpen(…, "dock-left")`; nav may step aside | Fixed WBS / OBS / views / recent |
| **Clausarium** | `ux.clausarium` | `setTab(main)` + **auto-appear** that pane’s Navigator | Dedicated host; body = catalog for `navScope` |

**Token-cheap path for clone agents:** `PARITY-QUICKSTART.md` + `LEFT-NAV.md`. Left pane has **three** concepts (`ux.clausarium.threeConcepts`): Navigation C→N, Navigation Favourite (Clausarium-only), Favourite = Solvarium dock-left 100% (`ux.left.favourites`). Do not merge them.

**Copy Solvarium 100%** (`ux.clausarium.parityWithSolvarium.copy100`):

| Live chrome | Atlas |
|---|---|
| Always-visible left + right rails | `ux.alwaysVisible` |
| `ws-dock.left` tabbed tools | `ux.left.leftDock` + `ux.windows` |
| `ws-insp-icons` + `insp-split` + R\<n\> / session | `RIGHT-PANE.md` + `ux.right.threeConcepts` |
| Home Work pane `ws-dock.hpane` | `ux.home.workPane` |
| Home Session rail `srail` | `ux.home.sessionRail` |
| Settings full page (Orca pattern) | `ux.settings` |

Only Navigator / favourite-navigation differ (`ux.clausarium`). Settings page *bodies* are product-specific; the Orca-pattern shell is copy100.  

Playbook: `docs/reference/solvarium-latest/COPY-PLAYBOOK.md`.

## Plan tools (scheduling as a service)

- `solv.plan.solve` / `solv.plan.stage`
- Client: `server/bridge/client.mjs` `createSolvClient`

## When stuck

1. `node plugins/solvarium/scripts/solvarium.mjs tools`
2. `node server/bridge/solv.mjs help <tool>`
3. `node app/scripts/test-bridge.mjs` and `test-bridge-catalog.mjs`

Hand off detail: `docs/handoff/solv-bridge.md`.
