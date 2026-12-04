<!-- yraverage-hub:start -->
## yraverage Hub

This folder is linked to the yraverage Hub project `schedmate-airlschedulingengine`: http://localhost:49099/projects/schedmate-airlschedulingengine

- Documents can still appear on that board from commits. Do not run `hub.mjs` or `board_claim`. File claims use `node tools/coord.mjs`.
<!-- yraverage-hub:end -->

## Live sync

Edit on this checkout. `start.bat` is the local desk (http://localhost:33033). Production is https://solvarium.yraveragehub.io. `/solvarium-sync-push` is the owner's phrase, not an installed command: when asked, follow `docs/ops/SYNC-LIVE.md`, push `main`, then run the GitHub `deploy` workflow. A push alone does not start a runner. Do not use the DCS publish commands in this repo.

At the end of every finished task or session in this repo, include clickable preview links reachable over Tailscale (the active dev server port on this machine's Tailscale IP and MagicDNS name; the server must be bound on the Tailscale interface, not only `127.0.0.1`) along with the production URL (`https://solvarium.yraveragehub.io`).

## Trust ladder

Prove a change before you ask a person to review it. The order is the code, then `npm run test:rules` and `npm run typecheck`, then `npm run test:cpm-props`, `npm run test:engine`, and `npm run test:ui-props`, then this file. P6 parity matters. Do not add filler copy. Copy a feature's behaviour, not a competitor's source. A commit on `main` needs an `Evidence:` line. Comment lines may not grow (`docs/rules/RULES.md`). Do not edit `docs/statecharts/`.

## Home, Work Area & Skedy invariants

Follow `docs/rules/HOME-WORKAREA-RULES.md` on every Home, Work Area, or chat change: sync all Home surfaces with `app.project` (the top-left switcher), compute `gantt`/`data`/`dash` viewModels for `st.f203View`, preserve the `home` dock group across project switches, guard `q:optimize`/`q:level` against how/what/why questions, include plain-HTTP clipboard fallbacks, start local desk Vite with `SOLV_ACCOUNTS_TAILNET=1 --host 0.0.0.0`, keep `vite build` warning-free, and prove UI fixes in Playwright with real rendered row/bar/KPI assertions (never shallow `hasSvg` checks).

## Coordination between agents (read first)

Cursor, Claude Code and Hermes bots edit this repo at the same time. Before editing run `node tools/coord.mjs status`, claim your files with `node tools/coord.mjs claim --as <you> --area "..." --files "..."`, run `node tools/coord.mjs check --as <you>` before each commit, and release when done. One rule keeps claims alive: heartbeat on resume, release when done (`node tools/coord.mjs heartbeat --as <you> --done "<step>" --next "<step>"`). `--card T-xx-yy` is a local label on the claim. Never touch another agent's claimed or uncommitted files. Rules: `.claude/skills/coordinate/SKILL.md`.

## Current work

Home Open-Design + CLI Terminal Studio (HOD): read `docs/handoff/home-opendesign.md` first (continue prompt at the top). Full rules: `CLAUDE.md`; state: `STATE.md`.
