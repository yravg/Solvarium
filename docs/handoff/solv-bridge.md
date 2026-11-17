# Handoff: solv bridge (MCP servers + CLI)

Roadmap: [../roadmap/solv-bridge.md](../roadmap/solv-bridge.md). Peer standard: yraverageMilestone `docs/architecture/app-bridge.md`
(one core registry, thin CLI / stdio / HTTP adapters, `solv.<noun>.<verb>`, error codes, read-only default, audit line, manifest hashes).

## Status (2026-10-26)

| Step | State | Evidence |
|---|---|---|
| BRG-1 core, validator, manifest, audit | done | `test:bridge` core block |
| BRG-2 project tools | done | XER / MSPDI / xlsx / JSON round trips |
| BRG-3 schedule tools | done | j30 optimum 43 replayed; offshore CPM 109 / AIRL 119 |
| BRG-4 change sets | done | preview leaves the source unchanged |
| BRG-5 scenarios + Excel scenario book | done | 2 x 3 = 9 scenarios; 24-scenario study book read back sheet by sheet |
| BRG-6 MCP stdio, prompts, resources | done | stdio spawn round trip, 4 protocol versions |
| BRG-7 Streamable HTTP | done | 401 / 403 / 405 / 413 / 429, quota, tenants, inline export |
| BRG-8 CLI `solv` | done | CLI = MCP = core on 16 golden calls |
| BRG-9 cross-app with yra | done | `YRA_MCP_CMD` replay: hashes match peer manifest 1.4.0, chart.create + render |
| BRG-10 CI and docs | done | `npm run test:bridge` in test.yml, suites.md |
| BRG-11 extension, store and book tools (1.1.0) | done | `solv.ext.check/new/test`, `solv.store.search/get` (URL and token from env only), `solv.book.inspect/compare`; `test:ext-bridge` 23, `test:bridge` 79; owner: extensions session |
| BRG-12 browser console | done | `solv console` on http://127.0.0.1:55191: workflow (import, plan, health, risk, scenario study, Excel book, milestone chart), every tool with CLI / MCP equivalents; token + Host + Origin checks, loopback only; `test:bridge` 85 |

| BRG-13 portable plan API (1.4.0) | done | `solv.plan.solve` (stateless CPM + resource-constrained AIRL, optional seeded optimise) and `solv.plan.stage`; hand-computed crane plan in `test:bridge-enterprise` |
| BRG-14 toolsets | done | keys carry `toolsets` (`*` or nouns: plan, schedule, project ...); `tools/list` and `tools/call` both enforce them |
| BRG-15 OAuth 2.1 | done | RFC 9728 / 8414 / 7591, PKCE S256 only, consent with a `solv_` key, rotating refresh, RFC 7009 revoke, hashes only (`server/bridge/oauth.mjs`) |
| BRG-16 operations | done | `x-request-id` echo, JSON access log (no arguments), `GET /metrics` behind `SOLV_METRICS_TOKEN` |
| BRG-17 client SDK | done | `server/bridge/client.mjs`: `createSolvClient`, `SolvError`, retries on 429 / 5xx / network |
| BRG-18 feature + UI catalog (1.5.0) | done | `solv.catalog.summary` / `regions` / `search` / `get` over `docs/registry/features.json` + `surface.json`; shell layout from headerNav/panels; resources `solv://catalog/*`; prompt `product-catalog`; `test:bridge-catalog` |
| BRG-19 workspace shell atlas (1.6.0) | done | `solv.catalog.shell` sections summary/chrome/menu/ribbon/panels/docks/**ux**/**navigation**/**features**/**style**/full; 482 features with how-to-open; panel UX behaviours; style tokens; `COPY-PLAYBOOK.md` + `shell-map.html`; `test:shell-map` + `test:bridge-catalog` |

`node app/scripts/test-bridge.mjs`: 85 passed (90 with `YRA_MCP_CMD`).
`node app/scripts/test-bridge-enterprise.mjs`: 59 passed.
`node app/scripts/test-bridge-catalog.mjs`: catalog tools + MCP resources + shell atlas.
`node app/scripts/test-shell-map.mjs`: shell atlas vs committed reference.

See it: `./solv console` (or `node server/bridge/solv.mjs console`), then open http://127.0.0.1:55191. Claude desktop: launch config `solv-console` in `.claude/launch.json`.

## Install

Claude Code (stdio, read-only):

```bash
claude mcp add solvarium -- node E:/devSchedule/Solvarium/server/bridge/stdio.mjs
```

Claude Desktop `claude_desktop_config.json`:

```json
{ "mcpServers": { "solvarium": { "command": "node", "args": ["E:/devSchedule/Solvarium/server/bridge/stdio.mjs"], "env": { "SOLV_BRIDGE_WRITE": "0" } } } }
```

HTTP (remote callers, per-key tenant workspace, inline outputs only):

```bash
./solv key add my-agent --plan free
./solv serve --port 55190
claude mcp add --transport http solvarium http://127.0.0.1:55190/mcp --header "Authorization: Bearer solv_..."
```

CLI: `./solv tools`, `./solv help scenario study`, `./solv project import --dataset offshore`,
`./solv scenario study --project p-... --json @factors.json --out book.xlsx`. Windows: `solv.cmd`.

Env: `SOLV_BRIDGE_DIR` (workspace, default `.solv-bridge/`), `SOLV_BRIDGE_WRITE=1`, `SOLV_BRIDGE_LOG`, `SOLV_FREE_QUOTA`,
`SOLV_RATE_LIMIT`, `SOLV_HTTP_MAX_BODY`, `SOLV_ALLOWED_ORIGINS`, `SOLV_HTTP_PUBLIC=1`, `SOLV_KEYS_FILE`.

## Feature and UI catalog for other apps (BRG-18, 2026-11-16)

Other apps (Clausarium, connectors) and monitoring agents read product knowledge without scraping the UI:

```bash
claude mcp add solvarium -- node /path/to/yravgSolvarium/server/bridge/stdio.mjs
# or Cursor .mcp.json already points at server/bridge/stdio.mjs
./solv catalog summary
./solv catalog regions
./solv catalog search --q "Gantt" --region menu_ribbon
./solv key add clausarium --plan free --toolsets catalog
```

Tools: `solv.catalog.summary`, `solv.catalog.regions` (shell layout + region counts), `solv.catalog.search`, `solv.catalog.get`.
Sources: `docs/registry/features.json`, `docs/registry/surface.json` (same as `npm run feature-map`). Bridge 1.5.0. Proof: `npm run test:bridge-catalog`.

## `/solvarium` plugin (2026-11-16)

Installable front door for agents and other apps: `plugins/solvarium/` (Claude plugin), mirrored into `.claude/commands/solvarium.md`, `.claude/skills/solvarium/`, `.cursor/skills/solvarium/`.

```bash
claude --plugin-dir plugins/solvarium
/solvarium catalog summary
/solvarium skills
/solvarium skill coordinate
node plugins/solvarium/scripts/solvarium.mjs call catalog get --id F01 --pretty
# from Clausarium: SOLVARIUM_ROOT=/path/to/yravgSolvarium node …/solvarium.mjs …
```

Proof: `npm run test:solvarium-plugin`.

## SolvariumMCP private package (2026-11-16)

Installable plugin zip + folder for ORCA / Claude Code / Cursor / npm:

```bash
cd app && npm run build:solvarium-mcp
# → /home/user/dev/Solvarium/SolvariumMCP
# → dist/SolvariumMCP.zip
SOLVARIUM_ROOT=$PWD/.. node ../SolvariumMCP/scripts/install-session.mjs
claude --plugin-dir /home/user/dev/Solvarium/SolvariumMCP
```

One-shot agent prompt: `SolvariumMCP/ONE_SHOT.md`. Proof: `npm run test:solvarium-mcp-pkg`.
Private GitHub `yravg/SolvariumMCP`: needs a PAT (`GH_TOKEN=… SolvariumMCP/scripts/publish-github.sh`). Deploy keys on this VPS only cover yravgSolvarium.

## Skills map board (2026-11-16)

Interactive heatmap of every Claude / Cursor / plugin skill, slash commands and MCP tools (development board, Clausarium `/live/` style):

```bash
node tools/skills-map-serve.mjs
# http://127.0.0.1:33116/live/  or  docs/snapshots/skills-map.html
```

Rebuild: `node tools/skills-map.mjs`. Proof: `npm run test:skills-map`.

## Use Solvarium from another yravg app (BRG-13..17, 2026-11-15)

One call, no import step: send a portable plan, get CPM and resource-constrained dates back.

```js
import { createSolvClient } from '<path to Solvarium>/server/bridge/client.mjs'; // or copy the file: no dependencies
const solv = createSolvClient({ url: 'http://127.0.0.1:55190/mcp', token: process.env.SOLV_TOKEN });
const r = await solv.plan({
  start: '2027-01-04', calendar: { workweek: [1, 1, 1, 1, 1, 0, 0], holidays: ['2027-01-06'] },
  resources: [{ id: 'CRANE', capacity: 1 }],
  tasks: [{ id: 'A', duration: 2, resources: { CRANE: 1 } }, { id: 'B', duration: 3, resources: { CRANE: 1 } }, { id: 'C', duration: 1, depends: ['A', 'B'] }],
});
// r.cpm.finish, r.levelled.finish, r.critical, r.tasks[i].{start, finish, totalFloat, levelledStart, levelledFinish}, r.resources[i].{peakCpm, peakLevelled, overloads}
```

Links: `"A"` (FS), `"A:SS"`, `"A:FF+2"`, `"A:+3"` (FS lag 3), or `{ on, type, lag }`. Durations and lags are whole working days. A 0-day
task is a milestone; after an FS / FF link it is dated on its predecessor's finish. Constraints: `{ type: SNET | SNLT | FNET | FNLT | SO | FO | MSO | MFO | ALAP, date }`.
`options: { rule: LST | LFT | SLK | ES | MTS, optimize: { iterations, seed } }`. `solv.plan.stage` keeps the plan for health, drag, Monte Carlo, scenarios and XER / MSPDI / Excel export.

Least privilege per app: `./solv key add milestone --plan pro --toolsets plan,schedule,chart`. Toolsets are the `<noun>` of `solv.<noun>.<verb>`; `*` = all.

Connector hosts (claude.ai custom connector, ChatGPT, Cursor): point them at `<SOLV_PUBLIC_URL>/mcp`. They discover OAuth from the 401
(`resource_metadata`), register themselves, and the person approves on the consent page by pasting a `solv_` key. The connection then acts
with that key's projects, plan and toolsets, cut to the scopes asked for; `solv key revoke <id>` ends every token behind it. Public deploy:
`SOLV_HTTP_PUBLIC=1`, TLS in front, and `SOLV_PUBLIC_URL=https://...` (without it a public bind serves no OAuth, so metadata never comes from a Host header).

Operations: send `x-request-id` (or read the one the server makes); `<workspace>/access.log` (or `SOLV_ACCESS_LOG`) has one JSON line per request
(key id, JSON-RPC method, tool, status, ms; never arguments); `GET /metrics` with `Authorization: Bearer $SOLV_METRICS_TOKEN` gives Prometheus counters
`solv_tool_calls_total{tool,status}` and `solv_tool_duration_seconds_sum{tool,status}`. OAuth store: `SOLV_OAUTH_FILE` (default `<workspace>/oauth.json`).
Behind a reverse proxy set `SOLV_TRUST_PROXY=1` so the per-IP limits (consent pages 60 a minute, 10 wrong keys per 15 min, 20 registrations
an hour) use the last `x-forwarded-for` hop. The access log rotates to `.1` past `SOLV_ACCESS_LOG_MAX` (50 MB) and skips unauthenticated 404s.

Security review (2026-11-15, independent reviewer, before shipping): no high finding. Fixed: Prometheus label injection and unbounded
labels (unknown tool names count as `unknown`), uncapped consent nonces / limiter maps, Host-header OAuth on a public bind, proxy IPs,
evicted clients keeping tokens, refresh replay (now revokes the whole sign-in), redirect URI length, the consent page now shows the full
redirect URI and says the app name is unverified. Known, by design: `solv.project.call` sits in the `project` toolset but runs read-only
`sol_*` analysis methods (CPM, DCMA, risk), so a `project`-only key can analyse; give `project` only to apps that may.

Not built yet: SSE streaming and progress notifications for long calls (optimise, Monte Carlo, scenario study), async jobs, per-tenant usage
billing beyond the monthly quota, an organisation identity provider as the consent step (today: a `solv_` key), and an MCP registry `server.json`.

## Changing a tool

Bump its `since` (and `BRIDGE_VERSION` when the change breaks callers), then `node server/bridge/solv.mjs manifest --write` and
`contract --write`. `test:bridge` fails on drift. Tell the yra session: it hashes the tools it calls.

## Open

- `server/bridge/extensions.mjs` + `app/scripts/test-bridge-ext.mjs` (solv.ext.*, solv.book.*, solv.store.*) come from another session
  (ext-xlg-build); not wired into `index.mjs` and not part of this commit.
- Demo quirk: in the synthetic campaign "Two spreads" lowers the spread cost (cost = duration x day rate). Fine for a demo.
- A template book needs a Gantt workbook whose date header covers every scenario; otherwise the book falls back to a fresh workbook with a warning.

## Next

Owner: decide hosted plans and pricing before `SOLV_HTTP_PUBLIC=1` on a VPS (TLS in front).
