---- MODULE AlapLevel ----
\* Resource levelling of one ALAP activity with a free late window.
\* CPM (engine.js solveCPM) parks it on its late start. The day-grid leveler
\* (engine.js airl) ignores ALAP and places it at the earliest precedence
\* start, which is earlier.

VARIABLES phase, place
vars == <<phase, place>>

Init ==
  /\ phase = "open"
  /\ place = "unset"

\* CPM late start is day 9. Resources are free that day.
YouCalculate ==
  /\ phase = "open"
  /\ phase' = "calculated"
  /\ place' = "late"

\* Levelling moves the same activity to day 0.
YouLevel ==
  /\ phase = "calculated"
  /\ phase' = "levelled"
  /\ place' = "early"

Done ==
  /\ phase = "levelled"
  /\ UNCHANGED vars

Next == YouCalculate \/ YouLevel \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ phase \in {"open", "calculated", "levelled"}
  /\ place \in {"unset", "late", "early"}

\* A planner's rule: levelling does not start an ALAP activity before its CPM late start when that day is free.
AlapNotEarlier == place /= "early"

====
