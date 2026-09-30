# LEARNED pack v1.0009

**Source:** CPOC7T&I_SCH_SEP26.xlsx (P6 activity-table export) refused by the Excel importer
**Prior:** v1.0008

## Import
- Excel import order: vessel Gantt → `Task/Start/End` table → template registry (`io/xlsxTemplates.js`) → AI column mapper (`io/xlsxAiMap.js`). Earlier readers are never changed by a template.
- Built-in template `p6-activity-table`: `Activity ID | Activity Name | Remaining Duration | Start | Finish | Total Float`; indent of the id column = WBS; one-date rows = milestones; text dates like `28-Oct-25 01:00*`.
- AI mapper sends only sheet name, header row and ≤15 rows. The reply is validated against real headers (hallucinated columns are refused), dry-run, shown in the import preview, and saved as a learned template only after the planner confirms.
- Learned templates: browser-local (`airl.import.templates.v1`) + committed `app/templates/import/*.json`; can never shadow a built-in id. Export from Settings.
- Multi-sheet workbooks ask which sheet(s) to import (one project per ticked sheet); Settings toggle `airl.import.prefs.v1.askSheet`, same for AI import.
