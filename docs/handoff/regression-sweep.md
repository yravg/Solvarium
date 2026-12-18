# Regression Sweep Handoff (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/regression-sweep.md` and `docs/qa/regression-sweep-2026-12-18.md` first. Next step: fix the remaining open cross-track `test:fast` ratchets (`ribbon-menus` `.import-panel` z-index in `app/src/styles.css`, `safe` empty-catch ratchet, `jsx-literals` baseline + `ImportPanel.jsx`, `uia` Help menu order assertions, `dead` `DocTabs.jsx`/`VersionPicker`, and Welcome-modal dismissal in `public-landing-e2e` / `built-app-smoke` / `layout-popover-e2e`). Checks: `npm run test:design-tokens`, `npm run test:rules`, `npm run typecheck`, `npm run test:fid-lock`, `npm run build`, and `npm run test:fast`.

## Status

| Item | State | Evidence |
|---|---|---|
| Full suite audit (`test:fast`, `cargo test --release`, `clippy -D warnings`, `test:server-rs`, `fid-lock`, `design-tokens`, `rules`, `typecheck`, `build`) | done | `docs/qa/regression-sweep-2026-12-18.md`; `test:server-rs` `1518/1518` PASS, `clippy`/`cargo test --release` PASS |
| PR `#147` (`f6c727be3`): mobile tour z-index, deep-link welcome suppression, `cargo fmt`, dead exports, `shell-map`, 8 broken test gates | done & deployed | Merged `#147`, deployed to `https://solvarium.tail314bf8.ts.net` (`assets/index-CHkyhp-D.js`, HTTP 200) |
| PR `#148` (`2fe811aad`): suppress `planner-checklist` on `?r=<n>` deep-links + QA report & handoff | done & deployed | 11/11 today's live Playwright UI suites PASS (`test-learn-lessons-ui.mjs` 8/8, `test-planner-guides-e2e.mjs` 19/19) |
| PR `#149` (`fbb36c3e5`): fix 5 remaining ratchets (`ribbon-menus`, `safe`, `jsx-literals`, `uia`, legacy E2E Welcome dismissal) + `tabular.rs` `cargo fmt` | done & deployed | Zero baseline bumps (`safe` 178/24, `jsx-literals` lowered to 617); `test:fast` 44/762 -> 29/763 failed |
| PR `#150` (`b0a4aa103`) & PR `#151`: `/demo` revisit session isolation (`public-landing-e2e`), self-contained `planner-guides-e2e` & `simple-real-work-e2e`, `dead`, `clean-room-demos`, `home-starts`, `home-drop`, `home-tab`, `nav-mode`, `did-update` | done & deployed | `test:fast` reduced from 44/762 -> **19/763 failed (`744/763` PASS, 97.5%)** |
| Remaining 19 pre-existing / cross-track `test:fast` failures | open | Catalogued in `docs/qa/regression-sweep-2026-12-18.md` §5 (highest user impact: `layout-popover-e2e` 1440×900 `version-picker-btn`/`hdr-mode` overlap) |

## Open decisions (with recommendation)

- **Legacy E2E tests (`public-landing-e2e`, `built-app-smoke`, `layout-popover-e2e`) vs centered Welcome modal:** Recommend adding a small `dismissWelcomeIfOpen(page)` helper in those 3 suites rather than weakening the first-run Welcome modal for real planners.
- **`ribbon-menus` vs `.import-panel` z-index (`520`):** Recommend setting `.ws-mdd` above `.import-panel` (or lowering `.import-panel` to `z-index: 90` below `.gtop: 95`) so header menus always open above the import summary card.

## Not checked

- Signed-in owner browser session (owner password is kept private in `~/.config/solvarium/desk-admin-2026-12-06.txt` and never read out by agents; signed-in API parity is covered by `test:server-rs` `1518/1518`).
