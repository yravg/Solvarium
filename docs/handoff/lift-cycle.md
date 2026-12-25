# Offshore loadout and lift review (T-25-02)

What-if lab > Excel Gantt > Checks. The trial is local to that panel. Leaving Checks discards its inputs. It never replaces CPM, changes the workbook, modifies a saved case, or publishes assumptions. Existing exports still describe the underlying schedule, not the trial.

One HLV lane and numbered Cargo Barge lanes are recognized by their source WBS names. Each Infield period must intersect one unique JKT followed immediately by the matching TS. Check that assignment before use. The model assumes one or two Loadout bars per trip, no change of barge, and full availability after topside plus the recorded return work. Inter-loadout and outbound offsets retain chart time. Additional return days apply to every reuse. Yard gaps on return are not guaranteed holds: enter completion dates, and check yard releases independently. Concurrent loadouts are flags, not proof that yards clash.

The trial starts loadout no earlier than the calendar day after MC. A blank input keeps the chart floor. Pulling forward moves initial barge mobilization too. A dated hydro handover replaces explicit hydro standby; the source day after standby is the default, not an acceptance certificate. A unique DSV hydro-test station match provides an advisory comparison only. Other interfaces, crew, weather, access, notices, surveys, costs and contract milestones are not re-solved. A source lift before infield is flagged, not copied into the simulated dates. Do not use the last vessel day as project completion.

Run `npm run test:whatif-review` from app for synthetic coverage. No client data is needed.
