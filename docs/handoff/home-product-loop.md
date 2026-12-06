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

## Tailscale desk stays up (2026-12-06)

https://solvarium.tail314bf8.ts.net/ is served on this Mac like Clausarium's desk, by three launchd jobs in `~/Library/LaunchAgents/`:

- `com.yravg.tsnode.solvarium`: the `solvarium` Tailscale node, proxies to `127.0.0.1:33033` (existed before).
- `com.yravg.solvarium.web`: `vite --host 127.0.0.1 --port 33033 --strictPort`, `SOLV_ACCOUNTS_TAILNET=1`, KeepAlive. Runs in the worktree `~/.local/share/solvarium/desk` (detached at `origin/main`, sparse: app server tools engine-rs docs/ops).
- `com.yravg.solvarium.api`: `node ../server/index.mjs ~/.local/share/solvarium/data/api.db` on 33034, KeepAlive. The database is outside the worktree.
- `com.yravg.solvarium.desk-update`: every 300 s runs `~/.local/share/solvarium/bin/desk-update.sh`. It fast-forwards the worktree to `origin/main`, runs `npm ci` when the lock file changed, restarts api and web, and restarts web when the desk does not answer 200.

Logs: `~/.local/share/solvarium/logs/{web,api,desk-update}.log`. Restart by hand: `launchctl kickstart -k gui/$(id -u)/com.yravg.solvarium.web`.
Proof: 502 before; after setup the desk is 200 over Tailscale, Chromium at 1440 shows the app with 0 page errors and 0 horizontal overflow (the two console lines are 401 from the signed-out `/api/auth/me`), and killing both servers brings them back by themselves.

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
