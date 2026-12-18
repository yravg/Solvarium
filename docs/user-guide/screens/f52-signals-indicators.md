# F52 — Signals & Indicators

## What it is for

Define traffic-light signals (green/amber/red thresholds for Total Float, Finish variance, Cost, SPI, CPI, or Buffer), milestone markers, activity type styles, and dashboard indicator tiles.

## When a planner uses it

- Colour-coding Gantt bars and table cells automatically by float band (e.g., red `<= 0d`, amber `1–10d`, green `> 10d`) or SPI/CPI health.
- Highlighting key contractual milestones or regulatory hold points with distinct visual markers.
- Converting an existing Gantt colour rule into a reusable signal definition.

## Step-by-step

1. Open **`Signals & indicators (F52)`** via **`Menus → View → Signals & indicators`** or **`Ctrl+K` → `F52`**.
2. Select a built-in signal (**`SIG_TF`**, **`SIG_FIN`**, **`SIG_COST`**, **`SIG_SPI`**, **`SIG_CPI`**, **`SIG_SP`**, **`SIG_BUF`**) or click **`+ New signal`** to define your own metric and thresholds under **`Intervals`**.
3. Switch between **`Signals`**, **`Markers`**, **`Types`**, and **`Indicator tiles`** to configure traffic lights, milestone shapes, and KPI cards.
4. Click **`Convert the Gantt colour rule`** if you want to turn your current Gantt colouring into a saved signal.
5. Click **`Open Gantt`** to view the updated bars and indicators live on the schedule.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Bars & Bar Necking + Spotlight + Indicator UDFs** |
| MS Project | **Graphical Indicators (Custom Fields) + Bar Styles** |
| Spider Project | **Signals, Markers & Activity Type Styles** |

## Common problems

- **SPI / CPI signals (`SIG_SPI`, `SIG_CPI`) show blank.** Ensure a baseline is assigned (`F209`) and actuals are entered (`F46`) so earned value indicators have values to classify.
- **Custom signal thresholds do not show on the Gantt.** Check **`Use this signal`** and enable the signal column or bar colour rule on the Gantt (`Open Gantt`).
