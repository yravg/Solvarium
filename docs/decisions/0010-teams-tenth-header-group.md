# 0010 Teams as the tenth header group

- Status: accepted
- Date: 2026-11-15
- Source: docs/teams/PRD.md §0 D2 and §13. Owner decision, 2026-11-15. Amends ADR 0009.

## Context

ADR 0009 fixed nine header groups and the rule that every group shows from 1280 px. That width is 560 px of chrome plus 80 px for each of nine groups. Teams is a tenth group, after Community and before Learn.

The product spec offered two width rules: raise the threshold to 1,360 px, or use 72 px slots so 560 + 10 × 72 still equals 1,280 px. The live tab font is Inter at 12.5 px (`app/src/design/b1.css`). Up to 1,599 px the tab padding is 6 px on each side. Measured advance widths:

| Label | Regular | SemiBold (selected tab) | With 12 px padding |
|---|---|---|---|
| Community | 67.4 px | 69.7 px | 79.4 / 81.7 px |
| Komunitas | 62.4 px | 64.7 px | 74.4 / 76.7 px |
| Teams | — | — | about 53 px |

A 72 px slot is narrower than Community and Komunitas, which are already on the row. The 80 px slot matches that longest label. The 1,100 px case in the nav tests is `(1100 − 560) / 80 = 6` groups shown; a 72 px slot would change that count as well as the 1,280 px rule.

## Decision

Ten groups, in order: Home, Plan, Schedule, Analyse, Report, Assist, Add-ins, Community, Teams, Learn.

- Group id `teams`. Tab id `teamchat`. Route `#tab=teamchat`. Go key G then S.
- Teams is placed after Community. Alt+Shift+1 through 9 follow the row. Alt+Shift+0 opens position 10, which is Learn. Learn's number moves from 9 to 0.
- Width: keep 80 px a group. All ten groups show from 1,360 px (560 + 10 × 80). At 1,280 px nine groups show and Learn sits under More. At 1,100 px six groups still show.

`teamchat` is not the billing plan `team`, the resource-crew view, the F74 Team window, or Settings > Team (`#tab=team`). Later server code lives in `server/teamchat/`, not `server/chat/`.

## Consequences

ADR 0009 still holds for the Mode switch, Guided review, Generate and the Learn group. Its group count and the "all groups from 1,280 px" rule are amended by this record. The nav suites expect ten groups, and the width at which every group is on the row is 1,360 px. Sprint S0 opens an empty Team Chat page. Channels, messages and the other chat behaviour are later sprints.
