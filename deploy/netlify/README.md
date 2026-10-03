# Netlify preview behind a login

Static build of the app at https://schedmate-preview.netlify.app, behind an email + password screen. A static site cannot protect itself,
so the check runs on Netlify's edge (`edge-functions/auth.js`, logic in `lib/authCore.js`) before any file is served: no valid session = the
login page (401); a right login sets a signed, HttpOnly, 7-day cookie. Without its three variables the site answers 503 and names the missing ones.

* Variables on the Netlify site: `AUTH_EMAIL`, `AUTH_PASS_HASH` (PBKDF2-SHA256, never the password), `AUTH_SECRET` (cookie signing key).
* New password: `node deploy/netlify/hash-password.mjs` prints a random password with its `AUTH_PASS_HASH` and a new `AUTH_SECRET`; set both on the
  site (Site configuration > Environment variables), redeploy. A new `AUTH_SECRET` signs everyone out.
* Update the site: `cd app && npm run build`, `deploy/netlify/stage.sh <folder>`, deploy that folder (never the repo root).
* The login rejects after a 0.9 s pause per wrong try; the edge keeps no counters, so use a long random password.
* Test: `npm run test:netlify-auth` (hashing, sessions, the edge function against a fake runtime).
