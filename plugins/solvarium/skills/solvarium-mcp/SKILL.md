---
name: solvarium-mcp
description: >-
  Wire and call the Solvarium bridge MCP (stdio, HTTP, toolsets, catalog). Use
  when installing Solvarium as an MCP server in Cursor, Claude, ChatGPT, or
  another yravg app, or when debugging tools/list and tools/call.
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
- `solv.catalog.shell` (rail, menus, ribbon, panels, docks, **ux**, **navigation**, **features**, **style** — for copying Solvarium chrome into another app)
- `solv.catalog.search`
- `solv.catalog.get`

Sources: `docs/registry/features.json`, `docs/registry/surface.json`, `docs/reference/solvarium-latest/shell.json`. Suites: `npm run test:bridge-catalog` and `npm run test:shell-map` from `app/`.

## Plan tools (scheduling as a service)

- `solv.plan.solve` / `solv.plan.stage`
- Client: `server/bridge/client.mjs` `createSolvClient`

## When stuck

1. `node plugins/solvarium/scripts/solvarium.mjs tools`
2. `node server/bridge/solv.mjs help <tool>`
3. `node app/scripts/test-bridge.mjs` and `test-bridge-catalog.mjs`

Hand off detail: `docs/handoff/solv-bridge.md`.
