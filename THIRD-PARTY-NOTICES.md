# Third-party notices

Solvarium includes third-party software, fonts, marks and reference materials. Those items remain subject to their own licences and notices. The Solvarium source code is licensed under Apache-2.0 in `LICENSE`, except for the separately licensed Brand Assets described in `LICENSE-BRAND.md`.

This file is the repository-level index. The linked notice files contain the applicable attribution and licence terms.

## Bundled software and packages

- **Node.js production dependencies**: `app/THIRD-PARTY-NOTICES.md` is generated from `app/package.json` and the production dependency closure. It lists each package, version and licence, and points to the vendored licence files included in `app/`.
- **Rust dependencies**: the workspace dependency graph is recorded in `engine-rs/Cargo.lock` and each crate's `Cargo.toml`. Each dependency keeps the licence stated in its published package metadata. Distribution builds must include any notices required by those licences.

## Vendored components

- **tsmpp**: `app/vendor/tsmpp/LICENSE` and `app/vendor/tsmpp/NOTICE.txt`. MIT licence. Source: https://github.com/Tensor-Estate/tsmpp.
- **Tutorial stage kit**: `app/src/tutorials/stage/kit/LICENSE`. MIT licence, Copyright (c) 2026 Benji Taylor.
- **Provider marks**: `app/src/views/settings/marks/NOTICE.md`. The lobehub provider icons are MIT-licensed; the marks remain the property of their respective owners.

## Fonts and visual material

- **Site fonts**: `site/public/assets/fonts/OFL.txt`. IBM Plex Sans, IBM Plex Mono, Plus Jakarta Sans and Space Grotesk are used under the SIL Open Font License 1.1.
- **OpenXER reference screenshots**: `docs/design/p6-openxer-canvas/NOTICE-openxer.md`. Copyright (c) 2026 The OpenXER Contributors, used under the MIT option of the MIT/Apache-2.0 dual licence for design reference only.

## Attribution and pattern notices

- **Orca settings patterns**: `NOTICE-ai-capabilities.md`. Orca is Copyright (c) 2026 Lovecast Inc., MIT licensed. No Orca source code was copied.
- **Motion tooling**: `marketing/motion/NOTICE.md`. huashu-motion and take-one are MIT licensed and are used from pinned upstream revisions.

For any dependency or asset not listed above, its licence and notice remain in the file, package metadata or upstream project supplied with that material.
