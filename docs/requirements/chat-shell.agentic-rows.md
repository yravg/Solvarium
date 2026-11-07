# Chat shell: agentic workflow coverage rows (CH18-CH20)

Rows CHS-400 to CHS-421, one per story on the agentic boards (owner comment, round 7). Generated from `docs/design/chat-shell-canvas/boards-agentic.mjs`; do not edit by hand. Source for every row: OWN D13 (owner direction D13) with the B1 source component named after the dot on each story (E:devyravgUIUXsrcowncomponents). Sample: project Riverside Depot, user Rina, org Riverside Build Co. Run times, credits, proposal numbers and dates on the boards are samples.

Totals: 22 rows, 0 built, 13 partial, 9 new.

Not in the app today: steering queue, trace waterfall, fan-out, parallel attempts, citation chips, the 3-stop autonomy dial. CH21 (parallel work) is not drawn.

Rule kept on every board: the model never edits the schedule directly; every edit goes through normalizeArgs and resolveEditIntent and waits for Accept (app/src/agent/CLAUDE.md).

| Row | Board | Status | Story | Exists | Missing | How checked |
|---|---|---|---|---|---|---|
| CHS-400 | CH18 | New | Plan card before a multi-step run: edit, reorder, Run plan | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-401 | CH18 | Partial | Live step list while the agent works | agent/steps.js processing steps with a label and a state | tool and tier per step, time per step, done / failed marks in the thread | Read in code (agent/steps.js processing steps with a label and a state); the missing part drawn with the PARTIAL tag. |
| CHS-402 | CH18 | Partial | Stop a running plan and keep finished steps | agent/turn.js openTurn and the Stop button end the turn | steps that stay after Stop; credits used only | Read in code (agent/turn.js openTurn and the Stop button end the turn); the missing part drawn with the PARTIAL tag. |
| CHS-403 | CH18 | New | Thinking block with a timeline and source chips | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-404 | CH18 | Partial | Tool call card: name, tier, input, output, gate result | agent/tiers.js tiers T0 to T3 and toolGate; state/agentChat.js asks the gate | a card in the thread, input and output view, Copy | Read in code (agent/tiers.js tiers T0 to T3 and toolGate; state/agentChat.js asks the gate); the missing part drawn with the PARTIAL tag. |
| CHS-405 | CH18 | New | Agent tree: planner and sub-agents with state, credits and time | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-406 | CH18 | New | Activity popover on a node with Steer and Stop this agent | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-407 | CH18 | New | Trace waterfall of a run with span detail | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-408 | CH18 | Partial | A failed step stops the plan; Retry from here | the Retry line on a failed reply (HomeTab.jsx) | retry from the failed step only, keeping earlier steps | Read in code (the Retry line on a failed reply (HomeTab.jsx)); the missing part drawn with the PARTIAL tag. |
| CHS-409 | CH19 | New | Queue a note while the agent works; it lands at the next step | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-410 | CH19 | Partial | Pause or Stop a run from its header | Stop ends the turn (agent/turn.js openTurn) | Pause, and finished steps kept after Stop | Read in code (Stop ends the turn (agent/turn.js openTurn)); the missing part drawn with the PARTIAL tag. |
| CHS-411 | CH19 | Partial | Approval card with impact rows, Edit, Reject, Accept | Accept and Reject on a proposal; modes accept and auto (agent/autoApply.js) | impact rows, tier chip, Edit, keyboard Enter and Esc | Read in code (Accept and Reject on a proposal; modes accept and auto (agent/autoApply.js)); the missing part drawn with the PARTIAL tag. |
| CHS-412 | CH19 | Partial | Resolved row with Undo after Accept, Reopen after Reject | a version is saved before an applied proposal | the one-row result with Undo and Reopen in the thread | Read in code (a version is saved before an applied proposal); the missing part drawn with the PARTIAL tag. |
| CHS-413 | CH19 | Partial | Permission card for anything that leaves the app (T3) | tiers.js T3 export or send and toolGate; the model is capped at T1 | a card that shows what is sent and to whom | Read in code (tiers.js T3 export or send and toolGate; the model is capped at T1); the missing part drawn with the PARTIAL tag. |
| CHS-414 | CH19 | Partial | Autonomy dial: ask first, propose and accept, auto-apply small | two modes accept and auto, AUTO_APPLY_MAX 50 (agent/autoApply.js) | the Ask first stop and the dial with the tier list | Read in code (two modes accept and auto, AUTO_APPLY_MAX 50 (agent/autoApply.js)); the missing part drawn with the PARTIAL tag. |
| CHS-415 | CH20 | Partial | Streamed answer with a scope line and Stop | reply with Stop (agent/turn.js openTurn); processing steps (agent/steps.js) | scope cards and the sources-read count | Read in code (reply with Stop (agent/turn.js openTurn); processing steps (agent/steps.js)); the missing part drawn with the PARTIAL tag. |
| CHS-416 | CH20 | Partial | Numbered citations that link to a source line on hover | numbers linked to sources (agent/sources.js) | source chips and the hover preview | Read in code (numbers linked to sources (agent/sources.js)); the missing part drawn with the PARTIAL tag. |
| CHS-417 | CH20 | Partial | Follow-ups, thumbs, Copy, Retry and the cost footer | question cards and thumbs (agent/agentCards.js), Retry line on a failed reply | Copy and the model, time and credits footer | Read in code (question cards and thumbs (agent/agentCards.js), Retry line on a failed reply); the missing part drawn with the PARTIAL tag. |
| CHS-418 | CH20 | New | Change summary before Accept | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-419 | CH20 | New | Inline diff of proposed dates | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-420 | CH20 | New | Accept or reject one change inside a proposal | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-421 | CH20 | Partial | Applied state with one Undo for the whole proposal | a version is saved before an applied proposal | the Undo button in the thread | Read in code (a version is saved before an applied proposal); the missing part drawn with the PARTIAL tag. |
