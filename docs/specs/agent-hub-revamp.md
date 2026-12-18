# Spec & Vertical-Slice Plan: Solvarium AI & Agents Hub, OpenXER Agent Parity & App Redundancy Revamp

- **Slug:** `agent-hub-revamp`
- **Stage:** Spekin Stage 1–2 (Audit, Spec, Redundancy Matrix, `/spec-to-canvas` Design Boards, `canvas-states.json`, Disjoint Wave Plan)
- **Branch:** `yravg/agent-hub-revamp-stage1`
- **Owner Direction:** Automode — clean up Skedy's team personal-bot leakage, deliver Clausarium/Aside-grade easy local/cloud/Hermes model & agent setup, achieve clean-room OpenXER AI Agents parity (both Modern and Classic/P6 modes), and revamp/remove genuinely redundant or dead UI clutter without breaking any core scheduling features.
- **Public-Repo Privacy Law:** `yravg/Solvarium` is a **PUBLIC** repository. Zero personal bots (`zedd`, `worker-1..5`, `grabber-bot`, `2nd-brain`, `suhu-pmt`), zero personal emails, zero OneDrive/contract paths, zero API keys, and zero third-party proprietary code/project files (client schedules, OpenXER/P6/Spider binaries) may appear in code, tests, docs, or canvas boards. All boards use synthetic sample data (`Helios Offshore Platform — Phase 2`, code `HLP-204`, Data Date `15-Oct-26`).

---

## 1. Root-Cause Audit Findings (Verified Against `origin/main`)

### 1.1 Skedy's Team Personal-Bot Leakage & False "Hermes only" Badges
Two distinct defects in the current codebase cause `section[data-testid="models-agents"][aria-label="Skedy's team"]` to display **26** cluttered rows with personal bots and broken badges:

1. **Hardcoded Personal Hermes Bots (`app/src/agent/roster.js:92-121`):**
   - Nine personal Hermes profile bots are hardcoded directly into `ROSTER`: `zedd` (`Zedd Hermes`), `worker-1`..`worker-5` (`Worker 1..5`), `grabber-bot` (`Grabber Bot`), `2nd-brain` (`2nd Brain`), and `suhu-pmt` (`Suhu PMT`).
   - Associated test fixture `app/scripts/test-agent-roster.mjs:33,153-154` explicitly asserts those personal bot IDs exist.
   - Note: `worker-1` in `app/scripts/test-feedback-server.mjs:64`, `app/scripts/server-rs/13-feedback.mjs:51`, and `engine-rs/crates/solvarium-server/tests/feedback.rs:309,325` is only a generic author string in feedback status tests (unrelated to Hermes roster).
2. **Broken `inApp` Badge Classification (`app/src/views/settings/aiPages.jsx:90,96`):**
   - `const inApp = a.kind === 'app';` treats only the 4 knowledge-pack bots as `In app` and mislabels all **13 `kind: 'team'` specialists** (`schedule-analyst`, `editor`, `optimiser`, `risk-analyst`, `assurance-agent`, etc.) as **`Hermes only`** (`tr('roster.hermes_only')`).
   - Additionally, 3 `kind: 'team'` entries (`alert-watcher`, `builder`, `knowledge-keeper`) have `{ ownScreen: true }` and do not run in chat, while 4 `kind: 'app'` bots partially overlap the team roles.

**Fix Contract (`AHR01`–`AHR02`):**
- Purge all 9 `kind: 'hermes'` entries from `app/src/agent/roster.js` and `app/scripts/test-agent-roster.mjs`. Never auto-discover or expose `~/.hermes` host profiles into Skedy's team.
- Curate `ROSTER` to **10 focused, 100% in-app runnable scheduling specialists** that execute through **any connected model** (Ollama/llama-server/oMLX/LM Studio, Claude, ChatGPT/Codex, Gemini, OpenRouter, DeepSeek, Hermes gateway, or built-in rule engine):
  1. `schedule-analyst` — **Schedule Analyst** (Dates, float, critical path, driving path, drag & crash advice)
  2. `editor` — **Schedule Editor** (Checked dry-run edits: durations, lags, links, crews, add/remove activities)
  3. `optimiser` — **Optimiser & Leveller** (Resource levelling, order search, what-if scenarios, recovery levers)
  4. `risk-analyst` — **Risk Analyst** (QSRA, P50/P80/P90, tornado drivers, weather/risk register proposals)
  5. `assurance-agent` — **Assurance Auditor** (DCMA 14-point, Acumen Fuse-style health, open ends, constraints)
  6. `claims-analyst` — **Forensic & TIA Analyst** (Delay events, fragnets, Time Impact Analysis, baseline variance)
  7. `cost-evm-analyst` — **Cost & EVM Analyst** (Earned value CPI/SPI, time-cost curves, crash slope, S-curves)
  8. `report-writer` — **Progress & Report Writer** (Period updates, look-aheads, status packs, executive summaries)
  9. `spider-project-bot` — **Spider Project Specialist** (Bundled pack: Spider CPM/RSC parity, volume lags, skills)
  10. `deltek-acumen-bot` — **Schedule Diagnostics Specialist** (Bundled pack: Fuse metrics, SRA contingency, maturity)
- Remove dead "Hermes only — this app does not run" badges completely. Every row shows `In app` (`tone="ok"`) and its active model route.

### 1.2 Screen Number Registry (`app/scripts/fid-lock.json`)
- Current highest locked permanent screen ID: **`F214`** (`EPS & Multi-Project`).
- **In-place upgrades (zero breaking changes):**
  - **`F173`** (`Agents and MCP`) → upgraded into **`Connect AI Agents` & MCP Configurator** (retains all existing MCP connection token / WebMCP / playbook contracts).
  - **`F206`** (`Skills`) → upgraded into **`Skills` (29 Built-in + Custom `.md` Schedule Playbooks Manager)** (retains health checks, Auto/Manual prefs, and own-skill storage).
- **New permanent screen IDs (next free numbers, locked via `node app/scripts/test-fid-lock.mjs --lock` in Wave B/C):**
  - **`F215`** — `AI & Agents Hub` (Unified Aside/Clausarium-grade hub: Models, Capabilities & Skills, Memory & External Agents, Permissions, Developers / CLI & MCP; reachable from Settings › AI & Agents, `#tab=models`, and Chat `Options...`).
  - **`F216`** — `Check Setup` (Connection Status Doctor: live Rust-backed diagnostics for local model servers, cloud providers, local CLIs, network reachability, and proxy detection).
  - **`F217`** — `Schedule Chat` (Floating workspace window mode of the docked right-hand Chat panel, toggled via `Float` / `Dock` and `F8`, with `r=F217` URL persistence and favourite star).

---

## 2. App-Wide Redundancy & Cleanup Decision Matrix

Every candidate screen, settings page, provider row, and agent panel on `origin/main` was audited and classified into **REMOVE**, **MERGE / REVAMP**, or **KEEP**:

| Area / File | Current State on `origin/main` | Decision | Exact Action & Replacement | Safety / Regression Proof |
|---|---|---|---|---|
| `app/src/agent/roster.js:92-121` | 9 personal Hermes bots (`zedd`, `worker-1..5`, `grabber-bot`, `2nd-brain`, `suhu-pmt`) | **REMOVE** | Delete all 9 personal entries; ban `~/.hermes` profile leakage into Skedy's team | Update `test-agent-roster.mjs` to assert 0 personal bots & 10 runnable specialists |
| `app/src/views/settings/aiPages.jsx:181-381` (`OrchPage`) | Orca coding-IDE orchestration (`npx skills add .../orca`, `Nested worker depth`, `Auto-close finished workers`, coding handoff examples) | **REMOVE** | Remove coding-agent orchestration cards/modals; move `Provider Fallback Order` into `F215` Models tab | Zero scheduling workflows depend on Orca coding-worker depth; fallback order preserved |
| `app/src/views/settings/aiPages.jsx:409-435,443-451,458-468` | Duplicate legacy `ModelSetupTab` cards (`models-bench`, `models-solvers`, `models-readiness`) stacked under `BenchmarkPage`, `SolversPage`, `ReadinessPage` | **REMOVE** | Remove duplicated legacy bottom cards; keep single clean Quality screens (`BenchmarkPage`, `SolversPage`, and route `Readiness` to `F216` Check Setup Doctor) | Keep existing `data-testid` hooks where required by smoke tests or update test assertions cleanly in Wave B |
| `app/src/views/settings/accountsPage.jsx:78-81` & `model.js:96-99` | Duplicate sign-in rows (`claude`, `codex`, `gemini-cli`, `opencode` shown twice) + coding-only/niche vendors (`devin`, `antigravity`, `opencode-go`, `minimax`, `grok`, `glm`, `9router`, `andalai`, `typesafe`) | **REMOVE** | Remove duplicate & coding-only sign-in rows; keep clean scheduling-relevant providers (Local Ollama, Local OpenAI-compat `llama-server`/Unsloth/oMLX/LM Studio, Hermes Gateway, Claude API+CLI, OpenAI/ChatGPT API+Codex CLI, Gemini API+CLI, OpenRouter, DeepSeek/Qwen/Moonshot/Custom HTTP) | Hidden/custom OpenAI-compatible HTTP endpoint still supports any third-party base URL if a user already configured one |
| `app/src/views/settings/model.js:10-15` (`NAV` 14 pages) | 5 fragmented AI pages (`chat`, `agents`, `lab`, `accounts`, `orch`) + 3 Quality pages (`bench`, `solvers`, `ready`) + 6 Setup/Account pages | **MERGE / REVAMP** | Consolidate AI settings into Aside-style 5-tab **AI & Agents** section (`Models`, `Capabilities & Skills`, `Memory & External Agents`, `Permissions`, `Developers / CLI & MCP`); keep `LEGACY_SECTION` redirects (`#tab=models` → `Models`) | Preserves all deep links, `Ctrl+F` settings search, and back-navigation history |
| Default provider & model selectors (`ChatPage`, `AgentsPage`, `AccountsPage`, `ModelChooser.jsx`, `ModelPicker.jsx`) | 5 separate UI controls picking default provider/model with inconsistent state | **MERGE / REVAMP** | Single **Defaults card** (`Default model` + `Fast / Light model` + `Offline rule-engine fallback`) in `F215` Models + live synced `Agent` & `Model` dropdowns in Chat header | One shared store backed by Rust `/api/ai/setup` |
| Skills surfaces (`ChatPage` 14 presets, `LabPage`, `F206Window`, `F173Window` 14 playbooks) | 4 disconnected places listing different subsets of skills/playbooks | **MERGE / REVAMP** | Unify into **29 Built-in + Custom `.md` Schedule Playbooks** managed in `F206` (and surfaced inside `F215` Capabilities & Skills + Chat `/` autocomplete); keep `SkillLab` accessible as an editor tab inside `F206` | All 14 legacy preset IDs remain valid aliases in the 29-skill catalog |
| `AgentDrawer.jsx` + `AgentTab.jsx` vs Docked/Floating Chat Panel | Floating FAB drawer overlaps right-side tools; lacks OpenXER tool timeline, Excel copy, clickable Activity IDs, dry-run diff | **MERGE / REVAMP** | Upgrade right-side Chat panel (`F8` toggle, `Float` ↔ `Dock` as `F217`) as the single primary schedule chat across Classic/P6 and Modern modes; keep `PageAgent` ("Do it") behind Capabilities toggle | Zero double-chat overlap; `agent-fab` toggles the unified Chat panel |
| Core scheduling (`GanttTab`, `DataTab`, `SimTab`, `RiskTab`, `AssuranceTab`, `ForensicsTab`, `TimeCostTab`, `ReportsTab`) | Core CPM, levelling, Monte Carlo, EVM, drag, forensic analysis | **KEEP** | Do NOT remove or alter core scheduling math or views | Protected by `test:cpm-props`, `test:engine`, `test:rules` |
| `.slv` / P6 / Spider interchange & permanent windows (`F209`, `F210`, `F211`, `F212`, `F213`, `F214`, `F204`, `F205`) | OpenXER P6 parity, `.slv` universal engine, ScaleArena benchmarks, shared `yravg-extensions` | **KEEP** | Untouched; `AI Agents` menu integrates cleanly alongside `Tools` and `Admin` | Protected by `test:slv-*`, `test:fid-lock`, `test:p6-classic-chrome` |
| Public `/demo` & `/docs` & `Site` | Public product landing, docs portal, sandbox | **KEEP** | Untouched | Protected by site & release CI |

---

## 3. Rust-First Backend Architecture & Security Contract

All provider probing, local model discovery, external-agent config detection, diagnostics, and playbook loading belong in Rust (`engine-rs/crates/solvarium-server/src/routes/`):

1. **`routes/ai.rs` (Extend existing Rust AI setup & provider engine):**
   - `GET /api/ai/setup` — returns `{ defaultModel, fastModel, offlineFallback, providers: [{ id, name, kind, subtitle, status, keySet, keyHint, baseUrl, model, models[], lastTestedAt }], fallbackOrder[] }`. **Keys NEVER leave Rust** (only `keySet: bool` and `keyHint: "abcd…wxyz"`).
   - `PUT /api/ai/setup` — atomic write (`tmp` + `rename`); blank `apiKey` preserves stored secret; explicit `POST /api/ai/providers/:id/disconnect` clears secret & marks `connected: false`.
   - `POST /api/ai/providers/discover-local` — probes Ollama (`127.0.0.1:11434/api/tags`) and common local OpenAI-compatible ports (`8080`, `8000`, `1234`, `11435`, `8081` → `/v1/models`) for `llama-server` / Unsloth / oMLX / LM Studio / vLLM, returning live discovered models (`Qwen4-35B-A3B`, etc.) in < 1.5s with strict loopback-only SSRF guard unless host is explicitly allowlisted.
   - `POST /api/ai/providers/:id/test` — live probe (`/api/tags`, `/v1/models`, or CLI `--version`/auth check) updating `status`, `models[]`, and `lastTestedAt`. CLI subprocesses strictly scrub `CLAUDE*`, `ANTHROPIC_*`, `KIMI_*`, `OPENAI_*` env vars before spawning.
   - `GET /api/ai/permissions` & `PUT /api/ai/permissions` — persists default chat mode (`ask` | `propose` | `edit`), sandbox policy, and `allow[]` / `ask[]` / `deny[]` action rules.
   - `GET /api/ai/doctor` (`POST /api/ai/doctor/run`) — executes the `F216` **Check Setup** suite: configured providers, local server reachability + model-exists check, local CLIs (`claude`, `codex`, `gemini`, `hermes`, `opencode`, `solvarium-cli`), network reachability (`api.openai.com`, `api.anthropic.com`, `openrouter.ai`), and proxy env check.
2. **`routes/mcp.rs` (Extend existing Rust MCP routes for `F173`):**
   - `GET /api/mcp/clients` — detects installed external agent clients on the local machine (Claude Desktop, ChatGPT Desktop & Codex, Claude Code, Hermes, Cursor, OpenCode) with real `installed`, `connected`, and `configPath` (never hardcodes personal usernames; resolves `$HOME` dynamically at runtime).
   - `POST /api/mcp/clients/:id/connect` & `POST /api/mcp/clients/:id/disconnect` & `POST /api/mcp/clients/:id/test` — writes/removes the `solvarium` MCP server entry atomically in the client's config file (or returns copyable JSON in hosted web mode).
3. **`routes/skills.rs` (Extend existing Rust Skills routes for `F206`):**
   - `GET /api/skills/playbooks` — merges the **29 built-in scheduling playbooks** (19 `Check` + 10 `Workflow`) with user overrides (`Customized`) and custom `.md` files read from the configured `playbooksDir` (`Source: User`).
   - `POST /api/skills/playbooks`, `PUT /api/skills/playbooks/:id`, `DELETE /api/skills/playbooks/:id` — full CRUD for user/customized playbooks with strict filename sanitization (no path traversal).
4. **`routes/chat.rs` (Extend existing Rust Chat & Dry-Run Diff contract):**
   - Tool-call events streamed over SSE (`tool_start`, `tool_done`, `app_action`, `ask_user`, `dry_run_diff`, `token`, `done`) with elapsed milliseconds.
   - Dry-run schedule mutations execute through `solvarium-core` / `solvarium-p6-cpm` on an in-memory clone, returning exact `{ finishBefore, finishAfter, deltaDays, milestonesMoved[], newCriticalIds[], negativeFloatCount, ops[] }` before any commit; `POST /api/chat/apply-diff` commits atomically with undo snapshot.

---

## 4. Coverage Matrix (All 36 Requirements `AHR01`..`AHR36` → 4 Boards)

| Feature ID | Requirement Summary | Screen ID | Board File | Status Today | Build Wave | Primary `data-testid` |
|---|---|---|---|---|---|---|
| `AHR01` | Purge 9 personal Hermes bots from `roster.js` & ban `~/.hermes` leakage | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave A | `models-agents` |
| `AHR02` | Fix `inApp` bug; 10 runnable scheduling specialists on any model; 0 "Hermes only" | `S01` | `AHR-01-agent-hub.dc.html` | `partial` | Wave A+B | `agent-row-schedule-analyst` |
| `AHR03` | Unified Models tab (`F215`) Defaults card (Default, Fast/Light, Offline fallback) | `S01` | `AHR-01-agent-hub.dc.html` | `partial` | Wave B | `hub-default-model` |
| `AHR04` | Compact Providers list + `+ Connect` flow (status pill, Test, Configure, Disconnect) | `S01` | `AHR-01-agent-hub.dc.html` | `partial` | Wave B | `hub-providers-list` |
| `AHR05` | 1-click Local Model Discovery (Ollama + `llama-server`/Unsloth/oMLX/LM Studio) | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave A+B | `hub-discover-local` |
| `AHR06` | Clean Hermes Gateway + Cloud/CLI providers; write-only server keys + scrubbed env | `S01` | `AHR-01-agent-hub.dc.html` | `partial` | Wave A+B | `hub-provider-hermes` |
| `AHR07` | Capabilities & Skills sub-tab (Playbooks, MCP tools, App Integrations) | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave B | `hub-tab-capabilities` |
| `AHR08` | Memory & External Agents sub-tab (chunk status, Rebuild, retention, 1-click MCP) | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave B | `hub-tab-memory` |
| `AHR09` | Permissions sub-tab (Ask/Propose/Edit default + Allow/Ask/Deny action rules) | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave A+B | `hub-tab-permissions` |
| `AHR10` | Developers / CLI & MCP sub-tab (CLI status, Check Setup, config, playbooks folder) | `S01` | `AHR-01-agent-hub.dc.html` | `new` | Wave B | `hub-tab-developers` |
| `AHR11` | Docked & Floatable Chat Side Panel (`F8`, `F217`, Agent/Model/Options/History/Float) | `S02` | `AHR-02-chat-panel.dc.html` | `partial` | Wave C | `chat-panel-root` |
| `AHR12` | Live Tool-Call Execution Timeline (`playbook`, `read schedule`, `app action`, timings) | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-tool-timeline` |
| `AHR13` | Direct Schedule App Actions (Chat Filter / highlight applied live in Gantt/Table) | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-app-action-banner` |
| `AHR14` | Interactive Structured Question Card (`ask user`) with inline answers & Skip | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-question-card` |
| `AHR15` | Markdown tables with `Copy table for Excel` (TSV + plain-HTTP fallback) | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-copy-excel` |
| `AHR16` | Clickable Activity ID links, `Select all (N)`, and `Switch to Edit & Retry` | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-select-all` |
| `AHR17` | Safe `Ask only` vs `Edit` mode selector at bottom-left of composer | `S02` | `AHR-02-chat-panel.dc.html` | `new` | Wave C | `chat-mode-select` |
| `AHR18` | Rust-engine Dry-Run Diff card (finish delta, milestones, critical path, Apply/Discard) | `S02` | `AHR-02-chat-panel.dc.html` | `partial` | Wave A+C | `chat-dryrun-diff` |
| `AHR19` | Context-aware composer (`Context` pill, `Prompts`, live `~Nk tokens`, `Send`/`Stop`) | `S02` | `AHR-02-chat-panel.dc.html` | `partial` | Wave C | `chat-context-bar` |
| `AHR20` | Live `/` Playbooks & `@` Activity / Specialist autocomplete in composer | `S02` | `AHR-02-chat-panel.dc.html` | `partial` | Wave C | `chat-autocomplete` |
| `AHR21` | `AI Agents` top menu in Classic/P6 menubar & Modern header entry (7 items) | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave C | `p6-menu-ai-agents` |
| `AHR22` | `Ask Chat about Selection` & `What Can Agents Do?` overview sheet | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave C | `ai-menu-ask-selection` |
| `AHR23` | `Connect AI Agents` dialog (`F173`) auto-detecting local agent tools + 1-click setup | `S03` | `AHR-03-agents-tools.dc.html` | `partial` | Wave A+C | `f173-connect-clients` |
| `AHR24` | `Check Setup` Doctor (`F216`) probing providers, local servers, CLIs, network & proxy | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave A+C | `f216-doctor-table` |
| `AHR25` | Doctor summary (`X passed, Y failed`) + `Fix`, `Check Again`, `Copy Results`, `Stop` | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave C | `f216-doctor-actions` |
| `AHR26` | `Skills` Playbooks Manager (`F206`) with all 29 built-in skills (19 Check + 10 Workflow) | `S03` | `AHR-03-agents-tools.dc.html` | `partial` | Wave A+C | `f206-skills-table` |
| `AHR27` | Skill preview (`Use when:` / `Request:`) + `New`, `Edit`, `Duplicate`, `Delete`, `Run in Chat` | `S03` | `AHR-03-agents-tools.dc.html` | `partial` | Wave C | `f206-skill-actions` |
| `AHR28` | Custom `.md` Playbooks folder hot-registration as `/commands` (`Source: User`) | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave A+C | `f206-open-folder` |
| `AHR29` | Workspace status bar integration (playbooks folder path + MCP copy toast) | `S03` | `AHR-03-agents-tools.dc.html` | `new` | Wave C | `ws-status-playbooks` |
| `AHR30` | Remove Orca coding-agent orchestration bloat; keep Provider Fallback Order in Models | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave B | `revamp-orch-removed` |
| `AHR31` | Remove duplicate legacy bottom cards on Benchmark, Solvers & Readiness pages | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave B | `revamp-quality-clean` |
| `AHR32` | Prune duplicate & coding-only SignInAccounts rows; keep clean scheduling providers | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave B | `revamp-providers-clean` |
| `AHR33` | Consolidate Settings left nav from 14 → 9 clean pages with `LEGACY_SECTION` redirects | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave B | `aic-nav` |
| `AHR34` | Unify fragmented chat model pickers onto single `ProviderModelStore` | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave B+C | `chat-model-select` |
| `AHR35` | Unify `AgentDrawer` FAB with right-side Chat panel (`F8`); zero double-chat overlap | `S04` | `AHR-04-redundancy-revamp.dc.html` | `new` | Wave C | `agent-fab` |
| `AHR36` | Keep-list protection gate: 0 regressions on CPM, `.slv`, P6 chrome, `F212`–`F214`, `/demo` | `S04` | `AHR-04-redundancy-revamp.dc.html` | `built` | Wave A–C | `revamp-keep-gate` |

---

## 5. Disjoint Phase 2 Implementation Wave Plan

To execute Stage 2 cleanly in automode with **zero merge conflicts** and **zero mistakes**, split Phase 2 into **3 clean sequential/disjoint waves** (or Wave A + Wave B in parallel where file sets are strictly disjoint, then Wave C integrating on top):

### Wave A — Rust-First Backend + Skedy Personal-Bot Purge (`engine-rs/` + `roster.js`)
- **Owned files:**
  - `engine-rs/crates/solvarium-server/src/routes/ai.rs` (local discovery `/api/ai/providers/discover-local`, permissions `/api/ai/permissions`, doctor `/api/ai/doctor`, scrubbed CLI env, write-only keys)
  - `engine-rs/crates/solvarium-server/src/routes/mcp.rs` (local external agent detection & connect/disconnect/test)
  - `engine-rs/crates/solvarium-server/src/routes/skills.rs` (29 built-in playbooks catalog + custom `.md` folder loader/CRUD)
  - `engine-rs/crates/solvarium-server/src/routes/chat.rs` (SSE tool timeline, `ask_user`, `app_action`, dry-run diff via `solvarium-core`)
  - `app/src/agent/roster.js`, `app/scripts/test-agent-roster.mjs` (purge all 9 personal bots; 10 runnable in-app specialists)
- **Verification gate:** `cargo test --release`, `cargo clippy --release --all-targets -- -D warnings`, `node app/scripts/test-agent-roster.mjs`, live `curl` checks on `/api/ai/setup`, `/api/ai/providers/discover-local`, `/api/ai/doctor`, `/api/skills/playbooks`.

### Wave B — Unified AI & Agents Hub (`F215`) + App Redundancy Cleanup (`app/src/views/settings/`)
- **Owned files:**
  - `app/src/workspace/features/F215.js`, `app/src/workspace/windows/F215Window.jsx` (Aside/Clausarium-grade 5-tab hub: Models, Capabilities & Skills, Memory & External Agents, Permissions, Developers / CLI & MCP)
  - `app/src/views/settings/SettingsTab.jsx`, `model.js`, `aiPages.jsx`, `providers.jsx`, `accountsPage.jsx`, `settings.css` (consolidate 14 → 9 nav pages, remove Orca coding-agent orchestration bloat, remove duplicate legacy Quality cards, prune duplicate/coding-only sign-in rows, fix `inApp` badge bug, wire `LEGACY_SECTION` redirects)
  - `app/scripts/fid-lock.json` (lock `F215`, `F216`, `F217` via `test-fid-lock.mjs --lock`)
- **Verification gate:** `npm run test:rules`, `npm run typecheck`, `npm run test:fid-lock`, `npm run build`, Playwright live test at `1440×900` + `1024×768` (`0` page errors, `0` personal bots in `models-agents`, `0` horizontal overflow).

### Wave C — OpenXER AI Agents Parity (`F173`, `F206`, `F216`, `F217` Chat, `AI Agents` Menu) + Full E2E & Dual Review
- **Owned files:**
  - `app/src/workspace/p6mode/menu.js`, `actions.js`, `keys.js` + `app/src/workspace/shell/Ribbon.jsx` (`AI Agents` top menu with 7 items + `F8` shortcut in both Classic/P6 and Modern modes)
  - `app/src/views/AgentTab.jsx`, `AgentDrawer.jsx`, `app/src/views/chat/*`, `app/src/workspace/features/F217.js`, `app/src/workspace/windows/F217Window.jsx` (Docked & Floating Chat panel, live tool timeline, direct schedule filter/highlight, `ask user` card, `Copy table for Excel` with plain-HTTP fallback, clickable Activity IDs, `Select all (N)`, `Switch to Edit & Retry`, `Ask only` vs `Edit` dry-run diff card, `/` & `@` autocomplete, live token counter)
  - `app/src/workspace/windows/F173Window.jsx` (`Connect AI Agents` auto-detection & 1-click config)
  - `app/src/workspace/features/F216.js`, `app/src/workspace/windows/F216Window.jsx` (`Check Setup` Connection Status Doctor)
  - `app/src/workspace/windows/F206Window.jsx` (29 built-in + custom `.md` playbooks manager)
- **Verification gate:** Full Trust Ladder (`test:rules`, `typecheck`, `test:cpm-props`, `test:engine`, `test:ui-props`, `test:design-tokens`, `vite build`), Playwright click-from-start harness against `canvas-states.json` (`0` page errors, `0` overflow, real rendered DOM assertions), and Spekin dual review (Spec + Standards).
