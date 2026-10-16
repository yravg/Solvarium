# SchedMate Agent — a scheduling agent with memory, templates and a knowledge network (working name)
*Supersedes the Agent section of `E:/dev/prd-generator/prd-generator/airl-scheduling-engine/PRD.md`. The AIRL engine, Gantt, histogram and Projects tab are out of scope and must not change.*

## Decisions (confirmed by Enrico, 24 Sep 2026)
| # | Decision |
|---|---|
| D-01 | **The AIRL engine is untouched.** `src/engine/engine.js` and every self-test invariant (j30 = 43, j12051_2 = 227 d, drag figures) stay exactly as shipped. *(Enrico, 24 Sep 2026: "maintain AIRL algorithm", "Don't ever change the algorithm")* |
| D-02 | **Gantt, histogram and the Projects tab are not redesigned.** New agent surfaces sit beside them, never inside them. *(Enrico, 24 Sep 2026: "Don't every change the gantt chart and histogram details… keeping the /yravgdcs-project-tab as well intact… all these are mandatory")* |
| D-03 | **The agent is reachable from every tab** through a floating button that opens the same compact agent panel the Gantt tab already docks. *(Enrico, 24 Sep 2026: "need to have floating AI agent button on all places as well")* |
| D-04 | **Every conversation is kept and can be reopened.** A history panel lists chats grouped by day, searchable, with new, fork and delete. *(Enrico, 24 Sep 2026: "Need to be able to see the history as well", pasted Letter & COP history panel)* |
| D-05 | **The agent has a knowledge network across projects and versions**, built from the local Projects store and from accepted proposals, so it can bring earlier lessons and shared resources into a new answer. *(Enrico, 24 Sep 2026: "brain/network for better judgement… knowledge and connections for several of projects schedules")* |
| D-06 | **Only the wireframe and network idea are borrowed from the Letter & COP agents.** No contract facts, numbers, note names or vault content are copied. *(Enrico, 24 Sep 2026: "remove confidential and numbers… we just need the wireframe and network idea")* |
| D-07 | **The Agent tab gains task templates, references and a composer toolbar** in the Letter & COP layout: presets on the left, thread in the middle, history on the right, composer with grant chips, attach, provider and model selectors, Copy prompt, New, Clear and Send. *(Enrico, 24 Sep 2026: "more detailed templates, history, going to reference etc just like letter & COP agents")* |
| D-08 | **Everything is local-first.** Sessions, lessons and the network live in `localStorage` beside the Projects store; no backend is added. *(observed in repo: `store.js` is a REST-shaped API over localStorage; the single-file build must keep working)* |
| D-09 | **Design boards precede code.** The templates are drawn on the "SchedMate Views" canvas before implementation. *(Enrico, 24 Sep 2026: "use /design for the templates before implementations")* |
| D-10 | **The model never edits directly.** Every edit still goes through `agent.js` proposals and the Accept button, whether it came from the rules, a template or the local LLM. *(observed in repo: `ollama.js` coerces all tool arguments through agent.js)* |

## Problem
The scheduling agent forgets everything when the tab changes or the page reloads: its thread lives only in React state, there is no way to reopen an earlier what-if, and each project is analysed on its own even when the same crews, WBS names and risks recur across versions and across projects. The agent is also only usable from two tabs (Agent and Gantt), so a planner looking at Simulate, Data or Validation must leave the view to ask a question. The Letter & COP agents already solve these problems for correspondence with task presets, a searchable history, a note network with one-hop context expansion and inline references; SchedMate needs the same shape for schedules without importing any of that content.

## Evidence
- **Thread is volatile** — `state.agent.msgs` is reset on dataset change and lost on reload; no history store exists. *(observed in repo: `App.jsx:53`, `App.jsx:587`)*
- **Agent is hidden on five tabs** — `AgentTab` renders only when `tab === 'agent'` or as the Gantt sidebar. *(observed in repo: `App.jsx:1935-1936`, `App.jsx:2972-2985`)*
- **Templates are a flat example list** — `agentExamples()` returns plain strings; nothing explains what each one does or ties it to the open project. *(observed in repo: `App.jsx:1728`)*
- **No cross-project memory** — the Projects store keeps versions per project, but the agent reads only `this.project`; accepted proposals are recorded only as an in-memory scenario list. *(observed in repo: `store.js`, `agentDecide` in `App.jsx:1842`)*
- **No references on answers** — replies carry chips for matched entities but never say which version, data date or earlier decision the answer relied on. *(observed in repo: `agentPush` messages have `chips` and `matches` only)*
- **The reference product does all of this** — the Letter & COP app keeps sessions grouped Today / Yesterday / Last 7 days / Older, task presets that pre-tick context notes with one-hop expansion, a fork-from-here action, a Copy prompt button and reply linkification into typed chips. *(user-reported: pasted history-panel and composer DOM; subagent architecture report, generic wording only)*
- **User asked for it in one message** — "floating AI agent button on all places", "brain/network for better judgement", "see the history", "more detailed templates, history, going to reference". *(user quote, 24 Sep 2026)*

## Users
- **Primary** — Enrico, planning engineer, running what-ifs on several project schedules and their weekly versions, on a laptop, offline-capable.
- **Later** — planners on the same team who open a shared single-file build and want the same templates and history on their own machine.
- **Not for** — a hosted multi-user assistant; contract correspondence (that is the Letter & COP agents' job).

## Hypothesis
We believe that a persistent, cross-project agent with templates and references will make what-if analysis on SchedMate faster and more trustworthy for a planner. We'll know we're right when the same question asked on a new version takes one click from a template instead of retyping, when an earlier accepted change on the same scope is surfaced automatically in the new answer, and when no what-if is lost across reload.

## Success Metrics
| Metric | Target | How measured |
|---|---|---|
| Conversations survive reload | 100 % of sessions reopen with their proposals and status | `npm run test:agent-sessions` round-trips a session through a memory storage |
| Agent reachable everywhere | Floating button on every tab except Agent and Gantt | Playwright check in `scripts/test-projects-ui.mjs` counts the button on each tab |
| Template to proposal | One click fills the composer with a valid instruction for the open project | `test:agent-sessions` fills every preset against the construction dataset and `resolveEditIntent` / `matchQuery` accepts each |
| Lessons resurface | An accepted proposal on a scope is cited the next time that scope is mentioned | Test: accept on `#Piling`, ask again, reply references carry the lesson |
| Network covers the store | Every project and its latest version is a node; resources shared by name link projects | Test: two stored projects with a `LAB` resource share one resource node |
| Engine untouched | `test:engine`, `test:agent`, `test:arcl`, `test:projects` stay green; `engine.js` diff empty | CI and `git diff --stat` |

## What must be true (observable requirements)
*Written so each line can be checked by someone with no access to the code.*

**A. Floating agent button (D-03)**
- On Projects, Simulate, How it works, Drag Lab, Data and Validation a round "✦ Agent" button sits bottom-right above the footer.
- Clicking it slides in a panel on the right with the compact agent (thread, composer, hash picker) for the open project; clicking again or pressing × closes it. The Gantt tab keeps its docked sidebar and shows no extra button; the Agent tab shows none.
- The panel and the Agent tab show the same thread: a question asked in the panel appears in the Agent tab.

**B. History (D-04)**
- The Agent tab has a right-hand History panel with a search box, a "Chats (N)" header and groups Today, Yesterday, Last 7 days and Older ordered newest first.
- Each row shows the title (first user line, or "preset: first line" for a template chat), then meta "6h ago · rules|llm · N turns", and a × that deletes after confirmation.
- "+ New" starts an empty chat; the previous one stays in the list. Any assistant message has "Fork from here", which copies the chat up to that message into a new one titled "… (fork)".
- Reopening a chat restores its messages, including proposals with their accepted, rejected or pending state. A pending proposal from a different project shows as expired and cannot be accepted.
- Sessions survive reload and dataset switches, and are tagged with the project code and version they were asked on.

**C. Task templates (D-07)**
- The left rail lists task presets (Delay impact, Accelerate a milestone, Weather / standby, Productivity drop, Insert activity, Next-month lookahead, Why is it late, Critical path review, Schedule health, Fix open ends, Level & optimize, Schedule summary, Compare critical path), each with a one-line hint and a filter box.
- Clicking a preset fills the composer with the instruction already pointed at real entities of the open project (a WBS, an activity), marks the chat as a task with that preset name, and lists the entities it will read under References.
- The composer shows grant chips for the projects the network may read (the open project by default, "+ Project" adds another from the store), attach (📎 opens the existing schedule-file import), a Provider select (Rules / Local LLM), a Model field, and the buttons Copy prompt, New, Clear and Send.
- Copy prompt puts on the clipboard the same text the agent will read: project summary, referenced entities, earlier lessons on that scope and the request, and confirms with a system line and character count.

**D. Knowledge network (D-05, D-06)**
- The network is built from the Projects store: one node per project, per latest version, per WBS, per resource, per activity, and one per lesson. Edges: project→version→WBS→activity, activity→resource, activity→activity links, lesson→entities it touched. Resources with the same name in different projects are one node, which links the projects.
- A "Network" toggle in the Agent tab replaces the thread with a graph of the focused node and its one-hop neighbours; clicking a node refocuses; the focus follows the last # chip in the composer.
- Accepting a proposal writes a lesson: when, project and version, request, edits summary, time impact and the entity nodes touched. Rejecting writes nothing.
- When a new request mentions an entity with lessons, the reply carries "Earlier on this scope" with those lessons as references, before any proposal card.
- No text, names or numbers from the Letter & COP vault appear anywhere in SchedMate; only the panel layout and the graph idea are reused.

**E. References (D-07, D-10)**
- Every agent reply lists reference chips: the version and data date it answered on, the activities, WBS and resources it read, the DCMA checks it ran, and lessons it used.
- Clicking an activity chip selects it in the Gantt; clicking a lesson opens the chat that produced it; clicking a version chip opens that project version.
- Proposals still need Accept; the LLM, presets and lessons only shape the request text and the references.

## What to learn from, and where to be better
| Reference | Learn from it | SchedMate must be better at |
|---|---|---|
| Letter & COP agents (local app) | Three-panel chat, task presets that pre-load context with one-hop expansion, history buckets with fork and delete, Copy prompt, reply linkification into typed chips | Entities are schedule objects with dates and floats, so references can jump to the Gantt; lessons carry measured time impact, not prose |
| yraverage Hub assistant dock | Floating pill on every page, panel with tabs, cites and one-click audited actions | Works offline in a single HTML file; no server, no SSE |
| Hub brain map and local graph dock | Typed nodes with degree, focus + hops local star, dock width and open state remembered | Built from schedule structure (WBS, links, resources) rather than documents; cross-project link by resource name |

## Scope
**MVP — Agent v2 (this PRD)**
Floating agent button and drawer on every tab; persistent sessions with history panel, search, new, fork, delete; task presets with hints and project-aware fill; composer with grant chips, attach, provider, model, Copy prompt, New, Clear, Send; knowledge network over the Projects store with a network view; lessons written on Accept and cited on later requests; reference chips on every reply. Design boards on the "SchedMate Views" canvas first.

**Out of scope**
- Any change to the AIRL engine, the search, the Gantt, the histogram or the Projects tab.
- A server, sync between machines, or a vector store; the network is rebuilt from localStorage on demand.
- Importing Letter & COP notes, contracts or registers.
- Training the local LLM on lessons (the live-train pipeline stays as it is).

## Delivery Milestones
| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 1 | Design boards | Agent v2, Network and Drawer boards on the "SchedMate Views" canvas | done | this PRD |
| 2 | Sessions and history | Persistent sessions, history panel with groups, search, new, fork, delete; drawer + floating button | done | [2026-09-24-agent-knowledge-network.md](../../docs/superpowers/plans/2026-09-24-agent-knowledge-network.md) |
| 3 | Templates and composer | Presets rail, project-aware fill, composer toolbar, Copy prompt | done | same plan |
| 4 | Network, lessons, references | Brain built from the store, network view, lessons on Accept, reference chips | done | same plan |

## Open Questions
- [x] Should sessions be exported with a project version (Save version) so a shared single-file build carries them, or stay per machine? *Decided 2026-09-28: per machine. Chats can quote client scope, so they stay in this browser's localStorage and never ride along in a shared build; Save .md covers deliberate sharing.*
- [x] How many activities should the network keep for very large XER imports (thousands of activities): all, or only critical and referenced ones? *Decided 2026-09-28: all. A 5,000-activity project builds in ~26 ms and the Network view only draws the local neighbourhood of the focus, so no pruning is needed.*
- [x] Should lessons feed the live-train samples automatically, or stay a reading aid for the agent? *Decided 2026-09-28: reading aid only, per the non-goal above; the live-train pipeline stays as it is.*
- [x] Where does the agent panel appear on Gantt? *Answered by D-03: Gantt keeps its docked sidebar; no floating button there.*

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| localStorage fills up with sessions holding full proposals | Medium | Medium | Keep the last 200 sessions; proposals store edits, not schedules |
| A pending proposal reopened on another project is accepted against the wrong schedule | Medium | High | Sessions carry project code + version; proposals from a different project render as expired |
| Network build slows the Agent tab on large stores | Low | Medium | Build lazily when the Network toggle or a request needs it; latest version per project only |
| Drawer covers the Simulate footer controls | Medium | Low | Drawer height stops above the footer; button hides while the tour is playing |
| Letter & COP content leaks through copied wording | Low | High | Presets and hints are written for schedules only; review the diff for vault terms before commit |
| Engine or Gantt regress through shared state | Low | High | `test:engine`, `test:agent`, `test:projects`, `test:projects-ui` run before every commit |

## Progress (updated 2026-10-04)

- Milestones 1-4 above are done (sessions, templates, network, lessons, drawer). Sources: `STATE.md`, `HANDOFF.md`.
- Built since, beyond this PRD: model providers with server-held keys (`agent/models.js`, `modelsetup.mjs`), accuracy benchmark (`agent/evalset.js`, 35 cases, rule parser must pass all), 13-check DCMA suite, `agent/scheduleBuilder.js` (AI schedule builder), analysis tools (`agent/analysisTools.js`; QSRA / TIA / report answers still use demo data), Spider-aware answers (`agent/spiderAnswers.js`, `npm run test:agent-spider`).
- Open: the PlanLab-class agent features (sandbox with typed schedule API, review edits per item, structured question cards, skills / wiki, alerts and recommendations) are tracked in [docs/requirements/planlabai.prd.md](../../docs/requirements/planlabai.prd.md); design boards for them are on the "Skedy" canvas (27 boards).
- Gate: 97 node suites green on 2026-10-04 including `test:agent` (HANDOFF "Option A ribbon" section).

---
*Status: DRAFT — requirements only. Implementation plan at `docs/superpowers/plans/2026-09-24-agent-knowledge-network.md`.*
