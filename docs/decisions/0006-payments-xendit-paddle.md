# 0006 Xendit (Indonesia) and Paddle (international)

- Status: decided; only the sandbox provider existed in code on 2026-10-03 (current state unknown here)
- Source: docs/plans/decisions-2026-10-03.md "D3"

## Decision
Two providers behind one billing interface (`server/billing.mjs`, `billing/checkout.js`), chosen by the buyer's billing country: Indonesia to Xendit in IDR, everyone else to Paddle (merchant of record).

## Consequences
Needs a verified Xendit business account with recurring payments, Paddle seller approval, a price list (D4, taken as a default), a live domain and legal texts. Webhooks stay idempotent with one signature check per provider.
