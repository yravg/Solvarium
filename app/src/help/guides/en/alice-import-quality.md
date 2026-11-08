# Import a file and read the quality card
keywords: wizard, sample, quality, new schedule, drop

## Goal {#goal}
Build a schedule from a dropped file and read the quality card before you accept it.

## Open the sample {#sample}
The sample file is `/uploads/new-schedule-sample.csv` (activities S100 to S190, labelled sample). An XER file uses the same drop step.

## Build and read the card {#steps}
1. On **Projects**, press **New schedule**.
2. Press **Drop a file**, then **Choose a file**, and pick `new-schedule-sample.csv`.
3. Press **Build schedule**.
4. Read the card titled **DCMA 14 strict**. It shows how many checks pass.
5. Press **Accept: open as new project (version 1)**.
6. Open **Lab**, then **Validation**, to read the health of the project you just opened.

## What you should see {#result}
The card stays on the result step until you accept. Accept opens the built schedule as version 1, with one undo step. A plain drop on the home window does not show this card; the **New schedule** window does.
