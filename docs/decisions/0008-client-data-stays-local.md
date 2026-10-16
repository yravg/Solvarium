# 0008 Client schedules and fixture names never enter the repo

- Status: accepted (standing rule)
- Source: docs/architecture/architecture.md "Client data policy"; STATE.md "Rules that bit us"

## Decision
Client schedules stay in their own folders, listed in gitignored `app/library.local.json`; the Projects tab opens them in place through the dev/preview server. Fixture file names live in gitignored `app/scripts/fixtures.local.json`. Tests that need real exports read `AIRL_P6_DIR` / `AIRL_SPIDER_DIR` and SKIP without them. Client names, user names and addresses never enter tracked files.

## Consequences
CI never runs the real-export gates; a green skip is not proof (see the "Not proven" lists in STATE.md).
