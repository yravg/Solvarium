# Accelerate to a target date
keywords: accelerate, target, sequence, least cost, sample

## Goal {#goal}
Pick the project finish or a milestone, and a target date or a number of days earlier. The tool finds the cheapest set of activities to cut. A group limit, when you set one, is the most any activity in that WBS or activity code may be shortened.

## Open the sample {#sample}
On **Projects**, set **Demo project** to **Riverside Depot 30** and press **Open demo**.

## Run targeted optimization {#steps}
1. Open **Resources and cost**, then **SolvaCost**, then **Candidates**.
2. Under **Targeted optimization**, choose **Project finish** or **Milestone**. A schedule with no milestones offers the finish only.
3. Enter how many days earlier the goal should finish, or switch to **Date** and enter the target date.
4. Optional: type a maximum percent on a group. Leave a group blank for no limit.
5. Press **Find the set**. While it runs, the button reads **Finding the set…**.
6. The result says **reached** or **not reached**, the days gained, the added cost, and each activity with its id, name, days cut and cost.

## What you should see {#result}
A reachable target stops on **reached** and lists only the activities that were cut. An unreachable target says **not reached** and shows the best gain. With no crash cost the cost line is **no cost data, ranked by days**. If the run cannot start, the red line under the button says why.
