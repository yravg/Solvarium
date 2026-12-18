# F50 — Language, Locale & Date Order

## What it is for

Change the display language, regional number formatting, and project date order (**`Day-Month-Year`**, **`Month-Day-Year`**, or **`Year-Month-Day`**) without altering underlying schedule files or CPM results.

## When a planner uses it

- Matching a client's regional date format (e.g., `DD-MMM-YYYY` vs `MM/DD/YYYY` vs ISO `YYYY-MM-DD`) before printing or exporting reports.
- Switching the UI language for bilingual site teams while keeping engine calculations identical.
- Reviewing or verifying localized UI labels under **`Review translations`**.

## Step-by-step

1. Open **`Language, locale (F50)`** via **`Ctrl+K` → `F50`** or Settings.
2. On the **`Languages`** tab, select your display language (and optional keyboard shortcut overrides).
3. Switch to **`Date order and formats`** and choose **`Follow the language`**, **`Day-Month-Year`**, **`Month-Day-Year`**, or **`Year-Month-Day`**.
4. Confirm the live **`Project finish`** preview shows your expected date format.
5. Click **`Reset to defaults`** at any time to restore standard locale settings.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Edit → User Preferences → Dates & Regional Settings** |
| MS Project | **File → Options → General (Date Format) & Language** |
| Spider Project | **Settings → Language & Date Format** |

## Common problems

- **Worried that changing language will alter XER/XML exports or CPM dates.** Locale settings in `F50` are display-only; saved schedule files and engine dates never change with language.
- **Dates still show US order after switching to Day-Month-Year.** Verify you clicked the **`Day-Month-Year`** option rather than **`Follow the language`** (when the language is `en-US`).
