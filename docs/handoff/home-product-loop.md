# Handoff: Home product loop (chat, simple mode, phone)

Updated: 2026-12-06. Worktree: `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/cuskeel` on branch `yravg/yravgsolvarium-agent-task`. The tree is dirty (about 75 files). Do not reset, stash, or clean it.

## Continue prompt

```
Repo: /Users/ricodmarlon/orca/workspaces/yravgSolvarium/cuskeel
Branch: yravg/yravgsolvarium-agent-task (dirty; do not reset).
Read first: docs/handoff/home-product-loop.md, then docs/handoff/chat-100-queries.md and docs/rules/HOME-WORKAREA-RULES.md.
Standards: /mattpo-mode (evidence, dirty tree stays, one claim before edit) and /yravgbuilder-mode (JS UI, Rust only for a pure heavy core with a JS oracle).
Do not commit or push unless Enrico asks in this conversation.
Do not edit files held by claus-w2-lead or w2-phone2 (node tools/coord.mjs status). Phone shell files are theirs.
Next: finish the remaining chat-100 POINTER rows, prove Simple vs Desk on Home, and prove the phone digest at 390 and an iPad width at 820. Then say what is still not a ready product.
Checks: from app/, node scripts/test-chat-100.mjs ; node --test scripts/test-home-opendesign-core.mjs ; node scripts/test-answers.mjs.
Desk: SOLV_ACCOUNTS_TAILNET=1 npx vite --host 0.0.0.0 --port 33033 --strictPort
Phone URL: http://127.0.0.1:33033/#tab=mobile
```

## Done this session

| Item | State | Evidence |
|---|---|---|
| 100 real questions, first ask | 87 answered, 13 still point elsewhere, 0 errors, 0 wrong-route | `node scripts/test-chat-100.mjs` after the critical-path and finish-slip wording, 2026-12-05 |
| Follow-up in the same thread | 75 answered, 25 still point elsewhere | same run |
| Screen questions (WF-T20 where / how) | WORK-17 and WORK-20 answered on both turns; 89 / 77 answered, 0 errors, 0 wrong-route | `node scripts/test-chat-100.mjs`, 2026-12-06. The stand-in now loads the real screen list (`loadFeatures` in `test-chat-100.mjs`, as `WindowHost.jsx` does in the browser). A where / how sentence after another sentence now reaches the catalogue (`ASK` in `catalogue.js`, the gate in `agentChat.js`). |
| `test:agent` route coverage | passing again: eval cases for `claimdays`, `weekevents`, `critthen`, `rights` (87/87) | `npm run test:agent`, 2026-12-06. Before: "every answer route is covered by a case" FAIL. |
| "before we" / "before issue" no longer opens a what-if | done | `app/src/workspace/logic/generativeGate.js`; `do PLTF before PLTB` still matches |
| New schedule from words when no project is open | done for the `newsched` route | `answersApp.js` allows that key with an empty activity list |
| Home Simple density | default | side menu, history and Files auto-open stay closed. Desk restores them. `readHomeDensity` / `panesForDensity` in `homeSide.js`. Button `home-density`. |
| Add-ins links | Scenarios F80, Compare scenarios F153 | Home side group. Not a copy of another product. |
| REA skills | refreshed | `python ~/.agents/skills/rea-mode/scripts/sync_rea_skills.py` reported `7f2e2c0e06de` (v63) |

## Do not copy SCENALITE

https://patriaco.co.uk/software/scenalite says Apache 2.0 and offers only an unsigned Windows installer (`SCENALITE_1.0.1_x64-setup.exe`). No source repository was found. The installer was not downloaded. Do not reconstruct its screens. Solvarium already has F80, F153 and F154 for scenarios.

## Phone and iPad

- Desktop shell is `minWidth: 1024` in `app/src/App.jsx`. A phone must use `/#tab=mobile` (`app/src/views/MobileDigest.jsx`): read-only KPIs, milestones, critical path, one question box. Accept stays on the full app.
- iPad width (820) still hits the 1024 minimum on the desktop shell, so it is clipped unless it uses the phone digest or the minimum is lowered. Do not lower it until a Playwright check at 820 shows 0 horizontal overflow.
- `w2-phone2` holds `app/src/workspace/phone/*`, `PhoneGanttList.jsx`, `phoneCards.js`, `GanttTab.jsx` and the phone test scripts. Leave those files alone.
- Simple mode helps a narrow window only after the shell can lay out. It does not replace the phone digest.
- Not viewed: no browser and no device. `agent-browser` is not on PATH. The desk on port 33033 was down (HTTP 000). `agent-desktop status` was ok on macOS (accessibility granted) and was not used, because Home is a web page.

## Hermes pass (2026-12-05, exit 1, no edits)

`hermes chat --oneshot` on local `Qwen4-35B-A3B-UD-Q4_K_XL` ran about 68 minutes, re-checked `test-chat-100` (still 86 / 74), and stopped before changing code. Its grouping of the remaining rows:

- Most POINTER rows reach the help list because the test stand-in has no feature catalogue, so "where is the histogram" cannot name a screen.
- UPDATE-07 needed the word "critical" when only one version exists. UPDATE-13 needed "slip" or a day count. Those two replies were adjusted after Hermes stopped.
- `spiderAnswers.js` is used from `state/agent.js` and `state/spider.js`, not from `agentChat.js`. Do not wire it twice.
- WORK-13 continued can throw `Failed to parse URL from /api/orgs/null/comments` in the stand-in. Guard that fetch before treating the row as an answer gap.

## Hermes pass 2 (2026-12-06, Qwen4-35B, exit 0, no edits)

Given only WORK-17 / WORK-20 and three source files, Hermes found the cause in about 40 minutes: the stand-in's `wsFeatures()` was empty, so the catalogue held 24 menu commands and no screen. It did not edit, because the fix was in the test harness, outside its allowed files. The lead applied that fix. A small local model does well on one narrow diagnosis with written steps, and badly on the whole table.

## Tailscale desk stays up (2026-12-06), same shape as production accounts mode

https://solvarium.tail314bf8.ts.net/ runs on this Mac like Clausarium's desk, and like production with `AUTH_MODE=accounts`: nothing but /login is served before sign-in.
The `solvarium` Tailscale node (`com.yravg.tsnode.solvarium`, tailnet only, no Funnel) proxies to 127.0.0.1:33033. LaunchAgents in `~/Library/LaunchAgents/`, all `ProcessType Background`, `Nice 5`, `LowPriorityIO`:

| Job | What | Port | RAM measured |
|---|---|---|---|
| `com.yravg.solvarium.web` | caddy with `deploy/caddy/Caddyfile.accounts` (login gate via `/api/auth/gate`, strips a spoofed `X-Solv-Admin`, HSTS), `GOMEMLIMIT=48MiB` | 33033 | 45 MB |
| `com.yravg.solvarium.app` | `deploy/serve.mjs` (built `app/dist`, security headers, brotli), `SCHEDMATE_FRONT_AUTH=accounts`, `--max-old-space-size=96` | 33035 | 82 MB |
| `com.yravg.solvarium.api` | Rust `solvarium-server` (accounts, F205 People & access, access log) | 33034 | 16 MB |
| `com.yravg.solvarium.desk-update` | every 300 s `~/.local/share/solvarium/bin/desk-update.sh` | - | runs and exits |

Before: vite dev 225 MB + Node API 104 MB. Now about 143 MB in total.
- Worktree `~/.local/share/solvarium/desk` (detached `origin/main`, sparse: app server tools engine-rs docs/ops deploy). The update script fast-forwards it. It rebuilds only what changed, at `nice 15`: `npm ci` on a lock change, `cargo build -j 4` on engine-rs, `vite build` + `serve.mjs --precompress` on app/server/deploy, the Caddyfile (`bin/caddy-config.sh`) on deploy/caddy. A round waits when free memory is under 25 %. A failed build keeps the last good one (`logs/build.log`). Peaks: web build about 4.4 GB for 12 s, cargo about 1.6 GB.
- Settings: `~/.local/share/solvarium/api.env` (0600, outside git): `NODE_ENV=production`, `APP_URL`, `SCHEDMATE_SIGNUP=invite`, `SCHEDMATE_ADMIN_EMAILS` (the owner), `SCHEDMATE_TRUST_PROXY=1`, no `MAIL_PROVIDER`. Database: `~/.local/share/solvarium/data/api.db`.
- Admin account: created with `server/createAccounts.mjs`. Its password is in `~/.config/solvarium/desk-admin-2026-12-06.txt` (0600). Change it after the first sign-in.
- People: F205 "Add with password" and "Set password" (commit 828c69aab, C110 parity), because there is no mail for invitations. `/api/auth/config` says `mail: false`, so /login opens on the password.
- `SOLV_ACCOUNTS_TAILNET` is not set: behind `tailscale serve` every request has a loopback peer, and `isLocalRequest` refuses proxied requests, so no visitor gets host-owner tools.
- Not done: Funnel (public internet). Clausarium has it on. Turn it on only when the owner asks: `tailscale --socket=~/.local/share/ts-nodes/solvarium/ts.sock funnel --bg 33033`.

Proof 2026-12-06 over Tailscale, signed out: `/` 302 to /login; /login, /assets, /healthz 200; /api/auth/me, /api/admin/people, /api/admin/access-log, /api/model-setup, /api/library, /mcp 401; sign-up of a stranger refused (invite only); a spoofed `X-Solv-Admin: 1` gets 401. Signed in (Chromium 1440): the password form first, the owner lands on Home, F205 opens from the person chip with the add form, the access log has the sign-ins, 0 page errors, 0 overflow.
What's new entry for the `whatsNew.js` owner: "People & access can add a person with a password and set a new password, for a server with no e-mail. The sign-in page then opens on the password."

## Still open (do these next, in order)

1. The POINTER rows in `docs/handoff/chat-100-queries.md` (WORK-02 follow-up, UPDATE-03, WORK-04, UPDATE-07, WORK-05, UPDATE-13, CLAIMS-08, PLAN-05, the WF-T20 set, UPDATE-15, UPDATE-19, CLAIMS-20, PLAN-17, CONTROL-20, and the rest of that table). Answer from the open schedule. A reply that starts with `**` and contains the required words counts. Never return the help sentence "I can query the schedule or propose edits".
2. Start the desk and drive Home at 1440, 1024 and 390, and `/#tab=mobile` at 390 and 820. Ask one real question on each ("What is the finish and how many activities are critical?"). Assert 0 page errors and no sideways scroll.
3. Taste scan of Home was 71 (C), 27 raw-colour errors in `agentRun.css` and `home-page.css`. Fix only if a token already exists. Do not restyle the whole chat in the same change as a logic fix.
4. What's new text is not recorded. `whatsNew.js` is held by `claus-w2-lead`. Leave the entry for that owner: "Home can stay Simple, with the side menu, history and work area closed until you ask. Chat answers a first look of the open schedule, and a short follow-up stays on that answer."

## Claims still open on this worktree

`cursor`, `cursor-files`, `cursor-drafts`, `cursor-control`, `cursor-plan`. Heartbeat or release them when the work is finished. Do not take `claus-w2-lead` or `w2-phone2`.

## Standards the next session keeps

- Mattpo: cite the command and the result. A test that was not run is untested. Spec and standards stay separate.
- yravgbuilder: UI stays JavaScript. Rust only when the core is pure, heavy, and has a JS oracle. This chat routing is not a Rust candidate.
- Comment lines may not grow. `agentChat.js` must stay at or under 800 lines.
- No commit until Enrico asks. A commit on `main` needs an `Evidence:` line.
