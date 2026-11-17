---
description: Call any Solvarium MCP tool or open a Solvarium skill (/solvarium)
argument-hint: "[tools|call|catalog|skills|skill|mcp|help] …"
---

Run the Solvarium router. Arguments: $ARGUMENTS

1. Read `plugins/solvarium/skills/solvarium/SKILL.md` (or `${CLAUDE_PLUGIN_ROOT}/skills/solvarium/SKILL.md` when the plugin is installed) and follow it.
2. Execute the matching route for `$ARGUMENTS` with `node plugins/solvarium/scripts/solvarium.mjs …` from the Solvarium repo root (set `SOLVARIUM_ROOT` when this session is not inside that checkout).
3. Return the JSON or skill path. Do not invent catalog ids or schedule numbers. Quote measured output.
