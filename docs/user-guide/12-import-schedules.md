# Import and verify a schedule

## Goal

Use a separate project for the first import. Keep the approved schedule untouched until you can explain any differences in scope, progress and forecast dates. If the contract requires a return file, include the receiving planner in the test.

<img src="images/guide-03-import-schedules.webp" alt="SolvaImport Wizard (F16) with Detect, Map, and Check and import steps">

## Run a trial import

1. **Prepare the source.** Record the data date, activity and relationship counts, and one contractual milestone with its time of day. Request XER or P6 XML for Primavera, Project XML for Microsoft Project, or Spider JSON or a Spider table ZIP for the wizard. For a Solvarium snapshot use `.slv`. See [format limits](03-formats-slv-p6-spider-msp.md) for binary files.
2. **Detect.** Open **Import wizard (F16)** and select the file. Confirm the detected format. For a multi-project XER, check the selected project ID before comparing counts. For Excel, select the intended worksheet and resolve ambiguous dates against a known source row.
3. **Map.** For spreadsheets, match the activity ID, name, dates and duration to the source columns. Check that IDs with leading zeros still match. Other formats have different options. Leave synchronization with an existing project off for this trial.
4. **Check and import.** Read the findings and any lists of carried or lost data. Duplicate XER activity codes can acquire suffixes such as `~2`. Resolve those codes before matching an update. If a required relationship or calendar is missing, stop and request a corrected export. Import into the trial project only.
5. **Compare before and after calculation.** First check imported IDs, actuals, links and calendar assignments. Then match the scheduling options, press **F9** and compare the calculation report **(F10)** and finish dates with the source. **F45** shows format coverage and internal round trips, not a field-by-field comparison with the supplier's file.

## Acceptance test: does a shutdown still delay the handover?

In a P6 test project, use a Monday to Friday calendar with eight working hours per day. Mark Wednesday as a nonworking shutdown. Start on Monday morning with no actuals, constraints or resource levelling. Create three activities on that calendar:

- **A100 Install:** two working days.
- **A110 Inspect:** one working day, finish-to-start after A100 with zero lag.
- **M120 Handover:** a finish milestone, finish-to-start after A110 with zero lag.

Schedule in P6 and record the milestone timestamp. Import the XER and run F9. **Pass:** all three IDs and both links remain, installation finishes Tuesday, inspection takes place Thursday and the milestone matches the P6 timestamp. A Wednesday inspection fails even if all counts match. Check the shutdown exception and the assigned calendar before changing any dates.

For a return-file test, increase installation to three working days in the trial project. Inspection should move to Friday. Export XER from **F12**, reopen it in a separate P6 project and reschedule. Accept the edit only if P6 also shows Friday inspection and the same revised handover timestamp as Solvarium. Save both results. This tests one calendar and relationship pattern, not the full portfolio.

## P6 migration playbook

Use a pilot project before moving a portfolio. The planning lead approves the cutover. Keep the source scheduler available for rollback until the first reporting cycle reconciles.

1. **Freeze the source.** Save an untouched XER or P6 XML and the P6 schedule log. Record the project ID, export timestamp, P6 version, data date, time zone, hours per day, scheduling options, assigned baseline, contractual milestones, float definition and critical threshold. Record counts of activities, WBS nodes, links, calendars, resources and assignments. Keep a copy of each required baseline. Do not assume an export contains every baseline or enterprise dictionary.
2. **Pilot in a separate copy.** Use F16 as above, not a replacement import into the working schedule. Match by stable project and activity IDs, not names. Verify calendar exceptions, codes, UDFs, external ties, constraints, out-of-sequence work and actual dates. Stop on duplicate IDs, lost scope or missing calendars. Save the import warnings and F45 coverage results alongside your source comparison.
3. **Reconcile.** Match P6 scheduling settings in F110 before F9. Compare the F10 log, milestone dates, critical path, total float and remaining quantities with P6. Investigate each difference, including hours hidden by date-only displays. Require zero unexplained differences in scope, actuals and contractual dates. Agree any rounding tolerance with the planning lead in writing. Do not force a match with constraints.
4. **Round-trip a sandbox.** Export via F12, reopen in a separate test project in P6, schedule again and repeat the checks. Document each unsupported field and an owner for remediation. A file opening successfully is not a parity check.
5. **Parallel update.** Lock the accepted baseline in F209. Run one representative update in both systems at the same data date; check progress, forecast, costs, resources and look-ahead with the package owners. Record approvals, source version and signed-off exceptions. Retain the source, accepted export, native snapshot and reconciliation log together in approved storage.
6. **Cut over or roll back.** Choose one master and a cutover time. Freeze edits in the other system. If the checks fail, keep P6 authoritative, discard the pilot and return to the untouched export or approved backup. Reconcile any intervening edits before retrying. Do not rely on Undo across sessions.
7. **Support.** Use Help → How-to Center (F220) for the guide, or Feedback to report a discrepancy. Include build, format, reproducible steps, expected and observed dates, relevant settings and a minimal synthetic example. Never include confidential schedules or credentials. The project administrator can follow the report in the Feedback inbox (F204). Escalate a blocked cutover to the planning lead; do not continue production edits while the master is disputed.

## Reviewing contractor durations without replacing the master

In Simple mode choose **Coordinate → Add submissions**. Use `ID,Days,Contractor` as the CSV header. Enter whole working days (remaining days for activities already started). For example, in the Highway upgrade demo, use `M030,20,Utilities` and `S1E,11,Civil`. Select both files together. The schedule readers for XER, XML and SPRJ stage compatible duration changes only; this is not a full progress or logic merge. Resolve duplicate IDs and investigate exceptions before proceeding.

Choose **Review updates**, inspect **Changes**, then **Test new sequence**. Compare **Protect dates** with **Allow dates to move**. Protection is relative to the submitted forecast, not the old master. Check the changed milestones, overlapping activities and proposed finish-to-start links. Work in one location can sometimes proceed concurrently. Verify site access, calendars, costs and resource feasibility separately. Save the reviewed alternative as a separate scenario, then open F80 and select two scenarios for **Scenario overlay**. No step here replaces the approved master.

## Common problems

**The count matches but the finish differs.** Find the first activity whose date differs, not just the last milestone. Check its assigned calendar, exception dates and predecessor lag against the original before changing durations.
