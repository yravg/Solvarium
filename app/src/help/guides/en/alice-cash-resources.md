# Cash flow and resource needs
keywords: cash, funding, resources, peaks, sample

## Goal {#goal}
Read a worked cash-flow example, then see resource demand against capacity and a leveled plan.

## Cash flow {#cash}
1. Open **Resources and cost**, then **Features**, then **Cost and materials**.
2. Open **Funding, financing, cost of money and currencies**.
3. Switch the source to **House A example**.
4. Open the **Cash flow** tab.

The note says House A is a read-only example, not part of your project: seven funding tranches, R$, weekly. Switch back to **This project** before you edit your own funding.

## Realistic needs {#needs}
1. On **Projects**, set **Demo project** to **Riverside Depot 30** and press **Open demo**.
2. Open **Resources and cost**, then **Features**, then **Resources**, then **Resource loading**.
3. Set the show switch to **Unleveled (CPM)**.
4. Open **Peak table** and **Overloads**.

Demand above a resource's capacity is the realistic need the CPM plan does not fit. The groups in this window are Resource, Centre and Department.

## Smoothing {#smooth}
In the same **Resource loading** window, press **Level now**, then set the show switch to **Leveled**. The peak table shows the load after activities have been delayed so each resource fits its capacity.

## Load resources by code {#code-load}
The sample file is `/uploads/alice-examples/sample-resource-by-code.xer`: a synthetic schedule whose activities carry the sample code type **Trade** (Earthworks, Piling, Other).
1. Drop the sample on **Projects** and accept the import.
2. Open **Assignments** (search the Features list by name).
3. Under the Add row, find **Load by code** and set **Activity code** to **Trade**.
4. For **Earthworks**, pick the resource **EXC** and leave the units empty to use the resource default, or type a number. Do the same for **Piling** with **PIL**. A value left on **No resource** is skipped.
5. Press **Load resources**.

Every work activity with that code value gets the assignment (Earthworks 4 activities, Piling 2). Milestones and activities that already have the resource are skipped, and the message says how many. Empty units on a resource without a default are refused, not guessed. **Undo** takes the whole load back in one step.

## Area density {#area-density}
Area density is how many people work in each area on each day. It uses the same sample, `/uploads/alice-examples/sample-resource-by-code.xer`, whose activities carry the sample code type **Area** (North, South).
1. Drop the sample on **Projects**, accept the import, and open **Resources and cost**, then **Features**, then **Resources**, then **Resource loading**.
2. Open the **Area density** tab. The line under the limit box names where the areas come from: the site canvas blocks when the project has them, otherwise an activity code named like a location (Area, Zone, Level, Floor), otherwise the WBS.
3. North peaks at 13 people on day 18 and South at 17 on day 71. Equipment is not counted, only labour and crew units.
4. Type **15** in **People limit per area**. South is flagged **Above limit** for 3 days; North stays within it.

The bars show the people per day of each area, with the limit as a dashed line. An empty limit flags nothing. The limit is saved with the project and **Undo** takes it back.
