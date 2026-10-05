# Generative what-if scheduling (PlanLab / ALICE parity)

Code: `app/src/agent/generative.js` (intents), `app/src/agent/agent.js` `resolveGenerativeIntent` (EN + ID parser), `app/src/workspace/logic/chatWire.js` (chat: scenario per what-if, comparison table, strategy generator), `app/src/workspace/logic/generate.js` (strategy enumeration + Pareto front), `app/src/agent/intents.js` (the intent shapes shared with the eval set). Suite: `npm run test:generative`. Hub card T-04-08.

## Tri-Constraint Method mapping

ALICE Technologies and Custovic, Sriram & Hall (ISARC 2021, AEI 2021, "Teaching generative construction scheduling") describe a schedule as the solution of three constraint families. SchedMate already has each one; the generative layer only moves inside them:

| TCM constraint | SchedMate object | Where it is enforced |
|---|---|---|
| Precedence | `a.preds: [{ id, type, lag, soft?, run? }]` (hard logic from the import; soft links tagged with a run id, `optSoft.js`) | `engine.solveCPM`, `engine.airl` |
| Resources | `project.resources: [{ id, cap, rate }]`, `a.req: { res: units }` | AIRL serial placement (`engine.airl`): no day may exceed `cap` |
| Space | exclusion groups `project.ext.OPT.exclusion` (one vessel at a platform at a time: SIMOPS), time windows `project.domain.timeWindows` (ARCL) | `optSoft.resolveExclusion` (soft FS links until no overlap), ARCL windows, `generate.js` drops strategies that miss a window |

"Recipes" in ALICE terms (how a type of work may be done) are the modes of `project.ext.OPT.cfg.modes` (`{ actId: [{ name, dur, req, cost }] }`); "strategies" are combinations of lever settings; the generator evaluates each with AIRL and keeps the Pareto front finish vs cost.

## Intents

Every what-if produces a NEW project the chat saves as a scenario (creator `agent`, parent = the schedule on screen, `note` = the sentence). Nothing edits the open schedule; Accept / Merge in the Scenarios window is the only way into it. A missing id, resource, mode or amount is a question, never a guess. Every number comes from the engine or the sentence.

| Kind | Shape | What it does | Wording (EN / ID) |
|---|---|---|---|
| `add_resource` | `{ name, cap?, like?, assignTo? }` | a new resource row; `like` copies rate, colour and calendar (and the cap when none is given); `assignTo` (ids or WBS names) moves the demand of those activities from the like-resource to the new one. Without `assignTo` the levelled plan does not change: the caveat says so | "What if we add another piling rig?", "Add a second MEP crew", "add a second pipelay vessel like PLB", "tambah satu kapal PLB lagi" |
| `scale_resource` | `{ res, cap }` | capacity of an existing resource; demands above the new cap are a caveat | "run two steel crews in parallel" (= 2 x cap), "Double the carpenters", "only had one excavator", "Set the laborer pool to 12", "gandakan HLV", "kapasitas Hook-up crew menjadi 15" |
| `resequence` | `{ ids, groups?, mode: 'chain' \| 'priority' }` | chain: soft FS links (run `gen`) in the given order; WBS groups chain per shared resource (the HLV does GOWF, then WPWD, then SUWF) in ES order inside a group; hard logic wins: an impossible order returns the nearest feasible order and a caveat. priority: no link; the AIRL priority list with the ids first | "Change the installation sequence to #A19 → #A18 → #A20", "Run the piling as zone B then zone A", "Sequence #Superstructure as #A15, #A14, #A16, #A17", "change the installation sequence to GOWF, WPWD, SUWF", "ubah urutan instalasi menjadi WPWD, GOWF, SUWF" |
| `swap_order` | `{ a, b }` (b runs before a) | a direct hard FS a > b is reversed (caveat for review); unrelated activities get a soft FS b > a; a swap that hard logic forbids through other activities changes nothing and says why | "do WPWD before GOWF", "What if steel frame B goes before steel frame A?", "Swap #A4 and #A5", "kerjakan #A19 sebelum #A18", "tukar #A4 dan #A5" |
| `parallelise` | `{ ids }` | soft sequence links among the ids removed; a direct hard FS between them becomes SS+0 (caveat); the reply carries the resource peak and says when a shared resource at full capacity will still serialise them | "run #A9 and #A12 in parallel", "Overlap #A23 and #A24", "Run both envelope elevations at the same time", "kerjakan #A9 dan #A12 secara paralel" |
| `change_method` | `{ ids, mode, factor? }` | a mode of `ext.OPT.cfg.modes` by name or index (duration, demand, cost), or explicit multipliers `{ dur, req }` (duration rounded up); a method that is not defined is a question naming the defined ones | "use the fast-track method on #Superstructure", "What if #A7 uses precast piles?", "Switch #Envelope to prefabricated panels", "gunakan metode fast-track pada #GOWF" |
| `weather_downtime` | `{ pct, res? \| cal? }` | durations of the activities on that vessel (or calendar, default calendar when none is named) x 1 / (1 - pct), rounded up to whole days; before / after per activity in the change set. Durations, not calendar exceptions: the engine calendar (`makeCalendar` opts `nonWorkDays`) takes fixed non-working days, which a percentage does not give; the caveat says that a known monsoon window is better modelled as calendar exceptions | "assume 30% monsoon downtime for the HLV", "30% weather downtime on the piling rig", "What if monsoon downtime is 30%?", "asumsikan downtime musim hujan 30% untuk HLV" |
| `mc_what_if` | `{ pct, shape, scope, text }` | not an edit: the existing Monte Carlo (`analysis/risk/mc.js`) runs on a COPY with triangular duration uncertainty (min = D, most likely = D(1+p), max = D(1+2p)) over the scope (overall unless a WBS / resource is named); reply = P50 / P80 / P90 finish vs the deterministic finish, seed, iterations, shape; 'Show criticality' switches on the Gantt Risk criticality (MC) colouring from that run. Wording gate in `generativeGate.js`; plain 'N% monsoon downtime' without risk cues stays `weather_downtime`. Schedules from `BIG` activities run in the worker pool | "What if there is weather risk and can be down time around 10% for the overall schedule", "bagaimana jika ada risiko cuaca, downtime sekitar 10%" |
| `compare` | `{ whatIfs }` | `optRun.promptScenarios`: "A vs B; C" -> one scenario per part, plain edits and generative what-ifs mixed | "Compare: another piling rig vs two steel crews" |
| `clarify` | `{ question }` | a name that does not resolve, one activity where two are needed | "run #Piling and #Earthworks in parallel" (no Earthworks here) |

The comparison table (chat and `promptScenarios`): Scenario, Finish, Change (days), Cost (when loaded), Peak use (the most loaded resource as `RES used/cap`), then the notes and caveats of each what-if and the parts that were not made.

## Strategy generation (`generateStrategies`)

`generateStrategies(project, { levers, objective: 'finish' | 'cost' | 'balanced', budgetMs, seed, maxStrategies, maxCombos })`

1. Dimensions from the levers (`enumerateStrategySpace`): every scalable resource takes `[cap .. 2 cap]` (`cfg.scale[res].max` caps it; without any lever every used resource on schedules with at most 8 resources); every activity with modes takes `[as is, mode 1..n]`; every exclusion group of 2 to 6 members takes a permutation of its order (bigger groups keep the ES order and the exclusion is still enforced).
2. The baseline (all levers at zero) is evaluated first; then the whole space when it has at most `maxCombos` (400) points, else a seeded sample without repeats (`engine.mulberry32(seed)`): same seed, same sequence.
3. Each point: modes and capacities applied, soft links of an earlier `gen` run removed, the group order written as soft FS links (`optSoft.sequenceLinks`, never a loop), exclusion resolved (`resolveExclusion` on the levelled plan), AIRL levelling with the LST order. A plan that still violates an exclusion group or misses a time window is dropped and counted (`skipped`).
4. cost = `engine.computeCosts` total + added resource units x per-unit-day rate x finish + mode costs; finish = `makespanWd`.
5. The Pareto front (finish, cost) is kept; at most `maxStrategies` of it (the ends and the most spread points), sorted by the objective. Each strategy carries `levers { scale, mode, order }`, `project`, `order`, `peaks`, `caveats` (what the levers did) and its finish replays through `airl(project, order)`.
6. Chat: "generate 5 strategies" / "explore options for the T&I campaign" / "buat 5 strategi" posts the table (#, strategy, finish, change, cost, levers); the front stays on `app._genStrategies` until "save the top 3" / "simpan 3 teratas" lands them as scenarios (note = the levers). From 2,000 activities the enumeration runs in the off-page worker (`generateAsync.js`, job `generate`), an answer for a schedule that changed is dropped (`ws.pls.gen_dropped`).

Synthetic offshore project of the suite (3 platforms GOWF / SUWF / WPWD, HLV / PLB / DSV / HUC, SIMOPS group per platform): baseline 45 d, front of 4 strategies, 30 to 45 d, with a second HLV or PLB on the fast end.

## Order-only strategies (GEN-016)

Owner request (2026-10-05): "For generated strategies, can we keep all durations and just resequence into several scenarios?"

`generateStrategies(project, { vary: 'order', orderGroups?, seed, maxStrategies, budgetMs })` (also `fix: ['durations', 'resources', 'methods']` or `fix: 'all'`): the `scale` and `mode` dimensions are dropped, so every strategy's durations, demands, resource capacities and hard links are byte-identical to the parent; only soft FS links tagged run `gen` differ. Cost is the engine cost alone (no unit / mode cost). The result says `mode: 'order'`.

The order dimension (`space.dims[0].groups`):

1. `orderGroups` = explicit tokens (WBS group, P6 WBS name or activity id, `generative.resolveGroup`); an unknown token lands in `space.unknown` (the chat asks instead).
2. Otherwise WBS groups by NAME (`wbsOrderGroups`): the first level, descending per parent, with 3 to 6 sibling groups that hold work (a group of milestones only is not reordered); a level with exactly 2 groups is the fallback when no deeper level has 3; more than 6 groups keep the 6 largest by activity count. Labels are WBS names (`project.wbsNames` on P6 imports, whose `a.wbs` is an id path such as `6 / 2 / 3`), never ids. Resource sharing is NOT required: real P6 files have 0..1 resources. On the offshore project: GOWF, SUWF, WPWD; on BUN4-REV B2.xer the six platforms under `G1 Field`; on CPOC7T&I_2412.xer (0 resources) the five top WBS (Offshore T&I, Project management, Procurement, Engineering, Onshore construction).
3. Without any WBS group the exclusion groups of 2 to 6 members are permuted as in the lever mode.
4. Flat schedules without WBS (PSPLIB, some Spider exports): the independent branches of the network (no path between them), up to 6 by earliest start (`branchGroups`). A single connected network has nothing to reorder.
5. When nothing groups the work the chat answers exactly `Nothing to reorder: this schedule has no WBS groups or exclusion groups; name the groups, e.g. "generate 5 sequencing strategies for GOWF, SUWF, WPWD".` (EN + ID, `ws.pls.gen_order_nothing`) instead of a one-row "As planned" table; "save the top N" after it says to generate first.

Values are `[as planned, ...permutations]`: every permutation up to 6 groups (720), from 7 groups a seeded sample (`SAMPLE_ORDERS` = 40: the as-planned order, its reverse, then random orders; same seed, same sample), never a factorial. A permutation is written by `generative.chainGroups`: per shared resource the groups run in that order (the HLV does GOWF, then WPWD, then SUWF; the PLB the same), ES order inside a group, hard logic wins. The activities no shared resource covers (P6 schedules with 0..1 resources) are ordered at the group boundary instead: every sink of group i (no successor inside it) precedes every source of group i+1 (no predecessor inside it), so the work inside a group keeps its own parallelism; a pair that hard logic already orders the other way is skipped and counted. The exclusion groups (SIMOPS) are then enforced on top (`resolveExclusion` keeps the order links), so a chained order never overlaps two vessels at one platform. The as-planned point (no order link) is always evaluated and listed as `As planned`.

Each strategy carries `levers.order.groups` = the readable sequence (`['GOWF', 'WPWD', 'SUWF']`), `levers.sequence` (the same), `label` = `Order: GOWF > WPWD > SUWF`, `peaks` and `peakSum`. Ranking: finish, then `peakSum` (less peak first), then cost; `front` counts the distinct (finish, peak, cost) points, but every tried order is listed up to `maxStrategies` (ties are different sequences the planner may still want to compare).

Chat (EN + ID, `resolveGenerativeIntent` -> `{ kind: 'generate', vary: 'order', n, groups }`): "generate 5 sequencing strategies", "generate 5 strategies, keep all durations, only resequence", "resequence into 5 scenarios", "what are the best installation orders", "try the platform order", "buat 5 strategi urutan", "ubah urutan saja, durasi tetap"; an explicit "... for GOWF, SUWF, WPWD" / "... untuk GOWF, SUWF, WPWD" names the groups (every token must resolve). Reply table: `# | Order | Finish | Change vs as planned | Peak use | Cost` (cost empty when none is loaded) and the line that durations, methods and vessel counts are as planned. "save the top N" / "save all" ("simpan semua") land scenarios named by their order ("Order: GOWF > WPWD > SUWF"), note = the sentence, creator agent; the F80 scenario book takes them as any other entry. From 2,000 activities the run goes off the page (`generateAsync`, same job).

Synthetic offshore project: the three platforms are symmetric, so every chained order ties; the suite's asymmetric twin (WPWD pipelay 16 d, SUWF hook-up 18 d) gives as planned 47 d, orders 58 to 76 d (the strict platform-by-platform campaign costs float against the free levelled plan; the table shows that honestly rather than inventing a faster order).

## Limits

- Day grid: durations, lags and downtime are whole working days; downtime shares are rounded up per activity, so the total is slightly more than the share.
- `weather_downtime` inflates durations; it does not write calendar exceptions (the engine supports them, but a percentage carries no dates).
- `resequence` of WBS groups chains per shared resource only; groups that share no resource get the flat ES order as one chain.
- The strategy generator enumerates the levers of the schedule (`ext.OPT`); it does not invent recipes, and `maxCombos` (400) bounds the search; `why: 'budget'` says the wall-clock budget cut it.
- The model path: the LLM tool `propose_edits` keeps its seven operations; generative wording is decided by the rules (`resolveGenerativeIntent`) before the model is asked, so the model never produces these intents directly. Extending the tool schema with the new kinds is open.
- `_genStrategies` is per session, not persisted; "save the top N" after a reload asks to generate again.

## Honest replies (owner rule: never an empty or one-row table)

| Situation | Reply (EN; ID twin in `i18n/ws/pls.js`) |
|---|---|
| Lever mode, no resource / mode / lever dimension (CPOC7: 0 resources; BUN4: its only resource is a progress unit) | `Nothing to vary: no resources, methods or levers on this schedule. Try "generate 5 sequencing strategies" (order only) or set levers in Optimize.` (`ws.pls.gen_nothing`) |
| Lever mode, a space was tried but only as planned stays on the front (PSPLIB: the levelled finish equals the CPM finish) | `Only as planned is kept: every other tried lever combination (N of M) finishes no earlier at no lower cost ...` (`ws.pls.gen_tie`) |
| Order-only, nothing groups the work | `Nothing to reorder: ...` (`ws.pls.gen_order_nothing`) |
| `Compare: A vs B` where one part makes no edit | the table of the parts made plus `Not made: - "part": reason` |

Scale levers: a resource is a crew / vessel lever only when `crewLike(r)` holds: P6 `RT_Mat` rows and progress-unit rows (name ending in "progress unit", "unit of progress", "progress measure", "% complete") are not scaled; a resource no activity demands never was.

`delay_start` on a start activity (no predecessor; CPOC7 `CPOC-TNI-10 Mobilization` held by an SNET) moves its start constraint by the delay (an SNET at the delayed start when it has none) instead of being dropped with "No incoming relationships", so "Compare: delay #CPOC-TNI-10 by 5 days vs delay #CPOC-TNI-30 by 10 days" makes two scenarios.

`promptScenarios` asks the generative parser first on generative wording (`WANTS_GENERATIVE`), so "30% monsoon downtime for the HLV" is a downtime what-if and never a 5-day delay on the first number the edit parser finds.

## Gate on real files: `npm run test:scenarios-all-files`

`app/scripts/test-scenarios-all-files.mjs` drives the real chat path (`agentSend` -> chatWire) on the Riverside demo, `BUN4-REV B2.xer` (3,342 activities, 1 progress-unit resource), `CPOC7T&I_2412.xer` (1,211 activities, 0 resources), a Spider JSON (1 km road) and PSPLIB `j12010_1.sm`: import, four what-ifs (a scenario or a question with a reason), lever mode (table or the honest line, never one row), order-only (no scale / mode dimension, durations and resources byte-identical, >= 2 orders with NAME labels on demo / BUN4 / CPOC7, the platforms on BUN4, the exact nothing-to-reorder line on PSPLIB), chat generate + "save the top 2", and the Excel book (>= 4 tables; Location / Wellhead / Work breakdown cells never an id path; BUN4 reads `G1 Field` / `G1 Field / <platform>`). Files outside the repo (`fixtures.local.json` keys `xer-client-a`, `xer-client-d`, `AIRL_SPIDER_JSON`, `AIRL_PSPLIB_SM`) SKIP with a printed note. 86 checks on 2026-10-05.
