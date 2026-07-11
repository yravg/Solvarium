# AIRL Scheduling Engine Design

_Started 2026-07-09 14:16 UTC_

---

## User

AIRL scheduling engine considering all information from planlab.ai founder (check the linkedin post , comments and everything) and it seems AIRL scheduling have drag cost optimization engine (https://www.linkedin.com/pulse/scheduling-resources-real-world-planlab-ai-rgune/) for doing the simulations

https://www.linkedin.com/posts/felix-hodson_ugcPost-7259558369403768832-I27z/?utm_source=social_share_send&utm_medium=ios_app&rcm=ACoAABAFzLgB0jQ3c9GNWjju6Cqt2DfIkJUJBqI

https://www.linkedin.com/feed/update/urn:li:ugcPost:7254912593742499847/?dashCommentUrn=urn%3Ali%3Afsd_comment%3A%287254988822281678849%2Curn%3Ali%3AugcPost%3A7254912593742499847%29&dashReplyUrn=urn%3Ali%3Afsd_comment%3A%287256734248634658816%2Curn%3Ali%3AugcPost%3A7254912593742499847%29

Please help to create AIRL scheduling engine that considering the animation of how base schedule , then how AIRL running through (visualize it) how planlab.ai does it , make the scheduling engine is truth (you can see here how planlab.ai benchmarknig with P6 and spider project result https://www.loom.com/share/0e1ad44c18424b828073ac8167b98ed9)

I need everything fully working schedule engine and simulation just like planlab.ai, but the core function should be the AIRL algorithm

## Assistant

_[tool: list_files]_

_[tool: web_fetch]_

_[tool: web_fetch]_

_[tool: web_search]_

_[tool: web_search]_

_[tool: web_fetch]_

_[tool: questions_v2]_

_[tool: web_fetch]_

_[tool: web_fetch]_

_[tool: web_fetch]_

## User

Questions answered:
- process: Go straight to one fully working engine + simulation
- dataset: Built-in realistic construction project (~30 activities, resources, costs), A PSPLIB-style benchmark instance (j30) to prove correctness, Editable table so I can enter/change my own activities
- optimizer_viz: Live Gantt re-flowing as orderings are tried, Resource histogram showing conflicts being resolved, Convergence chart (best makespan vs iteration), Priority-order list showing swap moves
- benchmark: No, just baseline CPM vs AIRL-optimized
- drag: Compute drag for critical activities (true removal-based calc), Drag cost in £ (drag × cost of time) + ranking table, Acceleration what-ifs (crash an activity, see payoff)
- controls: Simple: one Optimize button with animation
- story: Yes — guided step-through intro, then free exploration
- audience: Internal engineering validation (correctness matters)
- objective: Minimize makespan (duration), Minimize total cost (incl. delay penalties + resource idle time), Let me switch objective in the UI, Decide for me
- extras: https://www.planlab.ai/blog/resource-leveling-a-graph-theory-approach
https://www.planlab.ai/drag -> you really need to check and know and have clear understanding on this one, as I think this will be part of the simulation in case we would like to optimize the schedule but using AIRL engine (not CPM or other resource elveling algorithm). Have a dedicated critical path drag calculator and samples just like what planlab.ai have as the core fundamental model of the critical path drag. Which then we can further simulate for drag cost etc

## Assistant

_[tool: update_todos]_

All answers received and the screenshots give me exactly what I need — the drag page's removal-based calculator (set duration to 0 → re-solve CPM → drag = difference), the reverse-critical-path and multiple-calendar special cases, and the AIRL loop from the blog. Building now: a real engine (CPM with FS/SS/FF/SF + lags, true removal-based drag, AIRL serial placement, annealing search over orderings) with a guided tour, live-animated optimizer, dedicated Drag Lab with planlab-style samples, and an editable data tab.

## Assistant

_[tool: list_files]_

_[tool: view_image]_

_[tool: image_metadata]_

_[tool: view_image]_

_[tool: view_image]_

_[tool: view_image]_

_[tool: github_get_tree]_

_[tool: web_fetch]_

_[tool: web_fetch]_

_[tool: web_search]_

_[tool: github_get_tree]_

_[tool: github_get_tree]_

_[tool: github_get_tree]_

_[tool: read_file]_

_[tool: github_get_tree]_

_[tool: github_read_files]_

_[tool: web_fetch]_

_[tool: web_fetch]_

_[tool: write_file]_

Now a quick headless check of the engine before building the UI:

_[tool: run_script]_

_[tool: str_replace_edit]_

Engine verified. Now the full application DC:

_[tool: dc_write]_

## Assistant

_[tool: update_todos]_

_[tool: show_html]_

_[tool: ready_for_verification]_

The AIRL scheduling engine is live. What's in it:

**Engine (`engine.js`)** — real, tested math: CPM with FS/SS/FF/SF + lags + working calendars; the AIRL loop exactly as planlab describes it (priority order → earliest logic date → push right until crews fit); simulated annealing over *orderings* biased to critical/delayed activities; removal-based drag (set duration to 0, re-solve, diff) in both CPM and resource-constrained AIRL modes.

**Proof it's truthful** — 8 self-tests run in the Validation tab: planlab's own drag sample (A=3, B=3, C=2, D=0), negative drag on reverse critical paths, calendar drag exceeding duration (3d from a 2d activity), and the real PSPLIB j301_1 benchmark — CPM bound 38, first-fit 47, **optimized 43 = the proven optimum**, never below it. j1201_1 (122 jobs) included too.

**UI** — guided 5-step tour (CPM baseline → conflicts flashing → animated AIRL placement → live annealing with re-flowing Gantt, swapping priority list, convergence chart, move log → result), Drag Lab with per-activity "set to 0 & solve" buttons, drag-cost ranking in £ and crash what-if sliders, plus a fully editable data tab (Riverside Depot, 30 activities, 6 crews).

Caveat: the j120 dataset is view-only in the Data tab by design. Next steps if you want: XER/CSV import, or exporting the leveled schedule as a table.

