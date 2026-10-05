# Review features track (T-06-06): what shipped and what is left

Source: `docs/reviews/2026-10-05-strict-review.json`, findings FEAT-08, 09, 10, 11, 12, 21, 24, 25. Branch `wt/rv-features`.
Each finding shipped its smallest safe slice with a suite. This file lists the rest and the hook points left to the coordinator,
because `state/agentChat.js` (agent hot file), `engine.js`, `xer.js` and the agent generative files are not edited on this track.

## Hook points for the coordinator (agentChat.js)

| Finding | File | Where | Line to add |
|---|---|---|---|
| FEAT-25 look-ahead in chat | `agent/lookaheadChat.js` | `agentSend`, before `Agent.matchQuery` | `const la = lookaheadReply(this, msg); if (la) { await this.agentReply(la); return; }` |
| FEAT-12 .xlsx progress return | `agent/progressAttach.js` | `agentVals` -> `out.onAgAttach`, before `importFile` | `const r = progressFromAttachment(new Uint8Array(await f.arrayBuffer()), f.name); if (r.ok) return this.agentSend(r.request);` else keep `importFile(f, { preview: true })` |

Both handlers are read-only: the look-ahead answers with a table; the progress return becomes the chat request
"Record progress as of dd/mm/yyyy ..." whose answer is the existing PRG-006 preview (`analysisLive.progressAnswer`).
Nothing is committed until the planner says "commit progress", which goes through `progressLive` as one named undo step.

## FEAT-08 named baselines: done
Left: none required. Optional: a baseline slot column in the version list.

## FEAT-09 distribution curves: partial
Shipped: front / back / bell / uniform curves on the activity (`a.curve`), cost spread follows them, inspector select. Engine levelling ignores them.
Left:
1. XER `RSRCCURVDATA` import and write-back (21-point curves per assignment). Owner of `io/xer.js` adds: read the table into
   21-point arrays and set `a.curve` (or the assignment curve) to the array; `workspace/logic/curves.js curveWeights` already accepts one.
2. Resource histogram (F-resource) to read `curveWeights` for the units per day (today it spreads units flat).

## FEAT-10 phone view: done
`/#tab=mobile` read-only digest and the published page media query at 640 px.

## FEAT-11 Discord + retry: done
Webhook URLs live only in the user's browser storage (`airl.alerts.webhooks.v1`) or the org server config; never in the repo.

## FEAT-12 .xlsx progress return: partial
Shipped: `agent/progressAttach.js` reads .xlsx/.xlsm/.csv returns (the F58 template's Proposed % or a contractor's own sheet:
id + % / actual start / actual finish / remaining, Excel serial or text dates, status date cell or `# round:` tag) into the chat
progress request. A schedule sheet (duration / predecessor column) keeps the import path. Suite `test:progress-attach`.
Left:
1. Wire the hook above (agentChat.js).
2. "Import as progress update" for an XER of the same project: read it with `readSchedule`, match by activity id, build rows
   `{ id, pct: p6.phys, actStart, actFinish, remain }` and call `statusUpdate(project, rows, { mode: 'full', statusDay: xer.dataDate })`
   in preview, then commit through `wsCommit` with the label "Progress from <file>". Needs `xer.js` to expose the data date and the
   actuals per task (it already keeps `a.p6`); owner of `xer.js`.
3. Scheduled pulls from P6 / OPC / SharePoint (ADM-001): needs a connector host (server side); `analysis/progress/pulls.js` already
   takes an adapter per kind.

## FEAT-21 activity comments: partial
Shipped: inspector Notebooks tab comments on `activity:<id>` via the F74 collab store, replies, delete, viewer read-only, live channel.
Left:
1. Gantt row badge: a count per activity from the collab client (`client.comments(schedule, target)`, or a new count-by-target endpoint), cached per schedule key and drawn
   in `views/GanttTab.jsx` next to the name (one fetch per open, refreshed by the live channel).
2. U11 mention notice: parse `@name` in the comment body, look up org members, send through `alerts/notify.js deliver` (in-app + e-mail).

## FEAT-24 tenant template for the assurance report: done (slice)
Shipped: `health` section in the F47 audience template (`audience.js healthLines`, failing then warning checks, each with its
activities); the PMO starter includes it; a tenant template (e.g. "OWNERCO assurance") picks it with its own order and rules.
"Send to channels" on the audience tab sends a "Report shared" notice through the FEAT-11 senders. Suite `test:report-health`.
Left: the F85 Word/PDF export still uses its generic layout; to print the tenant layout from F85, call
`audienceReport(resolveAudience(list, 'client'), x)` there and reuse `audienceHtml`. E-mail delivery needs the server mailer (no client mailer).

## FEAT-25 look-ahead: partial
Shipped: 2/3/4-week window, F24 saved filter, Excel sheet, chat handler EN+ID. Left: the hook above.
