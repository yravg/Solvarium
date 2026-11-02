# yravg UI B1, vendored

Plain copies of the uiux catalogue source, so pages reuse its code instead of rebuilding it. Do not edit them: align a page with the app through a variable override in the page's own CSS (`src/projects/projects-home.css` is the pattern).

- Source repo: `E:/dev/yravgUIUX` (site https://uiux.yraveragehub.io), folder `src/own`, commit `a86681b5de28c47e14abcb3d55d4caaa3d671593`.
- Copied unchanged, same relative paths: `_shared.tsx`, `_affect/app-shell.tsx`, `_affect/button.tsx`, `_affect/filter-menu.tsx`, `_affect/glass-folder.tsx`, `_affect/icons.tsx`, `_affect/screen-stage.tsx`, `_affect/setup-guide.tsx`, `screens/files.t1.tsx`.

## The only additions

The CSS of the shell and of a screen is a private const, injected only by `AppShell` or the screen. Pages do not use `AppShell` (the app keeps its own rail), so each file gets one export line at its end:

- `_affect/app-shell.tsx`: `export { APP_SHELL_CSS };`
- `screens/files.t1.tsx`: `export { CSS as FILES_CSS };`

## Re-sync

From `app/`, with `O=E:/dev/yravgUIUX/src/own` and `V=vendor/yravg-b1`: copy each file above from `$O` to `$V`, append the two export lines, update the commit here, then run `test-projects-ui`, `test:design-tokens` and `test:singlefile-size`.

A new page copies only what it imports and adds its screen's CSS export the same way. Tree shaking drops `AppShell`, `FilesScreen` and the sample data, so an unused file costs nothing in the bundle; it must only exist for the import to resolve.

## Using the pieces

- `.ui-as` must wrap the page: `useCss('ui-app-shell', APP_SHELL_CSS)` from `_shared.tsx`, and `useCss` for the screen's CSS.
- `@container ui-as-main` rules need an element with class `ui-as-main`, so a page keeps that wrapper and resets its margin and border.
- The pieces take no `data-testid` and hold English `aria-label`s: `ProjectsHome.jsx` `Tagged` sets them on the DOM after render. The labels inside `FilterMenu` stay English.
- `TemplateCard` has no `onClick`: put it on a wrapper, the click bubbles and the inner button keeps the keyboard.
- The source targets React 19. Here (React 18) `<style href precedence>` is not hoisted, so `Button`, `GlassFolder` and `FilterMenu` render one `<style>` per instance. It works; browsers share the parsed sheet. Upgrading to React 19 removes it.

## Atom layer

`src/design/ui` uses these too, same commit, copied unchanged: `_affect/segmented-control.tsx`, `components/billing-schedule.t1.tsx`, `components/stepper-form.t1.tsx`, `components/usage-meter.t1.tsx`, `components/data-table.t1.tsx`, `screens/evals.t1.tsx`, `screens/analytics.t1.tsx`. `atoms.css` is generated from their CSS and `button.tsx`, `app-shell.tsx`, `setup-guide.tsx` by `scripts/gen-b1-atoms.mjs` (do not edit it); `test:b1-atoms` holds every declaration to its source. After a re-sync run the generator, then that suite.

`segmented.css` is the `SEGMENTED_CSS` block of `_affect/segmented-control.tsx`, whole and unchanged, written by `scripts/gen-b1-atoms.mjs` and held equal by `test:b1-atoms`. On React 18 the piece mounts that block once per control, which recalculates the page, so `src/design/ui/segmented.jsx` drops the element and the sheet loads once. No vendored file is edited.

## Converted for React 18

`components/dropzone.t1.jsx` (Home tab Dropzone, HOM-027, used by `src/views/HomeDrop.jsx`) is `src/own/components/dropzone.t1.tsx` of the same commit (snapshot: `docs/design/home-tab-canvas/b1-src/own/components/dropzone.t1.tsx`), converted to plain JSX for React 18.3.1: types removed, the React 19 `<style href precedence>` replaced by `useCss` from `_shared.tsx`, and one optional `say(key, vals)` prop so its text can be translated (the source's English stays the default). Its header lists every change. The colours are mapped to app tokens in `src/views/home-page.css`. Re-sync: convert the new source the same way, then run `test:home-drop` and `test-home-tab-ui`.

## Licence

The `_affect` pieces derive from affectUI. `E:/dev/yravgUIUX/src/affect/vendor/LICENSE`:

MIT License

Copyright (c) 2026 Florian Höller (adfects)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
