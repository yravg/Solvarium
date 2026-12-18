# Aside Usability Fixes, Addendum & Re-test Fixes (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/aside-usability-fixes.md` first. PRs `#136` (S1, S3, S4, S7), `#142` (addendum: permanent F-numbers on all screens/tabs + jargon help links), and the Aside re-test fixes PR (N1–N5 + S7 leftover) are merged to `main` and deployed to `https://solvarium.tail314bf8.ts.net`. Next step: none for S1/S3/S4/S7/addendum/N1–N5; S2/S5/S6 remain for owner design review. Checks: `node app/scripts/test-aside-retest-fixes.mjs`, `node app/scripts/test-aside-usability-fixes.mjs`, `npm run test:rules`, `npm run typecheck`, `npm run test:design-tokens`, `npm run build`, `cargo test --release -p solvarium-server`, `cargo clippy --release -p solvarium-server --all-targets -- -D warnings`.

## Status

| Item | State | Evidence |
|---|---|---|
| S1: Public `/help` & `/howto` routes (Rust + Node + Caddy) | done | PR `#136` (`7dd9225d2`); `302 -> /docs/` signed out, `302 -> /?r=220` signed in |
| S1: Always-visible Help menu + `/login` public Help/Demo links | done | PR `#136` (`7dd9225d2`); `HelpMenu` outside `.hdr-right-extras` exposing F220, F221, Glossary, Start Here, Tours, `/docs/` |
| S1/S4: Centered Welcome modal (out of right chat column) | done | PR `#136` (`7dd9225d2`); `.po-welcome-backdrop` + `.po-welcome-modal`, `.po-dock` anchored left |
| S3: Plain-English F9 toast + F10 report parity + tooltips + `% complete type` hints + `wd` expansion | done | PR `#136` (`7dd9225d2`), PR `#142` (`43902d966`) |
| S4: Landing CTAs (`Try the demo`, `Getting started`, `How-to guides`) + `ProjectsHome` demo button | done | PR `#136` (`7dd9225d2`) |
| S7 + leftover: `schedmate.*` -> `solv.*` migration deletes old keys + local backup byte-budget cap (`360 KB`) | done | `app/src/util/storageMigrate.js` (`MIGRATED_FLAG = solv.storageMigrated.v2`, `pruneLocalBackupBudget`), `app/src/workspace/logic/versions.js` |
| Addendum (1): Permanent F-numbers visible on all top tabs & windows | done | PR `#142` (`43902d966`); `tabFNumbers.js`, `Header.jsx`, `ViewTabs.jsx`, `WindowHost.jsx` |
| Addendum (2) + N1: Interactive hover/focus `TermPopover` with plain meaning + clickable Glossary & Guide links | done | `app/src/help/TermPopover.jsx`, `termInfo.js`, `termPopover.css`, wired into `GlossaryHint`, `Ribbon`, `CalcIndicator`, `ValidationTab`, `General`, `ParityBadge`, `Shell` |
| N2: Clean spacing/punctuation, no mid-word truncation, plain-English "P6 date check (parity)", deduplicated `FavToast` | done | `UnsavedBanner.jsx`, `Shell.jsx`, `Favs.jsx`, `en.json` |
| N3: Single unified duration formatter (`<n>d` cells + `Duration (working days)` header) | done | `app/src/util/durationFormat.js`, `F10DgResult.jsx`, `F06Window.jsx`, `c04.json` |
| N4: Fresh `/demo` exposes visible `How-to Center (F220)` & `Practice lessons (F221)` in Header + SimpleTopBar | done | `Header.jsx` (`hdr-demo-howto`, `hdr-demo-lessons`, `hdr-help-f221`), `SimpleTopBar.jsx` (`planner-help-f220`, `planner-help-f221`) |
| N5: `/help` & `/howto` keep current workspace (or `/demo` / no-project context), never hijack to last account project | done | `tabIsolation.js` (`resolveBootTarget`), `engine-rs/crates/solvarium-server/src/main.rs`, `deploy/serve.mjs` |

## Open / Out of scope

- **S2, S5, S6** (navigation redesign, ribbon tab renaming, moving report panels): intentionally excluded per task scope; reserved for owner design review.
