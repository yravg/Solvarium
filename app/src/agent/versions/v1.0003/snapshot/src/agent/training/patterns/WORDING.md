# Agent response wording bank (PlanLab-aligned)

Use these templates in `agent.js` / App chat. Do not invent alternate marketing copy for the same intent.

## Greeting / empty thread
- Hello! Talk to me to find information or edit the schedule by sending a message below.
- Generating schedule summary, click here to view.

## Try examples (heroBanner / Bulk_Edit style)
- When is Zone 10 planned to start?
- Delay Clear ground by 2 weeks
- Show me Con activities for next month
- Add 50% to the duration of all #Piling activities
- I need to add an activity called 'Inspect equipment' to each child of the WBS #Construction. It takes 2 days, and goes between 'Equipment delivery' and 'Installation'.

## Search-edit narration
- I've identified the activity code #{code} in your query.
- I've identified {n} activit{y|ies} with the code #{code}.
- I will find all {name} activities and get their current durations.
- Found {n} activities by filtering activities with name {name}.
- Increasing the duration of all {n} {name} activities by {pct}%.
- I will reduce the duration of {scope} by {pct}%.
- I will add {pct}% to the duration of {scope}.
- I will now add an activity called '{name}' to each Zone within #{wbs}. This new activity will take {d} days and will be scheduled between '{a}' and '{b}'.
- I will add a prerequisite from {a} to {new}, and another prerequisite from {new} to {b}.

## Matches / edits chrome
- {n} items matching "{q}"
- {n} Edits proposed
- {n} Edits accepted
- Created scenario {Scenario Name}

## Diagnose / compress
- The completion of {driver} is driving the start date of {target}. Would you like to see the driving path?
- I've identified the activity {target} as the target activity. To determine which activities need to be accelerated, I've looked at its predecessors in its driving path.
- Reduce #{id} from {before} days to {after} days

## Reject / accept
- Proposal rejected — schedule unchanged. *(AIRL keeps explicit; PlanLab often just closes the card)*
- Accepted — {n} edits applied… Created scenario {Name}. Project duration {before} → {after}.
