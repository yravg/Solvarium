# Build a Schedule from Scratch

## Goal

Create a new project from a blank schedule, structure its WBS, add activities and milestones, link predecessor/successor relationships, configure working calendars, and assign resources.

<img src="images/guide-04-build-schedule.webp" alt="Structures (F21) WBS window over the Gantt workspace">

## Step-by-step

1. **Create a blank project:** Click **New** in the header (or **`F11` → Blank project**). In Simple Mode, click **`+ New`** to launch the Plan & Baseline Wizard.
2. **Build the WBS (`F21 Structures`):**
   - Press **`Ctrl+K`**, open **`F21 Structures`** (or **`Plan → Structures`**).
   - Click **`+ New phase`** to add top-level WBS phases (e.g., `Engineering`, `Procurement`, `Construction`, `Commissioning`). Use **`+ OBS`** or **`+ MBS`** if you also track Organisational or Material structures.
   - Click **Make main** to set your active WBS as the primary Gantt grouping.
3. **Add activities and milestones:**
   - In the Gantt or Activity table, click **`+ Activity`** (or **`+ Milestone`**) to insert rows under the selected WBS phase.
   - Enter the Activity ID, Name, and Original Duration.
   - Double-click any activity (or open **`F01 Activity properties dialog`**) to edit activity type (`F04`), constraints, codes, notes, and predecessor/successor relationships (`FS`, `SS`, `FF`, `SF` plus lags).
4. **Link relationships:**
   - Select two or more activities and click **Link** in the toolbar (or add predecessors directly inside **`F01 Activity properties dialog`**).
   - To remove a logic tie, select the linked activities and click **Unlink** (or delete the row in the Predecessors tab of `F01`).
5. **Configure calendars (`F03 Calendars`):**
   - Open **`F03 Calendars`** (via **`Plan → Calendars`** or **`Ctrl+K` → Calendars**).
   - Click **`+ New calendar`** and start from a preset (**`40-hour work week`**, **`24 h x 7`**, **`Mon-Sat 10 h`**, **`Friday only`**, or **`Blank`**).
   - Switch to **`2 Exceptions`** to mark public holidays or shutdown dates, optionally tick **`Show the shading on the Gantt`**, and click **`Apply`**.
6. **Define and assign resources (`F17 Resource master table` & `F14 Resource loading`):**
   - Open **`F17 Resource master table`** (`Plan → Resources`) to add crews, trades, equipment, or materials with availability limits and hourly/unit rates.
   - Assign resources to activities in **`F01 Activity properties`** or **`F14 Resource loading`**.

## Common problems

- **New activities all start on Day 1.** Activities without predecessors default to the Project Start / Data Date. Link them with `FS` / `SS` / `FF` relationships and press **`F9`** to calculate early and late dates.
- **Working days do not match our site shift.** Open **`F03 Calendars`**, pick **`Mon-Sat 10 h`** or **`24 h x 7`**, click **`Apply`**, and verify the activity's assigned calendar in **`F01`**.
- **My WBS rows are not showing in the Gantt.** Check that your WBS is set as **Make main** in **`F21 Structures`** and that grouping is enabled in the Gantt toolbar.
