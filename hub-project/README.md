# SchedMate on the yraverage Hub board

`schedmate.json` is the SchedMate / AIRL Scheduling Engine roadmap in the yraverage PRD-generator file
format (6 features = milestones, 41 tasks), validated with the Hub's `validateBundle` (0 errors).

## Import once
Hub (http://localhost:3000) → **Projects** → **Import generator projects** → **A folder on this machine** →
path `E:\devSchedule\SchedMate_AIRLSchedulingEngine\hub-project`. A second import leaves the edited
project alone; the board becomes the record after import.

## Regenerate (only before the first import, or to seed a fresh board)
`build.ts` needs `@yraverage/prd-engine`, so run it from inside the Hub workspace:
```
cd E:\dev\yraveragehub\apps\hub
npx tsx ..\..\.artifacts\schedmate-build.ts     # copy of build.ts that also validates the bundle
```
(`.artifacts/` is git-ignored in the Hub repo.) Edit task statuses in `build.ts` (`D` done · `P` in progress · `T` todo).

## Milestones
1. Interchange: XER, Spider JSON, Excel Gantt
2. Vertical timeline and WBS Gantt
3. Progress, baselines and scenarios (+ DCMA 14/14)
4. Time impact assessment and EoT pack (AACE 29R-03 MIP 3.7)
5. Multi-mode, vessel calendars and weather
6. Agent parity with PlanLab coworkers
