# Contributing to Solvarium

Thank you for your interest in contributing to **Solvarium** (`https://github.com/yravg/Solvarium`).

## Development Setup

1. Use **Node.js 24** (see `.nvmrc`) and **Rust 1.99+** (see `engine-rs/Cargo.toml`).
2. Clone and install frontend dependencies:
   ```bash
   git clone https://github.com/yravg/Solvarium.git
   cd Solvarium/app
   nvm use
   npm ci
   ```
3. Start the local dev server:
   ```bash
   npm run dev
   ```

## Clean-Room & Data-Privacy Policy

All contributions to `yravg/Solvarium` **must** obey the clean-room policy:

- **Never commit real/client schedules or private data** (client names, project codes, emails, credentials, or private chat/audit exports).
- **Never commit official third-party demo/sample projects** from Primavera P6, Spider Project, Microsoft Project, or other commercial scheduling applications.
- New demo schedules, fixtures, and tutorials must be **Solvarium-authored** or **clean-room synthetic** (generated deterministically by scripts in `app/scripts/` or specs in `app/src/demos/`).
- Optional regression tests that verify parity against private or official third-party corpora must be gated on `SOLVARIUM_PROJECT_DIR` / `SCHEDMATE_LIBRARY_DIR` (or `AIRL_P6_DIR` / `AIRL_SPIDER_DIR`) so public CI passes with zero external fixtures.

## Pull Request Checklist

Before opening a pull request targeting `main`, run the verification gates for the areas you changed:

```bash
# Frontend & JS gates (from app/)
npm run test:rules
npm run typecheck
npm run test:design-tokens
npm run test:clean-room-demos
npm run test:demo-files
npm run build

# Rust engine gates (from engine-rs/, if Rust code was touched)
cargo test --release
cargo clippy --release --all-targets -- -D warnings
```

- Keep pull requests focused and include a short `Evidence:` summary in your commit/PR description showing the exact verification commands and results.
- Follow the design-token rules in `docs/rules/RULES.md` (no raw hex colors or un-tokenized styles outside the token files).
- Do not hand-edit generated files or `docs/statecharts/`.
