# Start here pill: hide button (2026-12-31)

Design feedback on https://solvarium.tail314bf8.ts.net/ (`button.po-pill`, "Start here 2/6"): make the pill hideable with its own button.

| Change | Where | Verified |
|---|---|---|
| Round hide button (`×`) beside the Start here pill and in the checklist dock header; hides pill and dock, persists `pillHidden` in `solv.plannerOnboarding.v1` | `app/src/onboarding/PlannerOnboardingHost.tsx`, `app/src/onboarding/planner-onboarding.css`, `app/src/onboarding/plannerOnboarding.ts` (`hideChecklist`, `pillHidden`) | `test-planner-onboarding.mjs` (11 tests), `test-planner-onboarding-ui.mjs` desktop + mobile |
| Restore path: Help > Start here checklist (`setChecklistOpen(true)`) clears `pillHidden`; role pick and Welcome reopen also clear it | `plannerOnboarding.ts`, Header/TourLaunch/SimpleTopBar menus unchanged | UI test reopens from Help after reload |
| i18n `ws.ph.onb_hide_checklist` in all 12 locales | `app/src/i18n/ws/plannerHelp.json`, `app/src/i18n/*.json` | `test-help-i18n.mjs` 85/85 |
| Positioning wrappers for the new pill button | `app/src/views/SavedRibbon.tsx`, `app/src/views/simple/simple-workbench.css` | build + screenshots |

Evidence: `npm run typecheck`; `node scripts/rules/run-rules.mjs`; `node scripts/test-planner-onboarding.mjs`; `node scripts/test-help-i18n.mjs`; `node scripts/test-jsx-literals.mjs`; `node scripts/check-dead.mjs`; `node scripts/test-design-tokens.mjs`; `node scripts/test-a11y-i18n.mjs`; `node scripts/test-product-names.mjs`; `SOLV_URL=http://localhost:4173 node scripts/test-planner-onboarding-ui.mjs`.
