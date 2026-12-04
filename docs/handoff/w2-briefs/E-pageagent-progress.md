# w2-pageagent progress (stopped: usage limit) — NO code written, no repo file touched

## Findings (all verified by reading the code)
- Reference: Clausarium 2f2eea0b app/src/core/page-agent.js (334 lines), db0f4607 engine-rs/.../ai/page_agent.rs (285 lines of code). Copies: /private/tmp/claude-501/s/704708440933/scratchpad/ref/
- Solvarium model paths: app/src/agent/models.js store.chat(id, model, system, messages):
  browser mode = callModel direct; dev = POST /api/llm/chat (app/modelsetup.mjs:455, CLI kinds need isHostOwner);
  hosted = POST /api/ai/chat (server/index.mjs:270 Node; Rust routes/ai.rs Port::AiChat ~L1623: role gate, egress, rate limit).
- Rust dispatch: routes.rs table row (L538 /api/ai/chat) + Port enum (L301) + handlers.rs match arm (~L432, NOT a shared file: asked lead).
  Drift gate app/scripts/test-server-rs.mjs:65 needs the Node and Rust route tables in the same order.
- Screens: app/src/workspace/catalog.js CATALOG (194 entries, id/name/short); App.wsOpen(id); AgentDrawer mounted at App.jsx:773.

## Planned design
1. app/src/agent/pageAgent.js: pure (roleOf, cleanName, stateOf, describeAction, BLOCK words + isBlockedName,
   RISKY -> needs_confirm, buildPrompt, parseAction(reply, snap, {readOnly}), readStep) + DOM (snapshotPage that skips
   data-pa-skip / proposal cards / Gantt canvas / grid cells / blocked names, cursor, perform, runPageAgent({step})).
   Actions: click/type/select/press/scroll/wait/done/ask/open{screen}; open only for ids in snapshot.screens.
   BLOCK: accept, apply, undo, redo, level, levelling, leveling, optimize, optimise, commit, import, delete, publish,
   send, save to p6, save-to-p6 (word-boundary match). A blocked action -> {type:'ask', blocked:true}, never performed (client re-checks).
2. server/pageAgent.mjs imports the pure core (precedent: server/ai.mjs imports app/src/agent/models.js); route = assertChatRole + ai.chat(org, {id, model, system:'', messages:[user prompt]}) + parseAction.
3. routes/pageagent.rs: Rust port of the pure core; calls routes::ai::answer(Port::AiChat, ctx with a rebuilt body) so it reuses the role, egress and limit checks. Parity case app/scripts/server-rs/14-page-agent.mjs.
4. Dev/browser modes: client does store.chat + the same parseAction (dev /api/llm/chat already gates the CLI end).
5. Viewer: hosted AI chat already 403s viewers -> Do it hidden; readOnly flag turns type/select/confirm-clicks into ask.
6. UI: PageAgentCursor.jsx + page-agent.css; Ask | Do it toggle, step list and Stop in AgentDrawer; Allow / Stop confirm.
7. Tests: test-page-agent.mjs (unit), test-page-agent-ui.mjs (Playwright, fake model asks for Accept -> never clicked), eval-page-agent.mjs (10 goals).
