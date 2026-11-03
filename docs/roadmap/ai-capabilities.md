# AI Capabilities settings: roadmap

Live state: [../handoff/ai-capabilities.md](../handoff/ai-capabilities.md). Branch `claude/ai-capabilities-515b71`, one PR against `main`.

## Goal

One settings area, "AI CAPABILITIES", where a planner connects models on this computer, on the local network and online, sees which agents can answer, and decides who answers when the first choice fails. Structure copied from Orca's settings (Agents, AI Provider Accounts, Orchestration). Keys stay on the server and hidden, as today.

## Research (2026-11-03)

### Orca (stablyai/orca, MIT, Lovecast Inc.)

Settings groups in order: AI Capabilities, Set Up, Workflows, Interface, Remote Hosts, Privacy & Security, Advanced, Experimental. AI Capabilities holds:

- **Agents** ("Manage AI agents, set a default, and customize commands."): a Default Agent picker (Auto = first detected), a "{n} detected" header with Refresh ("Re-read your shell PATH and re-detect installed agents"), one row per agent with an availability toggle (`disabledTuiAgents`), "Set as default" and an expandable editor (binary override, launch arguments, environment, model chip). Detection is presence on PATH only (Windows executable names handled, install-dir scan, WSL `which`); no version probe. Empty state: "No agents detected. If one is installed, the probe may have timed out." Model per agent: `agentLaunchChoices[agent].model`, rendered into CLI arguments.
- **AI Provider Accounts** (badge "Optional"): logins are the CLI's own OAuth in a separate home folder per account (Claude, Codex); pasted keys go to files encrypted with the OS keychain (Electron safeStorage). The renderer never gets a value back: "Saved" / "Not saved" with a lock, a password field whose button reads Save or Replace. No "Test connection" button; credentials prove themselves through a usage / rate-limit fetch.
- **Orchestration** ("Coordinate multiple coding agents through Orca."): install the orchestration skill, nested worker depth (default 1), auto-close finished workers. No task routing, no provider fallback.

No Orca code is copied: Solvarium is plain JS/JSX with its own design system, so only the structure and some wording are reused (credited in `NOTICE-ai-capabilities.md`).

### GridCraft (storytold/gridcraft, MIT / Apache-2.0)

No agent, model or provider-account settings. The only AI surface is an information dialog "Agent Control (MCP)" naming the `gridcraft --control` / `gridcraft-cli mcp` commands; GridCraft is an MCP server, not a client. Nothing to reuse.

### Solvarium before this work

- Models tab (`app/src/views/ModelSetupTab.jsx`): chat default, readiness, tabs Connections / Agents (the team roster) / Accuracy benchmark / Solvers. Providers already include online hosts (Claude API, OpenRouter, DeepSeek, andalai) and local ones (Ollama, LM Studio, 9router, Claude login, custom).
- Server (`app/modelsetup.mjs`): keys in gitignored `model-setup.local.json`, page sees `keySet` + `keyHint`, blank keeps, Disconnect clears, unknown provider 400, cross-site 403.

## Gap list

| # | Gap | Decision |
|---|---|---|
| G1 | No OpenAI or Gemini preset | add both, OpenAI-compatible (Gemini through Google's `/v1beta/openai`) |
| G2 | Any base URL accepted: the server would call 169.254.169.254 or a LAN host with a key (SSRF) | `app/netguard.mjs`: loopback always, private hosts only from the user's Local hosts list, link-local never, https for online hosts, DNS checked before every call, redirects not followed |
| G3 | No settings home: models live on a tab only | Models tab becomes the AI Capabilities page with Orca's left nav; the Settings menu gets an "AI Capabilities" entry |
| G4 | No list of agents on this computer | PATH detection of the coding-agent CLIs, found only (no path), loopback only; on/off and model only for agents Solvarium can run (Skedy, Claude Code); the rest are listed as detected and not used by Solvarium (rule: no label for work that does not run) |
| G5 | No fallback when the chat model is down (straight to rules) | Orchestration: fallback order of ready providers, then rules; the reply names the provider that answered (`via`) |
| G6 | Account / subscription logins | only Claude (login) exists (Claude Code CLI sign-in). Codex / Gemini CLI logins: follow-up, needs a runner like `claudeCli.mjs` per CLI |

Not copied from Orca: binary path overrides, launch arguments, environment per agent, worker depth, auto-close (Solvarium does not launch terminal agents).

## Steps

1. Server: presets, URL guard, agents endpoint, per-agent settings, fallback. Acceptance: `test:agent` aicap block, `test:security`, `test:server-ai`, `test:deploy` green.
2. Design board (Before / After in the real app chrome), published; manager approves for the owner.
3. UI: AI Capabilities nav (Agents, AI Provider Accounts, Orchestration) plus the existing benchmark and solvers; Local hosts editor; Settings menu entry. Acceptance: `test-aicap-ui.mjs` green on a dev server, screenshots light and dark.
4. Gate: `npm test` (fast), `test:server*` family, build; review and security pass; CHANGELOG, What's new, PR.

## References for later waves

- Owner, 2026-11-03 (relayed by the home-chat session): "We can also refer to https://www.zztakeoff.com/app/community/product-updates/new-update-mcp-ai-agents-dev-tools-plugin-store-ocr-pdf-text-search-etc how MCP / AI agents can support the work". Input for the follow-up (Codex / Gemini CLI logins, agents that run work through MCP); the CPA plugins wave may use it too. Not read into this PR.

## Open questions

- Owner: should Codex / Gemini CLI logins become runnable providers (G6)? Default: follow-up PR.
- Owner: should the hosted API (`server/ai.mjs`) accept Local hosts? Default: no, hosted keeps `SCHEDMATE_ALLOW_PRIVATE_AI`.
