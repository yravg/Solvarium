# yravg UI A1, vendored

Plain copies of the uiux catalogue source for template A1, so pages reuse its code. Do not edit them: align a page through its own CSS (`src/projects/projects-home.css` is the pattern).

- Source repo: `E:/dev/yravgUIUX` (site https://uiux.yraveragehub.io, no `tpl` parameter or `?tpl=A1`), folder `src/own`, commit `a86681b5de28c47e14abcb3d55d4caaa3d671593`.
- Copied unchanged, same relative paths: `_shared.tsx`, `screens/app-shell.tsx`, `screens/folder.tsx`, `screens/files.tsx`.

## The only additions

One export line at the end of each file whose CSS is a private const: `screens/files.tsx` `export { CSS as FILES_CSS };`, `screens/folder.tsx` `export { CSS as FOLDER_CSS };`. The shell's CSS already has `useShellCss()`.

## Re-sync

From `app/`, with `O=E:/dev/yravgUIUX/src/own` and `V=vendor/yravg-a1`: copy each file above from `$O` to `$V`, append the two export lines, update the commit here, then run `test-projects-ui`, `test-demo-ui`, `test:design-tokens` and `test:singlefile-size`.

## Using the pieces

- A wrapper with class `yr-app-shell` carries the shell CSS. The page overrides its layout and tokens, because the app keeps its own rail: `AppShell` is not used, and tree shaking drops it with the sample data.
- `Tabs` and `Menu` take no `data-testid`: `ProjectsHome.jsx` `Tagged` sets them on the DOM after render.
- Licence: the A1 screens are the catalogue's own code, same repo and terms as `vendor/yravg-b1`.
