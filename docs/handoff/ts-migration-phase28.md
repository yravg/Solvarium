# Continue: TS migration phase 28

Paste this to resume:

```
Repo: Solvarium worktree ts-migration-phase28, branch yravg/ts-migration-phase28.
Read docs/handoff/ts-migration-phase28.md.
Phase 28 converted 60 app/src/workspace/windows/ modules jsx→tsx and set MAX_JS_FILES=1243.
Next: remaining windows/*.jsx not owned by F46/siblings; do not touch frozen Gantt or app/package.json.
Checks: cd app && npm run typecheck && npm run test:ts-ratchet.
```

## Status

| Item | State | Evidence |
| --- | --- | --- |
| 60 windows jsx→tsx | done | git on yravg/ts-migration-phase28 |
| MAX_JS_FILES | 1243 | app/scripts/test-ts-ratchet.mjs |
| typecheck | 0 errors | `npm run typecheck` |
| ts-ratchet | PASS 1243/1243, 0 @ts-ignore, 1222 TS/TSX | `npm run test:ts-ratchet` |
| design-tokens / rules / dead | PASS | npm scripts |
| test:ws-w2 | 374 passed | prior run this branch |
| test:ws-c07 | 399 passed | prior run this branch |
| test:ws-c08 | FAIL F46:f46-f209-slot tooltip | Track 18 owns F46; not in this diff |
| test:ws-c10 | FAIL F37 PACKS list vs hardcoded names | Track 18 claimed that test; path-only on our side |
| build | PASS | vite 41.38s, 3059 modules |

## Exact next step

Convert the next unclaimed `app/src/workspace/windows/*.jsx` batch (skip F46*, claimed files, Gantt). Claim via `node tools/coord.mjs`.

## Open decisions

None. Sibling c08/c10 failures stay with Track 18.

## Not checked

Aside live browser of each window. Frozen files were not modified.
