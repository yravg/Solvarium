# F86 — Skills (Planning Routines & Lab)

## What it is for

Create, version, test, and run reusable JSON-configured planning skills and routines—such as custom resource-levelling priority orders and automated trigger routines—in the **`Skill lab`**.

## When a planner uses it

- Testing a custom activity-priority order for resource levelling and applying it to re-level the open plan.
- Automating repeatable QA checks or trigger-based routines whenever schedule events fire.
- Versioning and sharing validated planning configurations across the team.

## Step-by-step

1. Open **`Skills (F86)`** via **`Ctrl+K` → `F86`**.
2. Browse the skill library or add an example skill to inspect its JSON configuration.
3. Open **`Skill lab`** to edit the configuration, validate JSON syntax, and save a new version.
4. Run a routine (confirming when prompted for schedule-modifying actions) and inspect the output.
5. Click **`Apply`** to commit the resulting priority order and re-level the schedule.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Custom Levelling Priority Presets & Global Change Templates** |
| MS Project | **Custom Macros & Resource Levelling Priority Rules** |
| Spider Project | **Spider Levelling Priority Profiles & User Scripts** |

## Common problems

- **"The configuration is not valid JSON".** Fix missing commas, quotes, or brackets in the JSON editor before saving.
- **Apply button is disabled.** Add or select a valid skill in the Library first and run it in **`Skill lab`** so a valid order is produced.
