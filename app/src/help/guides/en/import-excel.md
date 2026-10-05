# Import an Excel Gantt workbook
keywords: excel, xlsx, xlsm, gantt, workbook, vessel, import

## Supported workbooks {#supported}
Solvarium reads Excel Gantt workbooks (`.xlsx` and `.xlsm`) laid out as one row per activity with its dates or duration, the vessel-Gantt layout included.

## Open the file {#open}
Drop the workbook on the app window, or choose **⋯ > Import file…**. The import panel shows the kind "XLSX" and the sheet that was read.

## After the import {#after}
- Check the Gantt tab: bars follow the dates in the workbook.
- A workbook has no logic links unless it lists predecessors. Add links on the Data tab before you level, or the CPM has nothing to follow.
- Save it on the Projects tab to keep it as a project with versions.
