# v1.0002 pattern pack — PlanLab heroBanner + chat wording

Primary source: `heroBanner_admintautomation.mp4` screenshots + prior video catalog.
Secondary: other PlanLab demos. (`e:\Scheduling Agents` was not available on disk this session.)

## UI (must match)

| Element | PlanLab wording / behavior |
|---|---|
| Header | **AI agents** |
| Greeting | Hello! Talk to me to find information or edit the schedule by sending a message below. |
| Summary | Generating schedule summary, click here to view. / Click here to view. |
| # autocomplete | Three columns: **Activity** · **Wbs** · **Activity-Code** |
| Input placeholder | Ask questions or instruct the agents to edit the schedule. Use # to refer to activities, WBS, or activity codes. |
| Busy steps | Searching through schedule… / Filtering schedule (text)… / Analyzing search / Generating edits — or nested: Processing query → Classifying → Interpreted as "search-edit" → Editing / Searching / Understanding |
| Match bars | `N items matching "…"` |
| Proposal | `N Edits proposed` with **Reject** / **Accept** |
| After accept | `N Edits accepted` + **Created scenario {Name}** (purple/scenario emphasis) |
| # tags in chat | Inline grey pills for `#Construction`, `#Instrumentation`, activity names |

## Prompts → behavior

### Each child of WBS (heroBanner)
> I need to add an activity called 'Inspect equipment' to each child of the WBS #Construction. It takes 2 days, and goes between 'Equipment delivery' and 'Installation'.

- Intent: `add_multi` / search-edit
- Groups: each repeated child under Construction (AIRL: zone groups or soft-root WBS children)
- Wording: “I will add a prerequisite from Equipment delivery to Inspect equipment, and another from Inspect equipment to Installation.”
- Scenario name: **Inspect Equipment 2 Days**

### Code-scoped % cut
> OK - reduce the duration of all #Instrumentation activities by 20%

- Identify code → match count → “I will reduce the duration of this activity by 20%.” / N edits

### Bulk name % (Bulk_Edit)
> Add 20% to the duration of all 'Clear ground' activities.
- “I will find all Clear ground activities…” / Found N / Increasing… / Created scenario **Clear Ground 20% Longer**

### Diagnose (chat1)
> Why is the start of Excavation in Building 2 starting so late?
- “The completion of {driver} is driving the start date of {target}. Would you like to see the driving path?”

### Compress (chat3)
> What activities do I need to accelerate to get #Full system commissioned to be 2 weeks earlier?
- Resolve target → driving path → “Reduce #A… from X days to Y days”

### Productivity (chat2)
> Productivity of all #Civil is down 20%.
- Code match → increase duration 20% → scenario **Civil Productivity Down 20%**

### Scenario prefix (newScenario)
> I need a new scenario: Add an activity called 'Take ground cores' to each Zone in #Construction…

## AIRL soft codes

Until native codes exist: treat frequent name tokens / WBS stage words as **Activity-Code** chips for `#` (e.g. Piling, Excavation, Instrumentation≈MEP). Document in CAPABILITIES.
