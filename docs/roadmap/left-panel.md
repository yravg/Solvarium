# Left panel favourites and Quick favourites (roadmap)

Goal: the left side of Solvarium reads like the Spider Project main window. Icons only by default, a click expands in the left panel, and templates cover the common kinds of work. Every feature, command id, testid and shortcut stays.

Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k, page "Left side and B1 assets". Handoff: `docs/handoff/left-panel.md`.

| Step | Acceptance |
|---|---|
| 1 Quick back on the title row | Quick shows label, pins, plus and chevron on the title row; stays when the ribbon folds |
| 2 Icons under Navigator | One column at the far left: Navigator, star, 20 coloured icons; no second strip |
| 3 Hover card | A name card slides out with the name and what a click does; off with reduced motion |
| 4 Click expands left | A favourite opens docked left, a second one joins as a tab, a second click closes; nothing floats; Ctrl+click floats |
| 5 Templates | 26, searchable, picked from the star; a pick shows Undo; each is customisable: rename, order, add, remove, Reset, Save as new |
| 6 Star everywhere | Feature lists, window title bars, the tab row |
| 7 Suggestion | Bottom right, 5 second bar, paused on hover; no click changes nothing |
| 8 Quick templates | QUICK chevron lists 5 templates; Spider toolbar is the default for a user who never pinned; a user's own pins stay |
| 9 All features | The groups fold behind one icon above the bottom panel icon; badges add up on it; Alt+digit still reaches them |

Open questions: the strip order and the launcher groups are read from a screenshot and `logic/navMode.js` (ASSUMED there); check against a real Spider screen.
