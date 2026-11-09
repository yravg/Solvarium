# Scheduling agent, models and chat (architecture)

Moved verbatim from CLAUDE.md "Architecture" on 2026-10-16.

- `src/agent/` — scheduling agent ported from the user's Python "Scheduling
  Agents" FastAPI project (source of truth for behavior):
  - `agent.js` — deterministic core: #-mention/plain entity chips → filter
    (WBS ∩ resource ∩ name; no activity codes in AIRL) → intent regexes
    (duration ±% / set / add, delay→incoming-lag, lag after/before per edge,
    crew demand set/assign/release via `parseCrewIntent`)
    → proposal with before/after edits; structural add/remove (remove bridges
    successor links; add takes "with N <resource>"); queries
    (when/critical/float/drag/resource/count/crash_advice via `crashAdvice`).
  - `models.js` — pluggable model providers: presets ollama / claude
    (Anthropic Messages API, needs key) / openrouter / deepseek / 9router /
    andalai / lmstudio / custom; `kind` 'ollama', 'openai'
    (/v1/chat/completions with tools) or 'anthropic'. A provider is usable
    only when `providerReady` (Save & test succeeded, key set if needed).
    Every provider gets one `propose_edits` tool and the same grounding
    (`buildGrounding`: how-to-answer rules, project summary, activity catalog
    with CPM ES/EF/TF, mentioned entities, knowledge-network neighbourhood,
    lessons on the scope, template hint) plus the last 6 chat turns
    (`chatHistory`). Args ALWAYS pass through `normalizeArgs` →
    `agent.resolveEditIntent` (the wording and explicit #mentions win; the
    model op only fills in when the rules find none; the model can never
    edit directly). Transports (`openModelStore`): dev/preview server →
    `app/modelsetup.mjs` (`/api/model-setup`, `/api/model-setup/test`,
    `/api/llm/chat`; keys live in gitignored `app/model-setup.local.json`,
    the page only sees `keySet` + `keyHint`; blank key keeps, Disconnect
    clears; preset `claude-login`, kind 'claude-cli', has no key: `app/claudeCli.mjs`
    runs the Claude Code CLI of this computer with its own sign-in, no tools, and
    only for requests from this computer, so it exists in server mode only); static build → browser localStorage (`airl.agent.models.v1`)
    with direct fetch. Ollama is the `ollama` preset of `models.js` (no separate shim). Ollama needs
    `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`.
  - `spiderAnswers.js` — the agent on a Spider project (state/spider.js `agentSpider()`): answers, model grounding (`cpm.facts` / `cpm.head`) and proposal before / after are read from the
    same Spider CPM / RSC plan rows the Gantt shows and formatted by the same functions (dates with the time, floats in the Gantt unit with the other in brackets, duration in working days).
    Anything else (another profile, a stale Spider view, an AIRL plan on screen) keeps the day-grid answers byte for byte; `crash_advice` and "Level" from chat stay day-grid / AIRL.
  - `evalset.js` — accuracy benchmark: 37 planner requests on the
    construction demo with the expected op / value / scope; `runEval`
    scores rules, model alone and the full chat pipeline.
  - `dcma.js` — 13-check DCMA health suite (leads check replaces start
    constraints; milestones exempt; unassigned-work check added; #12 critical
    path test delays the earliest not-started critical activity by 10 wd and
    re-solves; #13 schedule density over working activities), plus health
    score and Markdown report.
  - `sessions.js` — chat sessions in localStorage (`airl.agent.sessions.v1`):
    create/save/fork/remove, day buckets, search. App persists `agent.msgs`
    into the open session from `componentDidUpdate`; a preset starts its own
    chat.
  - `presets.js` — 13 task presets; `fillPreset` points `{wbs}`/`{act}` at
    real entities of the open project; `buildPrompt` = PROJECT / REFERENCES /
    EARLIER ON THIS SCOPE / REQUEST blocks for Copy prompt.
  - `templates.js` — 72 query templates (PlanLab catalog + AIRL additions)
    and `classifyQuery(message, ctx)`; ctx.queryType / ctx.structural from
    the real parser pin the result. Display only — never drives edits.
  - `steps.js` — per-turn processing log (`buildProcessingSteps`), match
    groups from `m.ids` (`buildMatchGroups`), `formatAgentTime`,
    `chatToMarkdown`. `mentions.js` — JSX-free composer helpers
    (`parseSegments`, `trailingQuery`, `applyPick`, `pillText`).
  - `brain.js` — knowledge network: nodes p:/v:/w:/a:/r:/n:/l: over the open
    project plus granted projects from the store; lessons (accepted
    proposals, `airl.agent.lessons.v1`) link by scope name across projects
    and surface as "Earlier on this scope" references. Never calls the engine.
- Team (canvas S24): `roster.js` holds `LEAD` (Skedy, not a handle) and twelve kind `team` specialists. A specialist is a name for real tools: `tools` are ids of `tiers.js` and `tierRange` computes its tier; `works` / `ids` / `cue` let `workerFor` name the worker of a finished reply (`steps.js`, shown by `StepsFold`). A plain message stays with Skedy; `routeMention` reaches a specialist only on @. `rosterChat.js` `teamAnswer`: the Editor hands the wording to the rule engine through the PROPOSE path, the others answer in role. Window: `workspace/windows/F183Window.jsx`. No multi-agent run exists.
- `src/views/settings/` — the Settings page (route `#tab=settings`; `#tab=models`
  opens it on AI Provider Accounts, so old links keep working). It absorbed the
  Models tab with the same controls and test ids: Chat and Agents (chat default
  provider/model, Agent apply, coding agents), AI Provider Accounts (one column of
  provider rows, Base URL, write-only key, model, Save & test, Disconnect, Local
  hosts), Orchestration, Accuracy benchmark, Solvers, Readiness; plus General,
  Onboarding checklist, Integrations, Team, Billing, Updates & licences. Search
  index and nav: `settings/model.js` (`test:settings-shell`). AgentTab's composer has Provider/Model
  pills (only connected providers are selectable), a collapsible card,
  Copy / Copy MD / Fork under each reply, and History split into Chats and
  Tasks.
- `src/views/MentionInput.jsx` — contentEditable composer with atomic
  #mention pills and the 3-column picker; serializes to agent.js's
  `#Token` / `#"Multi word"` format. `AgentBits.jsx` — AgentAvatar,
  ProcessingSteps (progressive while busy), MatchRows (click → Gantt),
  Markdown, InlineHashes. AgentTab's proposal card is collapsible with
  Accept/Reject + Scenario footer; "Templates" popover lists the catalog.
  Agent messages persist `steps`, `template`, `elapsedMs`; App's
  `agentReply` attaches them (see `_agentTurn`).
- `src/views/AgentDrawer.jsx` — floating ✦ Agent button + drawer (compact
  AgentTab) on every tab except Agent and Gantt. `BrainView.jsx` — SVG star
  of the local graph (Network view on the Agent tab).
