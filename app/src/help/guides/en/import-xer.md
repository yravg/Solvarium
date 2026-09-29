# Import a P6 .xer file
keywords: p6, primavera, xer, xml, import, constraints, calendars

## Open the file {#open}
Drop the `.xer` file anywhere on the app window, or choose **⋯ > Import file…** in the header. P6 XML and MS Project XML (`.xml`) import the same way.

## Read the import panel {#panel}
The import panel opens top right. It lists the project, the Data Date, the activity, relationship, resource and calendar counts, and flags for anything SchedMate had to change. Open the scorecard from the panel to see the schedule health of the file before you work on it.

## What carries over {#carries}
- Activities, WBS, relationships with lags (FS, SS, FF, SF) and calendars with their exceptions.
- Primary and secondary constraints. They show as "applied" in the import summary.
- Actuals up to the Data Date, with retained logic.
- Level-of-effort activities (LOE).

## Save it as a project {#save}
An imported file is a working copy. Save it on the Projects tab to keep versions per Data Date. A file of a project you already have is saved as its next version.

## When the import fails {#errors}
An empty file, an unsupported format or a damaged file is refused with a plain message that names the reason. Nothing is imported in that case. Check that the file opens in P6, then export it again.
