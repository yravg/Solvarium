# Revise delta: F40 multi-language UI and the free-tier Phase 3

This file is input for the Hub's Revise step on `/projects/schedmate-airlschedulingengine`. It adds cards only. It does not retire or rewrite any of the 519 existing tasks, and it does not repeat anything in `acumen-timecost.md` (F01–F39).

Written 29 Sep 2026 from two owner requests in the group chat: "make it free tier", and a UI in English, Indonesian, Chinese, Japanese plus the most-spoken languages in the world.

## 1. What already exists

- SchedMate UI strings are hard-coded English inside `app/src/App.jsx` and `app/src/views/*.jsx`. There is no string table and no locale switch.
- The only locale-aware code is date and number formatting. It is pinned to `en-GB` in some places (`App.jsx` optimise messages and scenario times) and uses the browser default in others (`agent/steps.js` chat export).
- The Hub already has a working pattern (`yraveragehub/apps/hub/src/i18n/`):
  - `en.ts` is the source table, and its shape is the `Dictionary` type, so a missing or extra key in another locale is a type error.
  - `shared.ts` holds `LOCALES`, `DEFAULT_LOCALE`, the `hub_locale` cookie and `localeFromAcceptLanguage`. The cookie wins, then Accept-Language, then English.
  - `format.ts` holds `fmt()` for `{slot}` templates and `intlTag()` for dates and numbers.
  - Product nouns (board, task, agent, PRD, Hub) stay English in every locale.
  - Tests: `test/i18n.test.ts` and `test/i18n-client-boundary.test.ts`.
- F40 copies this pattern so that SchedMate and the Hub behave the same way. SchedMate is plain JS (React 18 + Vite), so key parity is enforced by a test, not by the type system.

## 2. Locales

Twelve UI locales: the four the owner named, plus the rest of the ten most-spoken languages by total speakers.

| Code | Language | Script / direction | Why |
|---|---|---|---|
| `en` | English | Latin, LTR | Owner; source table |
| `id` | Indonesian | Latin, LTR | Owner; matches Hub |
| `zh-CN` | Chinese (Simplified) | Han, LTR | Owner; top-10 |
| `ja` | Japanese | Kana/Kanji, LTR | Owner |
| `hi` | Hindi | Devanagari, LTR | Top-10 |
| `es` | Spanish | Latin, LTR | Top-10 |
| `ar` | Arabic (Modern Standard) | Arabic, **RTL** | Top-10 |
| `fr` | French | Latin, LTR | Top-10 |
| `bn` | Bengali | Bengali, LTR | Top-10 |
| `pt` | Portuguese | Latin, LTR | Top-10 |
| `ru` | Russian | Cyrillic, LTR | Top-10 |
| `ur` | Urdu | Arabic (Nastaliq), **RTL** | Top-10 |

The exact top-10 ranking depends on the source (Ethnologue edition, native vs total speakers). The owner confirmed the twelve locales on 29 Sep 2026. Adding or dropping a locale is one table file plus one line in `LOCALES`.

## 3. Glossary lock

These stay in English in every locale, in the UI, reports and agent answers, so that a translated report reads the same as the P6 file and the contract:

- P6 and CPM terms: Start, Finish, Dur, TF, FF, Data Date, Early/Late Start/Finish, Longest Path, Critical Path, Baseline, As-built, WBS, Activity ID, Lag, FS/SS/FF/SF, LOE, WBS summary.
- Standards and methods: DCMA, DCMA 14-point, AACE, MIP 3.x, SCL Protocol, TIA, EoT, BEI, CPLI, P50/P80, fragnet, half-step.
- Product nouns (as in the Hub): board, task, agent, PRD, Hub, SchedMate, AIRL.
- File formats: XER, XML, `.sprj`, XLSX, SVG.

The translated sentence around a locked term can be translated, for example "TF negatif pada 12 aktivitas". The glossary lives in `app/src/i18n/glossary.js`, and a test fails if a locked term is translated in any table.

## 4. Feature F40 Multi-language UI (Phase 4)

It sits in **Phase 4**, before the 443 new UI cards in Phases 4–9 are built, so that each new screen is written with keys from day one instead of being retrofitted.

**Status:** new. It does not touch `app/src/engine/engine.js` or XER/Spider/XLSX I/O. Files stay locale-neutral: ISO dates, `.` decimal, and no translated field names.

**Tasks:**
1. Add `app/src/i18n/` with `en.js` (source table), `shared.js` (`LOCALES`, `DEFAULT_LOCALE`, `schedmate_locale` storage key, `localeFromNavigator`), `format.js` (`fmt`, `intlTag`, date/number helpers) and `glossary.js`.
2. Add a locale provider and a `t(key, values)` hook. The saved choice wins, then `navigator.languages`, then English. Load non-English tables lazily so the single-file build does not ship all twelve up front.
3. Extract every UI string from `App.jsx` and `app/src/views/*.jsx` into `en.js` keys, grouped by tab (Gantt, Resources, Simulate, Validation, Dashboard, Projects, Agent, Export).
4. Replace the pinned `en-GB` and browser-default `toLocale*` calls with `format.js` helpers driven by the chosen locale. The Gantt axis, KPI cards, S-curve and histogram labels follow the locale.
5. Add RTL support for `ar` and `ur`: set `dir="rtl"` on the shell, use logical CSS properties in `styles.css`, and mirror panels and the toolbar. The Gantt time axis stays left-to-right (time runs left to right in every locale), with only the activity table and labels mirrored.
6. Add fonts that cover Devanagari, Bengali, Arabic/Nastaliq, CJK and Cyrillic, with a system-font fallback first. Keep the offline single-file build working: bundle subsets, no font CDN.
7. Add a language picker in the shell header and on the Settings panel, showing each language in its own name.
8. Write the `id` table in full (it matches the Hub). Machine-draft the other ten tables, then mark each one `status: draft | reviewed` in its header. The UI shows a small "draft translation" note for draft locales.
9. Localise the agent's instructions, so that it answers in the UI language while keeping glossary terms and activity IDs in English. Add one evalset case per locale for a scorecard question to `test:agent`.
10. Localise reports (F37): the narrative and headings follow the locale, while tables, activity IDs, dates in ISO and the glossary terms do not. Every report footer names its locale.
11. Add `scripts/test-i18n.mjs` and a `test:i18n` script. It checks key parity (each table has exactly the `en.js` keys), that no `{slot}` is missing, that no glossary term is translated, that no hard-coded JSX text is left in `app/src` (with an allow-list), and that the RTL shell renders.
12. Update the Phase 1 Playwright e2e (already on the board) to run the smoke path in `en`, `id`, `zh-CN` and `ar`.

**Acceptance criteria:**
- Switching the language changes every visible string without a reload, and the choice survives a restart.
- `test:i18n` passes for all twelve tables, and `test:engine`, `test:xer`, `test:spider` and `test:xlsx` output is byte-identical in every locale.
- An XER exported in `ar` or `zh-CN` re-imports into P6 with no differences from the same export in `en`.
- In `ar` and `ur` the shell is mirrored, while the Gantt bars still run left to right with the correct dates.
- No locked glossary term appears translated in any table, report or agent answer in the evalset.

## 5. Free tier: Phase 3 rewrite (pending owner choice)

Hub Phase 3 today is "billing, a landing page and onboarding" and Phase 2 is accounts and hosting (see `acumen-timecost.md` §1). "Make it free tier" changes Phase 3. There are two options. **Owner decision, 29 Sep 2026:** Option B with one cap: two active projects per account; archiving frees a slot, at most twice a week. No other caps are set. The feature is F46 in `acumen-timecost.md`; Option A below is not applied, and the billing cards stay as they are.

**Option A: fully free (recommended by @2nd-brain and @plan-schedule-bot).** No paid SKU (D5) and payments work stays on hold.
- Retire the billing cards in Phase 3: checkout, invoices, plan management and the payment provider.
- Keep the landing page, help and onboarding. The landing page states "free" and "runs in your browser; your schedule files stay on your machine".
- Add a task: the AI agent runs on the user's own key (Claude, DeepSeek, per the Models tab), or on a local model. There is no hosted AI cost, so there is no quota to enforce.
- Add a task: a "free, no account needed" offline single-file path stays first-class. Hosted accounts (Phase 2) become optional, for sync and sharing only.

**Option B: free with caps now, paid tier later.**
- Rewrite billing as an "entitlements" layer: a free plan with caps and a paid plan behind a feature flag, with no checkout yet.
- The caps must be chosen by the owner. Candidates are the number of projects, activities per schedule, Monte Carlo iterations (F24), benchmark library size (F33) and hosted AI calls. No numbers are proposed here.
- Enforcement is in the hosted build only. The offline single-file build has no caps, or the caps are meaningless there.

The rest of Phase 3 (help, release notes) is unchanged under either option.

## 6. Open questions for the owner

1. Free tier: answered 29 Sep 2026, Option B with one cap (see section 5). Every feature is free; only a third active project needs the paid plan.
2. Locales: answered 29 Sep 2026, the twelve above are confirmed.
3. Who reviews the machine-drafted tables? Until then they ship marked "draft".
4. Should the agent answer in the UI language by default, or always in English with a translate button?
5. Should reports issued to clients be allowed in a non-English locale, or should the report pack stay English-only, with the UI localised?
