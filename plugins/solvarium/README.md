# solvarium plugin

Call any Solvarium MCP tool and open any Solvarium skill from `/solvarium`. Built for agents in this repo and for other yravg apps (Clausarium) that need product knowledge or scheduling without embedding the UI.

## Start here

```text
/solvarium catalog summary
/solvarium catalog regions
/solvarium call plan solve --json '{"plan":{…}}'
/solvarium skills
/solvarium skill coordinate
```

Or from a shell:

```bash
node plugins/solvarium/scripts/solvarium.mjs tools catalog
node plugins/solvarium/scripts/solvarium.mjs catalog summary --pretty
```

## What is inside

| Piece | Purpose |
|---|---|
| `skills/solvarium` | Router skill for `/solvarium` |
| `skills/solvarium-mcp` | MCP install and transport notes |
| `commands/solvarium.md` | Claude Code slash command |
| `scripts/solvarium.mjs` | One CLI for tools + skill paths |

The bridge itself stays in `server/bridge/` (stdio, HTTP, OAuth, toolsets). This plugin is the front door.

## Install

- This repo (Cursor): `.mcp.json` already points at `server/bridge/stdio.mjs`; skill at `.cursor/skills/solvarium/`.
- Claude Code: `claude --plugin-dir plugins/solvarium`, then `/solvarium`.
- Another app: set `SOLVARIUM_ROOT` to this checkout, or connect MCP to its `stdio.mjs` / `solv serve` URL with a toolset-scoped key (`catalog`, `plan`, …).

## Visual map

```bash
node tools/skills-map-serve.mjs
# http://127.0.0.1:33116/live/
```

Heatmap of every skill, slash command and MCP tool (`docs/snapshots/skills-map.html`).

## Proof

```bash
node app/scripts/test-solvarium-plugin.mjs
node app/scripts/test-bridge-catalog.mjs
node app/scripts/test-skills-map.mjs
```

## Notes

- Proprietary. No client schedules, codes or names in the plugin.
- Catalog data is generated from `docs/registry/`; re-run `npm run feature-map` when the registry changes (the MCP always reads the JSON live).
