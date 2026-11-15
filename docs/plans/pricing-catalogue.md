# Pricing catalogue (T-13-01, 2026-11-15)

Every payment or package option a buyer can choose, in one list. Code: `app/src/billing/catalog.js` (`OPTIONS`, `optionsFor(currency)`, `optionOf(id)`). The self-serve rows point at `PLANS` (`app/src/billing/plans.js`) and `PACKS` (`app/src/views/chat/billing/logic.js`), so their numbers live in one place only. Test: `npm run test:pricing-catalog` (local, not in CI). In the app: Settings › Billing & credits › Compare plans (the wallet's Plans sheet). The contract and Cloud sections sit below the self-serve plans there.

## Options

| id | Group | USD | IDR | Period | Checkout | State |
|---|---|---|---|---|---|---|
| `free` | self-serve | 0 | 0 | none | none | final |
| `plus` | self-serve | 11 | 149,000 | month | in-app | final (owner 2026-11-11) |
| `pro` | self-serve | 29 | 399,000 | month | in-app | final (owner 2026-11-11) |
| `p25` / `p50` / `p100` / `p250` | self-serve (credit packs) | none | 25,000 / 50,000 / 100,000 / 250,000 (250 / 525 / 1,100 / 2,750 credits) | one-off | in-app (Xendit only) | final |
| `byok` | self-serve | 0 | 0 | none | none (your provider bills you) | final |
| `planner` | contract | 1,200 per user | ≈ 19,800,000 | year | quote | **draft** |
| `project_team` | contract | 9,000, up to 10 users | ≈ 148,500,000 | year | quote | **draft** |
| `enterprise` | contract | from 48,000, up to 40 users | ≈ 792,000,000 | year | quote | **draft** |
| `pilot` | contract | 6,000, 6 to 8 weeks | ≈ 99,000,000 | one-off | quote | **draft**, credited to year one if converted within 60 days |
| `cloud_credits` | Solvarium Cloud | none | priced by the credit packs | none | in-app (the packs) | final through the packs |
| `cloud_installers` | Solvarium Cloud | null | null | none | quote | **unpriced** |
| `cloud_sync` | Solvarium Cloud | null | null | none | quote | **unpriced** |
| `cloud_team` | Solvarium Cloud | null | null | none | quote | **unpriced** |
| `cloud_enterprise` | Solvarium Cloud | null | null | none | quote | **unpriced** |

Sources: self-serve from the code (owner decisions 2026-11-11 and D3: Xendit IDR, Paddle USD); contract from `landing-gtm-2026-11.md` "Price list on the site (annual)" and `site/public/index.html` (FX USD 1 = IDR 16,500); Cloud from `demo-recreation.prd.md` section 3. The PRD's "owner gate" is a control, not something a buyer pays for, so it has no row.

Checkout: only `plus` and `pro` go through `POST /api/orgs/:id/billing/checkout`, and the packs go through the chat top-up. The server refuses every other id with 400 `not_buyable`, because `priceFor` has no row for it. "Talk to us" / "Request a pilot" never check out. They stay disabled, with "Contact details coming soon", until `SALES_CONTACT` in `catalog.js` holds an address.

## Open for the owner

1. Confirm the four contract prices before the first proposal goes out. Then drop `draft: true`.
2. Set prices (or "included") for signed installers and updates, sync, hosted Team and hosted Enterprise.
3. Should Plus and Pro have a yearly option? If yes, give the price per currency.
4. Give the sales contact email (`SALES_CONTACT`). The site form's address is still open too (`site/README.md`).
