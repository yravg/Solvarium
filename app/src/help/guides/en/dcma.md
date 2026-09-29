# DCMA schedule health
keywords: dcma, health, score, validation, metrics, logic, float, constraints, quality

## Where to find it {#where}
Open **Lab ▾ > Validation**. The health score sits at the top, with each check below it. The Assurance tab holds the same checks in more depth (Quality, Metrics, Scorecard).

## The health score {#score}
The score runs from 0 to 100 and follows the active metric set. The default set is the "Validation tab" preset. Change a band on the Metrics screen and the score, scorecard and ribbon all follow it. Metric weights do not have to add up to 100%; the total is shown for information.

## Reading a check {#checks}
Each check shows its count, its threshold and a pass or fail. Click a check to list the activities behind it, such as missing logic, high float, hard constraints or negative float, and open one in the Gantt.

## Export {#export}
**↓ Report .md** writes a Markdown health report. **↓ Failing activities .csv** lists every flagged activity with its check, value and threshold.
