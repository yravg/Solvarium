---- MODULE PasteWbs ----
\* Cut, then paste after a row in another phase.
\* selectionOps.pasteRows inserts the snapshot after the anchor and keeps
\* the WBS that was on the clipboard.

VARIABLES phase, rowWbs
vars == <<phase, rowWbs>>

Init ==
  /\ phase = "cut"
  /\ rowWbs = "source"

\* The anchor row is in the other phase. The pasted row lands there in the
\* list and keeps the source phase.
YouPaste ==
  /\ phase = "cut"
  /\ phase' = "pasted"
  /\ rowWbs' = "source"

Done ==
  /\ phase = "pasted"
  /\ UNCHANGED vars

Next == YouPaste \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ phase \in {"cut", "pasted"}
  /\ rowWbs \in {"source", "target"}

\* A planner's rule: after you paste onto a row, the activity's WBS is that row's WBS.
WbsFollowsPaste == phase = "pasted" => rowWbs = "target"

====
