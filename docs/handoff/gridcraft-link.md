# Handoff: GridCraft shared with yraverageMilestone (live state)

Roadmap: `docs/roadmap/gridcraft-link.md`. Canvases: XLG https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo, EXT
https://claude.ai/artifact/4LsydRnLxYTuJM2WPQzaFv. Milestone repo: `E:/devSchedule/yraverageMilstoneV2`.

| Step | State | Evidence |
|---|---|---|
| Roadmap, handoff, update rule in both repos | done | this commit, Milestone CLAUDE.md |
| 1 Find it (F127 keyword) | done | b5c2723ce on yravg/gc-mount |
| 2 Pin bot | done, unmerged | Milestone yravg/gc-pin 9dfcdf6; workflow never run |
| 3 First pin update | blocked: owner | Milestone yravg/gc-pin-update 381e290, tests pass, needs push and merge |
| 4 Solvarium build from the pin | done | 29470fbe2; CI artifact job not built |
| 5 Mount window F182 | done | 29470fbe2, test:gridcraft 43, browser run |
| 6 Same sign-in | partial | d3e088d1b design, ac46c42ce Solvarium module; auth.mjs wiring and Milestone side open |
| 7 Cross-product files | partial | f76d50762 button, hidden until tickets are live |
| 8 Main app entry | done | Plan ribbon, Project cluster, test:gridcraft |

Owner answered all three questions on 2026-11-01: see the roadmap.

## Work per canvas, so nothing is lost (checked 2026-11-01)

XLG, live state `docs/handoff/xlg-addin-host.md`: every step done, F144 and F114-F160, field, contract row 14, demos.
Open: CSP for OCR on the VPS; design-board codes in about 30 tracked files, possibly client data.

EXT, live state `docs/handoff/extensions-community.md`: P0-P7 on main. Open: PLG-020 self-navigation gap; solv.ext, solv.store and
solv.book bridge tools wait for the solv-bridge session; desktop sidecar does not bundle /mcp; COM-005 has no status producer.

Register gaps found: EXT was missing from `docs/references/design-canvases.md` (row added). XLG register shows version `1792590628-e3a2`
and 76 boards, but the live version is `1793531965-7a82` with 99 published files. Live EXT is `1793531681-9c4f` with 33. Nobody has
yet compared those newer boards with the PRDs, so boards added after the register may have no card.

Sessions that touched these canvases (Orca search, resume by id):

| Session | Topic | Last seen |
|---|---|---|
| 60bea2b4 | Yravg UI enterprise UX revamp | 2026-11-01, active |
| b841e0e3 | Figma file upload, XLG shots | 2026-10-27 |
| e91a21c1 | MCP and CLI development | 2026-10-26 |
| f5afe049 | Enterprise-ready feature development | 2026-10-26 |
| 3c2b2a41 | zzTakeoff plugin platform | 2026-10-25 |
| dc8a53d7 (Milestone repo) | Milestone main push, GridCraft for Solvarium | 2026-10-24 |
| 8b426ecb (Milestone repo) | Crafts port | 2026-10-22 |

Known failures: none. Accepted workbooks stay in F182, not written to the schedule.

XLG boards named in no PRD doc (name search, 2026-11-01): DeckPreview ExportCenter FormulaTrace NameManager NtpMilestones ReportBuilder ReportPreview ResolveBreak RevisionCompare ScenarioChat ScenarioCompare SequenceRules SimopsBoard SyncGantt TransitCalc VesselMap VesselUtilisation WeatherWindows WorkbookViewer WritebackDiff.

Next step: owner pushes the Milestone pin; wire tickets. Tracker: docs/tracker/features.json.
