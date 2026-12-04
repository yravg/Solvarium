# Clausarium week port wave 2: status at the stop (2026-12-05)

Continue prompt: repo claus-w2 worktree, branch claude/claus-week-port-w2 (from main db3c0364b). Read docs/handoff/clausarium-week-port.md, then this folder (worker-rules.md + one brief per row A-H). Re-run each brief that has no finished report, one worker per brief, own files only.

- Done here: deploy/serve.mjs (a direct LAN request can no longer write the model setup, only loopback; DEFAULT_HOST 127.0.0.1, Docker keeps HOST=0.0.0.0) and the stale VIEWER_SCRIPT_HASH (the published-page preview script was blocked by the CSP since 6b911d65f); test:security all green. test-deploy.mjs: flock stand-in on macOS (result not yet read).
- fid-lock.json: F205 People & Access, F206 Skills reserved (test:fid-lock fails until catalog.js lists them).
- Stopped mid-work (usage limit): Opus workers B-mentions, C-model, E-pageagent, F-people, H-skills; their partial files are uncommitted in the worktree (git status). Cursor Grok workers A-tui, D-deck, G-phone2 kept running in Cursor; logs were in the lead scratchpad.
- Not done: Postgres run, Docker build, known reds (home-tab-ui ribbon row, home-cmp-open-assist, test-ws-c11-server).
