# Materials

- `assets/captures/riverside-dcma14-id-checks.png` (2034 x 848, deviceScaleFactor 2): Solvarium's strict DCMA 14 table on the Riverside Depot sample (the engine's own synthetic sample), app language Bahasa Indonesia. Taken 2026-11-15 by `../capture-id.mjs` on a private dev server (port 33142, empty library, no P6 folder), masks as in `tools/capture.mjs`. The column headers ("Hasil", "Cek") are Indonesian; the check names and reasons stay English because the app keeps them in English (`app/src/analysis/quality/dcma14.js`). The film uses the header, the "DCMA 14 (DCMA-EA PAM 200.1)" band and rows #11, #13, #14 cut and laid at 2x; #13's reason is cut at its "·" onto two lines.
- `assets/brand/solvarium-mark.svg`: the real mark (app/public/favicon.svg), shown whole.
- Inter (variable), the app's typeface. Colours from `assets/brand/brand.css`.
- Counts 9 / 1 / 1 / 3 are Riverside Depot's strict DCMA 14 result (claim C23), the same project as the capture; the quoted sentence is the app's own Indonesian string `quality.sc_how_nc` (app/src/i18n/id.js line 3008, claim C18).
