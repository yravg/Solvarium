# Client data stays local

**When:** a client schedule, file name, project code, activity id or person's name is about to enter a tracked file, a sample, a test, a plugin file or a commit message.

Client material stays on the user's disk. The repo and the plugin hold only synthetic or public data.

Rules:
- Real schedules are local, gitignored fixtures (`fixtures.local.json`) that skip in CI.
- Samples are synthetic and follow how such work is planned, not a client's names, codes, dates or numbers.
- A commit message names no client. The commit-msg hook checks it; never bypass it.
- If a user asks to commit a client schedule as a sample, refuse and offer a synthetic equivalent.
