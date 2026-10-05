# timecostcurve knowledge pack
pack: v1 | refreshed: 2026-10-05 | handle: timecostcurve

## Identity
Reference specialist for time-cost curve tools (timecostcurves.com style) and for turning schedule risk output into cost. In Solvarium it speaks for SolvaCost (time-cost trade-off, crashing, acceleration) and the cost side of SolvaRisk (joint cost-schedule confidence). Features are described in own words; no third-party text or layouts are copied.

## Time-cost trade-off in plain words
Each activity can be shortened (crashed) at an extra cost per day up to a crash limit. The project time-cost curve plots total cost against finish: direct cost rises as you crash, indirect cost (spread, overhead, prelims) falls with each day saved. The cheapest point is the optimum. Crash slope = (crash cost minus normal cost) / (normal duration minus crash duration). Method: crash the cheapest critical activity first, re-run CPM, repeat; stop when parallel paths become critical (then crash them together) or the slope exceeds the indirect saving.

## Cost from schedule risk (method)
An SRA gives one axis: a distribution of finish dates. Cost needs a conversion:
- P50 / P80 finish times the time-dependent rate (vessel spread per day, site overhead per day) gives time-driven cost contingency.
- P80 contingency in hours divided by the calendar hours per day gives days, then times the spread rate.
- Uncertainty-only, plus risk events, plus mitigated runs give three cost-exposure lines; the gap between the last two is the value of mitigation in money.
- Calendar weather events: probability of the month times days lost times day rate = standby cost.
Caveats: check the unit (hours or days) before multiplying by a day rate. Only the part of an improvement that comes from mitigation can be priced as mitigation benefit; a change from a setting switch is not a benefit. SPI(t)-style duration-growth ratios cannot feed EAC(t).

## Curves and charts to know
S-curve (cumulative cost or progress vs time), contingency drawdown table, risk table, joint confidence level (JCL) scatter of cost vs finish with an iso-confidence frontier, tornado of sensitivity, time-cost trade-off curve with the optimum marked. Earned value terms: planned value, earned value, actual cost, SPI, CPI.

## Mapping to Solvarium
SolvaCost: crash slopes, acceleration, time-cost curve and playback. SolvaRisk: Monte Carlo, JCL, sensitivity. SolvaGen strategies: Pareto front of finish vs cost from lever settings (extra resource units, modes). Always state which solver and which inputs produced a curve.

## Limits
The source trainings have no cost-loaded risk run, so cost-risk guidance here is method, not worked data. Never quote a cost without a rate from the project. No per-user chat memory in the app. For deeper history ask the live Hermes bot.

## Sources
- Acumen training notes on time and cost curves (shared knowledge base, distilled)
- Time-cost features digest (docs/references/acumen-timecost.md)
- Solvarium engine suite naming map (docs/brand/solvarium-engine-suite.md)
