# Roadmap: Chat shell (Home chat revamp, dual-mode billing, onboarding, Orca-style Settings)

Goal: one professional AI chat inside Solvarium's Home tab: several chat sessions, the dual-mode composer (Solvarium credits or own API key, model picker, Compare 2-4, Skill, attach, web search), an oyenza-style onboarding with a Home setup box, and an Orca-style Settings page that absorbs today's Models tab with no control lost.

Sources: owner direction 2026-11-07; chat PRD v0.1.5 and design SoT v1.2.1 in `E:\devSchedule\solvarium-chat\specs\` (behaviour, gate codes, AC-01..32); stream contract `...\05-streaming-chat-core\CONTRACT.md`; Orca (MIT, stablyai/orca @153d6d0) for settings/onboarding patterns; oyenza.app onboarding style.

Owner decisions (2026-11-07):
- Chat in the existing Home tab; Assist stays the lab.
- Backend moves into Solvarium `server/` (plain Node, SQLite/Postgres via server/db). The standalone repo `E:\devSchedule\solvarium-chat` (T01-T05 done, tested) is the reference to port: ledger rules, hold/settle/release, stream contract, tests.
- Payments: Xendit (IDR) / Paddle (USD) billing layer, not Midtrans.
- Wallets: personal and organisation (Claude-style individual vs team), per-member caps.
- Light theme first; Solvarium tokens (`app/src/styles.css`, B1 Clean Neutral, teal #0A7473).
- Updates like Orca: update pop-up + Settings > Updates; copied Orca parts pinned in `vendor/orca` with a gated sync branch.

Steps:
1. Canvas (After only, reference strips): CH01-CH14, coverage matrix `docs/requirements/chat-shell.prd.md`. Acceptance: lint_boards + render pass; owner approves.
2. Backend port (server): wallets + append-only ledger, hold/settle/release, credit packs on Xendit webhook, BYOK vault on existing ai_setup encryption, /api/chat/turn stream per CONTRACT.md, gates. Acceptance: ported tests green in `test:server*`.
3. Home chat UI per CH01-CH06. 4. Onboarding + setup box. 5. Settings shell + moved Models tab (no control lost: UI test lists every old control). 6. Orca vendor pin + update pop-up.
Order after approval: 2 and 5 in parallel, then 3, 4, 6.
