# Solvarium public site

The marketing landing page for Solvarium, aimed at Indonesian and top-tier EPCI project-controls teams, led by privacy and data security. Static HTML, CSS and JS: no build step, no dependencies, and **no request to any other domain** (the page counts its own third-party requests live and shows the number).

Design world: lock-out / tag-out. The schedule is an isolated energy source, your team holds the key, the AI (Skedy) may request a permit and only a person signs it. Product truth: [PRODUCT.md](PRODUCT.md). Direction contract: `.impeccable/surfaces/index-html.md`. Mascot sheet: [docs/brand/skedy-sheet.html](../docs/brand/skedy-sheet.html).

## Run it locally

```bash
node site/serve.mjs
```

Serves `site/public/` on http://127.0.0.1:33140 with the same CSP and headers as production (`public/_headers`), so a CSP mistake shows up locally. `POST /` stands in for Netlify Forms: it logs the field names and answers 200, nothing is stored. In the Claude desktop app the preview entry is `solvarium-site`.

## One file to open or send

```bash
node site/bundle.mjs
```

Writes `site/out/solvarium.html` (about 300 KB) and `site/out/solvarium-privacy.html` (gitignored). CSS, scripts, fonts, favicon and Skedy are inlined, so the page opens with a double-click from disk or an email attachment, and still makes no request. Keep the two files in one folder for the privacy link. Opened from disk the form sends nothing and says so; demo requests come only through the hosted site.

## Check it

```bash
node site/check.mjs
```

Fails when any deployable file under `site/public/` references another origin (including protocol-relative `//host` and `wss://`), when the HTML carries inline style or script (the CSP would block it), or when a `data-i18n` key has no Bahasa Indonesia string. Run it before every commit that touches `site/`.

## Deploy

Any static host works; Netlify is set up:
- Netlify: new site, base directory `site`, no build command, publish `public` (`netlify.toml`): only `site/public/` goes live, never these docs, the design contract or the dev scripts. `public/_headers` gives the CSP, HSTS and the rest. The demo form (`#demo-form`, `data-netlify`) becomes a Netlify Form: switch on form detection and an email notification for new submissions.
- Elsewhere: set `CONFIG.formEndpoint` in `public/assets/site.js` and add that endpoint's origin to `connect-src` and `form-action` in `public/_headers` (a new origin is a new privacy claim to defend).
- Once the domain is known: make `og:image` in `public/index.html` an absolute URL and add that origin to `ALLOW` in `check.mjs`.

## What the owner still decides

| Item | Where | Now |
|---|---|---|
| Contact email shown if sending fails | `CONFIG.contactEmail`, `public/assets/site.js` | empty |
| Prices (USD 1,200 seat, 9,000 team, from 48,000 enterprise, 6,000 pilot) | `public/index.html` pricing, `public/assets/i18n.js` `pr.*` | proposed, labelled indicative |
| Privacy notice wording | `public/privacy.html` | draft, have counsel read it |
| Regulation lines (UU PDP, PP 33/2026, Permen ESDM 7/2019, TKDN) | `public/index.html` security and FAQ | from law-firm briefings, not legal advice |
| Bahasa Indonesia copy | `public/assets/i18n.js` `id` | written for this page and AI-proofread; have a native reader check it |

## Truth rules (do not break)

Every claim on the page matches the repo truth sheet in [docs/handoff/public-site.md](../docs/handoff/public-site.md). Never add customers, logos, testimonials, certifications (no ISO 27001 / SOC 2 today), "encrypted at rest", "Office add-in", "signed installers", SAML, or a P6 / Spider figure presented as our own measurement. The P6 312 d and Spider 249 d benchmark figures are PlanLab's published reference and are labelled so.

## Files

Only `public/` deploys.

| File | What |
|---|---|
| `public/index.html` | the page, English in the markup, `data-i18n` keys for Bahasa Indonesia |
| `public/assets/site.css` | the lockout-board world: tokens, tags, cable, lockbox, all sections |
| `public/assets/site.js` | language switch, live privacy meter, lock intro, tag physics, scroll cable, engine stage, permit demo, race, form |
| `public/assets/i18n.js` | Bahasa Indonesia strings and the strings built in JS |
| `public/assets/skedy.svg`, `skedy.css` | Skedy the mascot and its six poses (wave, key, think, plan, secure, cheer) |
| `public/assets/og.png` | share image (a screenshot of the hero; provenance embedded) |
| `public/assets/fonts/` | Space Grotesk, IBM Plex Sans and Mono, the app's own OFL subsets |
| `public/privacy.html` | privacy notice for the demo form, EN + ID |
| `public/_headers`, `public/robots.txt`, `netlify.toml` | hosting |
| `serve.mjs`, `check.mjs` | local preview and the guard (not deployed) |
| `PRODUCT.md`, `.impeccable/` | product record and design contract (not deployed) |
