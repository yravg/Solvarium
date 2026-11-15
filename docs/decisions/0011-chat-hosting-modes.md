# 0011 Chat hosting modes A, B and C

- Status: accepted
- Date: 2026-11-15
- Source: docs/teams/PRD.md §0 D5 and §16. Owner decision, 2026-11-15.

## Context

Team chat is one module written in Solvarium and later shared with Clausarium. An organisation has to be able to choose where the conversation is stored. The three ways a chat product is hosted are: on our server, on the customer's own server, or in Microsoft Teams.

## Decision

The mode is one setting per organisation. There is no per-project override.

| Mode | Where messages and files live | First available |
|---|---|---|
| A. Solvarium server (default) | Solvarium's database and file store | MVP |
| B. The customer's own server | The customer's database and file store. The same package, run there. No message body passes through Solvarium. | Later |
| C. Microsoft Teams | C1 shows our tab inside Microsoft Teams, stored on A or B. C2, a later pilot, mirrors posts through Microsoft Graph. | Later |

The Teams screen and the rest of Solvarium talk to one contract, `/api/teamchat/v1`, plus `tc.*` stream events. Each mode answers the same capabilities call, and the screen hides what that mode cannot do.

`tc_hosting` stores the mode and the non-secret fields (server URL, key fingerprint, contract version, Entra tenant, C1 storage). Connection keys and client secrets stay encrypted outside that table. Switching mode is an export and an import, not a live copy. Every change writes an audit row.

Mode A is the only mode the first release runs. B and C stay unavailable until their later sprints.

## Consequences

Sprint S0 records the decision and creates `tc_hosting` (and `tc_bridge_map` for the later C2 pilot). The organisation settings page, the remote client and the Graph adapter are later cards. Embedding another chat product stays rejected: one login, our own words, our own licence.
