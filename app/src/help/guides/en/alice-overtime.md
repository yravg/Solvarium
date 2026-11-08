# Overtime calendars
keywords: overtime, calendar, hours, recipe, sample

## Goal {#goal}
Turn a 9-hour operation into one working day by applying the 10-hour overtime calendar.

## Open the sample {#sample}
The sample file is `/uploads/alice-examples/sample-overtime-recipes.csv`. It holds one operation, **Sample excavate**, at 9 hours, on the recipe **Sample footing**.

## Apply the overtime calendar {#steps}
1. Open **Model**, then **Methods**, then **Open Recipe Matrix**.
2. Press **Open a Recipe Matrix** and choose `sample-overtime-recipes.csv`.
3. On the row **Sample excavate**, set **Calendar** to **Overtime Calendar**.
4. Press **Apply to schedule**.
5. Select **Sample excavate**, open **Full activity properties**, and read **Duration** on the **Data** page.

## What you should see {#result}
The status line reads **Schedule rebuilt from the recipes**. Nine hours on **Default Calendar** (8 hours a day) is 2 working days. On **Overtime Calendar** (10 hours a day) the same 9 hours is 1 working day, so **Duration** is 1.
