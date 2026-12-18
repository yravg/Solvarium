# F51 — Crews, Skills and Teams

## What it is for

Group individual labour and equipment resources into reusable multi-resource crews, define trade skills, and manage team assignment hierarchies for resource levelling.

## When a planner uses it

- Assigning a complete gang (e.g., 1 Crane + 1 Rigger + 4 Fitters) to activities as one unit instead of adding each resource separately.
- Letting the levelling engine pick any qualified resource from a skill pool when a specific person or machine is busy.
- Reviewing how crews and teams roll up across the resource hierarchy.

## Step-by-step

1. Open **`Crews, skills and teams (F51)`** via **`Ctrl+K` → `F51`**.
2. On the **`Crews`** tab, click **`New crew`** to create a multi-resource gang and add its member resources and quantities.
3. Switch to the **`Skills`** tab to define trade skills (for example, Welder 6G, Crane Operator) and link qualified resources to each skill pool.
4. Open the **`Teams`** tab to review activity-level team tables and crew assignments.
5. Check **`Assignment hierarchy`** to verify how crews, skills, and individual resources inherit calendars and levelling priorities.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Roles & Resource Teams (Enterprise → Roles)** |
| MS Project | **Generic Resources & Resource Groups** |
| Spider Project | **Multi-Resources (Crews), Skills & Teams** |

## Common problems

- **No crews listed when opening `F51`.** Click **`New crew`** to define your first gang, or define base resources first in **`F17 Resource master table`**.
- **Skill pool is not substituting during levelling.** Make sure the activity is assigned the skill (rather than a locked individual resource) and run resource levelling (`F18` / `F208`).
