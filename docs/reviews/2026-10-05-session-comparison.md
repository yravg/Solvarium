# 2026-10-05: review-merge branch vs the other session on main

Two sessions built overlapping work on the same day. `wt/rv-merge` (nine review-fix tracks on top of 5925a661) was merged with
origin/main acf0808d (about 30 commits: security ops, unlimited scenarios, off-page F80 plans, UI wave, benchmarks, imports).
The owner's rule: keep the best work, one implementation per concern, never two parallel mechanisms.

Backups of both sides before the merge:

- `backup/other-session-2026-10-05` = acf0808d (origin/main, the other session)
- `backup/review-merge-2026-10-05` = de1fcb41 (wt/rv-merge before this merge)

| # | Overlap | Decision | What was kept, and why |
|---|---------|----------|------------------------|
| 1 | Security: rate limits, headers, proxy trust | combined | Main's `server/hardening.mjs` is the one limiter and header path (`createLimiter` / `RULES` / `securityHeaders` / `posture`, `SCHEDMATE_TRUST_PROXY`): it covers more routes, plus triggers, reports and the posture report. Ours folded into it: the invite and SSO limits as two more `RULES`, the per-e-mail second key as `EMAIL_RULES` (link 5, login 10, sign-up 6 per window, always counted), `TRUST_PROXY=1` read as an alias (`trustProxyFrom`), the right-most `X-Forwarded-For` entry (the one the proxy saw; the left-most could be spoofed to dodge the limit). Our `rateLimiter` / `clientIp` / `AUTH_LIMITS` are deleted. Kept from ours: the SSRF guard (`publicUrlGuard` / `guardedFetch`), `csrfProblem`, the approver role, the session cleanup, the model-setup write auth, the CSP + script hash in `deploy/serve.mjs` (main has no CSP on the served app). Main's `020-trigger-events` keeps 020; ours is renumbered `021-approver-role(.pg).sql`. |
| 2 | Scenarios: count cap, storage quota | combined | Main's unlimited default and quota handling (`scenarioStore.keepList` / `persistList`, "Keep all scenarios", the dropped-count chip) is the base. Our FEAT-28 protection (`pruneScenarios`: pinned, active, parent / weather twin) now lives in `scenarioStore.js` and runs inside both `keepList` (when a cap is set) and `persistList` (when the quota forces drops). `restoreBase` and the Pin UI are kept; what the cap drops is still said on the Updates feed. |
| 3 | F80 scenario plans off the page | combined | Main's off-page path (from 2,000 activities: AIRL in an `offPage('levelPlan')` worker, Spider RSC in the `spiderDragPool` worker, `laterPlan` cache + wait note) moved INTO our `scenarioPlan.planFor`, so F80 and the chat what-if table share it. F80 passes its `laterPlan` cache; the chat uses `planForAsync` (same function, the worker plan awaited). `offPageJobs` keeps `review`, `levelPlan` (now `levelWithOptions`, the call of `app.levelPlan`) and `parityRsc`. |
| 4 | `optRun.promptScenarios` | combined | Main's WANTS_GENERATIVE-first ordering and skip reasons, plus our FEAT-02 `enforceSpace` on plain edits and `intentOpts.solve`. Imports point at `./generative.js` (our structure track moved it); no `agent/generative.js` import is left. |
| 5 | `agent.parseConstraintIntent` | combined | Main's `START_CSTR` (a delay on a start activity moves its start constraint) and our `ctx.startDate` calendar-date parameter (FEAT-13). |
| 6 | FEAT-22 (.mpp, PDF) and FEAT-16 (objective builder) | kept from main | Main's IMP-004 (.mpp refused with the Save-As-XML hint), GEN-001 PDF reader and the OPT-004 objective builder + strict mode. Nothing duplicated; ours only adds `.csv` on the Projects tab. |
| 7 | App.jsx, Header.jsx, i18n | combined | Ours: lazy tabs, translated labels (`tr(tabLabelKey(k))`, `ws.kpi.*`), finishDayOf, MobileDigest, runDidUpdate. Main: F89 workspace home, the per-tenant tab set, Optimize hidden per tenant, the right-pane views combined / map, `/drag`. Main's English `TAB_LABEL` table (`workspace/logic/tabLabels.js`) is removed: the header and F89 read the translated `ws.tab.*` strings; the Optimize label stays translated. |
| 8 | package.json, CI registry | combined | Union of the scripts. Main's new suites run in `.github/workflows/test.yml` (agent-crew, objective, scn-unlimited, ui-wave, pl7-pdf, pl7-import, engine-options-clash, airl-clash); the dataset benchmarks and the real-file gate are on `NOT_IN_CI` with the reason. `test-safe` MAX_BARE 182 -> 185 for main's three reasoned catches. |

Test expectations changed by the merge, with the side whose behaviour they follow:

- `test-roles`: four roles (ours, FEAT-20 approver).
- `test-ws-w3`: a delay on a start activity becomes an SNET (main, 7a63d431; main had left this test stale).
- `test-pl9-panes` / `-ui`: six views in the chooser, POAP hidden (main gave combined and map a window; ours hides unbuilt views).
- `test-security-ops`: the right-most `X-Forwarded-For` entry (ours, QA-04).
- `test-pl6-worker`: the F80 off-page check reads `scenarioPlan.js` and drives `planFor` / `planForAsync` directly.
