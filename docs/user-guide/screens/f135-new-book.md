# F135 — New Book (Project Book Setup)

## What it is for

Configure a new project reporting book—setting the **`Project code`** (up to 8 uppercase letters/digits), **`Project name`**, **`Time zone`** (e.g., `+07:00`), vessels, and book parameters—or pre-fill with **`Load sample`**.

## When a planner uses it

- Standing up a standardized offshore or EPCI project reporting book at contract award.
- Ensuring every DPR, HLV/PLV/DSV book, and cut-off filename uses the same project code and time zone.
- Testing book setup quickly with the synthetic sample project (**`Load sample`**).

## Step-by-step

1. Open **`New book (F135)`** via **`Ctrl+K` → `F135`**.
2. Enter the **`Project code`** (capitals and digits, up to 8 characters, e.g., `P2`), **`Project name`**, and **`Time zone`** (e.g., `+07:00`), or click **`Load sample`** to pre-fill a working example.
3. Add or remove book entries (vessels, phases, or sections) as required for your campaign.
4. Click **`Save project`** to store the book setup with the project (undo restores the previous setup if needed).

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Create New Project Wizard (Project ID, Name & Time Zone)** |
| MS Project | **Project Information & Reporting Setup** |
| Spider Project | **New Project Properties & Book Configuration** |

## Common problems

- **Project code rejected.** Use uppercase letters and digits only (maximum 8 characters, no spaces or slashes) so generated filenames stay valid across Windows and macOS.
- **Cut-off timestamps appear shifted.** Verify **`Time zone`** uses explicit UTC offset format such as `+07:00` or `+08:00`.
