# CPM correctness matrix, 29 December 2026

45/45 networks passed in native Rust, rebuilt WASM and the independent JS fallback. Five rows exposed defects before correction. The fixture is [matrix.json](../../engine-rs/crates/solvarium-p6-cpm/tests/matrix.json). Inputs use millisecond timestamps and working-minute durations. Expected dates below are offsets in minutes from midnight on day zero. Actual values were read from the rebuilt WASM export. Native Rust and JS assert the same expected values. The parity gate additionally compares all early, late, remaining-start, TF, FF, critical, longest-path and path-membership arrays between WASM and JS.

## Hand calculations

- Link tests use continuous time. A runs from 2880 to 4800, B lasts 720. Before lag, B starts at 4800 for FS, 2880 for SS, 4800 − 720 for FF and 2880 − 720 for SF. Add or subtract one 24-hour day or two hours. All results remain after the data date.
- A 120-minute task constrained by an external earliest start of 120 can miss a soft latest start of 60 or latest finish of 180 by 60. Mandatory start or finish fixes the corresponding endpoint even in conflict. MSO and MFO here denote mandatory constraints. ALAP consumes 240 free minutes before the join at 360. The 420 deadline is 60 short of the 480 chain.
- Calendar 1 works 08–16 weekdays with day 1 off. Calendar 2 works 09–12 and 13–16 every day. From 16:00 on day zero, 120 lag minutes expire at day 2 10:00 on calendar 1, day 1 11:00 on calendar 2 or day zero 18:00 on a continuous successor. A resource-dependent five hours ends at 15:00 after lunch, a task-dependent five hours at 13:00. The continuous case crosses a full week.
- The two milestone points bracket 480 minutes. Two serial tasks of 180 and 120 give the WBS and SS-to-FF hammock their 300-minute span. A matching LOE finish participates in the driving trace without delaying its successor. The active task started at 60, has 60 left and resumes at the data date 120 under override or at predecessor finish 360 under retained logic. Only active work has a remaining start (RS).
- The three branches last 480, 420 and 300 before a common 60-minute task. Subtract each from 480 for TF and FF. The 60-minute threshold includes the first two. Only the first drives the join. Paths use zero-based task indices, ordered by rank, with the shared join assigned once.
- UI rows and weekend cases start Monday 15 July 2024 at 08:00 on calendar 3, weekdays 08–16. One eight-hour elapsed lag from Friday 16:00 ends at midnight and work resumes Monday. Predecessor working lag consumes Monday and starts the successor Tuesday.

| Case | Expected | Actual | Result |
|---|---|---|---|
| FS+1440 | ES [2880,6240] · EF [4800,6960] | ES [2880,6240] · EF [4800,6960] | PASS |
| FS-1440 | ES [2880,3360] · EF [4800,4080] | ES [2880,3360] · EF [4800,4080] | PASS |
| FS+120 | ES [2880,4920] · EF [4800,5640] | ES [2880,4920] · EF [4800,5640] | PASS |
| FS-120 | ES [2880,4680] · EF [4800,5400] | ES [2880,4680] · EF [4800,5400] | PASS |
| SS+1440 | ES [2880,4320] · EF [4800,5040] | ES [2880,4320] · EF [4800,5040] | PASS |
| SS-1440 | ES [2880,1440] · EF [4800,2160] | ES [2880,1440] · EF [4800,2160] | PASS |
| SS+120 | ES [2880,3000] · EF [4800,3720] | ES [2880,3000] · EF [4800,3720] | PASS |
| SS-120 | ES [2880,2760] · EF [4800,3480] | ES [2880,2760] · EF [4800,3480] | PASS |
| FF+1440 | ES [2880,5520] · EF [4800,6240] | ES [2880,5520] · EF [4800,6240] | PASS |
| FF-1440 | ES [2880,2640] · EF [4800,3360] | ES [2880,2640] · EF [4800,3360] | PASS |
| FF+120 | ES [2880,4200] · EF [4800,4920] | ES [2880,4200] · EF [4800,4920] | PASS |
| FF-120 | ES [2880,3960] · EF [4800,4680] | ES [2880,3960] · EF [4800,4680] | PASS |
| SF+1440 | ES [2880,3600] · EF [4800,4320] | ES [2880,3600] · EF [4800,4320] | PASS |
| SF-1440 | ES [2880,720] · EF [4800,1440] | ES [2880,720] · EF [4800,1440] | PASS |
| SF+120 | ES [2880,2280] · EF [4800,3000] | ES [2880,2280] · EF [4800,3000] | PASS |
| SF-120 | ES [2880,2040] · EF [4800,2760] | ES [2880,2040] · EF [4800,2760] | PASS |
| ASAP | ES [0] · EF [120] · LS [0] · LF [120] · TF [0] | ES [0] · EF [120] · LS [0] · LF [120] · TF [0] | PASS |
| SNET | ES [180] · EF [300] · LS [180] · LF [300] · TF [0] | ES [180] · EF [300] · LS [180] · LF [300] · TF [0] | PASS |
| SNLT | ES [120] · EF [240] · LS [60] · LF [180] · TF [-60] | ES [120] · EF [240] · LS [60] · LF [180] · TF [-60] | PASS |
| FNET | ES [180] · EF [300] · LS [180] · LF [300] · TF [0] | ES [180] · EF [300] · LS [180] · LF [300] · TF [0] | PASS |
| FNLT | ES [120] · EF [240] · LS [60] · LF [180] · TF [-60] | ES [120] · EF [240] · LS [60] · LF [180] · TF [-60] | PASS |
| MSO | ES [60] · EF [180] · LS [60] · LF [180] · TF [0] | ES [60] · EF [180] · LS [60] · LF [180] · TF [0] | PASS |
| MFO | ES [60] · EF [180] · LS [60] · LF [180] · TF [0] | ES [60] · EF [180] · LS [60] · LF [180] · TF [0] | PASS |
| ALAP | ES [240,0,360] · EF [360,360,420] · TF [0,0,0] | ES [240,0,360] · EF [360,360,420] · TF [0,0,0] | PASS |
| Deadline | ES [0,360] · EF [360,480] · TF [-60,-60] | ES [0,360] · EF [360,480] · TF [-60,-60] | PASS |
| Lag Predecessor | ES [480,3480] · EF [960,3540] | ES [480,3480] · EF [960,3540] | PASS |
| Lag Successor | ES [480,1080] · EF [960,1140] | ES [480,1080] · EF [960,1140] | PASS |
| Lag Project | ES [480,2100] · EF [960,2160] | ES [480,2100] · EF [960,2160] | PASS |
| Lag 24hr | ES [480,1080] · EF [960,1140] | ES [480,1080] · EF [960,1140] | PASS |
| Holiday | ES [480] · EF [3480] | ES [480] · EF [3480] | PASS |
| Resource | ES [540,480] · EF [900,780] | ES [540,480] · EF [900,780] | PASS |
| Continuous | ES [0] · EF [11520] | ES [0] · EF [11520] | PASS |
| Milestones | ES [0,0,480] · EF [0,480,480] | ES [0,0,480] · EF [0,480,480] | PASS |
| WBS | ES [0,180,0] · EF [180,300,300] | ES [0,180,0] · EF [180,300,300] | PASS |
| Hammock | ES [0,180,0] · EF [180,300,300] · longestPath [true,true,true] | ES [0,180,0] · EF [180,300,300] · longestPath [true,true,true] | FIXED |
| Retained logic | ES [120,60] · RS [null,360] · EF [360,420] | ES [120,60] · RS [null,360] · EF [360,420] | PASS |
| Progress override | ES [120,60] · RS [null,120] · EF [360,180] | ES [120,60] · RS [null,120] · EF [360,180] | PASS |
| Open ends | TF [0,60] · FF [0,60] · critical [true,false] | TF [0,60] · FF [0,60] · critical [true,false] | PASS |
| Tied paths | critical [true,true] · longestPath [true,true] | critical [true,true] · longestPath [true,true] | FIXED |
| Paths | TF [0,60,180,0] · FF [0,60,180,0] · critical [true,true,false,true] · longestPath [true,false,false,true] · paths [[0,3],[1],[2]] | TF [0,60,180,0] · FF [0,60,180,0] · critical [true,true,false,true] · longestPath [true,false,false,true] · paths [[0,3],[1],[2]] | PASS |
| Weekend 24hr | ES [480,10560] · EF [6720,11040] · TF [0,0] | ES [480,10560] · EF [6720,11040] · TF [0,0] | FIXED |
| Weekend Predecessor | ES [480,12000] · EF [6720,12480] · TF [0,0] | ES [480,12000] · EF [6720,12480] · TF [0,0] | PASS |
| UI tied | ES [480,480] · EF [3840,3840] · critical [true,true] · TF [0,0] | ES [480,480] · EF [3840,3840] · critical [true,true] · TF [0,0] | FIXED |
| UI float | ES [480,480] · EF [3840,960] · critical [true,false] · TF [0,960] · FF [0,960] | ES [480,480] · EF [3840,960] · critical [true,false] · TF [0,960] · FF [0,960] | PASS |
| UI hammock | ES [480,3360,480] · EF [2400,3840,3840] · TF [0,0,0] · critical [true,true,true] · longestPath [true,true,true] | ES [480,3360,480] · EF [2400,3840,3840] · TF [0,0,0] · critical [true,true,true] · longestPath [true,true,true] | FIXED |

## Built application and fixes

The Aside-only Playwright test seeds isolated local projects, opens the production bundle, presses F9 and checks F10 and the rendered Gantt date, float and critical indicators. Five networks × two widths (1440×900 and 390×844) × two engine selections passed, with zero page or console errors, document overflow, or measured F10 cell and row overlaps. The narrow report uses internal scrolling. The WASM selection checks resource loading. The headless parity gate separately asserts the actual backend for every solve.

| Observation before repair | Cause and recovery |
|---|---|
| F9 showed 23 July for elapsed lag | Both solvers borrowed the successor calendar when no explicit continuous calendar existed. Rust now uses its 24-hour calendar and the fallback uses elapsed units. Selecting a non-default lag calendar also needs minute CPM when multiple paths are disabled. F9 shows 22 July and the working-lag control stays 23 July. |
| Only one tied finish critical in JS | A single seed discarded ties. Reusing the longest-path trace marks both. |
| Rust omitted the LOE from a matching finish trace | Only incoming LOE drivers were recorded. Outgoing links now qualify when required and target instants coincide on the successor working calendar. |
| F10 showed 18 July for support ending 17 July | A zero nominal duration treated a spanning LOE like a point. F10 now converts its exclusive end to the last worked date. |

## Public comparisons

| Source | Recorded vs calculated | Result |
|---|---|---|
| Six clean-room XERs in app/public/uploads/demo-files/solvarium-p6 | 565/565 each for ES, EF, LS, LF, TF and driving flag per backend. 2,260 dates per backend, no mismatches. FF absent. | PASS |
| Cleanroom Warehouse Fitout in app/scripts/test-msp-spider-friction-ui.mjs | 2–6 and 9–18 February 2026, 08:00 starts and 17:00 finishes. Replay with both tasks unstarted matches 4/4 endpoints in each engine. | PASS for planned logic |
| Same MSP XML with progress intact | 1/4 matches in each engine. Complete task starts and ends 2 February 08:00. Active task runs 2 February 08:00 to 11 February 17:00. The XML has 100% and 50% progress but no actual dates or status date. Both engines fall back to the 2 February project start. | OPEN for progressed comparison |
| Tutorial plan-04-subcontractor.mpp | 73-byte synthetic stand-in without activities. No independent MSP binary date baseline. | OPEN |

To replay MSP, use the wd and MSP_XML declarations from the clean-room script with mspxmlToTables, then networkFromXer(px, {unit:60000}). Compare each task.p6.ES and EF with the solve. For the separate planned control set only the two task statuses to NotStart on a fresh network. Do not infer actual dates from planned dates. No private files, native vendor installations or production deployments were used.
