# Hand a schedule to TILOS
keywords: tilos, export, linear schedule, handoff

## Export P6 XML {#export}
Solvarium writes the open schedule as P6 XML.

1. Open **Plan**, then **File**, then **Export**. The menu title is **Export schedule**.
2. Choose **Export dialog: every format, fidelity report…**.
3. Choose **P6 XML**.
4. When a start sits later than the logic allows, tick **Keep Solvarium dates in P6**. Leave it off and the file is unchanged. The fidelity report states how many Start On or After constraints were added. An activity that already has a constraint stays as it is and is named under warnings.
5. Press **Export .xml**.

The same window opens from **Project**, then **Export**.

## What the file carries {#carries}
The P6 XML writer includes:

- Calendars, with the weekly shifts and holiday exceptions.
- Project start, the Data Date, the scheduled finish, and a must-finish date when one is set.
- Each WBS code and name.
- Activities, with type, status, duration in hours, Early Start, Early Finish, late dates, total float, actual dates and remaining early dates.
- Relationships FS, SS, FF and SF, with the lag in hours.
- Resources and planned assignments.
- Primary and secondary constraints. With **Keep Solvarium dates in P6** ticked, a later start is written as Start On or After on that Early Start.

## What does not travel {#left}
The P6 XML writer does not write:

- Activity codes or user fields.
- Cost, resource rates or expense items.
- Notebooks.
- Free float. The activity carries total float only.
- A date stored on a relationship to another project. Those relationships are named in a warning. The relationship row keeps its type and lag.
- A second baseline project.
