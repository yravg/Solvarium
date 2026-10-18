---
name: feature-standard
description: Use when building or changing a JavaScript / React feature, a pure logic module, a window, tab or panel, or any UI / UX work in app/. Applies the Rust-grade standard (contract first, pure core, typed results, determinism, hand-computed tests, a11y and i18n gates) so the feature can later move to Rust unchanged.
---

# Feature standard (JS, React, UI / UX)

Write every feature as if its core will be ported to Rust next month: then the port is a translation with a golden file,
not a redesign.

## 1. Contract first

Before code, write down in the module header (`//` block at the top of the logic file):
- input: the exact JSON shape it reads (project fields, options), units (working days, minutes, hours, currency);
- output: the JSON shape it returns, key order, what blank / `null` / `0` mean;
- refusals: inputs it does not handle and the error it returns;
- source of the rule: Spider / P6 help topic, the owner's export evidence, or `ASSUMED:` with the reason.

## 2. Pure core, thin view

- Logic in a pure module under `app/src/<area>/logic/` or `app/src/analysis/...`: plain data in, plain data out. No React,
  no DOM, no `localStorage`, no `fetch`, no `Date.now()`, no `Math.random()` inside the core.
- The view (`views/*.jsx`, workspace windows) only renders values computed by the core (`renderVals` / `v`, window
  descriptors per `docs/WORKSPACE.md`). A view never computes a number a report or export also shows.
- JSON in / JSON out at the boundary: no class instances, Sets or functions in the result (Rust's serde must read it).

## 3. Typed results, visible errors

- Return `{ ok: true, value }` / `{ error: '<short sentence>', unsupported?: true }` or a result object with a `warnings`
  list; do not throw on user input. The view shows the error text to the user.
- Validate at trust boundaries (file import, `/api`, chat-model arguments through `normalizeArgs`). Never cut: input
  validation, undo / version save, security checks, accessibility, errors the user can see.

## 4. Deterministic

- Same input = same output on every OS and locale: seeded RNG (`mulberry32`), stable sorts with a full tie-break, no
  iteration over object keys whose order you did not set, `Intl` / `toLocaleString` only in the view.
- Maths that must match across OSes: no `Math.pow` with a fractional exponent (use `dpow` from `src/workspace/logic/npvIrr.js`), round with the module's own helper.
- Chained React `setState` uses the functional form (`HANDOFF.md`, React 18 batching).

## 5. Tests

- Failing test first: `app/scripts/test-<topic>.mjs`, synthetic project, numbers hand-computed in a comment, PASS / FAIL lines,
  exit 1 on failure. Wire it per `rust-test-compile` (package.json + ci-suites.mjs + test.yml).
- Where the original tool's files carry the value: a gate against the owner's exports that SKIPs without the env vars.
- A core likely to move to Rust: write its cases in a `golden-<topic>.mjs` shape (labelled cases, input + output JSON) so
  `gen-engine-golden.mjs` can import it later unchanged.
- UI: a Playwright smoke `app/scripts/test-<topic>-ui.mjs` against the dev server (`UI_URL`, default :33033), `NOT_IN_CI`
  with the reason when it needs a server. Use `data-testid` on every control a test or tour step clicks.

## 6. UI / UX rules

- Accessibility: every control has a label or `title=`, keyboard reachable, visible focus, contrast from the theme tokens.
  Gates: `node scripts/test-a11y-i18n.mjs`, `test-a11y-ui.mjs` / `test-a11y-audit-ui.mjs` (dev server).
- i18n: no literal UI text in JSX; strings in `app/src/i18n/ws/` for every language. Gates: `node scripts/test-jsx-literals.mjs`,
  `node scripts/test-i18n-parity-rows.mjs`.
- Design system: colours and spacing from the tokens in `app/src/styles.css` (kept equal to `workspace/logic/a11y.js`), brand in
  `docs/brand/`. No new hex values in components. Follow the existing window / tab pattern before inventing one.
- UI strings are normal product English, short. Errors say what happened and what to do.
- A user-visible change gets a What's new entry (`card-labelling`) with a tour step that points at a real `data-testid`.

## 7. Ready to move to Rust

A feature is port-ready when: its core is one pure module with a written contract, all randomness seeded, every output
JSON, every refusal typed, and a labelled case set exists. The port then follows `rust-dev` (golden from this JS, Rust equals
it, wasm wrapper, engineApi fallback) with no change in behaviour.

## Client data

Activity / WBS / risk codes, project and client names and file names from the owner's files never go in tracked files,
tests, screenshots in the repo, What's new text or commits. Demo and synthetic projects only.

Enforced, not trusted: `bash tools/install-hooks.sh` once per clone installs `tools/hooks/commit-msg`, which runs
`node scripts/test-no-client-codes.mjs --commit <msg>` on the message and the staged added lines and refuses the commit on a hit.
Never bypass it with `--no-verify`. A hit means rename to a generic label (activity X1, run a), never add the code to an allow list.
A client code that reached a pushed commit needs a history rewrite (owner approval, backup bundle first), so stop it here.

## Commands (this machine, from `app/`)

```bash
node scripts/test-<topic>.mjs                    # your suite
node scripts/run-suites.mjs                      # npm test (the FAST gate)
node scripts/test-ci-suites.mjs && node scripts/check-dead.mjs
node node_modules/vite/bin/vite.js build         # npm run build
node scripts/test-<topic>-ui.mjs                 # UI smoke, dev server on :33033 (start.bat)
```

## Done means

- Contract header written; core pure; view only renders.
- Hand-computed suite failed first, passes now, wired in CI; area suites and the FAST gate green.
- a11y + i18n gates green for UI work; UI smoke run and passing (or reported as not run, with why).
- No client data; What's new / registry updated for user-visible work; own diff reviewed for bloat.
- Committed with the card footer, pushed; every server or browser you started is stopped.
