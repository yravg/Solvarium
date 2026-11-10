# Handoff: Chat shell

Roadmap: docs/roadmap/chat-shell.md

| Step | State | Evidence |
|---|---|---|
| Research (Orca, oyenza, Home/Models survey) | done | refs in docs/design/chat-shell-canvas/project/ref (git-ignored) |
| 1 Canvas | done round 7, **approved by the owner 2026-11-09 ("I approve all")** | https://claude.ai/artifact/MJWExptEgX1oaUccfrEfLZ (v10, 2026-11-08: 23 boards, 220 stories; CH18-CH20 agentic, CH22-CH24 quality). Decisions D1-D15 in .checkpoints/chat-shell-decisions.md. Audit with the taste-stack plugin (E:\dev\yra-plugins	aste-stack): tastemaker 0 errors, grade A on all 23; impeccable read by its rules (CLI blocked in auto mode). lint 23/23, render errs []; commits up to this one |
| 2-6 + CH15-CH24 | built 2026-11-09, on main | server `server/chat/` + `/api/ai/shell/*` (test:server-chat 109); Home chat CH01-CH03 (test:home-chat 116, home-chat-ui 69); credits / key / onboarding CH04-CH06 `views/chat/billing/` (test:chat-billing 92, -ui 62); Settings page CH07-CH14 `views/settings/` absorbs the Models tab, 57 old test ids kept (test:settings-shell 87, -ui 63); update pop-up (step 6, no Orca code copied); Skill Lab + quality CH15-CH17 / CH22-CH24 (test:skilllab 76, quality-pages 55, skilllab-ui 25); AgentRun CH18-CH20 draws Home thread replies (test:agent-run 91, -ui 40) |

Open (owner): approve the canvas; set Plus / Pro draft prices and monthly credits; NSGA-II and DFPA are named in the Models tab but not in code (build or drop the names, CH23); benchmark results are not stored (CH22 Missing). Code done: Plus tier + 20-project cap (477dd4cfd). Acumen golden 8 open cells parked (needs an Acumen Risk Drivers export).
Next: owner review; then step 2 (build) per docs/roadmap/chat-shell.md. Chat backend lives in E:/devSchedule/solvarium-chat (local-only repo, starter credits and pricing done: bcc68af..79ea888).

## Owner decisions 2026-11-09
- Canvas approved as drawn (all boards CH01-CH24).
- NSGA-II and DFPA dropped (CH23): the Research add-in no longer lists them; no code is built for them.
- Commit straight to main when the owner does not answer within 10 minutes.
- The owner checks every update at http://100.108.253.30:33102/#tab=home (built preview of the main checkout; rebuild `dist/` there after each push).
- The backend reference repo (E:/devSchedule/solvarium-chat) is not on the VPS: the server port is rebuilt from the PRD rows and docs/architecture/chat-contract.md.

## Wave 2026-11-09 (agent team, lead merge)
- Merged to main: seven worktrees (wave/cs-server, cs-chat, cs-wallet, cs-settings, cs-skills, cs-agentic, is-wizard) through wave/lead; contract docs/architecture/chat-contract.md.
- Lead fixes: x-solv-device header (starter once per device); keepOld on all three key-test stores (a failing replacement key never overwrites the saved one); new bare catches through bestEffort; suites wired (FAST + CI, UI suites NOT_IN_CI).
- Gate: fast gate on a full checkout; 8 suites red on clean origin/main too (analysis-reports, analysis-i18n, pl3-tia, help, ws-c11-server, ws-c10, ws-c01, ribbon-menus): not from this wave. test-home-thread-ui C1 / LS1 flaky on the busy VPS (same with the old HomeThread).
- Open: Auto turns stay on the agent pipeline (server stream is text only; credits for the agent need a tool-call event in the contract); image attach (CHS-029); CHS-260/261/264/265 switches not built (nothing reads them); organisation memory and Jev judge in Skill Lab; accept one change of a proposal (CH20, owner); the API on :33034 must be restarted (sudo) before credits work on :33102; Xendit e-wallet codes unchecked against a live account; catalogue prices are estimates (SOLV_CHAT_IDR_PER_USD).

## Chat model: Claude Sonnet 5.5 (2026-11-10, PRD MODEL-SONNET)

- Auto is Claude Sonnet 5.5 (`anthropic/claude-sonnet-5.5`) on Plus and Pro (`server/chat/catalogue.mjs` AUTO); Free stays DeepSeek. Opus 5.5 stays in the catalogue as a manual pick.
- One mapping table, `ANTHROPIC_IDS` in `catalogue.mjs`, turns the catalogue id into the Anthropic id (`claude-sonnet-5-5`) only when the house key is the Anthropic provider. `server/chat/upstream.mjs` applies it; there is no second transport. OpenRouter takes the catalogue ids unchanged.
- The Anthropic API preset (`app/src/agent/models.js`) defaults to `claude-sonnet-5-5`.
- Deployer, Anthropic direct: `SOLV_CHAT_UPSTREAM_PROVIDER=claude` and `SOLV_CHAT_UPSTREAM_KEY=<Anthropic API key>` (optional `SOLV_CHAT_UPSTREAM_BASE_URL`, default https://api.anthropic.com/v1). OpenRouter: leave the provider unset (default `openrouter`) and set `SOLV_CHAT_UPSTREAM_KEY` to the OpenRouter key.
- Prices in the catalogue are estimates (no price sheet for the house key was checked on 2026-11-10); `SOLV_CHAT_IDR_PER_USD` sets the rate.
- Tests: `test:server-chat` (Auto ids and the Anthropic wire call), `test:agent` (preset default), `test:server-ai`, `test:chat-billing`, `test:chat-grounding` green.
