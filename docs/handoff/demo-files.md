# Demo files folders

## 2026-11-02, Demos shelf folders

Merged to main as c5af64529 and deployed live (run 41430936219). The Demos shelf shows three folders: Primavera P6 24.12 (13 xer), Primavera P6 25.12 (1 xer), Spider Project (38 sprj). Files ship in `app/public/uploads/demo-files/<folder>`, the list is `app/src/projects/demoFiles.js`, the UI is `DemoFolders.jsx`, the test is `test:demo-files` (fast gate and CI). Spider files open as Admin, no password. Seven sprj copies had the owner's Windows user name and a client folder path replaced by same-length text; `test-no-client-codes` allows only Spider's own demo names.

Live accounts: the live DB (/data/accounts.db) is separate from local; deploy never copies accounts. planner@gzsoffshore.com was created on live with `server/createAccounts.mjs` (sign-in not tested by us). Other accounts are probably missing on live.

Open: the CHANGELOG line waits for claim claude-chat-tab to release the file. Fast gate: only `test:acumen-risk-golden` is red, the 8 known open driver cells (evTotal 4, actRisk 4), not from this work.
