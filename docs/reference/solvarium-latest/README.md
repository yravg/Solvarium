# Solvarium latest shell reference

Machine-readable workspace chrome **and UX** for copying Solvarium into another app: left/top/right/bottom behaviours, navigation acts, every feature with open paths, and style tokens.

Start here: **[COPY-PLAYBOOK.md](./COPY-PLAYBOOK.md)**.

## Sources

1. **Code** — `shell.json` from `server/bridge/shellMap.mjs` / `solv.catalog.shell` (shell modules + `features.json` + `surface.json` + descriptor hotkeys).
2. **Live captures** — PNGs / measured CSS from the newest desk (historically :33102) in `captures/`.

```bash
node tools/shell-map.mjs
```

Explorer: `shell-map.html`. MCP: `solv.catalog.shell` (`section=ux|navigation|features|style|…`).

## Snapshot

| Part | Count / ids |
|---|---|
| Features | 482 |
| Header groups | home, plan, schedule, analyse, report, assist, addins, community, teams, learn |
| Menu groups | project, gantt, action, filter, calc, risk, reports, compare, view, window, help |
| Left / right / bottom | wbs, obs, views, recent · 9 panes · 12 tabs |
| Rail | nav, cat:plan, cat:resources, cat:cost, cat:risk, cat:control, cat:compare, cat:exchange, cat:automation, cat:workspace, cat:help |
| Nav flows | Open a main screen; Open a feature window; Open from left favourites; Toggle Navigator (left panel); Inspect selection; Toggle chrome; Calculate / level; Open Settings (Orca-pattern page) |

Generated 2026-11-19.
