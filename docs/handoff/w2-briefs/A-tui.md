Read /private/tmp/claude-501/s/391497355806/scratchpad/worker-rules.md first and follow it exactly. Your name: w2-tui.

Task: port Clausarium dfc1ce01 "make interactive TUI menu options clickable in HomeCliTerminal". When a Claude Code / Codex CLI session in Solvarium's Home CLI Terminal shows a numbered menu (e.g. "❯ 1. Yes  2. Yes, and don't ask again  3. No"), the options appear as clickable buttons; a click sends the right keys (the digit, or arrow keys + Enter as upstream does) to the pty.
Read upstream: git -C /Users/ricodmarlon/Developer/github/yravg/Clausarium show dfc1ce01 (core/home-cli.js parser, HomeCliTerminal.jsx, home-cli.css, tests).
You own: app/src/views/HomeCliTerminal.jsx, app/src/views/useCliTerminal.js, app/src/views/home-cli.css, NEW app/src/workspace/logic/cliMenu.js (pure parser), NEW app/scripts/test-cli-menu.mjs (node unit), NEW app/scripts/test-cli-menu-ui.mjs (Playwright with a fake pty / stub stream that prints a menu, click an option, assert the bytes sent).
Also: drive one real session if `claude` or `codex` is on PATH: capture a real menu screen text into the unit test as a fixture (no client data). Say in the report if you could not.
