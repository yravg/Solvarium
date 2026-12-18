# Aside Usability Fixes & Addendum (2026-12-18)

## Continue prompt

> Repo `yravg/Solvarium`, branch `main`. Read `docs/handoff/aside-usability-fixes.md` first. PRs `#136` (S1, S3, S4, S7) and `#142` (addendum: permanent F-numbers on all screens/tabs + jargon help links) are merged to `main` and deployed to `https://solvarium.tail314bf8.ts.net`. Next step: none for S1/S3/S4/S7/addendum; S2/S5/S6 remain for owner design review. Checks: `node app/scripts/test-aside-usability-fixes.mjs`, `npm run test:rules`, `npm run typecheck`, `npm run test:design-tokens`, `npm run build`, `cargo test --release -p solvarium-server`, `cargo clippy --release -p solvarium-server --all-targets -- -D warnings`.

## Status

| Item | State | Evidence |
|---|---|---|
| S1: Public `/help` & `/howto` routes (Rust + Node + Caddy) | done | PR `#136` (`7dd9225d2`); `302 -> /docs/` signed out, `302 -> /?r=220` signed in |
| S1: Always-visible Help menu + `/login` public Help/Demo links | done | PR `#136` (`7dd9225d2`); `HelpMenu` outside `.hdr-right-extras` exposing F220, Glossary, Start Here, Tours, `/docs/` |
| S1/S4: Centered Welcome modal (out of right chat column) | done | PR `#136` (`7dd9225d2`); `.po-welcome-backdrop` + `.po-welcome-modal`, `.po-dock` anchored left |
| S3: Plain-English F9 toast + F10 report parity + tooltips + `% complete type` hints + `wd` expansion | done | PR `#136` (`7dd9225d2`), PR `#142` (`43902d966`) |
| S4: Landing CTAs (`Try the demo`, `Getting started`, `How-to guides`) + `ProjectsHome` demo button | done | PR `#136` (`7dd9225d2`) |
| S7: One-time `schedmate.*` -> `solv.*` `localStorage` migration | done | PR `#136` (`7dd9225d2`); `app/src/util/storageMigrate.js` called at boot in `main.jsx`, legacy keys preserved |
| Addendum (1): Permanent F-numbers visible on all top tabs & windows | done | PR `#142` (`43902d966`); `tabFNumbers.js`, `Header.jsx` (`hdr-screen-fid` + `document.title`), `ViewTabs.jsx`, `WindowHost.jsx` |
| Addendum (2): Jargon chips linked to Glossary & Guides 14/15/16 | done | PR `#142` (`43902d966`); `Ribbon.jsx`, `CalcIndicator.jsx`, `General.jsx`, `ValidationTab.jsx` |

## Open / Out of scope

- **S2, S5, S6** (navigation redesign, ribbon tab renaming, moving report panels): intentionally excluded per task scope; reserved for owner design review.
