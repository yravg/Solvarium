# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability, credential exposure, or private-data leak in **Solvarium** (`yravg/Solvarium`), please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories on `yravg/Solvarium` or contact the maintainer directly. Please include:

- A clear description of the issue and affected file(s) or endpoint(s)
- Minimal reproduction steps or proof of concept
- Any suggested remediation

## Data & Repository Safeguards

- `yravg/Solvarium` is a public repository that ships **only** clean-room synthetic demos and fixtures.
- Real/client project files, backups, and official third-party enterprise sample corpora are kept strictly out of this repository (stored in the private `yravg/Solvarium-project` repository and mounted locally via environment variables).
- Automated checks (`app/scripts/test-clean-room-demos.mjs`, `app/scripts/test-no-client-codes.mjs`, and `app/scripts/test-security.mjs`) guard against accidental commits of API keys, private keys, client project markers, or third-party enterprise demo files.
