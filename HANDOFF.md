# Session handoff — index (agent memory)

Read `STATE.md` first (one short page, current), then `CLAUDE.md`, then `docs/00-START.md`. The long memory used to be this file; it is split by period in [docs/handoff/](docs/handoff/README.md) (text unchanged).

| File | Covers |
|---|---|
| [docs/handoff/2026-09.md](docs/handoff/2026-09.md) | first handoff, what exists, decisions, analysis suite |
| [docs/handoff/2026-10-w1.md](docs/handoff/2026-10-w1.md) | 1-5 Oct 2026 |
| [docs/handoff/2026-10-w2.md](docs/handoff/2026-10-w2.md) | 6-12 Oct 2026 |
| [docs/handoff/2026-10-w3.md](docs/handoff/2026-10-w3.md) | 13-20 Oct 2026 (newest; last section: 2026-10-21, XLG CD cores, canvas row 15, build wave) |

Where to write: append a dated `## YYYY-MM-DD, <topic>` section at the end of the **newest** file (what merged, what is open, how verified), then update `STATE.md`. Section-by-section index: [docs/handoff/README.md](docs/handoff/README.md).

## 2026-10-31: compact shell rails, Quick folds with the ribbon

Owner feedback. Left rail and right inspector icon rail went from 48 / 46 px to 25 px, buttons from 38 to 24 px, no gaps; icons 14 px (24 px kept as the minimum target size, 10 px icons would be unreadable). Folding the ribbon now also hides the Quick block (kept mounted so the pin keys work); it stays hidden during a tab-click peek. The right rail rules sit in `shell-common.css` because craft-b1 still holds a coord claim on `shell-right.css`: move them there once that claim is released. Verified: `test-ribbon-menus`, `test-ws-w2-ui`, `test:ws-w2`, `test:shell`. Fast gate has two failures unrelated to this change: `test:acumen-risk-golden` and `test:plg-packs` (three .solx packs out of date).

## 2026-11-01 left panel favourites

Merged to main: Quick back on the title row (`c7c9369fc`), left panel favourites, Quick templates and All features (`d1316c722`), holdout gate for the agent eval sets. Open: owner review, deploy confirmation, Hub reconnect (records in `docs/handoff/left-panel.md`). Verified with `test:favs`, `test:favs-ui`, the rail browser suites and a build; `test-ws-w3-ui` and `test-v3-quick-ui` stop on the toolbars session uncommitted `Ribbon.jsx`.

## 2026-11-02 Home tab canvas version 4

Published https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA version 4: new board HM15 (Home menu bar, side menu, first run, nothing open, 1024 px, command map), the five HM09 pieces placed, fixes to HM07, HM08, HM09, HM11 to HM13 and the Index. No app code. Verified by `build.mjs` and `render.mjs` (`errs []`, no overflow, no broken image) and by reading every changed render. Open: owner review and three points on HM15 (HOM-007 names `cmdRegistry`, not `commands.js`; no palette command for New project, New chat, Templates; the new Alerts group). Detail: `docs/handoff/home-tab.md`.

## 2026-11-02 Home tab step 2

Owner approved canvas version 4 and asked for the build. Step 2 built: `home` tab first, the app opens on Home, Home menu bar (six tabs, every item a `commands.js` command), side menu, greeting and context line; ribbon, document row and panes hidden on Home. Verified with `test:home-tab`, `test:home-tab-ui` (25/25, dev server), `test:ws-w2`, `test:nav-mode`, the FAST gate (only the local Rust suites fail), build. Detail: `docs/handoff/home-tab.md`.

## 2026-11-02 Home tab steps 3 to 5

Built in parallel worktrees and merged on `claude/kind-lovelace-ipayzf` (PR 17): composer and Send on the Assist path (step 3), Start from and Recent schedules (step 4), the B1 Dropzone vendored for React 18 and wired to the importer (step 5). Attach draws a paperclip and accepts .sprj. Verified: `test:home-composer`, `test:home-starts`, `test:home-drop`, `test:home-tab`, gates, build, `test:home-tab-ui` 83/83. Open items are in `docs/handoff/home-tab.md`.

## 2026-11-02 Home open items and CI

Merged on `claude/kind-lovelace-ipayzf` (PR 17): Home step 6 errors and the import check inside the composer, Stop and Retry for Skedy turns (Home and Assist), demos fill Recent, `pl5-worker` fixed (fuseDcma through scheduleApi), `engine-options-clash` harness fixed (1176 results checked; 12 offshore differences wait for the owner). New tab rule enforced by the commit-msg hook (`scripts/check-whatsnew-commit.mjs`, `test:whatsnew-rule`). QA/QC: home suites, agent suites, gates, FAST gate (only local Rust fails), build, `test:home-tab-ui` 130/130. Open decisions: `docs/handoff/home-tab.md`.

## 2026-11-02 Home as hub canvas version 5

Branch `claude/home-hub`. Published https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA version 5: HM16 work pane, HM17 Session rail, HM18 SolvaMods (PRD `docs/requirements/home-hub.prd.md`). Before views and pane bodies are live captures of the demo. No app code: waiting for owner approval and answers to Q1 to Q6. Verified by `build.mjs` and `render.mjs` (`errs []`) and reading every render. Detail: `docs/handoff/home-hub.md`.

## 2026-11-02 Home as hub phases 1 to 3

Owner approved canvas v5 and the recommended defaults for Q1 to Q6; the delivery manager answers this PRD's questions for the owner (reversible choices only). On `claude/home-hub` (PR 18): phase 1 work pane (dock zone `home`), phase 2 feature catalogue and Session rail, phase 3 SolvaMods (F184 Mods screen), each with New tab entries. Built in parallel worktrees and merged here; merge fixes: agentChat.js line cap, menu bar fold on the page width and pane overlay under 600 px of page, an early `wsOpen` queued until the lazy WindowHost lists the features, two catches to bestEffort. Open: phase 4 P1 rows, `minW` layouts of 56 windows, per-descriptor `purpose`. Detail and test numbers: `docs/handoff/home-hub.md`.

## 2026-11-03 Home as hub phase 4

Merged on `claude/home-hub` (PR 18): Skedy knows the pane tab and drives "Open <feature> and <edit>" to one proposal, Indonesian screen names, mod panels in the catalogue, Open chips in Assist; Critical path watcher example mod and Make a mod; Session rail all schedules, Pin, per-user sync with a private server record (403 for anyone else, including org owner and admins). Owner decision open: organisation export and operator access still include members' sessions. Detail: `docs/handoff/home-hub.md`.

## 2026-11-04 Community plugins and agent doors (CPA) and Community page revamp (zzTakeOff parity)

Built on main / cpa-continue:
1. **Community plugins and agent doors (CPA) MVP (steps 0-6)**:
   - Cores: `app/src/cpa/fragnet.js`, `progress.js`, `help.js`, `registry.js`.
   - Bridge doors: `server/bridge/cpa.mjs` (tools `solv.cpa.fragnet`, `progress`, `help`, `registry`), `server/bridge/SKILL.md`, `registry.json`, `solv repl`.
   - WebMCP: `app/src/plugins/webmcp.js` behind user switch in F173 (Settings > Agent access).
   - In-app pages: CP01 Add-ins tab is the Store page (`F171Window` with `props.page`), CP06 Community top tab (`F174Window` as page, group `community`, shortcut `K`), CP08 Settings > Agent access (`settings-agent-access` opens F173).
   - Add-in packs: `cpa-fragnet` and `cpa-progress` with `insert_activity` and `progress` proposal edits (`plugins/extEdits.js`).
   - Detail: `docs/handoff/cpa.md`.

2. **Community channel page interactivity & zzTakeOff parity (`F174Window.jsx`)**:
   - Owner design feedback addressed on `http://localhost:33033/` Community tab:
     - Real-time channel search/filter input (`.cm-side-filter`, `.cm-side-search`) filtering 20 channels dynamically.
     - Collapsible group headers (`.cm-grp-head`) with animated arrow indicators for `COMMUNITY`, `INTEGRATIONS`, `BLOG`, and `HELP`.
     - Live thread count badges (`.cm-count`) per channel.
     - 20 distinct channel brand colors and updated glyphs (`CHANNEL_COLORS`, `channelColor(id)` in `app/src/community/channels.js`).
     - Soft rounded active pill styling (`#E5E7EB` with dark crisp text `#0F172A` and accent left highlight `inset 3px 0 0 var(--accent)`), preserving channel icon colors.
     - Fixed empty dummy feeds: `client.list()` and `client.get()` in `app/src/community/client.js` now fallback to `seedPosts()` / `seedComments()` when backend returns 0 posts / 0 counts.
     - Local database seeding: `app/scripts/seed-local-community.mjs` seeds 16 posts and 19 comments into `app/api.local.db` (`community_posts`, `community_comments`, `community_apps`).
   - Detail: `docs/handoff/extensions-community.md`.

3. **Verification**:
   - `test:community-model` (174/174 pass).
   - `test:server-community` (178/178 pass).
   - `test:cpa` (all pass).
   - `test:plg-store` (83/83 pass).

## 2026-11-09 G2 risk: XER round trip on real schedules

Fixtures are on the VPS (`/home/user/dev/Solvarium/client-data/p6`, 61 top-level XERs, 1,635 with subfolders; key map in the main clone's gitignored `app/scripts/fixtures.local.json`), so the real-file gates run here: test:xer, test:xer-fidelity, test:xer-export, test:p6-golden, test:parity all green. A round-trip probe (import, export, import, compare activities, links, durations, lags, WBS and CPM finish) over every file: 1,634 of 1,635 exact; 42 of 43 with 200+ activities. The one failure (2,880 activities, 791 -> 792 d) was the writer keying the finish-inside-the-day rule on `a.dur > 0` while the import keys it on the task type: fixed in `io/xer.js` (8b9780d61, test:xer +4, fail first). Re-run after the fix stopped at 66 files when the VPS ran low on memory; the failing file and all 30 large files reached pass. Open: (1) WBS names round-trip as their codes (diffProjects does not compare names); (2) the probe is a scratch script, not a gate yet; (3) levelled P6 re-export for the P6 bar is the owner's.
