# Chat shell contract (client ↔ server), v1.1 2026-11-09 (v1.1 adds the optional turn `context`, WF-T05)

One page that the server (step 2) and every chat-shell UI area build against. Rows: `docs/requirements/chat-shell*.md` (CHS-*). Change this file first, in its own commit, before changing either side.

## Rules that do not bend
- Schedule edits from chat still pass `normalizeArgs` then `agent.resolveEditIntent` (CLAUDE.md). Credits or key mode changes only the model transport, never the edit path.
- Credits are granted only by the verified Xendit callback (CHS-057), never from the browser return URL.
- Key mode never falls back to credits silently (CHS-063); `rate_limited` offers "Use credits for this message" as an explicit one-turn consent (CHS-064).
- The app is local-first: with no server, signed out, or any 404 from `/api/ai/shell/*`, the UI still chats through today's agent pipeline and model setup; credits UI shows "Sign in to use Solvarium credits" instead of numbers. No crash, no spinner forever.
- Numbers: 1 credit = Rp100. Starter 50 credits per new account (once per verified email and once per phone or device), used first. Packs `p25` Rp25.000 = 250, `p50` Rp50.000 = 525, `p100` Rp100.000 = 1.100, `p250` Rp250.000 = 2.750. Low balance below 10. Default model margin 35 %.
- Plans (CHS-081): free = 20 credit messages a day, Standard models only, Compare 2 models, 3 compare runs a day; plus = 1.000 credits a month, all models, Compare 2-3; pro = 3.000 credits a month, Compare 2-4; paid fair use 60 messages in 10 minutes. Monthly credits do not roll over and are spent before purchased ones. Key mode or desktop (plan null): no Solvarium limits, up to 4 compare columns.

## Endpoints (all under `/api/ai/shell/`, JSON, `credentials: 'include'`)

`/api/ai/*` is already proxied by vite dev and preview (vite.config.js API_PREFIXES), so no proxy change is needed.

`GET me` → `{ plan: 'free'|'plus'|'pro'|null, mode: 'credits'|'byok', wallet: 'personal'|'org', balance: { personal: Wallet, org: Wallet|null }, limits: Limits, byok: Byok }`
- `Wallet = { balance, starter, monthly, purchased, starterExpiresAt: iso|null }` (integers, credits)
- `Limits = { dailyCreditMessages: n|null, usedToday: n, compareMax: 2..4, compareRunsPerDay: n|null, compareRunsUsed: n, models: 'standard'|'all', fairUse: { messages: 60, minutes: 10 }|null }`
- `Byok = { status: 'connected'|'invalid'|'unset', provider: id|null, hint: 'sk-or-…a1F9'|null, models: [modelId] }` (the key itself never leaves the server; storage = existing `/api/ai/setup`, server/ai.mjs)

`PUT me` body `{ mode?, wallet? }` → same as `GET me`.

`GET models?mode=credits|byok` → `[{ id, name, vendor, tier: 'standard'|'premium', vision: bool, cost: 1|2|3, locked: bool }]`; `auto` is not in the list (the UI adds the Auto row).

`POST turn` body `{ turnId (client uuid, idempotent), sessionId, mode, models: ['auto'] | [id, ...] (1..4), skill: presetId|null, webSearch: bool, messages: [{ role, content }], attachments: Attachment[], context?: Context }`
- `Attachment` (v1.2 2026-12-05, port of Clausarium 9b446c97; server/chat/attach.mjs, Rust routes/attach.rs, same text and messages):
  `{ kind: 'file', name, size, type, data (base64) }` an uploaded file (attach button, drop or paste of a file the import path does not read), or
  `{ kind: 'path', name, path }` a path the planner @mentioned (the picker shows on the local desk only). An entry with neither `data` nor `path`
  is metadata only and skipped (`{ name, type, size }` still works). Count and summed `size` stay under `attachment_limit` (5 files, 20 MB).
  - A path is read only inside the allowed roots: `SOLV_ATTACH_ROOTS` (path-delimiter list of absolute folders) when set; else, on a local
    server (not `NODE_ENV=production`, `APP_URL` unset or localhost), the folders granted on this computer (`app/fs-grants.local.json`, as
    `app/cliPty.mjs`; `SOLV_FS_GRANTS` moves the file). A hosted server with neither refuses every path. A relative path resolves against
    the first root; the path must be inside a root lexically (nothing outside is probed) and after realpath (no symlink out).
  - At most 2 MB a file. UTF-8 text (a BOM is dropped, CRLF becomes LF); a PDF's text operators; an xlsx's cells as `A1=value` rows per
    sheet. A NUL byte or bad UTF-8 is a binary and is refused; a PDF with no text layer is refused. 60 000 characters a file, 200 000 in
    all, each cut marked.
  - The text joins the system prompt after the `context` block as `--- ATTACHED FILES (added by the planner, read-only; not the open
    schedule) ---` with `### <name>` (` (mentioned)` for a path) per file, so the hold counts it and the egress rules apply to it.
  - A refused attachment is the gate `attachment_refused` 400 (no cta) before any stream, its message naming the file and the reason.
- Egress on every credits/BYOK upstream call: a BYOK or organisation-key call masks the prompt with the organisation's policy
  (server/egress.mjs `prepareEgress`); a call with the Solvarium house key (`SOLV_CHAT_UPSTREAM_KEY`) masks it with the default policy
  (e-mail and phone numbers) unless the house provider is on this machine; the reply and its stream are restored before the client sees them.
- `Context` (v1.1, optional; built in the browser by `app/src/chat/digest.js` from the numbers the app shows, never recomputed differently; it never carries keys, tokens or credentials):
  `{ schedule?: { name, dataDate: 'YYYY-MM-DD'|null, startDate, unit: 'wd'|'d' (durations, lags and floats, as the app shows them), activities: n, links: n, finish: text (the header's finish), finishNote: text|null, criticalPath: [id] (total float 0 on the CPM on screen, at most 200), criticalCount: n, dcma: { score: 0..100|null, pass, warn, fail, failing: [{ no, title, text }] (at most 8) }, evm?: { spi: n|null, cpi: n|null, note: text|null }, named: [{ id, name, dur, start, finish, totalFloat, critical, preds: [{ id, type, lag }] }] (the activities the question names, at most 20) }, refs?: [{ name, kind, text }] (attached references, an excerpt each) }`
- The server validates and caps it: an object; at most 24 KB (24 576 bytes) as UTF-8 JSON, else gate `context_too_large` 413 (no cta) before any stream; `refs` at most 5. It reads only the fields above (anything else is dropped) and puts them into the upstream system prompt as facts, with the instruction to cite them and to say "not in the schedule" when the answer is not in them. Every column of a Compare turn gets the same system prompt. The ledger and billing rules are unchanged; the prompt tokens count the system prompt like any other prompt text.
- Gate refusals before any stream: HTTP 4xx JSON `Gate = { code, message, cta: { label, action: 'topup'|'byok'|'plans'|'fixkey'|'retry'|'credits-once' } | null }`. Codes and status: `insufficient_credits` 402, `daily_limit_reached` 429, `compare_limit` 429, `rate_limited` 429, `feature_locked` 403, `attachment_limit` 413, `attachment_refused` 400, `context_too_large` 413, `concurrent_turn` 409, `byok_key_invalid` 401, `model_not_in_provider` 409, `upstream_error` 502. The UI shows `message` verbatim and one button from `cta` (CHS-067).
- Success: `200 text/event-stream`, one JSON object per `data:` line, `event:` names:
  - `start { turnId, columns: [{ col, model, name }], hold }` (hold = credits reserved, 0 in key mode)
  - `delta { col, text }`
  - `done { col, usage: { inTok, outTok, credits } }` (credits 0 in key mode); settles that column
  - `error { col, ...Gate }`: that column only; its hold is released, other columns continue (CHS-043)
  - `end { turnId, balance: Wallet|null }`
- Abort (Stop) = the client aborts the fetch; the server releases unsettled holds.
- Upstream for credits mode: a server house key from env (`SOLV_CHAT_UPSTREAM_*`); none set → `upstream_error` "Credits mode is not set up on this server". `SOLV_CHAT_FAKE=1` gives a deterministic fake provider for tests (a user message containing `[system]` makes it answer with the system prompt it received).

`GET wallet?scope=personal|org` → `{ ...Wallet, rows: [{ at, kind: 'starter'|'monthly'|'purchase'|'hold'|'settle'|'release'|'expire', credits, balance, model, note }] }` (last 10, newest first). The ledger is append-only.

`POST topup` body `{ pack: 'p25'|'p50'|'p100'|'p250', scope, method: 'qris'|'ewallet'|'card'|'va' }` → `{ orderId, invoiceUrl, status: 'pending' }`; `va` only from `p100`. `GET topup/:orderId` → `{ orderId, status: 'pending'|'paid'|'failed'|'expired', credits }`. The grant happens in the Xendit callback (server/billing), keyed by orderId, once.

`GET usage?period=7|30|all&scope=` → `{ tiles: { credits, messages, compares }, perDay: [{ day, credits }], byModel: [{ model, credits }], byMember: [{ member, credits }], bySource: [{ source: 'home'|'dock'|'agent'|'skill', credits }] }`; `GET usage/runs?period=` → `[{ at, sessionId, model, inTok, outTok, credits, steps: [{ name, model, tokens, credits }] }]`; `GET usage.csv?period=` → CSV of runs.

## Client module
`app/src/chat/api.js` is the only client of these endpoints. Every call returns `{ ok: true, data }` or `{ ok: false, gate?, offline? }`; `offline: true` means no server, signed out, or 404 (the local-first path). `streamTurn(body, { onEvent, signal })` parses the event stream. `app/src/chat/runs.js` adds the turn `context` (digest.js `chatContext`) to every Home and Compare turn that has none; a Retry of one column reuses the context of its run.

## UI seams between areas (who exports, who mounts)
- `app/src/views/chat/billing/index.js` (CH04-CH06 owner) exports `BalanceChip, KeyChip, BillingSwitch, WalletSheet, TopUpSheet, PlansSheet, KeySheet, GateCard, LowBalanceBanner, OutOfCredits, SetupBox, Onboarding`; the Home chat (CH01-CH03) mounts them in the composer and side menu; Settings › Billing mounts `WalletSheet` / `PlansSheet` content.
- `app/src/views/chat/agent/index.js` (CH18-CH20 owner) exports `AgentRun` (props `{ run, api, onSteer, onApprove, onReject }`); HomeThread mounts it.
- `app/src/views/skilllab/index.js` and `app/src/views/quality/index.js` (CH15-CH17, CH22-CH24 owner) export `SkillLabPage, SkillEditor` and `BenchmarkPage, SolversPage, ReadinessPage`; Settings mounts the pages.
- Every exported component takes `{ api }` (workspace api: `api.t`, navigation) plus its own props and renders something useful offline.
