# 2026-11-21, three improvement slices

Owner: do the PlanLab value-3 trio, then engine/trust, then launch code-side prep. Keep shipping.

## 1. PlanLab value 3

- **G7.1** Accept rationale: optional reason on Accept; audit log + CSV column; `test:rationale`.
- **G8.1** Client review link: tokenised `/r/:token`, comments without sign-in; Publish F65 mint; `test:client-link`.
- **IMP-004** Microsoft Project `.mpp` (Project 2010+): vendored tsmpp (MIT, esbuild neutral), `io/mpp.js`, upload guard + Home/chat copy; password/older → Save As XML; `test:mpp`. Matrix: Existing.

## 2. Engine / trust

- **dialogFocusTrap**: Mode switch wraps toggle + popover in one `aria-modal` surface so focus on the header button stays trapped (Bombadil). More menu stays `role=menu` (not modal).
- **DiagramsMenu**: stable React keys on menu items (noConsoleErrors duplicate-key class).
- **W-61 / W-62**: already on `test:determinism-x` + CI `determinism` job (ubuntu/windows/macos × Node 22/24). Re-proved green on this host (linux Node 24 matches golden).
- **expected-finish alias**: `applyP6Aliases` continues with `solveCPMFrom` after the first round and bounds rounds by due-activity count (`test:p6-alias`).

## 3. Launch (code-side only; owner still owns name/domain/keys)

- `npm run test:paddle-sandbox`: live sandbox GET `/event-types` when `PADDLE_API_KEY` is set; SKIP without. Offline provider suite unchanged (`test:billing-providers`).
- Windows signing note updated in `launch-blockers-2026-11-14.md` (cloud HSM path; `.pfx` import stays until owner picks a service).
- `node site/check.mjs` green (262 keys, no external origins).

## Evidence

- `node scripts/test-mpp.mjs` → OK 11
- `node scripts/test-files-chat.mjs` → 62
- `node scripts/test-ws-planlab.mjs` → 1707
- `node scripts/test-home-import.mjs` → all passed
- `node scripts/test-p6-alias.mjs` → all passed
- `node scripts/test-determinism-x.mjs` → same hashes as golden
- `node scripts/test-billing-providers.mjs` → all provider checks passed
- `node scripts/test-paddle-sandbox.mjs` → SKIP without key
- `node scripts/test-nav-ia.mjs` → 186
- `node site/check.mjs` → ok
