# Pre-mortem, 30 Nov 2026: "It is May 2027 and Solvarium failed. Why?"

Owner question: imagine the project has completely failed six months from now. List every reason, then build safeguards into the plan before the problems happen.

Facts this is based on (checked on 2026-11-30, not guessed):

- About 1,000 commits in Oct-Nov 2026, peak 205 a day (4 Nov), mostly agent workers. Pace then dropped: 1 to 20 a day from 17 Nov, none on 18, 23, 25, 26, 27 Nov.
- Laptop `main` at `E:\devSchedule\Solvarium` is 425 commits behind `origin/main`, with 109 dirty or untracked files and a modified `CLAUDE.md` that blocks a fast-forward pull.
- 27 `wt-*` worktree folders under `E:\devSchedule`.
- `STATE.md` on origin last updated 15 Nov; it still lists owner-blocked items from 14 Oct.
- About 2,000 source files, 281k lines in `app/src`; 700 `test:*` scripts; 36 feature rows in the tracker.
- Entry chunk 4.5 MB, initial JS 1,484 KB gzip, over the 1,300 KB budget (CHANGELOG, Unreleased).
- 9 Nov: the app failed to load (unclosed calls in `state/team.js`, duplicate declarations in `ExploreScenarios.jsx`) while every gate stayed green.
- Payments: ADR 0006 chose Xendit and Paddle; on record only a sandbox provider exists.
- No paying customer, pilot or design partner is named anywhere in `docs/` (searched for customer, pilot, pricing, revenue, beta user).
- 30 pushed commit messages still carry client data (STATE.md, 18 Oct); the fix needs an owner force push.
- Open product streams at once: Spider parity, P6 parity, PlanLab (F90), ALICE (G32-G46), Acumen risk, Excel add-in, Community, CPA, Teams chat, BIM / IFC, Rust port, desktop app, agent (Jev, memory), dashboards, GridCraft link.

## Part 1. Every way it fails

Each reason has an ID used in Part 2. Likelihood and impact are the lead session's judgement, not measured.

### A. Product and market (the most likely killers)

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| A1 | Nobody paid. Six months of building, zero design partners, no one outside the owner used it on a live project. | High | Fatal |
| A2 | Clone of six products, master of none. Spider, P6, PlanLab, ALICE, Acumen and Excel parity each stayed at 80-95 %; a planner still needs the original for the last 5 %, so never switches. | High | Fatal |
| A3 | No wedge. The pitch is "everything a scheduler does"; buyers could not say which one job Solvarium does better than P6 + Excel. | High | High |
| A4 | Trust gap. A planner submits a P6 schedule to a client. One wrong date after an XER round trip (e.g. WBS names returned as codes) and the tool is out for good. | Medium | Fatal |
| A5 | Billing never went live (no verified Xendit account, no Paddle approval, no legal texts), so even an interested buyer could not pay. | High | High |
| A6 | Incumbent lock-in: client contracts specify P6 deliverables; Solvarium is only ever a side tool. | Medium | High |
| A7 | Demo looks like a cockpit: 10 header groups, hundreds of features, a new user is lost in the first 5 minutes. | High | High |

### B. Owner as the single bottleneck

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| B1 | The owner-only queue (secrets, certificates, real exports, locale review, screen-reader pass, FTP / mail servers, force push) stayed open for months; everything behind it stayed "built, not proven". | High | High |
| B2 | Owner time went into steering agents, rules and tooling (Orca, Hub, keepwarm, worker order) instead of selling and using the product. | High | High |
| B3 | Owner burnout or a day-job crunch: activity fell from 200 commits a day to near zero and never came back. The Nov slowdown is the early signal. | Medium | Fatal |
| B4 | Bus factor 1: no other human can build, deploy, restore or explain the system. | High | High |

### C. Engineering and quality

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| C1 | Green gates, broken app. 700 suites test pure cores; the real page fails to load or a screen crashes in a browser (happened 9 Nov). "Not checked in a browser" appears in many CHANGELOG lines. | High | High |
| C2 | Codebase too big to change safely: 281k lines written by many agents, duplicate helpers, many switches whose default keeps old output; each fix breaks something else. | High | High |
| C3 | Performance: 4.5 MB entry chunk; one projects list took 90 s over Tailscale. Real users on site Wi-Fi give up. | Medium | High |
| C4 | Three engines drift (JS day grid, Rust WASM, Spider minute CPM). A golden file goes stale and a release ships different dates in the browser and the desktop app. | Medium | High |
| C5 | "ASSUMED" rules (G34, G38, G39, G43, DirTime, PBS shape, labour unit) were never checked against real data and turned out wrong in front of a client. | Medium | High |
| C6 | Test gate too slow or flaky (parallel-load failures), so agents and the owner start skipping it. | Medium | Medium |
| C7 | Machine-drafted locales in 10 languages shipped with wrong wording; a11y never confirmed with a real screen reader. | Medium | Medium |

### D. Data, operations and security

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| D1 | Data loss: one VPS, low memory, no tested off-box backup; or `tools/sync-records.py` "newest wins" overwrote a user's real edits. | Medium | Fatal |
| D2 | Client data leak: a client name, code or schedule in a commit, fixture, screenshot (`app/shots/`) or public artifact. Contract and reputation damage for the owner's day job. | Medium | Fatal |
| D3 | Account or API breach: auth was "internal-only" and grew without a security review; one exposed endpoint leaks other users' projects. | Low-Medium | Fatal |
| D4 | Lost work across machines: laptop 425 commits behind, 109 dirty files, 27 worktrees; a session commits on stale `main` or deletes someone's WIP. | High | Medium |
| D5 | Tooling outage: Hub MCP down (ECONNREFUSED on 30 Nov), an Orca update disables orchestration, model or price changes stop the worker fleet; nobody can build without it. | Medium | Medium |

### E. Legal and IP

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| E1 | IP complaint: screens rebuilt from screenshots of Spider, P6, PlanLab, ALICE, Acumen windows; product names in UI, docs or marketing. A takedown or cease-and-desist forces a redesign. | Medium | High |
| E2 | Third-party licences: GridCraft, fonts, icon sets, tesseract.js, vendored code; one incompatible licence blocks the desktop release. | Low | Medium |
| E3 | Selling without terms, privacy policy or data processing terms; an enterprise buyer's procurement refuses. | High (once A1 is solved) | High |

### F. Money and focus

| ID | Failure story | Likelihood | Impact |
|----|---------------|-----------|--------|
| F1 | AI and hosting spend kept rising with no revenue; the owner cut it and the fleet-dependent workflow stopped. | Medium | High |
| F2 | Documentation bloat: 40+ handoff files, a long STATE.md, many rules; each session spends most of its budget re-reading, and agents follow stale rules. | High | Medium |

## Part 2. Safeguards built into the plan

Rule for this section: every safeguard is a date, a gate or a tripwire that someone can check, not an intention.

### Step 1. Freeze scope and pick one wedge (by 14 Dec 2026). Covers A2, A3, A7, C2.

1. Owner picks one wedge and writes it in one sentence in `STATE.md`. Candidate, for the owner to accept or replace: "Offshore / EPC planners: open a P6 XER, get a resource-feasible AIRL schedule shorter than P6 levelling, export it back to P6 with zero diffs."
2. Feature freeze: no new feature (F-number, G-number, header group) until Step 3 exit criteria pass. Bug fixes, proof and removal only.
3. Every stream not on the wedge path gets a state in the tracker: `wedge`, `keep-hidden`, or `park`. Parked features go behind one "Labs" switch, off by default for new users.
4. Default UI for a new user shows only the wedge path (open file, schedule, compare, export).

Acceptance: `STATE.md` wedge line committed; tracker shows a state for all 36 rows; a new account sees 5 or fewer header groups.

### Step 2. Get 3 design partners (by 31 Jan 2027). Covers A1, A4, A6, E3.

1. Owner names 5 candidate planners (former colleagues, contractors) and books a 30-minute screen share with each. Target 3 who will run a real (sanitised) schedule through the wedge.
2. One-page terms of use and privacy note before the first outside user (E3).
3. Log every partner session in `docs/handoff/design-partners.md` (no client names: use P1, P2, P3).

Tripwire: by 31 Jan fewer than 2 partners have used it on a real schedule = stop feature work, spend February on why (interviews, not code).

### Step 3. Make the wedge trustworthy (by 28 Feb 2027). Covers A4, C1, C4, C5.

1. XER round-trip gate on every real P6 file in `AIRL_P6_DIR`: zero diffs, including WBS names (the known open gap). Gate fails the release.
2. Browser smoke in CI on the built app (`vite build` then `vite preview`): app loads, opens the demo project, schedules, exports. Required, not on `NOT_IN_CI`. This closes the 9 Nov class of failure.
3. JS / Rust golden equality on the wedge functions runs on every push; a golden update needs a line in the commit body saying why.
4. Each `ASSUMED` rule on the wedge path gets either a real-data check or a visible "assumed" label in the UI.

Acceptance: the three gates show red-then-green in CI history; partner P1 confirms one exported schedule opened in P6 unchanged.

### Step 4. Billing and legal ready (by 31 Mar 2027). Covers A5, E1, E2, E3.

1. Paddle seller approval applied for in December (approval takes weeks); Xendit after.
2. IP sweep: no third-party product name in UI strings, What's new, Help or marketing; "parity" wording stays in internal docs only. One grep test in the fast gate for the product names.
3. Licence list (`NOTICE*`) generated for the desktop build; one check in CI.

### Standing safeguards (start now, keep running)

| Covers | Safeguard | Tripwire and action |
|--------|-----------|---------------------|
| B1 | Owner queue: one list `docs/handoff/owner-queue.md`, at most 10 items, each with the date added. Weekly 30-minute owner slot clears or kills items. | Item older than 30 days = owner decides "do this week" or "drop" (drop moves the feature to `park`). |
| B2, D5, F1 | Agent WIP limit: at most 3 workers at once, each on a wedge card. Monthly spend cap set by the owner. | Spend over cap or more than 3 workers = no new worker until the next month. |
| B3 | Pace check: one line a week in `STATE.md`, "this week: shipped / learned / blocked". | Two missed weeks = owner chooses pause (write a resume note) or reduce scope, not drift. |
| B4 | Runbook `docs/runbook.md`: build, deploy, restore backup, rotate keys, in plain steps a contractor can follow. | Tested once by a fresh session with no prior context before the first partner. |
| C1, C6 | Release gate: fast gate + parse gate + build + browser smoke green before any push to `main`. Gate time under 10 minutes; a suite flaky 3 times is fixed or deleted. | Red `main` for more than 24 h = all workers stop until green. |
| C2 | Code budget: `app/src` line count recorded weekly; `test:dead` in the fast gate. | Lines grow 4 weeks in a row during the freeze = removal sprint. |
| C3 | Bundle budget 1,300 KB gzip enforced in CI (today 1,484 KB, failing). | Over budget = no merge that adds bytes. |
| D1 | Nightly off-box backup of the VPS database and project records; monthly restore test into a scratch database. `sync-records.py` runs `status` first and keeps its backup folder. | Restore test missed = no new outside user that month. |
| D2 | Client-data hook installed in every clone and on the VPS; `app/shots/` and screenshots get the same check; owner rewrites history for the 30 commits before any outside user sees the repo. | Any hit = stop, rotate, report to the owner the same day. |
| D3 | Security review (`/cso` or `ecc:security-reviewer`) of `server/` before the first outside account; a cross-account access test in the server suites. | Any project readable across accounts = blocker. |
| D4 | Machine hygiene: laptop `main` synced weekly; worktrees pruned after their branch merges, 10 or fewer live. | Laptop more than 100 commits behind = sync before any new work there. |
| F2 | `STATE.md` stays under 40 lines and dated this week; handoff files of parked features move to `docs/handoff/archive/`. | `STATE.md` older than 14 days = first task of the next session is to rewrite it. |

### Checkpoints

| Date | Question | Fail action |
|------|----------|-------------|
| 14 Dec 2026 | Wedge written, scope frozen, tracker triaged? | Owner session on scope before any build work. |
| 31 Jan 2027 | 2+ design partners used it on a real schedule? | February = interviews, no features. |
| 28 Feb 2027 | Wedge gates green, one P6 export accepted by a partner? | Fix trust before selling. |
| 31 Mar 2027 | Billing live, terms published, IP sweep done? | No paid launch. |
| 31 May 2027 | At least 1 paying user, or a written decision to pivot or stop. | The pre-mortem came true: write why, decide. |

## Part 3. What this plan does not decide

- The wedge itself: the candidate above is a suggestion; the owner decides.
- Prices, a public launch date, and whether Solvarium is a product or an internal tool for the owner's day job. If it is an internal tool, A1, A5 and E3 drop out and B3 and D2 become the top risks.
