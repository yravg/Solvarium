# Handoff: review and sign-off workflow (REV-01, window F200)

Trigger (owner, 2026-11-10): "I want the document review/sign process to have workflow just like attached" (the inspector drawer of the
owner's document control app: identity, status, meta, a workflow per revision cycle in an INTERNAL and an EXTERNAL track, revision
history, audit trail, actions). "Can be signature on any document related to project control, planning, change management in the
project. And also propose schedule change and easily check version history of previous version of baseline and approved version."

This replaces SIGN-01 in `ocr-pdf-sign.md`: the workflow is ours, modelled on that inspector; DocuSeal is not used. The owner's
document control repository could not be read from this machine (no access), so the layout follows the screenshot and the pasted markup.

## Calls made (owner may overrule)

| Call | Why |
|---|---|
| One window, F200 "Reviews and sign-off" (Ctrl+K: review, approval, sign) | one register for documents, baselines and schedule changes |
| Three kinds with fixed step lists | document: Draft, Reviewer check, Lead check, Approval, Issue + Submitted in, Distributed, Reviewer, Focal Point, Approver, Transmittal; baseline: Prepared, Planning lead check, Project controls approval, Issue + Submitted in, Reviewer, Approver; change: Proposed, Impact check, Approval + Submitted in, Approver. The external track exists only when an external party is named |
| The book is `project.ext.F200` | saved with the project version, undone like any edit, synced to signed-in members by the existing project sync; no new server table |
| A file is not stored, only its name and SHA-256 | client documents stay where they are (client data policy); every signature is bound to that exact file, and any copy can be checked |
| The signer is the account name when signed in, else the name typed under "Signing as" | works offline and in the single-file build |
| An approved change is applied by the chat's own Accept | the agent rule stands: every edit goes through `agent.resolveEditIntent`; the review only gates when |

## Rules (`app/src/analysis/review/workflow.js`, pure)

Steps are signed in order, internal then external. The person who signed the first step cannot sign a step marked approve. A return
needs a reason and closes the revision. The last signature approves and locks the revision. A subject whose checksum changed mid-cycle
stops signing until a new revision. Revisions run A1, A2 ... and start the next letter (B1) after an approval. Every action adds one
audit line. Nothing is changed in place.

## Built

- Core + `test:review-workflow` 36 (hand-worked: the eleven-step document run, refusals, return, A2, approval, B1, history with days,
  overdue, audit line by line, baseline, change, counts).
- Window `F200Window.jsx`: register (document number · Rev, status, current step, due / overdue), the form that starts a review, the
  inspector, and the Version history tab (every saved version, its baseline slot, the review that approved it, Send for approval, Compare).
- Approval steps respect the organisation on the project (F74, `approvalError`); when signed in to an organisation the final approval
  is also posted to `POST /api/orgs/:org/signoff` (owner or approver; append-only audit), and a 403 stops the signature.
- Every action also lands in the app audit log (`logAudit('review', ...)`).
- "Open files": a PDF held in the session opens in the PDF editor F199; a baseline opens Comparison F36.
- Strings English + Indonesian (`i18n/ws/review.js`); catalog row; registry entry; What's new REV-01.

## Verified

- `scripts/test-review-ui.mjs` 30 in Chromium (local): empty state; no name, no start; file checksum shown; the inspector (Rev A1,
  DRAFT, days overdue, 5 + 6 steps for CPY); three signatures; the author refused at Approval; who and note on each step; return needs
  a reason; RETURNED; the same file checks out; a revision must say what changed; Rev A2 on the new file; the old file refused; revision
  history; earlier cycles and the audit trail; the book in the project with no file content; header counts; a chat proposal sent for
  approval, proposer refused, approved, schedule unchanged until Apply, then changed; a saved version listed as not reviewed, sent for approval from the Version history tab, signed by three
  people, APPROVED, and shown in the history with the review, the signer and the date; no page error.

## Not proven / open

- The server sign-off call at the final approval (no server in the walk): a code path of the window covered only by reading; the route
  itself is tested by `test:security`.
- No inbox, e-mail or reminder: a reviewer sees the review when they open the project. Mail exists server-side (`server/mail.mjs`) but
  needs `MAIL_PROVIDER` keys.
- Two people signing at the same time rely on the project's revision check (the later save is refused and must reload); no merge.
- A signature can be undone with the app's Undo (the app audit log keeps its line). Decide whether signatures should be exempt from undo.
- Step lists are fixed in code; roles are names typed or the account name, not a per-step role assignment.
- Not on the ribbon or the Home side menu; found by the palette.
- A wet-ink or drawn signature on the PDF itself is done in the PDF editor (Fill & Sign), not recorded by the review.

Gate (2026-11-10, on the merged code before this commit): fast gate 636 of 650 green; the 14 red are the eight known ones (analysis-reports,
analysis-i18n, pl3-tia, help, ws-c11-server, ws-c10, ws-c01, ribbon-menus) and six that pass when run alone (agent-memory, analysis-montecarlo,
spider-app, xer, parity-robust, nfr-gates: timeouts and a timing budget on a machine shared with other sessions).
