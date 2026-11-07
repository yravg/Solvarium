# Handoff: Chat shell

Roadmap: docs/roadmap/chat-shell.md

| Step | State | Evidence |
|---|---|---|
| Research (Orca, oyenza, Home/Models survey) | done | refs in docs/design/chat-shell-canvas/project/ref (git-ignored) |
| 1 Canvas | done round 6, waiting owner approval | https://claude.ai/artifact/MJWExptEgX1oaUccfrEfLZ (v9, 2026-11-08: 17 boards, 158 stories). Rounds 4-6: decisions D1-D8 in .checkpoints/chat-shell-decisions.md (owner D8: Free / Plus / Pro, skills and Skill Lab on every plan, 20 projects online, unlimited on desktop, no limits with own key or desktop); CH06 left panel redone after a tastemaker audit (49 to 91, 0 errors). lint 17/17, full render errs []; commits 1a8814028..d72b6c32d |
| 2-6 | open | waits on owner approval of the canvas |

Open (owner): approve the canvas; set the Plus / Pro draft prices and monthly credits; code gaps the boards mark Missing: plus tier and 20-online project cap in app/src/billing/plans.js, Xendit recurring plan for Plus. CH04 samples a Free user, CH12 a Pro user (separate samples on purpose).
Next: owner review; then step 2 (build) per docs/roadmap/chat-shell.md. Chat backend lives in E:/devSchedule/solvarium-chat (local-only repo, starter credits and pricing done: bcc68af..79ea888).
