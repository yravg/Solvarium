# STRUCTURAL_BULK pattern

## Grammar
- Add an activity called 'X' to each zone in #Root … between 'A' and 'B'.
- Add … to each child of the WBS #Construction …
- I need a new scenario: &lt;same&gt;

## Behavior
- `add_multi` inserts one activity per zone/child between anchors
- `scenarioNameFrom` prefers short titles (e.g. Add Ground Cores Activity)
- Accept creates a real scenario snapshot (switcher in Agent + Header)
