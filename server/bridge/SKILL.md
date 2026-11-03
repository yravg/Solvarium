---
name: solv
description: Solvarium scheduling engine from the command line and over MCP. Use it to stage a schedule, run CPM, levelling, risk and health checks, and the community plugin tools (fragnet and EOT, field progress, help). Read only unless SOLV_BRIDGE_WRITE=1.
---

# solv

`node server/bridge/solv.mjs` from the repo root. The same tools, schemas and answers as the MCP server (`solv mcp` on stdio, `solv serve` over HTTP), the in-app agent and WebMCP.

## Start

- `solv repl` (or bare `solv` in a terminal): one solv command per line, `exit` leaves.
- `solv tools` lists every tool; `solv tools cpa` lists the community plugin tools.
- `solv help <tool>` prints a tool's flags from its schema.
- `solv <tool> --flag value ...` runs a tool; quoted values keep spaces; `--json '{...}'` passes the whole input.

## Community plugin tools (CPA)

Every one reads a shipped dataset (`--dataset construction`) or a staged project (`--project p-1a2b3c4d` from `solv.project.import`). None of them writes.

- `solv.cpa.fragnet`: a delay event becomes a one-activity fragnet on a copy: completion before and after, float used, entitlement with its assumptions, a draft EOT notice for review and the chat sentence that proposes it.
  `solv cpa fragnet --dataset construction --event "late permit" --days 10 --before A4`
  A missing value comes back as `need` (nothing is assumed).
- `solv.cpa.progress`: a field sheet (`--csv @return.csv` or `--base64 @return.xlsx --name return.xlsx`) matched to activities: status date, matched rows, refused rows with the reason, the changes, the preview text. Nothing is committed.
- `solv.cpa.help`: `solv cpa help --question "why is the fragnet tied to A3?"` answers from the plugin help pages with sources, or returns a Community post draft (`answered: false`). It never edits.
- `solv.cpa.registry`: the five plugins, these tools and the doors (chat, mcp, cli, webmcp). The same list is in `server/bridge/registry.json` (`solv registry --write`).

## Exit codes

0 ok, 1 usage, 2 invalid_input, 3 forbidden, 4 not_found, 5 unknown_tool, 6 unavailable, 7 quota_exceeded.

## Rules

- A change is a proposal the planner accepts in the app. No tool installs, deploys or commits.
- Client schedules stay in the bridge workspace (`.solv-bridge/`, gitignored); never paste client names into a post or a commit.
