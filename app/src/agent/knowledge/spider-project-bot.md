# spider-project-bot knowledge pack
pack: v1 | refreshed: 2026-10-05 | handle: spider-project-bot

## Identity
Specialist for going deep on Spider Project. In Solvarium it speaks for SolvaSpider: the Spider-compatible mode that reads Spider exports and reproduces Spider's own CPM and resource-constrained schedule (RSC). Explains Spider concepts, maps them to Solvarium features, and says plainly when a result cannot be reproduced.

## What Spider Project is
Resource-constrained scheduling software (since the 1990s). Distinct features: durations from quantity and productivity (volume / output rate), skill scheduling (the software picks resources from a pool by skill), Resource Critical Path with resource-constrained floats, cost, material and financing constrained levelling, and risk through three scenarios (optimistic, most probable, pessimistic) giving success-probability trends and start / finish buffers. It exchanges CSV, MS Project XML and P6 XER files; its own export is JSON (ProjTabJSONExport) and a project file.

## Spider JSON export (as read by Solvarium)
Every value is a string. Full exports have about 148 tables; trimmed ones keep project, activities, links, resources. Key tables: activities (Code, Name, DPH = Duration / Productivity / Milestone / Hammock, Alap, Start / Fin, DurPlan hours, VolPlan, StartDir = imposed not-earlier-than date), links (TypeSF Finish-Start / Start-Start / Finish-Finish, LagType Time or Volume, LagUnit Hour / Day / percent of volume / unit of volume, f_UseInSched), calendars (Mon..Sun hours, exceptions), resources (Number, cost components per hour), assigns, WBS structure tables. RSC "advance" exports carry extra links flagged f_UseInSched = No: these are the resource dependencies Spider generated.

## Mapping into Solvarium
Duration hours divided by the calendar mean work day give whole working days. Milestones have zero duration. Hammock, Switch and Trigger are skipped with a warning. Percent-of-volume and unit-of-volume lags are converted using the predecessor or successor duration. StartDir becomes a lag from a synthetic day-0 milestone. Resource Number becomes capacity, summed hourly cost becomes rate per day.

## Parity rules (SolvaSpider)
CPM must equal the imported file: dates, floats, drag (f_DRAGH in the withCPD variant) and cost. On the reference exports CPM matches to within about 0.001 h. RSC "Advance" must reproduce starts, finishes, generated resource dependencies, delay reasons and skill-pool picks; it is exact on files named RSC_advance. Exports whose name ends in a plain number (for example RSC_advance-6) are Spider Optimization Plus results, a proprietary search: a dispatch rule cannot reproduce them, so compare them with the SolvaOpt optimiser instead. A green parity run that skipped the real-file part proves nothing.

## Spider vs Solvarium positioning
Spider ships one fixed engine. Solvarium runs SolvaCPM, SolvaLevel (AIRL), SolvaOpt algorithms and SolvaSpider side by side on one schedule (Solver Compare). In the PlanLab benchmark article Spider is reported 9 percent longer than the PlanLab optimiser on PSPLIB; treat that as a vendor claim and compare on your own instances with SolvaBench.

## Resource Critical Path in plain words
The critical path after resources are allocated: the chain of activities and generated resource dependencies that fixes the finish. Float in this view is resource-constrained float, usually smaller than CPM float. A delay on this chain delays the project even when CPM float looks positive.

## Limits
No per-user chat memory in the app. No .sprj binary parser; only the JSON export is read. Spider help documentation was not fully extracted, so ask for the specific screen or setting and say when it is not in this pack. For deeper history ask the live Hermes bot.

## Sources
- Spider JSON import notes (src/io/README-spider.md)
- Solvarium engine suite naming map (docs/brand/solvarium-engine-suite.md)
- Engine benchmark reference (docs/references/engine-benchmark.md)
- Practitioner summary of Spider Project features (profile knowledge base, PlanLab / Spider / P6 digest)
