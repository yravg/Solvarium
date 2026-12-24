# Set and Compare Baselines

## Goal: Which date did we agree to meet?

In this example, the approved plan calls for pump handover on **26 June**. The crew must finish the foundation, install the pump and run a test before handover. At the 12 June review, the planner needs two comparisons: how far the forecast has moved since 5 June, and how far it now sits from the approved date.

<img src="images/guide-06-baselines-and-compare.webp" alt="Baselines Manager (F209) with Add Baseline, Convert Project, Assign, and Update Baseline Diff controls">

## Check the reference before entering progress

1. Open **Baselines Manager (F209)**. If the approved plan already exists, check its name and the **Project Baseline** assignment. Do not replace it with last week's forecast.
2. If you are setting up the reference for the first time, open the approved schedule and verify the handover date. Enter a name such as **BL-00 Pump installation** and choose **+ Add Baseline**. This copies the current schedule. If you only have the latest update, obtain the approved version first.
3. Check that **Project Baseline** points to BL-00. Keep a separate record of the 5 June forecast. For this example, it showed handover on 29 June.

## Compare after the weekly update

In **Comparison (F36)**, choose **Baseline** and select the project slot if several are available. Use **Changed** to review the foundation, installation and handover dates. If a row is missing, check **All** and the fields selected for comparison before concluding that nothing moved.

Suppose the new forecast is **30 June**. That is **four calendar days late** against 26 June, but only **one calendar day later this week** against 29 June. Report both figures. Updating BL-00 to match the forecast would hide the original commitment.

## Common problems

**The variance is zero after a delay.** Check whether the comparison uses the current forecast as its reference. Select the agreed BL-00 snapshot and verify its handover date is 26 June.
