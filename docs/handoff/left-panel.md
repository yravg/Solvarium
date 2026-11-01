# Left panel favourites and Quick favourites (handoff)

Roadmap: `docs/roadmap/left-panel.md`. Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k.
Code: `app/src/workspace/logic/favs.js`, `app/src/workspace/shell/Favs.jsx`, `favs.css`, `LeftRail.jsx`, `QuickPins.jsx`. Strings: `app/src/i18n/ws/favs.js`. Tests: `test:favs`, `test:favs-ui` (UI_URL).

Updated: 2026-11-01.

| Step | State | Evidence |
|---|---|---|
| 1 Quick on the title row | done | `c7c9369fc`, `test-ribbon-menus`, `test-v3-quick-ui` |
| 2 to 9 | done | `d1316c722`, `test:favs`, `test:favs-ui`; `test-v3-nav-ui`, `test-ws-w1-ui`, `test-pl2-overlay-ui`, `test-ribbon-menus`, `test-craft-shell` pass |
| Deploy | done | `2c19ee83a`, GitHub deploy run 41260705328 |

Behaviour decided on the way:
- A favourite opens with `app.wsOpen(id, props, 'dock-left')`, so every feature works with no short form. A short form can still replace it, one feature at a time.
- When a favourite takes the left panel the open Navigator steps aside; it comes back when the favourite's second click empties the dock. Closing with the window's own X does not bring it back; the Navigator tab does.
- All features unfolds the groups in the rail (it was a menu on the canvas before version 18), which keeps drag, Alt+digit, badges and the rail context menu unchanged. The choice is `panels.rail.groups`.
- Quick pins of a template live in `schedmate.favs`, not in the ribbon preference: its 8 pin cap belongs to `ribbonPref.js`, held by the toolbars session.
- A user with saved pins stays on them ("My pins"); only a user who never pinned starts on the Spider toolbar.

Open questions: owner checks the icon order against Spider.

Known failures: ribbon suites only, listed at https://claude.ai/artifact/A1wbNdgyDUz8UiyAntgAa2. `test-ws-w2-ui` passes on a clean copy and on the working copy; two earlier failures were load flakes.

Records for the Hub (no connection on 2026-11-01; create these cards when it is back, then attach the commits):
- Left panel favourites: icons, hover card, dock click, templates, star, suggestion.
- Quick favourites on the title row with templates.
- All features fold in the rail.

Next step: owner reviews the live site.
