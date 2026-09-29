<!-- yraverage-hub:start -->
## yraverage Hub

This folder is linked to the yraverage Hub project `schedmate-airlschedulingengine`: http://localhost:49099/projects/schedmate-airlschedulingengine

- Every commit syncs the documents (PRD, plans, design, architecture, README, AGENTS.md, CLAUDE.md, tasks.json) to the Hub in the background. Source code is never sent.
- After changing documents without committing, run `node ~/.yraverage/hub.mjs sync` so the Hub shows them.
- `node ~/.yraverage/hub.mjs status` shows where the project stands on the Hub: cards by status and open questions.
- The `yraverage-hub` server in `.mcp.json` gives agents the board tools (claim a card, report progress, attach sessions).
<!-- yraverage-hub:end -->
