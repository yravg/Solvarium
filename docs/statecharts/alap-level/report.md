# AlapLevel

TLC reached 3 states and 3 steps. The chart draws 3 states and 2 arrows.
The view hides 1 steps, so the chart does not draw them.

## AlapNotEarlier breaks
The shortest path has 2 steps:
0. Not scheduled
1. you calculate: ALAP sits on its late start
2. you level, and the late day is free: ALAP moved earlier

## Rules that hold
TypeOK, NoDeadlock
