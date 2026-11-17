---
description: Call any Solvarium MCP tool or open a Solvarium skill (/solvarium)
argument-hint: "[tools|call|catalog|skills|skill|mcp|help] …"
---

Run the Solvarium router. Arguments: $ARGUMENTS

1. Read `.claude/skills/solvarium/SKILL.md` (same text as `plugins/solvarium/skills/solvarium/SKILL.md`) and follow it.
2. Execute the matching route for `$ARGUMENTS` with `node plugins/solvarium/scripts/solvarium.mjs …` from the repo root.
3. Return the JSON or skill path. Do not invent catalog ids or schedule numbers. Quote measured output.
