# Worktree cleanup handoff (2026-11-08)

Disk on C: and E: was full. A cleanup session removed old worktrees that were already in `origin/main`, deleted regenerable build folders (`engine-rs/target`, real `app/node_modules`), and made local `wip:` commits of uncommitted source edits. Nothing was pushed.

Removed `node_modules` folders were replaced by junctions to this repo's main `app/node_modules`. Run `cargo build` / `npm ci` again in a worktree before you rely on a fresh build.

## Remaining linked worktrees

| Worktree | Branch | HEAD | Last commit | Ahead of origin/main | In main? | Uncommitted now |
|---|---|---|---|---|---|---|
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/chat-tab` | `yravg/chat-tab` | 1d1032da6 | 2026-11-04 | 44 | no | app/graft/  |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/demo-logins` | `yravg/demo-logins` | 6893ab756 | 2026-11-02 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/gc-mount` | `yravg/gc-mount` | d51c906cc | 2026-11-01 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/main` | `yraveragework/main` | 283aa5762 | 2026-11-08 | 2133 | no | .audit/  |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/main-sweep` | `yravg/main-gate-fix` | afdc9227b | 2026-11-02 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/p6bp-w1` | `yravg/p6bp-232` | 13c752eb2 | 2026-11-07 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/p6bp-w2` | `yravg/p6mode-m3` | 1e6a10f12 | 2026-11-08 | 1 | no | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/p6bp-w3` | `yravg/p6mode-m2` | 02911370f | 2026-11-07 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/p6bp-w4` | `yravg/p6mode-m4` | c9d29d13d | 2026-11-07 | 0 | yes | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/p6bp-w5` | `yravg/p6mode-m5` | c3f8d0b8b | 2026-11-08 | 1 | no | none |
| `C:/Users/Enrico D. Marlon/orca/workspaces/Solvarium/w-planner-checks` | `yravg/w-planner-checks` | 41122cd55 | 2026-11-08 | 0 | yes | app/src/agent/plannerChecks.js  |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a30a58923df393d8c` | `dfs-data` | 0e793768a | 2026-11-04 | 3 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a3156de6106b16862` | `dfs-forms` | 1c44ec881 | 2026-11-04 | 3 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a4cc7f9a80011c1ef` | `dfs-polish` | 37f7328b1 | 2026-11-04 | 2 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a541884b649943c2e` | `worktree-agent-a541884b649943c2e` | 52d2658d0 | 2026-11-04 | 2 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a6089f112832ab980` | `worktree-agent-a6089f112832ab980` | 381ca4540 | 2026-11-07 | 0 | yes | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-a6bb6c29b3f30dae1` | `worktree-agent-a6bb6c29b3f30dae1` | 91aba6773 | 2026-11-07 | 0 | yes | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-ab8b06e21d4001100` | `worktree-agent-ab8b06e21d4001100` | 45dbe404b | 2026-11-04 | 1 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-ae27e47fdd3db6800` | `worktree-agent-ae27e47fdd3db6800` | 9e8748e5d | 2026-11-07 | 0 | yes | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/agent-afd14f51e0610d3e4` | `dfs-format` | 96297db7f | 2026-11-04 | 5 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/ai-capabilities-515b71` | `claude/ai-capabilities-515b71` | f8286a5e8 | 2026-11-08 | 1 | no | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/home-chat-inline-c79863` | `claude/home-chat-inline-c79863` | 032f001ad | 2026-11-03 | 0 | yes | none |
| `E:/devSchedule/Solvarium/.claude/worktrees/lucid-nightingale-ae6706` | `claude/cpa-continue-e37bb5` | 7e8baedd5 | 2026-11-08 | 1 | no | none |
| `E:/devSchedule/Solvarium/wt-review-gate` | `(detached)` | e973d982e | 2026-11-04 | 0 | yes | none |
| `E:/devSchedule/Solvarium-base` | `(detached)` | ee68bc488 | 2026-10-17 | 2305 | no | none |
| `E:/devSchedule/wt-acumen-check` | `(detached)` | c7c9369fc | 2026-11-01 | 0 | yes | none |
| `E:/devSchedule/wt-ag-bim` | `ag/bim` | 83902d67e | 2026-11-05 | 0 | yes | none |
| `E:/devSchedule/wt-ag-cpa` | `ag/cpa` | f9aa2b119 | 2026-11-05 | 2 | no | none |
| `E:/devSchedule/wt-ag-dash` | `ag/dash` | 91f4e72b5 | 2026-11-08 | 1 | no | none |
| `E:/devSchedule/wt-ag-homehub` | `ag/homehub` | 83902d67e | 2026-11-05 | 0 | yes | none |
| `E:/devSchedule/wt-ag-rust` | `ag/rust` | 92d473971 | 2026-11-08 | 1 | no | none |
| `E:/devSchedule/wt-ag-ship` | `ag/ship` | 177e79869 | 2026-11-05 | 0 | yes | none |
| `E:/devSchedule/wt-ag-ska` | `ag/ska` | 4949fcd00 | 2026-11-06 | 0 | yes | none |
| `E:/devSchedule/wt-ag-skedy` | `ag/skedy` | de7741506 | 2026-11-05 | 2 | no | app/scripts/.probe-wf.mjs  |
| `E:/devSchedule/wt-ag-sp-best` | `ag/sp-best` | 00580d4f0 | 2026-11-05 | 0 | yes | none |
| `E:/devSchedule/wt-ag-sp-gate` | `ag/sp-gate` | b529d7363 | 2026-11-06 | 0 | yes | none |
| `E:/devSchedule/wt-ag-spider` | `ag/spider` | bdca66a80 | 2026-11-05 | 2 | no | none |
| `E:/devSchedule/wt-atoms` | `fix/parity-false-pass` | baeb737c9 | 2026-11-02 | 0 | yes | none |
| `E:/devSchedule/wt-atoms-base` | `(detached)` | a42220a6f | 2026-11-01 | 0 | yes | none |
| `E:/devSchedule/wt-dfs-merge` | `(detached)` | 90c836d36 | 2026-11-04 | 0 | yes | none |
| `E:/devSchedule/wt-dsh-gate3` | `(detached)` | d7294df05 | 2026-11-04 | 0 | yes | none |
| `E:/devSchedule/wt-files` | `ui/files` | a42220a6f | 2026-11-01 | 0 | yes | none |
| `E:/devSchedule/wt-hard-hooks` | `plg/hard-hooks` | 6f4916236 | 2026-10-25 | 4 | no | none |
| `E:/devSchedule/wt-hard-sec` | `plg/hard-sec` | ae152308f | 2026-11-08 | 4 | no | none |
| `E:/devSchedule/wt-is-gate2` | `(detached)` | 9df8d659b | 2026-11-04 | 0 | yes | none |
| `E:/devSchedule/wt-land-main` | `land/main-merge` | 0d82f26db | 2026-11-02 | 0 | yes | app/scripts/_tc.mjs  |
| `E:/devSchedule/wt-main-view` | `(detached)` | a42220a6f | 2026-11-01 | 0 | yes | none |
| `E:/devSchedule/wt-mgr-gate` | `(detached)` | ac8b15822 | 2026-11-04 | 0 | yes | none |
| `E:/devSchedule/wt-page-analyse` | `ui/page-analyse` | 7f762e97b | 2026-11-01 | 0 | yes | none |
| `E:/devSchedule/wt-parity-a2` | `ui/parity-a2` | a53b0c3f1 | 2026-11-02 | 2 | no | none |
| `E:/devSchedule/wt-projects-home` | `ui/projects-home` | e47f9ff66 | 2026-11-02 | 4 | no | app/schedmate.db app/schedmate.db-shm app/schedmate.db-wal  |
| `E:/devSchedule/wt-projects-home-apion` | `wip/wt-projects-home-apion` | a0a8c0caf | 2026-11-02 | 3 | no | .github/workflows/test.yml CHANGELOG.md app/package.json app/scripts/lib/demo-login.mjs  |
| `E:/devSchedule/wt-projects-home-apion2` | `wip/wt-projects-home-apion2` | e08f0ded3 | 2026-11-08 | 4 | no | none |
| `E:/devSchedule/wt-projects-home-apion3` | `(detached)` | e2583bd38 | 2026-11-02 | 4 | no | MERGE IN PROGRESS; .github/workflows/test.yml CHANGELOG.md app/package.json app/scripts/lib/demo-login.mjs  |
| `E:/devSchedule/wt-projects-home-apion4` | `(detached)` | afdc9227b | 2026-11-02 | 0 | yes | none |
| `E:/devSchedule/wt-projects-home-base` | `wip/wt-projects-home-base` | 2d1f538f0 | 2026-11-08 | 1 | no | none |
| `E:/devSchedule/wt-selfields` | `parity/help-wave-F-selfields` | b5b726088 | 2026-10-17 | 2351 | no | none |
| `E:/devSchedule/wt-wn` | `(detached)` | 26d7ccc31 | 2026-11-04 | 0 | yes | none |
| `E:/orca/tmp/mgr-auth-brand` | `(detached)` | 28bc3e7ae | 2026-11-02 | 1 | no | none |

## How to continue from the main session

1. Rows with *In main? = yes* and nothing uncommitted are finished. Remove them: `git worktree remove <path>` (first remove any `app/node_modules` junction with `cmd /c rmdir`, so the delete does not reach the shared folder).
2. Rows with *In main? = no*: review the branch (`git log origin/main..<branch>`), then land it through a PR or delete the branch if the work is obsolete.
3. `wip:` commits from this cleanup are unreviewed snapshots. Squash or amend them when you land the branch.

## Removed in this cleanup

`wt-rs-fuse`, `wt-xlg`, `wt-xlg-demos`, `wt-xlg-field`, `wt-xlg-host`, `wt-xlg-r1011`, `wt-xlg-r12`, `wt-xlg-r13`, `wt-xlg-r14`, `wt-xlg-r15`, `wt-xlg-r67`, `wt-xlg-r89`, `wt-xlg-reports`, `wt-xlg-sync`, `wt-xlg-vessels`. All were older than 7 days and their HEAD was in `origin/main`. Their branches are kept.

## Needs a decision

- `wt-projects-home-apion3`: a merge is in progress. Finish it or run `git merge --abort`.
- `wt-projects-home-apion`: same staged changes as `wt-projects-home-apion2` (committed there as `wip/wt-projects-home-apion2`). The WIP commit here failed because the pre-commit hook could not find a package. Likely a duplicate: compare and remove.
- `wt-projects-home-apion2`, `wt-projects-home-base`: were detached HEADs; now on branches `wip/<folder name>`.
- `wt-hard-hooks`: only a line-ending difference was left; nothing to commit.
- Scratch files not committed: `wt-ag-skedy/app/scripts/.probe-wf.mjs`, `wt-land-main/app/scripts/_tc.mjs`, `wt-projects-home/app/schedmate.db*`, `orca/workspaces/Solvarium/chat-tab/app/graft/`.
- `E:\devSchedule\wt-xlg-map`: an orphan folder with no `.git` (not a registered worktree, last written 2026-10-19). Its build output was deleted. Check whether anything in it is missing from `xlg/*` branches, then delete the folder.
- `w-planner-checks` had a working agent during cleanup and was not touched.
