---- MODULE FillDown ----
\* Edit > Fill Down. The P6 menu mask recorded for that row is "------",
\* so enabledIn is false in every window. A ready Gantt cell does not turn
\* the command on.

VARIABLES cell, command
vars == <<cell, command>>

Init ==
  /\ cell = "none"
  /\ command = "off"

\* The user has clicked a Gantt cell. The command stays off.
YouClickACell ==
  /\ cell = "none"
  /\ cell' = "ready"
  /\ command' = "off"

Done ==
  /\ cell = "ready"
  /\ UNCHANGED vars

Next == YouClickACell \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ cell \in {"none", "ready"}
  /\ command \in {"off", "on"}

\* A planner's rule: Fill Down is enabled when a Gantt cell is ready.
FillFollowsTheCell == cell = "ready" => command = "on"

====
