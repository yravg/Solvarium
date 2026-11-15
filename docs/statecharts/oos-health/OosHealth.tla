---- MODULE OosHealth ----
\* Out-of-sequence progress, as the two screens do it today.
\* The view (analysis/forensics/oos.js) lists a link when the successor's
\* actual date is earlier than the link allows. The Health check
\* (analysis/quality/integrity.js findOutOfSequence, metric PR4) counts only
\* a successor that has started while an FS predecessor is still unfinished
\* or an SS predecessor is still unstarted. An early start against a
\* predecessor that has already finished is invisible to Health.

VARIABLES phase, viewLinks, healthCount
vars == <<phase, viewLinks, healthCount>>

Init ==
  /\ phase = "idle"
  /\ viewLinks = 0
  /\ healthCount = 0

\* Every started successor is allowed by its links.
CheckClean ==
  /\ phase = "idle"
  /\ phase' = "clean"
  /\ viewLinks' = 0
  /\ healthCount' = 0

\* Nine successors started before their predecessor finished. The predecessor
\* is complete by the data date, so Health still says 0.
CheckEarly ==
  /\ phase = "idle"
  /\ phase' = "early"
  /\ viewLinks' = 9
  /\ healthCount' = 0

Done ==
  /\ phase \in {"clean", "early"}
  /\ UNCHANGED vars

Next == CheckClean \/ CheckEarly \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ phase \in {"idle", "clean", "early"}
  /\ viewLinks \in {0, 9}
  /\ healthCount \in {0, 9}

\* A planner's rule: Health says 0 only when the Out-of-sequence view lists no links.
CountsAgree == (viewLinks = 0) <=> (healthCount = 0)

====
