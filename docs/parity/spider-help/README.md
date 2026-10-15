# Spider help topic audit

`help-topic-audit-2026-10-15.md` compares every topic of the real Spider help (679 topics) with the app.

How it was made: `sp_eng.chm` was decompiled with `hh.exe -decompile <dir> sp_eng.chm`; each topic htm was read and checked against the code, the PRDs and `PARITY_RESUME.md`.
Statuses: DONE (with evidence path), PARTIAL, MISSING.

Re-run: decompile the chm again, list the topic files, and re-check each row against the code. When a row is closed, change its status to DONE and add the evidence path so this file stays true.
