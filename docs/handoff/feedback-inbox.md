# Feedback button and inbox (F204)

## Continue prompt

```
Repo: SchedMate_AIRLSchedulingEngine (Solvarium), branch main (landed as PRD CLP-FEEDBACK).
Read first: docs/handoff/feedback-inbox.md, app/src/workspace/CLAUDE.md, server/CLAUDE.md,
server/feedback.mjs, engine-rs/crates/solvarium-server/src/feedback.rs.
Next step: decide the F204 role gate (open decision 1), then build the F308 page agent
read-only slice (navigation only; Accept / Apply / Undo never clickable) and, if it needs
its own screen, F205 People & Access (take the next free number from app/scripts/fid-lock.json).
Checks that must pass (from app/): npm run test:feedback-capture, test:feedback-server,
test:fid-lock, test:workspace, test:registry, node scripts/test-server-rs.mjs (0 failed),
cargo test -p solvarium-server, cargo clippy -p solvarium-server --all-targets -- -D warnings.
```

## Status

| Item | State | Evidence |
|---|---|---|
| Feedback button in the status bar (pin up to 5 elements, note, send) | done | `app/src/workspace/shell/FeedbackButton.jsx`, mounted in `ShellChrome.jsx` next to the theme button; Playwright at 1440 and 390 px: button visible, pin, send -> `FB-<hex>` |
| Pure core (selector, screen, payload, Markdown, local inbox, CSV) | done | `app/src/workspace/logic/feedbackCapture.js`; `npm run test:feedback-capture` |
| Node API `/api/feedback` (send, list, triage, export; 20 an hour per user) | done | `server/feedback.mjs`, migration `server/db/migrations/045-feedback.sql`; `npm run test:feedback-server` |
| Rust twin | done | `engine-rs/crates/solvarium-server/src/feedback.rs`, `tests/feedback.rs`; `node scripts/test-server-rs.mjs` -> 1340 steps, 0 GAP, 0 failed (`server-rs/13-feedback.mjs`, 26 steps) |
| F204 Feedback inbox window | done, part open | `app/src/workspace/windows/F204Window.jsx`; note listed, title shows F204, URL carries `r=F204`; see decision 1 |
| Proxy | done | `app/vite.config.js` API_PREFIXES and `deploy/caddy/Caddyfile.accounts` `@api` both list `feedback` |
| F number lock | done | `app/scripts/fid-lock.json`, `npm run test:fid-lock` |
| Agent / shell access | done | `bash tools/feedback.sh list | show | next | status | export` |
| F308 page agent, F205 People & Access | open | not started |

## Open decisions (recommendation first)

1. F204 has `minRole: 'admin'` while the default workspace role is `planner`, so an organisation owner cannot open the inbox until the workspace role is set to admin. Recommend `minRole: 'viewer'` and let the server decide (it already refuses anyone but the organisation owner or a server admin).
2. Screenshot attached to a note: needs an html-to-canvas dependency. Recommend skip for now.
3. Page agent scope (F308): recommend navigation only; Accept, Apply, Undo, Level and Optimize are never clickable by it, so "the model never edits directly" holds.

## Known failures

- None in the feedback suites. `test-ws-c11-server.mjs` fails on routes the hosted API list lacks (agents/cli, fs, client-link, `/r/:p`); same failure before this slice, the four feedback rows match.

## Not checked

- A real deploy behind Caddy (only the Caddyfile regex was edited and read).
- PostgreSQL: the migration ran on SQLite only.
- At 390 px on Home the side pane covers the F204 window after it opens (seen in the landing screenshot); the note is in the window.
- `tools/feedback.sh` was not run against a live server in this landing.
