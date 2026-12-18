# F196 — Period Map

## What it is for

Step period-by-period through a generated schedule to see which zones, trades, and work fronts are active in each reporting window.

## When a planner uses it

- Checking spatial congestion and trade stacking week-by-week or month-by-month across building floors or site zones.
- Walking a construction manager through sequential zone handovers using the previous/next period stepper.
- Validating that generated zone sequences from **`F194`** do not create simultaneous clashes.

## Step-by-step

1. Open **`Period map (F196)`** via **`Ctrl+K` → `F196`** after generating a zone-based schedule in **`F194`**.
2. Use the **`‹`** (previous) and **`›`** (next) period buttons to step through each reporting period.
3. Inspect which zones and activities are active in the selected period.
4. Adjust sequence or zone sets in **`F194`** / **`F186`** if you spot congested periods.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Time-Scaled Zone Matrix / Location-Based Period View** |
| MS Project | **Task Usage by Location / Period** |
| Spider Project | **Time-Location / Period Zone Occupancy View** |

## Common problems

- **No zones appear on the Period Map.** Ensure your BoQ includes mapped **`Zone columns`** in **`F186`** and that the schedule was generated in **`F194`**.
- **Want a continuous chainage/linear chart instead of discrete periods.** Open **`F72 SolvaTL · Time-Location Chart`**.
