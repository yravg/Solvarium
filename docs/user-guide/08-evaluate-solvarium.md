# Can we still meet the handover date?

A crew reports that a critical activity needs two more working days. Before the progress meeting, the planner needs to show whether handover moves, which work is affected and what the team can do next. Try that decision in Solvarium before you bring in a client file.

## Run the meeting on a demo

1. [Open the browser demo](https://solvarium.yraveragehub.io/demo). Choose [Riverside Depot](11-open-demo-project.md) in Projects. Work on a copy. Use the same data date and calendars for both runs so you can isolate the effect of the change.
2. [Calculate the schedule](14-schedule-f9-critical-path.md) with F9. Note the finish date and the activity ID of an unfinished task on the critical path. [Save a baseline](15-baselines-and-compare.md) before you edit.
3. Increase that task’s remaining duration by two working days. Run F9 again. Compare the finish dates and trace the successors. A Friday finish moving to Tuesday might reflect a weekend, not four extra days of work. If the finish stays put, check float, constraints and which path drives handover.
4. [Try a recovery option](17-recovery-and-delay-tia.md) on a separate copy. Compare the proposed finish with the delayed case. Ask the site lead whether the crew or changed sequence is actually available.
5. [Prepare a three-week look-ahead](16-weekly-progress-lookahead.md) and [export the result](18-reports-and-export.md). Give the reviewer the original date, revised date, affected activities and one decision to make.

**Example meeting note:** “The pour now finishes Tuesday instead of Friday. The inspection crew is booked for Monday. Can we move the inspection to Wednesday, and what does that do to handover?” These are illustrative dates, not a prediction for the demo.

## Decide whether to run a pilot

- **Planning lead:** [Import an approved sample](12-import-schedules.md). Compare activity counts, calendars, links and key milestones with the source. [Check the exchange format](03-formats-slv-p6-spider-msp.md) and reopen the export in the receiving tool before you commit to a client deliverable.
- **Project controls:** Check whether a [schedule change](screens/f84-schedule-changes.md) affects [earned value](screens/f46-earned-value.md) or [cash flow](screens/f64-funding-cashflow.md). Record the cost assumptions separately from the date change.
- **Offshore operations:** Compare a proposed vessel move with [weather windows](screens/f155-weather-windows.md), [simultaneous operations](screens/f157-simops-board.md) and [contract dates](screens/f130-contract-dates.md). A workable date in the schedule still needs operational approval.
- **IT and security:** [Review storage and optional connections](06-faq.md). Identify who can access the project, where backups go and how to restore a copy. Test with non-sensitive data before approving a deployment.
- **Engineering:** [Measure performance](05-benchmarks-and-cli.md) on the intended hardware. If your team has its own solver, [compare it with the built-in solver](07-solver-plugins-python-benchmarks.md) on the same inputs.

Proceed when the planner can explain the date difference, the recipient can use the export and IT has approved the data path. If a milestone differs, keep the original file and document the activity ID, calendar and calculation settings before investigating.
