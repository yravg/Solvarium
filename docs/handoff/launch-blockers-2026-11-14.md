# 2026-11-14, launch blockers checked

Go-to-market canvas (private artifact): https://claude.ai/artifact/HhuhxJHMmuqwd5ofnbHsvJ (ARR model, why-they-buy table, 24 ideas, 16-week launch Gantt, blockers).

## Done on branch `claude/peaceful-cori-1um9rm`
- Landing page trademark notice `landing.marks` (EN + ID, `data-testid="landing-marks"`): third-party names are their owners' marks, Solvarium is not affiliated or endorsed.
- `docs/brand/README-rebrand.md` section "Third-party names": wording rules for app, site and ads.
- `app/scripts/test-no-client-codes.mjs --history`: scans every commit message and changed file path on all refs with the same matcher as `--commit`. Old file contents are not read. SKIPs without owner files.
- Verified: synthetic repo with one planted activity code in one of three commits gives `FAIL <sha>: activity <code>`, exit 1; this clone without owner files SKIPs, exit 0; `--commit` unchanged. Fast gate and build: see the commit.

## Found
- Repo `yravg/yravgSolvarium` is private; full history 4,085 commits back to 2026-07-11 (the cloud clone is shallow by default: `git fetch --unshallow` first).
- Name: no SOLVARIUM filing found. SOLVARIS, USPTO serial 99733910, filed 2026-03-30, Class 42 AI SaaS (data assessment, analytics, conversation coaching), non-final office action with a response date of 2026-11-13. SOLVARI (reg. 7368064) covers solar panels, a different field. Needs an attorney's clearance opinion.
- Domains (RDAP, 2026-11-14): solvarium.com registered 2026-05-30, name servers at Atom.com (marketplace, likely for sale); solvarium.app registered (Cloudflare name servers, owner unknown); getsolvarium.com no record.
- Billing: Paddle provider exists (`server/billing/paddle.mjs`, D3), untested against a live sandbox. Keys: `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_ID_PRO`, `PADDLE_PRICE_ID_PLUS`, `PADDLE_ENV`.
- Windows signing: `desktop.yml` imports a base64 `.pfx` (`WINDOWS_CERTIFICATE`). Public CAs stopped issuing exportable code-signing keys in June 2023, so a new certificate needs a cloud signing service and a workflow change (Tauri `bundle.windows.signCommand`).

## Open (owner)
1. Check SOLVARIS in USPTO TSDR; get a clearance opinion for Classes 9 and 42 (US, Indonesia DJKI, Madrid); then decide the name and buy the domain.
2. Run `node scripts/test-no-client-codes.mjs --history` from `app/` on the owner machine before giving anyone repo access.
3. Paddle account, sandbox keys, test one checkout and webhook, then site review with the final domain, pricing, terms, privacy and refund pages.
4. Pick a Windows cloud signing service; then the workflow switch is a code task.
5. Release key: `node sidecar/release-sign.mjs keygen <file outside the repo>` (engine-rs/README.md, "Desktop app").

## Code-side prep (2026-11-21)

- **Paddle offline:** `npm run test:billing-providers` covers verify / parse / checkout transport with a fake host (no live account).
- **Paddle live:** `npm run test:paddle-sandbox` with `PADDLE_API_KEY` (+ `PADDLE_ENV=sandbox`) GETs `/event-types` on sandbox-api.paddle.com; SKIPs without the key. Still need a real checkout + webhook once the owner has the dashboard payment link.
- **Site:** `node site/check.mjs` — no external origins, no inline code, 262 keys translated.
- **Windows signing path (when the owner picks a cloud HSM):** public CAs no longer issue exportable `.pfx` (June 2023). Keep unsigned builds in CI. Replace the `WINDOWS_CERTIFICATE` base64 import in `.github/workflows/desktop.yml` with Tauri `bundle.windows.signCommand` that calls the chosen cloud signer (SSL.com eSigner / DigiCert KeyLocker / Sectigo / Azure Trusted Signing). Until then the existing step correctly skips without the secret.
- **macOS / release key:** unchanged; still need Apple secrets and `sidecar/release-sign.mjs keygen` outside the repo.
