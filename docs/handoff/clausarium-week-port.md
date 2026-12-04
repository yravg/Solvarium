# Clausarium week port (2026-11-27 .. 2026-12-04) into Solvarium

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium), branch main (wave 1 landed, a84db8183).
Read first: docs/handoff/clausarium-week-port.md (this file), docs/handoff/feedback-inbox.md,
docs/rules/HOME-WORKAREA-RULES.md, app/src/workspace/CLAUDE.md, server/CLAUDE.md.
Reference repo (read only): yravg/Clausarium main; each row below names its Clausarium commit.
Next step: wave 2 (table "Open" below), one worker per row, own files only, land one commit
per row with Evidence: and PRD: CLP-<row>.
Checks that must pass (from app/): npm run test:rules, typecheck, test:dead, test:design-tokens,
test:ci-suites, test:whatsnew, the row's own suites, npm run build; Rust rows also
cargo test -p solvarium-server and cargo clippy -p solvarium-server --all-targets -- -D warnings,
and node scripts/test-server-rs.mjs (0 failed).
```

## Done (on main)

| Row | Commit | What | Evidence |
|---|---|---|---|
| Home parity pass (HOD-060) | a0a71808a, 09945c118, 745e31325 | History pane, browser-style Work Area, + picker, F202 search/tree, mode bar, CLI Terminal launch; how/what/why never optimise/level; duplicate keys | home-od-ui 63/63, home-chat-ui 80/80, home-od-core 25/0, test:agent |
| CLP-SEC-LOCAL | 3392c5d9c | `app/localRequest.mjs`: local powers only for loopback peer + no proxy/tunnel header + loopback Host; HOST default 127.0.0.1 (Node + Rust), 0.0.0.0 in Docker; API host guard; dev security headers | test:local-request 65, 11 suites, cargo test/clippy |
| CLP-SEC-AI | 7ac09f76e | Free-model block, provider allow-list (saving an empty list is 422), OpenRouter ZDR, viewer 403 on AI chat, redaction of phone / e-mail / custom terms before cloud calls; JS + Rust share `app/scripts/egress-cases.json` | test:egress 111, server-chat 148/0, server-rs 1307/0 |
| CLP-MCP | dcb263e75 | Bridge 1.7.0: unknown tool -32602, annotation audit, single-use confirm tokens on learn/train/drop, progress notifications, plugin `sol_*` negotiates 2025-11-25 with title/outputSchema/annotations | test:mcp-confirm 29, test:mcp-readonly 19, bridge suites green |
| CLP-PHONE | 1b73b51bd | Below 600 px: bottom tab bar (Home, Projects, Gantt, Dashboard, Assist), Menu drawer, right pane as a sheet; desktop layout never written | phone-shell-ui 66/0 at 390/344/600/1440 |
| CLP-HEADER-DARK | 2eb04f571 | Status bar + header chip follow the active engine, status-bar light/dark switch (`data-theme` on html), header New menu; dark keeps paper/3D/dashboard colours; CSS raw-value ratchet | header-sync 7, browser 57/2 (see Known) |
| CLP-FEEDBACK | 4a8e44672, a84db8183 | Feedback button + F204 inbox, Rust + Node routes, migration 045, fid-lock test, tools/feedback.sh | server-rs 1340/0, browser 15/0; docs/handoff/feedback-inbox.md |

## Open (wave 2, recommendation first)

| Row | Clausarium source | Note |
|---|---|---|
| Home CLI: clickable TUI menu options | dfc1ce01 | drive one real Claude Code / Codex session first |
| Home `@path` mentions + attachments | 9b446c97 | |
| Per-CLI model change from the picker | b9600758 | needs a Rust route |
| Header workspace deck collapse | 40cca266 | only if the header is crowded |
| F308 page agent ("Do it" with AI cursor) | 2f2eea0b, db0f4607 | Accept / Apply / Undo hard-blocked client and server |
| F205 People & Access (+ access log, per-member AI access) | 30842169, 6598775e | next number from app/scripts/fid-lock.json |
| Phone slice 2 | cd8910f5 follow-ups | tables as cards, Gantt bars on a phone, side pane covers F204 at 390 on Home |
| Home skills | F306 commits | blocked on owner D1-D4 (agent-doc-skills PRD) |
| Not now (owner) | ADR 0003 envelope encryption, Rust MCP protocol move | recommended later |

## Owner decisions taken with the lead's recommended default (change if wrong)

Phone tabs and read/approve-only on phones; feedback: anyone signed in sends, organisation owner / server admin reads, Postgres, no new dependency; AI: free models blocked by default, viewers lose AI chat, redaction on for phone/e-mail/terms and off for amounts; MCP confirm tokens on the three destructive tools only; tailnet opt-in does not cover `tailscale serve` traffic (the owner's ts.net browser loses the terminal, localhost keeps it).

## Known

- Header chip says "Skedy · Rules" where the picker row says "Rules (built-in)" (two existing labels); on Auto the chip shows what Auto resolves to.
- `deploy/serve.mjs` `modelSetupWriteAllowed` still lets a LAN address change model setup when no token is set (pre-existing).
- Pre-existing reds: test:deploy on macOS (no flock), home-tab-ui "ribbon row back" and the home-cmp-open-assist timeout, test-ws-c11-server (agents/cli, fs, client-link, /r/:p rows).

## Not checked

No PostgreSQL run, no Docker build, no real phone, no live provider call through the egress gate, no keyboard-only pass of the phone shell. Worker gap reports and screenshots were in the lead's scratchpad (not kept); the rows above carry what mattered.
