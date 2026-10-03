# Import a Spider Project schedule
keywords: spider, spider project, json, tab text, import, road

## Export from Spider Project {#export}
In Spider Project, export the project as JSON, or as tab-separated text. Both formats carry activities, durations, links and resources.

## Open the file {#open}
Drop the `.json` or text file on the app window, or choose **⋯ > Import file…**. The import panel shows the kind "SPJ" with the counts of what was read.

## What to check {#check}
- Link types and lags come across as FS, SS, FF and SF with lags in days.
- Resources keep their names and capacities, so AIRL leveling can use them straight away.
- The Projects tab has five 1 km road demos from Spider Project to try the format first.

## Levelling and what it counts {#level}
The caret next to **Level · AIRL** offers Spider's resource-constrained scheduling (Spider RSC). The resource usage and the over-capacity count include the members of a crew and the member of each skill pool that Spider's rule picked.
- A load that varies over time (an assignment flagged Variable = Yes in the file) is not modelled. It is booked at Number × Load for the whole duration, and a chip in the header (for example "1 variable load") says how many assignments are affected.
- RSC drag needs one levelling per activity. It runs in the background with a progress bar and a Cancel button, so the app stays usable.
