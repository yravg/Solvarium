# Owner decisions, 3 Oct 2026

Answers from Enrico to the open items in `phases-0-3.plan.md` ("Decisions for Enrico") and in `prd-audit-2026-10-03.md`. Where the code could follow at once it has; the rest is listed as work.

| # | Decision | Answer | State |
|---|---|---|---|
| D1 | Hosting | Hostinger VPS with PostgreSQL | Decided. Code still on SQLite: port is open work. |
| D3 | Payment provider | Xendit for Indonesia, Paddle for international | Decided. Only the sandbox provider exists: integrations are open work. |
| D4 | Price, project limit, Team plan | Not answered; best recommendation taken (see "Defaults taken while the owner is away") | Taken as a default, to audit. |
| D9 | Support email | `nriico103@gmail.com` for now | Applied in `support.js`. Response targets are still the plan's drafts. |
| D10 | Legal texts | Best recommendation, supplied by the agent | Applied as `0.2-draft`. Needs counsel review before launch. |
| D11 | Header navigation | Option A, the grouped ribbon, chosen by the owner on 3 Oct | Applied: the default `header.nav` is `groups`; the flat tab row stays as `header.nav` `tabs`. |

Defaults taken earlier by the plan and still to confirm: D2 magic-link sign-in, D5 no trial, D6 synthetic CI fixtures, D7 tenant's own AI key, D8 account time zone for the weekly reset.

## D1: Hostinger VPS and PostgreSQL

This is the plan's own recommended default, so the plan stands. The gap is that `server/` runs on `node:sqlite` (migrations 001-011, `BEGIN IMMEDIATE` standing in for row locks).

Work:
1. Port the data layer to PostgreSQL: `server/db/migrate.mjs`, the `records`, `auth`, `plans`, `billing`, `usage` and `audit` modules, and `test-server*.mjs`. Estimate 2-3 days once the VPS exists. Keep SQLite for the local and test mode so the single-file build and CI need no database.
2. Add the parallel-import race test on real PostgreSQL (plan step 3.2).
3. Replace file backups with `pg_dump` plus the existing restore drill (`docs/ops/restore.md`, step 2.9).
4. Deployment already exists since PR #4: `deploy/` (Docker, Caddy with TLS, `deploy.sh` with rollback, last 3 releases kept), `.github/workflows/deploy.yml` (push to `main` goes to the `main` instance, the preview branch to `preview`) and `docs/ops/DEPLOY.md`. What is left is a PostgreSQL service in the compose files, its `pg_dump` backup, and pointing `server/` at it. The audit's "no deploy workflow" line for step 2.9 is out of date.

Needed from Enrico: the VPS plan, a domain, and SSH access for the deploy key. No credential goes in the repo.

## D3: Xendit and Paddle

Two providers behind the one billing interface (`server/billing.mjs`, `billing/checkout.js`), chosen by the buyer's billing country: Indonesia goes to Xendit in IDR, everyone else to Paddle.

Work:
1. A provider interface with `sandbox`, `xendit` and `paddle` implementations. The webhook handler stays idempotent and tolerant of out-of-order events, one signature check per provider.
2. Price list per currency (IDR and USD). This needs D4.
3. Tests with recorded sandbox payloads for each provider; add `test:billing` to CI.

Needed from Enrico:
- **Xendit:** a verified business account, and recurring payments enabled for the account. Confirm that with Xendit before building: not every payment method supports recurring billing.
- **Paddle:** seller approval. Paddle reviews the website, pricing page and legal pages, so the live domain and the legal texts below come first. Paddle is merchant of record and handles tax on its sales.
- Terms and Privacy already name both providers.

## D9: Support email

`SUPPORT_EMAIL` is now `nriico103@gmail.com` (`app/src/help/support.js`), used by the support form and its mailto fallback. It is a personal address and will be shown to every user. Move to a role address on your own domain (for example `support@<domain>`) when the domain exists: one constant to change, and the Contact lines in the six legal files.

Response targets are still the plan's drafts: blocker 4 business hours, major 1 business day, minor 3 business days, question 5 business days. Confirm or change them.

## D10: Legal texts

Replaced the placeholders with fuller recommended texts, English and Indonesian, version `0.2-draft`, effective 2026-10-03 (`app/src/help/legal/{en,id}/{terms,privacy,licence}.md`). The legal files keep the DRAFT notice and the `-draft` version, as the code requires; checkout records `terms@0.2-draft privacy@0.2-draft licence@0.2-draft`.

What the texts decide, so you can change any of it:
- **Governing law:** Indonesia, courts of Jakarta, unless consumer law lets the buyer sue at home.
- **Privacy basis:** UU PDP (Law No. 27 of 2022): controller, lawful bases, rights, breach notice, cross-border transfer.
- **Refunds:** first payment, 14 days.
- **Liability cap:** the last 12 months of payments; no liability for indirect loss, including lost contract entitlement.
- **Processors named:** Hostinger, Xendit, Paddle, the email provider, and the user's own AI provider.
- **Scope:** one paid plan per person, no resale, own AI key.

Before launch, open items that only Enrico or counsel can close:
1. Legal name and postal address of the operator (the Contact lines say "to be inserted").
2. Review by Indonesian counsel, then remove the draft tag and bump the version. That also changes the pinned strings in `test-help.mjs` and `test-billing.mjs`.
3. Backup retention period, now described only as "as backups expire".
4. Whether a data protection officer or an authority registration applies to the planned volume.
5. Check the refund and cancellation wording against Paddle's and Xendit's seller terms.

These texts are a recommendation, not legal advice.

## Defaults taken while the owner is away

Enrico asked for every open item to proceed on generic information and the best recommendation, to be audited all at once after delivery. Each default below is a recommendation, not a confirmed decision; change any of them and the listed place follows.

| Item | Default taken | Why | Where it lives |
|---|---|---|---|
| D4 price | Pro: USD 29 per month (international, Paddle) and IDR 399,000 per month (Indonesia, Xendit). Both flagged draft. | The USD figure was already the draft price in `billing/plans.js`; the IDR figure is set for local purchasing power instead of a straight conversion (about IDR 470,000). | `PLANS.pro.prices` |
| D4 limit | Free: 2 active projects, 2 archives a week. Pro: unlimited active projects. One paid plan per user. | The plan's own default (F46 for free; "every feature on every plan"). | `billing/plans.js`, `analysis/reports/plan.js` |
| D4 Team plan | Not offered for now (`available: false`). Revisit when a customer asks for seats. | Avoids building seat management with no buyer. | `billing/plans.js` |
| D2 sign-in | Email magic link, already built. A real mail provider is still needed; see below. | Planners often have no Google account at work. | `server/auth.mjs` |
| D5 trial | None. The free plan is the trial. | Free already has every feature. | `landing/`, `onboarding/` |
| D6 fixtures | Client fixtures never enter the repo; CI uses synthetic files from `synth-fixtures.mjs`. | The standing client data policy. | `scripts/synth-fixtures.mjs` |
| D7 AI keys | The tenant's own key through the proxy; an operator key is a later paid add-on. | No AI cost to the operator. | `server/ai.mjs` |
| D8 time zone | The weekly archive reset uses the account's time zone, UTC as fallback. | The plan's default. | `server/plans.mjs` |
| D9 targets | Blocker 4 business hours, major 1 business day, minor 3 business days, question 5 business days. | The plan's drafts are reasonable for a one-person operation. | `help/support.js` `SEVERITIES` |

### Header navigation (D11)

Navigation default is now the grouped ribbon (Option A) by owner choice 3 Oct; the flat tab row stays available as header.nav tabs.

- Header stack is 150 px (dark row 44, tab row 30, ribbon 76) instead of 353. Seven groups: Plan, Schedule, Resources, Analyse, Risk, Assist, Report. Every screen sits in exactly one group (Projects first in Plan, Simulate under Schedule, Drag Lab and Validation under Analyse, How it works under Assist).
- Level, Optimize, Undo, Search, Help and Save are each visible once. The eleven menu-bar menus stay reachable in the ribbon's Menus cluster.
- The breadcrumb is replaced by the highlighted group tab and screen button. The KPI strip collapse (`kpi-line`) applies to the flat mode only; the grouped header always shows the five KPI chips.
- Tests that pinned flat as the default were updated (`test-ws-w2.mjs`, `test-ws-w2-ui.mjs`, the screen-opening helper `scripts/nav-lib.mjs`).

Open and still needing the owner, because no default can stand in for them:
- The Hostinger VPS, a domain and the SSH deploy key (D1).
- A verified Xendit business account with recurring payments, and Paddle seller approval (D3).
- The operator's legal name and postal address, and counsel review of the legal texts (D10).
- A transactional email provider account for sign-in links (D2): any provider with an HTTP API or SMTP will do.

## D12: Single-file size budget (5 Oct 2026)

Budget 3,000,000 bytes, ceiling 4 MiB (4,194,304 bytes), both raised by the owner from 2,000,000 bytes / 2 MiB. Measured 1,993,508 bytes at the decision. `test:singlefile-size` stays the alarm for accidental growth; a further raise is an owner decision. Costs accepted: longer open time of the single file and a larger committed release file. Code: `app/scripts/test-singlefile-size.mjs`, `app/src/workspace/logic/about.js`, `docs/RELEASE.md`.

## Order of work from here

1. CI hygiene (add the Gantt, `test:help`, `test:billing` and `test:locale-parity` suites to `test.yml`). Not blocked.
2. D1 port to PostgreSQL once the VPS exists.
3. D3 provider integrations once D4 gives prices, and once the accounts exist.
4. Domain, then Paddle approval and Xendit verification, then counsel review of the legal texts, then launch.
| Billing UI wiring | Pricing asks the hosted API (quote, checkout) only when signed in to an organisation; signed out or no API keeps the local sandbox. Sandbox note hides once the server names a real provider. A checkout URL is followed with a full-page redirect. | Smallest change that keeps the single-file build working. | `app/src/billing/hosted.js`, `BillingViews.jsx` |
| Cancel / resume | Paddle: cancel at the next billing period, resume clears the scheduled change. Xendit has no period-end cancel: cancel deactivates the recurring plan (its webhook then ends Pro at once) and resume answers 400, a new checkout is needed. Both run before the stored flag changes. Billing screen not yet pointed at these routes. | Endpoints taken from each provider's public docs, unverified against a live account. | `server/billing/routes.mjs`, `paddle.mjs`, `xendit.mjs` |
| Mail provider | `MAIL_PROVIDER` resend or postmark (HTTP API), `console` for development, unset = no-op that logs recipient and subject only. Needs `MAIL_API_KEY`, `MAIL_FROM`. | A sign-in link must never reach production logs; the provider choice is the owner's later. | `server/mail.mjs`, `docs/ops/DEPLOY.md` |
| Upload guard | The only server endpoint that takes files is the script API: each file with an extension goes through `guardUpload` (50 MB, extension, signature) and a refusal is 400 `upload_refused`. Record writes keep the 8 MB body cap. | One shared guard, no new endpoint. | `hostedApi.js` |
