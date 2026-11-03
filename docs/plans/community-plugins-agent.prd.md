# PRD: Community plugins and agent-native integration (CPA)

Status: DRAFT 1, 2026-11-03, for owner review. Requirements only; the implementation plan comes after the canvas step (section 11).
Owner request: "Create PRD (use ECC plugins) and 5 plugins for Community use and how we can use it as well. See how zzTakeOff use it.
Create workflow for our case and how it can be easily integrated and ask help through agent. We need WebMCP/MCP/CLI, see
CLI-Anything and how we do it at uiux.yraveragehub.io. After that, use canvas-to-app before implementation."
Written with the ECC `plan-prd` template (Problem, Evidence, Users, Hypothesis, Metrics, Scope, Milestones, Open questions, Risks)
plus the three sections the request asks for: the five plugins (5), the agent workflow (6) and the integration doors (7).
Cards: `CPA-nnn`. Builds on `docs/plans/extensions-community.prd.md` (PLG / COM, P0-P7 on main) and does not replace it.

## 1. Problem

The platform is built: `.solx` packages, the `sol.*` schema, sandboxed windows, engine-rule hosts, org and public stores, Community
with repro packs, MCP (`/mcp`, `solv mcp`), and the `solv` CLI (`server/bridge/solv.mjs`). What a planner or a contract manager sees
is still an empty store: there are three first-party packs (offshore calendars, DCMA strict, three-week look-ahead) and nothing a
community member would install to finish a real job. An outside agent (Claude Code, Cursor, Hermes, Claude in Chrome) can reach
the engine through MCP or the CLI, but it has no short path to find, install, test and get help on a plugin, and an agent working
in the open browser tab has no direct door (WebMCP) at all. Unsolved, the platform stays a feature list with no use, and agents keep
clicking through screens instead of calling tools.

## 2. Evidence

- Repo state, not opinion: `docs/handoff/extensions-community.md` lists P0-P7 done; store catalogue = 3 first-party packs.
- `grep` for `modelContext` / `webmcp` in `app/src` and `server`: no match on 2026-11-03. MCP and CLI exist; WebMCP does not.
- The `solv` CLI already follows most CLI-Anything conventions (one schema per tool, `--json`, `solv help <tool>`, typed exit codes
  0-7, `solv mcp`, `solv serve`, `solv console`). Missing against CLI-Anything: a REPL mode, a `SKILL.md` per surface, a registry
  file an agent can search, and a one-line installer.
- uiux.yraveragehub.io pattern (fetched 2026-11-03): one page per item, a one-line CLI installer
  (`npx -y https://uiux.yraveragehub.io/cli/yravg-ui-0.2.0.tgz add all`), and "give your agent the page link". It does not use
  MCP or WebMCP. That is the pattern this PRD copies for the plugin pages.
- Owner demand for plugins people actually use, from the owner's role (planning engineer, project control, contract management):
  Assumption, needs validation by a Community poll after milestone 1 and by install counts (section 4).
- zzTakeOff: the reference behaviour is recorded clean-room in `extensions-community.prd.md` section 4 (plugin = scripts +
  components + data, iframe components, MCP relayed through an approved tab, Community channels, Ready to Test). The reference files
  are on the owner's machine (`E:\devReference\zzTakeOff\`), out of reach from a cloud session, and a web search finds no public
  docs. Anything about zzTakeOff beyond section 4 is TBD, to be checked by the owner or a local session.

## 3. Users

- **Primary: the project planner** (P6 / Spider / Solvarium user on a construction or offshore job) who must turn field data,
  delay events and weather into an updated, defensible schedule every week or month.
- **Primary: the contract manager / claims engineer** who needs delay events shown as fragnets, EOT notices and a monthly
  narrative that hold up under review.
- **Secondary: the community author** (a planner who writes code, or a consultancy) who publishes a pack and wants installs.
- **Secondary: the agent operator**: a person who drives Solvarium from Claude Code, Cursor, Hermes or a browser agent and wants
  tools, not screen clicks.
- **Not for:** anonymous public users (Community stays signed in, PLG non-goal); extensions that call the internet outside
  admin-approved connectors; anything that edits `engine.js` or the Spider math.

## 4. Hypothesis and success metrics

We believe **five useful community plugins, each reachable the same way from the app, MCP, the CLI and WebMCP, with an "ask for
help" path through the agent**, will **turn the extension platform into daily use** for **planners and contract managers**.
We'll know we're right when **each plugin finishes its job in one sitting from any door, and the Community installs them**.

| Metric | Target (proposed, owner may change) | How measured |
|---|---|---|
| Doors per plugin | 4 of 4 (app, MCP, CLI, WebMCP) give the same answer | parity suite: same input, same output hash from each door |
| Time to first result | under 10 min from "install" to first output, no docs read | timed walk per plugin, as the G1 walk does |
| Agent install path | an agent with only the plugin page link installs and runs it | scripted run with Claude Code + MCP and with the CLI |
| Help path | 80 % of "ask for help" questions answered from docs + Community without a human | answer log over the first 4 weeks; TBD baseline |
| Adoption | TBD, needs validation via store install counts 4 weeks after launch | public store stats (PLG-060) |
| No-plugin safety | every golden hash unchanged with none installed (G3) | `test:engine`, golden gates |

## 5. The five community plugins

Each plugin is a `.solx` (PLG manifest) built only from the existing `sol.*` surface and engine extension points. Each one is
published to the public store with its Community thread, a page with a "Copy for agent" block, and a demo on a synthetic project
(never client data). Every write goes through propose, then the planner's Accept, as one undo step.

| # | Plugin (key) | Job it does | Content kinds | Extension points / placements | Highest tier |
|---|---|---|---|---|---|
| 1 | Fragnet and EOT kit (`cpa.fragnet`) | Turn a delay event into a fragnet, insert it on a copy, show the finish shift and drag, write the EOT notice | window, JS command, agent tool, report layout | `gantt.rowMenu`, `dock.right`, `report.export`, `agent.tool` | T1 propose; T3 export |
| 2 | Productivity duration model (`cpa.productivity`) | Durations from quantity x rate x crew, with a community rate library | engine rule, asset pack (rates, fields) | `duration.model`, `gantt.column` (field.calc), `inspector.section` | T1 propose |
| 3 | Weather window planner (`cpa.weather`) | Workable-day calendars and weather risk from a metocean table (CSV) for offshore and marine work | calendar pack, risk model, window | `calendar.pack`, `risk.model`, `file.import`, `kpi.card` | T2 calendars:write after Accept |
| 4 | Field progress capture (`cpa.progress`) | Read a field sheet (CSV / xlsx), match rows to activities, propose actual dates and % complete | import format, window, JS command | `file.import`, `ribbon.group` (progress tab), `progress.updated` hook | T1 propose |
| 5 | Monthly report and narrative (`cpa.monthly`) | S-curve, baseline variance, critical path change and a draft narrative for the period | window, report layout, agent tool | `report.export`, `dashboard.tile`, `agent.tool` (`agent:ask`, answer only) | T0 read; T3 export |

How we use them ourselves: the demo and benchmark projects get all five as the reference walkthrough (What's new tour step per
plugin); the Agent tab uses their agent tools in grounding (plugin 1 answers "what if this event slips 10 days", plugin 5 answers
"summarise this month"); Solvarium for Excel reuses plugin 4's matcher. How the Community uses them: install from the store, fork
with Customize (rates and calendars by country, report wording by company), post a repro pack when a number looks wrong.

Acceptance for each plugin (requirement level; tests named in the plan):
- runs on the synthetic demo with hand-computed expected numbers;
- passes the test kit (`solvarium-ext test --strict`) and the determinism check twice;
- installed with only the plugin page, from each of the four doors;
- uninstall leaves every store byte-identical (PLG-010 rule).

## 6. The agent workflow (our case)

One loop, the same whatever door the person or agent uses:

```
Discover -> Install -> Run (propose) -> Review (diff, Accept by a person) -> Report / Export -> Ask for help -> Improve (fork, Build with AI) -> Publish
```

| Step | What happens | Who can do it | Guard |
|---|---|---|---|
| Discover | search the store and the registry file; read the plugin page | anyone, any agent | read only |
| Install | consent dialog lists scopes in plain words; org approval when the policy says so | person; an agent only asks, the person confirms | PLG-012 consent, F172 policy |
| Run | the plugin's command or tool runs on a copy and returns a proposal | person or agent at its tier | T1 stops at propose |
| Review | diff on the Gantt, finish and float change, calc stamp `key@version` | person | nothing written without Accept |
| Report | report layout, export, Community post preview | person | T3 needs a click |
| Ask for help | a question goes to docs + Community search + the in-app agent with the plugin context; unanswered becomes a Community post with a repro pack the person previews | person or agent | answer only, never an edit; repro anonymised |
| Improve | Customize forks; Build with AI writes a working copy, the test kit runs, the diff shows | builder role | a person presses Deploy |
| Publish | submit to the public store, scan and review | author | PLG-060 review |

"Ask for help through the agent" is a requirement on every door: the in-app chat, MCP, the CLI and WebMCP each expose the same
help tool (read only): it answers from the plugin's help pages, the docs hub and Community threads, cites them, and offers
"Post this question" with a prefilled, anonymised repro pack when it cannot answer.

## 7. Integration doors (WebMCP / MCP / CLI)

One schema, four doors, one answer. The tool list, input and output schemas, tiers and error codes come from the existing schema
source; no door gets a tool another door lacks, except where noted.

| Door | Who uses it | State on 2026-11-03 | What this PRD requires |
|---|---|---|---|
| In-app agent | planner in Solvarium | built (agent pipeline, Build with AI, extension tools) | the help tool; the five plugins' agent tools |
| MCP | Claude Code, Cursor, Hermes, Claude Desktop | built (`/mcp` relay to an approved tab, `solv mcp` stdio, `solv serve` HTTP, `solv.ext.*`, `solv.store.*`) | plugin install request, plugin run, help tool; desktop sidecar bundles `/mcp` (open in handoff) |
| CLI | scripts, CI, agents in a terminal | built (`solv <tool>`, `--json`, exit codes 0-7, `solvarium-ext dev / pack / test / push`) | CLI-Anything parity: REPL mode when run bare, a `SKILL.md` an agent loads, a searchable registry file, a one-line installer in the uiux.yraveragehub.io style |
| WebMCP | a browser agent working in the open Solvarium tab | missing | the open tab registers the same tools in the browser (feature-detected, secure context only), at the user's tier, with the same consent and audit as the MCP tab relay |

Rules every door keeps:
- read tools are T0; anything that changes the schedule returns a proposal and needs a person's Accept (the chat-agent rule:
  args through `normalizeArgs` then `agent.resolveEditIntent`, never a direct edit);
- no deploy, publish or install-without-consent tool on any door;
- every call is an audit row (`agent:<name>` or `x:<key>@<version>`) and counts against the rate rules;
- client data never leaves the machine except through a user click (export, or a Community post the user previews).

Pattern borrowed from uiux.yraveragehub.io: each plugin page carries a "Copy for agent" block (install line for the CLI, the MCP
config snippet, the tool names) so a person can hand the link to any agent. Pattern borrowed from CLI-Anything: one harness per
surface with JSON output, a REPL, a `SKILL.md` and tests that fail, not skip, when the real backend is missing (except client
fixtures, which keep the repo's SKIP rule).

WebMCP note: Chrome's early preview documents `navigator.modelContext.registerTool()` (Chrome 146+, behind a flag); one secondary
source says it moved to `document.modelContext` from Chrome 150. The API name is an open question until checked against the live
Chrome docs at build time.

## 8. Scope

**MVP (milestones 1-3):** plugins 1 (Fragnet and EOT) and 4 (Field progress) end to end on the four doors; the help tool on every
door; CLI REPL + `SKILL.md` + registry file; WebMCP tools for read + propose behind a switch, default off.

**Out of scope**
- Paid plugins and revenue share: still open in `extensions-community.prd.md` 10.1.
- Plugins that call outside services (weather APIs, P6 EPPM, Aconex): only through admin connectors (PLG-063), later.
- An agent that installs or deploys without a person: never.
- A separate MCP server for the Hub (`yraverage-hub` failed to connect from this session; the Hub link is an open question).

## 9. Delivery milestones

| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 0 | Canvas | interactive canvas of the store page, plugin pages, the five plugin windows, the help flow and the agent "Copy for agent" block, approved by the owner | canvas published 2026-11-03 (https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3), owner approval open | docs/roadmap/cpa.md, docs/handoff/cpa.md |
| 1 | Fragnet and EOT kit | a delay event becomes a fragnet, finish shift and notice, from the app and MCP | pending | — |
| 2 | Field progress capture | a field sheet becomes a progress proposal, from the app and the CLI | pending | — |
| 3 | Agent doors | help tool on four doors; CLI REPL, SKILL.md, registry, installer; WebMCP read + propose behind a switch | pending | — |
| 4 | Productivity and Weather | plugins 2 and 3 with community rate and calendar packs | pending | — |
| 5 | Monthly report | plugin 5; all five on the public store with Community threads | pending | — |

## 10. Open questions (owner)

- [ ] Are these the right five? Alternatives held back: TIA windows analysis pack, resource histogram export, P6 code mapper.
- [ ] EOT notice wording: one neutral template, or company templates only (contract-specific wording is the user's)?
- [ ] Rate library source for plugin 2: community-contributed only, or a seeded public norm set (licence check needed)?
- [ ] WebMCP: switch default off until Chrome ships it without a flag? Which API name (`navigator` vs `document`)?
- [ ] Installer host: the Hub (`uiux.yraveragehub.io/cli/...`) or this repo's server releases?
- [ ] Hub card code for the commit footer (the Hub MCP server was unreachable from this session).
- [ ] zzTakeOff details beyond PRD section 4: does the reference expose plugins over MCP tools per plugin, or one generic tool?

## 11. Next step: canvas before implementation

The request asks for `canvas-to-app:canvas-to-app` before implementation. That skill is not installed in this session (the
installed list has `ecc:plan-canvas`, `ecc:gan-design` and the Figma skills). Implementation does not start until milestone 0 is
approved on a canvas, using that skill once installed, or a named stand-in the owner picks.

## 11a. Stories (canvas v2, 2026-11-03)

Story ids used on the canvas boards. Status as drawn: built (in the app today), partial (chat only today), new (MVP), later (milestones 4-5).
Placement follows zzTakeOff: the Store on the Add-ins tab page, Community as its own top tab, an installed plugin window as its own top tab, agent access in Settings.

| Story | What | Status | Board |
|---|---|---|---|
| CPA-001 | Add-ins tab opens its own Store page | new | CP01 |
| CPA-002 | The five plugins on the Store (two MVP, three Coming) | new | CP01 |
| CPA-003 | Packs of today listed (F171 catalogue) | built | CP01 |
| CPA-004 | Plugin page with tabs and Included list | new | CP02 |
| CPA-005 | Copy for agent block (uiux.yraveragehub.io pattern) | new | CP02 |
| CPA-006 | Consent dialog and policy (PLG-012, F172) | built | CP03 |
| CPA-007 | Consent in the A2 permission look with Will / Will not | new | CP03 |
| CPA-010 | Fragnet from a delay event (chat today; one core for every door) | partial | CP04 |
| CPA-011 | Draft EOT notice, neutral template | new | CP04 |
| CPA-012 | Fragnet and EOT tab (needs a PLG-002 structural edit row) | new | CP04 |
| CPA-020 | Progress preview from a field sheet (chat today; core for every door) | partial | CP05 |
| CPA-021 | Refused rows listed with reasons and download | new | CP05 |
| CPA-022 | Field progress tab (needs a PLG-002 progress edit row) | new | CP05 |
| CPA-032 | Community as its own top tab | new | CP06 |
| CPA-033 | Channels, posts, statuses, repro packs (COM-001..007) | built | CP06 |
| CPA-034 | One channel per installed plugin | new | CP06 |
| CPA-030 | Help tool answers from plugin help pages with sources | new | CP07 |
| CPA-031 | Unanswered becomes a Community post preview with a repro pack | new | CP07 |
| CPA-042 | MCP relay and tab tools (PLG-051, F173) | built | CP08 |
| CPA-043 | WebMCP tools behind a switch, default off | new | CP08 |
| CPA-044 | One Agent access page in Settings | new | CP08 |
| CPA-040 | solv cpa tools and the REPL | new | CP09 |
| CPA-041 | SKILL.md and registry.json | new | CP09 |
| CPA-045 | One-line installer (host: owner) | later | CP09 |
| CPA-050 | Productivity duration model | later | CP10 |
| CPA-051 | Weather window planner | later | CP11 |
| CPA-052 | Monthly report and narrative | later | CP12 |

## 12. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| WebMCP API changes or stays behind a flag | high | medium | feature-detect, switch default off, same tool list as MCP so nothing is lost |
| An agent door bypasses consent or tiers | low | high | one guard for every door (PLG-022), escape and tier tests per door |
| EOT output read as legal advice | medium | high | neutral template, "draft for review" on every export, the user owns the wording |
| Client data in a repro pack or a demo | medium | high | anonymiser + leak check (COM-002), synthetic demos only, `test:no-client-codes` |
| Rate library licence | medium | medium | community-contributed with a licence field; no copied norm books |
| Five plugins too many for one wave | medium | medium | MVP is two plugins plus the doors; 2, 3, 5 follow |

---
*Status: DRAFT, requirements only. Implementation planning follows the canvas (milestone 0).*
