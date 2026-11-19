---
name: solvarium
description: >-
  Call any Solvarium MCP tool (plan, schedule, catalog, gen, chart, …) or open
  any Solvarium skill. Use for /solvarium, when another yravg app (Clausarium)
  needs Solvarium knowledge or scheduling, or when an agent must query the
  feature/UI catalog without scraping the app.
---

# Solvarium

Router for the Solvarium bridge MCP and the Solvarium skill set. Prefer this over reinventing paths.

## First action

From the Solvarium repo root (or with `SOLVARIUM_ROOT` set):

```bash
node plugins/solvarium/scripts/solvarium.mjs help
```

If the user typed `/solvarium …`, treat `$ARGUMENTS` as the rest of that line and run the matching route below. Do not ask which transport to use. Default is the local bridge through this script (same tools as stdio MCP).

## Routes

| User says | Do this |
|---|---|
| `tools` or `tools catalog` | `node plugins/solvarium/scripts/solvarium.mjs tools [noun]` |
| `call <tool> …` or bare `catalog summary` | `node plugins/solvarium/scripts/solvarium.mjs call …` or `… catalog summary` |
| `skills` | `node plugins/solvarium/scripts/solvarium.mjs skills` then offer the matching skill |
| `skill <name>` | Resolve path with `… skill <name>`, then **Read** that `SKILL.md` and follow it |
| `mcp` | Remind them Cursor `.mcp.json` already has `solvarium` → `server/bridge/stdio.mjs`, or run `node server/bridge/solv.mjs mcp` |
| `help` / empty | Print the CLI help and the catalog / plan cheat sheet below |

Flags for tool calls: `--pretty`, `--json '{…}'`, or `--kebab-case value` matching the tool schema (`solv help <tool>` / `node server/bridge/solv.mjs help catalog search`).

## Cheat sheet (highest value)

Product knowledge for UI clones (Clausarium) and monitoring:

```bash
node plugins/solvarium/scripts/solvarium.mjs catalog summary --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog regions --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section ux --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section navigation --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section features --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section style --pretty
node plugins/solvarium/scripts/solvarium.mjs catalog shell --section panels --pretty
node plugins/solvarium/scripts/solvarium.mjs call catalog search --q "Gantt" --region menu_ribbon --pretty
node plugins/solvarium/scripts/solvarium.mjs call catalog get --id F01 --pretty
```

UI clone parity (Clausarium): read `plugins/solvarium/PARITY-QUICKSTART.md`, then `catalog shell --section ux` → `ux.alwaysVisible`, `ux.windows`, `ux.right`, `ux.home`, `ux.settings`, `ux.clausarium`. Rails always visible; Home needs work pane + session rail; Settings = Orca-pattern full page (`ux.settings`); only nav/favs differ.

Copy playbook: `docs/reference/solvarium-latest/COPY-PLAYBOOK.md` (`shell.json`, `shell-map.html`).

Scheduling from any app:

```bash
node plugins/solvarium/scripts/solvarium.mjs call plan solve --json '{"plan":{"start":"2027-01-04","tasks":[{"id":"A","duration":2},{"id":"B","duration":1,"depends":["A"]}]}}' --pretty
```

HTTP / sold MCP (remote apps):

```bash
./solv key add clausarium --plan free --toolsets catalog,plan
./solv serve --port 55190
# client: Authorization Bearer solv_…  POST /mcp
```

## Skills this router can open

Repo skills under `.claude/skills/` and `.cursor/skills/`, plus `plugins/skedy/skills/` and this plugin. Common ones:

- `coordinate` — multi-agent file claims
- `verify-solvarium` — drive :33033 / Bombadil
- `verify-cpm` — CPM proof
- `feature-standard` — workspace feature contract
- `solvarium-tracker` — feature tracker
- `skedy` / `skedy-mode` — planning engineer mode (plugin)

`solvarium skill <name>` prints the path. Read it. Follow it. Do not paraphrase the skill away.

## Cursor and Claude install

- Cursor in this repo: `.mcp.json` server `solvarium`, skill `.cursor/skills/solvarium/`, command `/solvarium` via `.claude/commands/solvarium.md` when Claude Code is used.
- Claude Code: `claude --plugin-dir plugins/solvarium` then `/solvarium`.
- Another checkout (Clausarium): set `SOLVARIUM_ROOT=/path/to/yravgSolvarium` and run the same script, or point MCP at that checkout's `server/bridge/stdio.mjs`.

## Visual map

Interactive heatmap of every skill, slash command and MCP tool (development board, same idea as Clausarium `/live/`):

```bash
node tools/skills-map-serve.mjs
# open http://127.0.0.1:33116/live/
# or open docs/snapshots/skills-map.html
```

Rebuild without serving: `node tools/skills-map.mjs`. Proof: `npm run test:skills-map` from `app/`.

## Rules

- Never invent feature or control ids. Query `solv.catalog.*`.
- Never put client codes, names or schedules in skills, commits or plugin files.
- Read-only by default. Writes need `SOLV_BRIDGE_WRITE=1` and stay inside the bridge workspace.
- Proof for catalog changes: `node app/scripts/test-bridge-catalog.mjs`. Proof for this plugin: `node app/scripts/test-solvarium-plugin.mjs`.
