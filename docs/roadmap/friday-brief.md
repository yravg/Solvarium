# Friday status brief

One page, plain text. Fill the brackets from the Hub board, the PRD coverage table, STATE.md and the last gate run.
Leave a bracket open when the number is not known; never estimate it. Produced by `bash tools/manager.sh --brief`.

```
SPRINT [n] · WEEK [1|2] · [date]
Gate: [G#] on [date] · [on track|at risk|late]

NOW
  Quality   [x of y cards] [flag]
  Engine    [x of y cards] [flag]
  UI        [x of y cards] [flag]
  Agent     [x of y cards] [flag]
  Platform  [x of y cards] [flag]

BEHIND: [item] · [reason] · [new date]
SUITES: [n pass / n fail]
NEED FROM OWNER: [question] · by [date]
```

Gates: G1 23 Oct (gate clean), G2 20 Nov (MVP exit), G3 18 Dec (v1 exit), G4 1 Jan 2027 (release candidate).
Sprints: 1 = 12-23 Oct, 2 = 26 Oct-6 Nov, 3 = 9-20 Nov, 4 = 23 Nov-4 Dec, 5 = 7-18 Dec, 6 = 21 Dec-1 Jan.
Flags: on track, at risk, late. A late item shows its reason and new date in BEHIND.
