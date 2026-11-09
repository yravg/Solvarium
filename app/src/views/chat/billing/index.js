// Chat shell billing seam (boards CH04-CH06, docs/architecture/chat-contract.md "UI seams"). The Home chat and Settings mount these;
// this area never mounts itself. Every component takes { api } (workspace api) plus the props below and renders something useful
// offline: credits pieces say "Sign in to use Solvarium credits" and show no numbers; the key path keeps the local model setup.
// `me` everywhere: the GET /api/ai/shell/me object, null = offline / signed out, left out = the component fetches it once (shared).
//
//   BalanceChip      { api, me?, onOpen }                                      "240 credits" (warn under 10, bad at 0); opens the wallet
//   KeyChip          { api, byok?, me?, onOpen }                               "OpenRouter · sk-or-…a1F9 · Connected" / Invalid key / No key set
//   BillingSwitch    { api, me?, mode?, streaming?, byok?, store?, onChange(mode), onNeedKey? }
//                    CHS-062: no key opens the key sheet (onNeedKey, else its own) and the mode stays; invalid key allowed (host keeps
//                    Send off via logic.js canSend); locked while streaming. PUTs me.mode when signed in.
//   WalletSheet      { api, me?, view?: 'wallet'|'topup'|'plans'|'usage', orgRole?, onClose, onSignIn?, onUpgrade?(tier), onPaid?({ orderId, credits }) }
//   TopUpSheet       { api, me?, scope?: 'personal'|'org', onClose, onBack?, onSignIn?, onPaid? }   credits only after GET topup says paid
//   PlansSheet       { api, me?, onClose, onBack?, onUpgrade?(tier) }          Upgrade buttons only with onUpgrade and a session
//   KeySheet         { api, store?, byok?, provider?, user?, onClose, onSaved?({ provider, hint, models }), onRemoved?(provider) }
//                    store = the app's model store (App.modelStore); without it the sheet opens the same store (agent/models.js).
//   GateCard         { api, gate, onAction(action, gate), onDismiss? }        server message verbatim, one button from gate.cta
//   LowBalanceBanner { api, me?, mode?, onTopUp, onUseKey }                    1-9 credits in credits mode only, else null
//   OutOfCredits     { api, me?, mode?, onTopUp, onUseKey }                    0 credits in credits mode only, else null
//   SetupBox         { api, user?, me?, store?, onContinue?(nextItem), onHide? }  "!" box, n of 5; no onContinue = reopens Onboarding
//   Onboarding       { api, user?, me?, isNew?, open?, store?, onDone?(result), onSignIn? }  full screen, once per new user
//                    result = { answers, skipped, wallet: 'personal'|'org', mode: 'credits'|'byok', starts: [help ids] }
// Pure rules (canSend, isLow, isOut, gateView, switchMode ...) live in ./logic.js; checklist ticks in onboarding/checklist.js (tickChecklist).
export { BalanceChip, KeyChip, BillingSwitch } from './Chips.jsx';
export { WalletSheet, TopUpSheet, PlansSheet } from './Wallet.jsx';
export { KeySheet } from './KeySheet.jsx';
export { GateCard, LowBalanceBanner, OutOfCredits } from './Cards.jsx';
export { SetupBox } from './SetupBox.jsx';
export { Onboarding } from './Onboarding.jsx';
