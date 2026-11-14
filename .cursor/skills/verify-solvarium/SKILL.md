---
name: verify-solvarium
description: Drive Solvarium in a browser and prove a screen with Bombadil or the e2e smoke. Use when a change is visible in the scheduling app.
---

# Verify Solvarium

The app is the Vite dev server on port 33033. Production is a separate host. Do not drive production.

## Launch

From `app/`, if nothing is listening:

```bash
npx vite --port 33033 --strictPort --host 127.0.0.1
```

Ready means `curl -sf http://127.0.0.1:33033` succeeds and a browser shows `.gtop`. `npm run test:ui-props` starts the server itself when `UI_URL` is unset, and stops the process it started.

## Doctor

```bash
curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:33033
```

A 200 is worth driving. Two servers on 33033 are not. Do not start a second one.

## Drive

The 45 second property run:

```bash
cd app && npm run test:ui-props
```

The one-path smoke, with the server already up:

```bash
cd app && UI_URL=http://127.0.0.1:33033 npm run test:e2e-smoke
```

Bombadil's spec is `app/bombadil/specification.ts`. It is the package `@antithesishq/bombadil` (MIT). Do not copy the tool's source into this repo.

## Evidence

A passing run prints `Test finished after time limit!`. A failing run copies the trace to `app/bombadil/regressions/` and prints the reproduce command. Traces under `app/bombadil/out/` are gitignored. A regression trace is kept only after it still fails on the unfixed code and passes after the fix.

## Cleanup

`test:ui-props` kills the Vite process it spawned. Do not kill every `node` on the machine. Leave regression traces in place.
