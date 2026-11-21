# OpenDesign-Style Local CLI Runtime, Desktop Architecture & Managed Credits (Solvarium Go)

Status: Accepted (2026-11-21)

## 1. Context

Most scheduling planners do not want to create developer accounts, paste raw API keys, or manage separate vendor billing dashboards. OpenDesign (`go.open-design.ai`) solves this with two complementary principles:

1. **Identity first, runtime second**: Sign into the application account first, then pick any runtime — managed credits (zero setup), local CLI subscriptions you already pay for (`claude`, `codex`, `gemini`, `opencode`), or BYOK / local servers (`ollama`, `lmstudio`).
2. **Local-first execution when using local CLIs**: Local CLI tools live on the user's machine and authenticate via their own terminal/browser sessions; the app scans `PATH`, checks active sessions (**Rescan**), and invokes the CLI in a sandboxed, tool-less text mode without ever reading or storing raw vendor OAuth tokens.

---

## 2. Architecture Decision: Tauri 2 Desktop App vs. Local Bridge

### Options Evaluated

| Criterion | **Option A: Tauri 2 Desktop App** (`engine-rs/crates/solvarium-desktop`) | **Option B: Hosted Web + Local Bridge Daemon** |
|---|---|---|
| **Current state in repo** | Already built: Tauri 2 shell + Node SEA sidecar (`sidecar/server.mjs`) mounting `app/modelsetup.mjs` on `127.0.0.1` + CI workflow (`.github/workflows/desktop.yml`) + signed updater (`RS-DESK.3/4`) | Partial: `start.bat` runs local server on `localhost:33033`, but hosted HTTPS origin (`solvarium.yraveragehub.io`) cannot call `http://127.0.0.1` cleanly across all browsers (Private Network Access / mixed-content prompts) |
| **Planner UX** | Single `.exe` / `.dmg` installer; double-click and go | Two-step setup: open web app + install/run separate background daemon |
| **Security & origin isolation** | Same-origin `http://127.0.0.1:<port>` with `sec-fetch-site` and `Host` DNS-rebinding guards (`test:desktop-server`) | Requires CORS allowlisting + PNA preflights from hosted origin to loopback |
| **Local CLI access** | Direct `PATH` scanning & child-process execution via `modelsetup.mjs` | Same `modelsetup.mjs`, but requires user to keep daemon alive |
| **Auto-updates** | Built-in signed updater (`/api/desktop/update`) | Manual CLI/daemon updates |

### Decision

- **Primary local-CLI runtime: Tauri 2 Desktop App (`engine-rs/crates/solvarium-desktop`)**, sharing the exact same `app/modelsetup.mjs` + `app/claudeCli.mjs` engine as `start.bat`.
- **Primary zero-setup web runtime: Hosted Web (`https://solvarium.yraveragehub.io`)** backed by **Managed Credits** (`server/chat/`) and optional **BYOK** (`server/ai.mjs`).
- **Local desk fallback**: `start.bat` (`http://localhost:33033`) remains supported for developers and power users on Windows/Linux/macOS with zero extra packaging overhead.

```mermaid
flowchart TB
  subgraph Web["Hosted Web (solvarium.yraveragehub.io)"]
    WUI["React App"] --> WAPI["server/index.mjs"]
    WAPI --> Go["Managed Credits (OpenRouter / Anthropic house key)"]
    WAPI --> BYOK["Org BYOK (AES-256-GCM at rest)"]
  end

  subgraph Desktop["Tauri 2 Desktop (solvarium-desktop) & start.bat"]
    DUI["React App (same build)"] --> Sidecar["127.0.0.1 Sidecar (modelsetup.mjs)"]
    Sidecar --> CLI["Local CLIs: claude · codex · gemini · opencode"]
    Sidecar --> Local["Local Servers: Ollama · LM Studio"]
    DUI -.->|Optional cloud sync / credits| WAPI
  end
```

---

## 3. Local CLI Runtime Contract (`app/claudeCli.mjs` + `app/modelsetup.mjs`)

### Supported Local CLI Providers

| Provider ID | Kind | Binary | Agent ID | Auth / Status Check | Chat Invocation (isolated temp `cwd`) | Env Keys Stripped |
|---|---|---|---|---|---|---|
| `claude-login` | `claude-cli` | `claude` | `claude-code` | `claude auth status` (`claude auth login`) | `claude -p --output-format json --restricted --strict-mcp-config --tools "" --disable-slash-commands --no-session-persistence --model <m> --system-prompt-file <f>` | `ANTHROPIC_API_KEY` |
| `codex-login` | `codex-cli` | `codex` | `codex` | `codex login status` (`codex login`) | `codex exec --sandbox read-only --skip-git-repo-check --output-last-message <f> [--model <m>] -` | `OPENAI_API_KEY` |
| `gemini-login` | `gemini-cli` | `gemini` | `gemini-cli` | `gemini --version` + `~/.gemini/oauth_creds.json` | `gemini --output-format json [-m <m>] -p ""` (prompt on stdin) | `GEMINI_API_KEY`, `GOOGLE_API_KEY` |
| `opencode-login` | `opencode-cli` | `opencode` | `opencode` | `opencode auth list` | `opencode run --format json [-m <m>]` (prompt on stdin) | — (uses OpenCode's own store) |

### Safety & Parity Guarantees

1. **Loopback / host-owner only**: Every `/api/model-setup/agents*`, `/api/model-setup/login/*`, and local CLI `/api/llm/chat` call requires `isHostOwner(req)` (`127.0.0.1` / `::1`, or Tailscale when `SOLV_ACCOUNTS_TAILNET=1`) and refuses `sec-fetch-site: cross-site`.
2. **Zero token leakage**: Solvarium never reads, stores, or returns CLI OAuth tokens. Only `connected`, `models`, and non-secret display labels (`email` / `account`) are returned.
3. **No direct schedule mutation**: Every CLI runs in an empty temp directory with read-only / tool-less flags and emits plain text or a single `propose_edits` JSON object parsed through `parseChatResponse` → `normalizeArgs` → `resolveEditIntent`. The planner still reviews and clicks **Accept**.
4. **One-click Rescan (`POST /api/model-setup/agents/rescan`)**: Mirrors OpenDesign's *Settings → Local CLI → Rescan* button — rescans `PATH`, probes login status for all 4 runnable CLIs, updates `model-setup.local.json`, and returns `{ agents, cfg }`.

---

## 4. OpenDesign Go-Style Pricing & Credits Architecture

Solvarium adopts the same **3-path model access ladder** as OpenDesign so no planner is blocked by API keys:

| Access Path | Where It Works | Cost to Planner | Models | Notes |
|---|---|---|---|---|
| **1. Managed Credits (Free / Plus / Pro + Top-ups)** | Hosted Web & Desktop | **Free**: 50 starter credits (14 days)<br>**Plus**: $11 / Rp149.000 / mo (1,000 credits)<br>**Pro**: $29 / Rp399.000 / mo (3,000 credits)<br>**Top-ups**: Rp25k–Rp250k (up to +10% bonus) | 8 curated models in `server/chat/catalogue.mjs` (DeepSeek V3, Gemini 2.5 Flash/Pro, GPT-4.1 mini, GPT-5, Claude Haiku 4.5, Sonnet 5.5, Opus 5.5) | Zero setup; 1 credit = Rp100 with 35% margin (`MARGIN = 0.35`); spend order: starter → monthly → purchased |
| **2. Local CLI Login** | Desktop App & `start.bat` | **$0 / Rp0** from Solvarium | Claude Code, Codex, Gemini CLI, OpenCode | Uses planner's existing Pro/Max/Plus/Google/OpenCode subscription; no daily cap or Solvarium credit charges |
| **3. BYOK / Local Models** | Hosted Web (BYOK) & Desktop (BYOK + Ollama/LM Studio) | **$0 / Rp0** from Solvarium | Anthropic, OpenAI, Gemini, OpenRouter, DeepSeek, Ollama, LM Studio, Custom | Keys encrypted at rest (`AES-256-GCM`) on hosted server or kept in `SCHEDMATE_DATA_DIR` on desktop |

### Next Phase: Team Shared Credits ("Solvarium Go Team")

`PLANS.team` (`app/src/billing/plans.js`, currently `available: false`, 5 seats) and `orgWallet` (`server/chat/ledger.mjs`, `o:<accountId>`) already have the shared-wallet ledger plumbing ready. To launch Team parity with OpenDesign Go:

1. **Shared monthly pool**: Grant a shared org-wallet credit pool (e.g., 10,000 credits/month for 5 seats, +2,000 per extra seat) using the existing `o:<accountId>` ledger and `byMember` usage breakdown (`Wallet.jsx` → `UsageView`).
2. **Intro promo / trial pack**: Optionally support first-month promotional pricing via Paddle/Xendit coupon codes without changing base `PLANS.plus` / `PLANS.pro` unit economics.
3. **Desktop + Cloud sync**: Allow Desktop users signed into a Solvarium cloud account to seamlessly switch per-turn between **Local CLI (Free)** and **Managed Credits (Org Pool)**.
