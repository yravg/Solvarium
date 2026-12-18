# F137 — Standards Library

## What it is for

Manage versioned reporting and contract-date standards across projects—tracking **`Standard`**, **`Inherits from`**, **`Version`**, **`Effective`** date, and **`Pinned by`** projects, with safe single-project or fleet-wide upgrades.

## When a planner uses it

- Controlling which version of a corporate or operator reporting standard each project is pinned to.
- Importing a new standard revision as a tenant copy without overwriting an active baseline standard.
- Upgrading one project (or all projects sharing a standard) to a newer version while keeping override history intact.

## Step-by-step

1. Open **`Standards library (F137)`** via **`Ctrl+K` → `F137`**.
2. Review the table of standards showing **`Standard`**, **`Inherits from`**, **`Version`**, **`Effective`**, and **`Pinned by`**.
3. Select a standard to inspect its inheritance chain and any project-level overrides (or remove an override so the parent value applies).
4. Import a standard file as a new version when needed.
5. Use the **Upgrade** dialog to stay on the pinned version, upgrade the selected project, or upgrade all pinned projects together.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Enterprise Templates & Global Standards Library** |
| MS Project | **Enterprise Global Template (`Enterprise Global`)** |
| Spider Project | **Corporate Reference Books & Standards** |

## Common problems

- **"Already in the library" on import.** Bump the version identifier inside the standard file before importing it as a new revision copy.
- **Cannot edit or upgrade a standard.** Check your role (`editor` vs `viewer`)—only editors can modify or upgrade pinned standards.
