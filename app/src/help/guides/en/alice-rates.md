# Durations from production rates
keywords: rates, quantity, crews, duration, sample

## Goal {#goal}
Set a task duration from the quantity one crew finishes per working day: quantity / (rate × crews).

## Open the sample {#sample}
On **Projects**, set **Demo project** to **Riverside Depot 30** and press **Open demo**. This built-in sample has crews and no quantities yet.

## Set one quantity and one rate {#steps}
1. On the Gantt, select **A3 Site clearing**.
2. Open **Properties**, then **Full activity properties**.
3. On the **Data** page, set **Volume [Remaining]** to 80 and press **OK**.
4. Open **Model**, then **Methods**, then **Durations from rates**.
5. Under **Durations from production rates**, type 10 next to **Laborers**. Leave the other crews blank.
6. Press **Set durations from rates**.

## What you should see {#result}
The status line reads **1 durations set from production rates**. A3 uses 4 Laborers, so 80 / (10 × 4) is 2 working days. Open A3 again: **Duration** is 2 (it was 6). Tasks with no quantity stay as they were.
