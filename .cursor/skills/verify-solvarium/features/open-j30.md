# Open the J30 demo

The Projects screen lists a built-in J30 schedule. Opening it shows the version picker or the Gantt.

## Sub-features

- `open` shows the shell and opens the J30 card.

## How to get to it (user POV)

- Start the app and land on Projects.
- Click the J30 catalog card, then Just open.

## Driving it with the e2e smoke

Preconditions: the dev server is on `http://127.0.0.1:33033`.

- Open the demo. Run `cd app && UI_URL=http://127.0.0.1:33033 npm run test:e2e-smoke`. The log says `smoke: all passed` and the page shows the version picker or the Gantt.

## Gotchas

- The catalog card is not in the DOM until the Projects screen has painted. The smoke waits for it.
- Do not point this at a client file. J30 is generated in the repo.
