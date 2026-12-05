# Clausarium week port (2026-11-27 .. 2026-12-04) into Solvarium

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium), worktree claus-w2, origin/main at 3eada3c71. Through 12 December 2026 push finished work to main and serve it at https://solvarium.tail314bf8.ts.net/.
Read first: docs/handoff/clausarium-week-port.md (this file), docs/handoff/feedback-inbox.md,
docs/rules/HOME-WORKAREA-RULES.md, app/src/workspace/CLAUDE.md, server/CLAUDE.md.
Reference repo (read only): yravg/Clausarium main; each row below names its Clausarium commit.
Next step: wave 2 is on origin/main (3eada3c71). Through 12 December 2026 every finished change is pushed to main and shown at https://solvarium.tail314bf8.ts.net/. test-ws-c11-server was red before this port.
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

## Done (wave 2, branch claude/claus-week-port-w2)

| Row | Commit | What |
|---|---|---|
| Home CLI: clickable TUI menu options | db217ea3a | Menu options in the Home CLI Terminal are buttons |
| Header workspace deck collapse | db217ea3a | Header deck collapses; the choice stays on this computer |
| Phone slice 2 | db217ea3a | Cards below 600 px, read-only Gantt list, keyboard menu and sheet |
| Home `@path` mentions + attachments | 9a1315265 | @ picker, attach/drop/paste, path reads inside grants only |
| Per-CLI model change from the picker | 9a1315265 | Model per provider and local CLI; the next terminal session uses it |
| F308 page agent ("Do it") | 9a1315265 | Visible cursor; Accept / Apply / Undo stay blocked |
| F205 People & Access | 9a1315265 | People, roles, per-member AI access, 90-day access log |
| Home skills (F206) | 9a1315265 | Auto / Manual, groups, own skills, health. Owner D1-D4 still open for the document-skills PRD; this row is the Home skill menu |

## Not now (owner)

ADR 0003 envelope encryption and the Rust MCP protocol move stay later, as recommended. A real Claude Code / Codex session through the terminal was not driven.

## Owner decisions taken with the lead's recommended default (change if wrong)

Phone tabs and read/approve-only on phones; feedback: anyone signed in sends, organisation owner / server admin reads, Postgres, no new dependency; AI: free models blocked by default, viewers lose AI chat, redaction on for phone/e-mail/terms and off for amounts; MCP confirm tokens on the three destructive tools only; tailnet opt-in does not cover `tailscale serve` traffic (the owner's ts.net browser loses the terminal, localhost keeps it).

## Known

- Header chip says "Skedy · Rules" where the picker row says "Rules (built-in)" (two existing labels); on Auto the chip shows what Auto resolves to.
- `deploy/serve.mjs` `modelSetupWriteAllowed` still lets a LAN address change model setup when no token is set (pre-existing).
- Pre-existing reds: test:deploy on macOS (no flock), test-ws-c11-server (agents/cli, fs, client-link, /r/:p rows). The home-tab ribbon check and the cold-start send passed in 9a1315265 (home-tab-ui 166/166, home-chat-ui 82/82).
- Access log: password, code and SSO sign-ins are logged. A Google sign-in answers with a redirect and is not logged. The chat shell checks the AI on/off flag only.

## Not checked

No PostgreSQL run, no Docker build, no real phone, no live provider call through the egress gate, no keyboard-only pass of the phone shell. Worker gap reports and screenshots were in the lead's scratchpad (not kept); the rows above carry what mattered.
