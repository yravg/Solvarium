# Go-to-market note: public site and the USD 200k ARR target (2026-11-15)

Companion to the public site in `site/` (see `site/README.md`). Prices and mixes are proposals from desk research, not market-validated; test them in discovery. Regulatory lines come from law-firm briefings, not legal advice. FX assumption: USD 1 = IDR 16,500.

## Who buys

Indonesian EPCI and offshore-installation contractors, and Indonesian arms of international EPCI firms, with 3 to 30 planners on live projects, delivering client-mandated P6 / XER schedules and handling delay and entitlement disputes.

| Persona | Wants | Objection the site answers |
|---|---|---|
| Project-controls manager (buyer) | Faster, defensible updates; DCMA, risk and delay evidence in one place | "P6 is the client standard" → round trip on 52 real P6 projects; works alongside P6 |
| Planning lead (champion) | XER round trip, CPM that matches P6, levelling, fast what-ifs | "AI will break my schedule" → the permit section: proposals only, a person signs |
| IT / information security | No egress, SSO, self-hosting, backups | "Where does data go?" → isolation certificate, security checklist, the "what we don't claim" tag |
| Procurement | Annual price, vendor paperwork | Indicative price list, NDA / DPA / questionnaire in the Enterprise tier, TKDN answered honestly |

## Price list on the site (annual)

| Tier | USD | IDR (approx.) | Core |
|---|---|---|---|
| Planner (personal lock) | 1,200 per user | 19.8 M | CPM, levelling, optimisation, XER / XML, DCMA 14, Excel, assistant |
| Project team (group lockbox) | 9,000, up to 10 users | 148.5 M | plus Monte Carlo, delay analysis, reviews with audit trail, self-hosted |
| Enterprise (site isolation) | from 48,000, up to 40 users | 792 M | plus on-prem / private cloud, OIDC SSO, questionnaire, NDA, DPA, architecture review |
| Paid pilot | 6,000 one-off, 6 to 8 weeks | 99 M | credited to year one if converted within 60 days |

Anchors (third-party figures, 2026): P6 EPPM cloud about USD 1,500 to 2,100 per user per year; P6 Professional about USD 3,500 perpetual plus about 22 % support; Asta Powerproject about USD 1,200 to 1,900 per year; Acumen and Safran quote-only.

## Three mixes to USD 200k ARR

- **A, balanced (plan on this):** 2 Enterprise + 8 Team + 27 seats = 200,400.
- **B, enterprise-led:** 3 Enterprise + 4 Team + 17 seats = 200,400 (needs three enterprise security reviews inside a year).
- **C, mid-market:** 1 Enterprise + 10 Team + 52 seats = 200,400 (about 63 buying decisions).

Funnel for A: 15 to 20 paid pilots at about 40 % conversion lands 8 to 10 paying projects. The site's job is pilots and demos: every CTA goes to the one form, with the interest (demo, pilot, security call) pre-selected.

## Regulation, as the site states it

- UU PDP No. 27/2022 in force; implementing PP 33/2026 effective 16 Jan 2027; personal data only. The site says self-hosted keeps names and accounts on the customer's infrastructure, never "PDP compliant".
- PP 71/2019: data-placement duty sits on public operators; private contractors are not bound. The site does not imply otherwise.
- Permen ESDM 7/2019: upstream oil and gas data is state property; sending it offshore needs approval. The site says "where your project data falls under it", because schedules may be out of scope.
- TKDN: Permenperin 22/2020 counts software as a component of electronics and telematics products; stand-alone software and software services were to be set by a separate rule (check its status). The site says this, states that Solvarium holds no TKDN certificate, and offers to work the tender requirement through.

## Open for the owner

- Contact email, domain, Netlify site (see `site/README.md`).
- Counsel read of `site/public/privacy.html` and the regulation lines, including the TKDN answer.
- Native read of the Bahasa Indonesia copy (`site/public/assets/i18n.js`; an AI proofread was applied on 2026-11-15).
- Confirm the prices before the first proposal goes out.
