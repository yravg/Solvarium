# Accelerate to a target date
keywords: accelerate, target, sequence, least cost, sample

## Goal {#goal}
Shorten the schedule by the smallest set of cuts that meets a contract date, cheapest cut first.

## Open the sample {#sample}
On **Projects**, set **Demo project** to **Riverside Depot 30** and press **Open demo**.

## Run the least-cost sequence {#steps}
1. Open **Projects**, then **Setup**.
2. In **B · Contract dates**, press **⤓ Import from contract register**. On this demo the register fills the milestone dates.
3. Open **Resources and cost**, then **SolvaCost**, then **Candidates**.
4. Turn on **Start from the least-cost sequence**.
5. Open the side tab **Sequence**. Its caption is **least cost first · stops at target**.
6. Press **Use as plan** when you want those cuts on the schedule.

## What you should see {#result}
When a target date is in the register, the sequence stops with **Target {date} met at {wd} wd**. Rows the sequence did not use show **not needed · target met**. If you skipped the import, the line is **No target date in the register: the run goes on until nothing gains**.
