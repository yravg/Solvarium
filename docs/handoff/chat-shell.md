# Handoff: Chat shell

Roadmap: docs/roadmap/chat-shell.md

| Step | State | Evidence |
|---|---|---|
| Research (Orca, oyenza, Home/Models survey) | done | refs in docs/design/chat-shell-canvas/project/ref (git-ignored) |
| 1 Canvas | done round 7, **approved by the owner 2026-11-09 ("I approve all")** | https://claude.ai/artifact/MJWExptEgX1oaUccfrEfLZ (v10, 2026-11-08: 23 boards, 220 stories; CH18-CH20 agentic, CH22-CH24 quality). Decisions D1-D15 in .checkpoints/chat-shell-decisions.md. Audit with the taste-stack plugin (E:\dev\yra-plugins	aste-stack): tastemaker 0 errors, grade A on all 23; impeccable read by its rules (CLI blocked in auto mode). lint 23/23, render errs []; commits up to this one |
| 2-6 + CH15-CH24 | building (wave 2026-11-09) | agent team, one worktree per area: server (step 2), Home chat CH01-CH03, credits / key / onboarding CH04-CH06, Settings + update pop-up CH07-CH14 (steps 5-6), Skill Lab + quality CH15-CH17 / CH22-CH24, agentic CH18-CH20 |

Open (owner): approve the canvas; set Plus / Pro draft prices and monthly credits; NSGA-II and DFPA are named in the Models tab but not in code (build or drop the names, CH23); benchmark results are not stored (CH22 Missing). Code done: Plus tier + 20-project cap (477dd4cfd). Acumen golden 8 open cells parked (needs an Acumen Risk Drivers export).
Next: owner review; then step 2 (build) per docs/roadmap/chat-shell.md. Chat backend lives in E:/devSchedule/solvarium-chat (local-only repo, starter credits and pricing done: bcc68af..79ea888).

## Owner decisions 2026-11-09
- Canvas approved as drawn (all boards CH01-CH24).
- NSGA-II and DFPA dropped (CH23): the Research add-in no longer lists them; no code is built for them.
- Commit straight to main when the owner does not answer within 10 minutes.
- The owner checks every update at http://100.108.253.30:33102/#tab=home (built preview of the main checkout; rebuild `dist/` there after each push).
- The backend reference repo (E:/devSchedule/solvarium-chat) is not on the VPS: the server port is rebuilt from the PRD rows and docs/architecture/chat-contract.md.
