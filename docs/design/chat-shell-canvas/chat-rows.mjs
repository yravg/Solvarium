// Coverage rows CHS-001.. for boards CH01-CH06 (worker A). One source: the aside Stories of each board, the PRD matrix and the Index
// are all generated from this list (build.mjs), so the three cannot drift. Worker B's rows (CHS-200+) live in
// docs/requirements/chat-shell.settings-rows.md. status: built | partial | new.
// Sources: DM = solvarium-chat/specs/PRD-Dual-Mode-AI-Chat.md, CMP = YRAVG-COMPOSER-MODEL-PICKER-SOT-v1.2.1.md, CT = tickets/05 CONTRACT.md,
// OWN = owner direction 2026-11-07 (brief), OY = oyenza reference, OR = Orca reference.
// "how" = how the status was checked: code read in this session (file named), or "design only" for NEW rows nothing in the app can answer yet.
export const ROWS = [
  // ---- CH01 Home chat
  ['CHS-001', 'CH01', 'partial', 'Chat sessions listed in the Home side menu: Today / Yesterday / Last 7 days / Older, a pinned chat sorts to the top of its group with a pin icon (no Pinned header), search', 'OWN 1, OR', 'agent/sessions.js store (cap 200, pinned, bucketSessions with search) and the Assist SessionRail switcher', 'the list in the Home SideMenu, which lists schedules only', 'checked in app 2026-11-07: the Home side menu lists schedules, Places, Add-ins, Alerts and no chats, no search (Playwright on :33033); read HomeTab.jsx SideMenu, agent/sessions.js'],
  ['CHS-002', 'CH01', 'partial', 'New chat starts a fresh session and stays on Home', 'OWN 1', 'New chat button (home-side-new-chat) opens a new Assist session', 'it goes to the Assist tab; Home should keep the thread in place', 'checked in app 2026-11-07: clicking New chat opens #tab=agent (Assist), not a chat on Home'],
  ['CHS-003', 'CH01', 'new', 'Session row menu: Rename, Pin or Unpin, Archive, Delete (Delete is undoable for 8 s)', 'OWN 1, OR', '', '', 'design only: no chat rows in the Home side menu (checked in app 2026-11-07)'],
  ['CHS-004', 'CH01', 'new', 'A running dot on a session while Skedy works in it', 'OWN 1, OR', '', '', 'design only: only the open session knows agBusy'],
  ['CHS-005', 'CH01', 'built', 'Composer keeps today\'s controls: Attach, schedule chip, Skedy status chip, Send / Stop, slash list, Retry line', 'HOM-010..014', '', '', 'checked in app 2026-11-07: Attach, schedule chip, status chip, Send and the note line render on Home; read HomeComposer.jsx'],
  ['CHS-006', 'CH01', 'partial', 'Model chip: shows Auto, a model name or "{n} models selected"; click opens the picker', 'DM SV-COMP-02, CMP-02', 'read-only status chip "Skedy · {model}" that opens Models (homeComposer.statusChip)', 'Auto, the picker, the compare label', 'checked in app 2026-11-07: the chip reads “Skedy · sonnet”, is a button, and a click opens #tab=models; nothing else in the chip'],
  ['CHS-007', 'CH01', 'new', 'Skill chip with menu: No skill (default), Schedule health (DCMA), Delay impact, Critical path review, Next-month lookahead, Schedule summary, All skills… (the 14 agent task presets); Free plan: No skill and Schedule health; hidden in Compare', 'DM SV-COMP-03, CMP-08', '', '', 'design only: the 14 presets exist in agent/presets.js (Assist Task presets tab, checked in app 2026-11-07), not as a composer menu'],
  ['CHS-008', 'CH01', 'new', 'Web search toggle (locked glyph on the Free plan; hidden in Compare)', 'DM SV-COMP-05, CMP-14', '', '', 'design only'],
  ['CHS-009', 'CH01', 'new', 'Billing switch "Use Solvarium credits | Use my API key" in the composer, no remount, draft kept', 'DM 6.1, CMP-09', '', '', 'design only'],
  ['CHS-010', 'CH01', 'new', 'Mode status on the right of the composer: balance chip or key chip, never both', 'DM 6.1, CMP-10, CMP-11', '', '', 'design only'],
  ['CHS-011', 'CH01', 'partial', 'Composer hint copy "AI can make mistakes - check important info · Enter to send · Shift+Enter for new line", under the card', 'DM SV-COMP-01, CMP-01', 'hint "Enter sends · Shift+Enter new line" inside the card footer (ws.home.cmp_hint)', 'the longer copy and its place under the card', 'read i18n/ws/home.js'],
  ['CHS-012', 'CH01', 'partial', '"!" setup box in the side menu: progress (2 of 5), five items, Continue opens Settings › Onboarding checklist', 'OWN 4', 'onboarding/checklist.js: four steps (import, level, optimize, agent) ticked by app events, stored per user; the tick calls are wired in state/io.js, schedule.js, agentChat.js', 'any visible panel or pill (none renders in the app: the string ws.rvux.onb_pill is unused), the five Solvarium items and three milestones (CH08), the "!" box on Home, the link to Settings', 'checked in app 2026-11-07: no checklist on Home (fresh profile, nothing in localStorage); read onboarding/checklist.js, grep of its callers'],
  ['CHS-013', 'CH01', 'new', 'Per-reply cost hint under each answer: "≈ 3 credits" or "≈ 1,204 tok"', 'DM 6.2, CMP-21', '', '', 'design only: no cost field on a reply today'],
  // ---- CH02 Model picker
  ['CHS-020', 'CH02', 'new', 'Picker popover above the model chip (owner chose above, on Home and docked); Esc or outside click closes; Up, Down, Enter navigate', 'DM SV-PICK-01, CMP-03', '', '', 'design only'],
  ['CHS-021', 'CH02', 'new', 'Header "Choose model" with a Compare switch (default off)', 'DM SV-PICK-02, CMP-04', '', '', 'design only'],
  ['CHS-022', 'CH02', 'new', 'Search "Search models or vendors…", autofocus; empty result "No models match"', 'DM SV-PICK-03, CMP-05', '', '', 'design only'],
  ['CHS-023', 'CH02', 'new', 'Auto (Recommended) first row, "Picks a model for your request", default selected, hidden in Compare', 'DM SV-PICK-04, CMP-06', '', '', 'design only'],
  ['CHS-024', 'CH02', 'new', 'Model row: vendor mark, name, vendor badge, Premium badge, Vision tag, cost meter 1 to 3 bars (credits mode only)', 'DM SV-PICK-05, CMP-07', '', '', 'design only; vendor marks are letter tiles, no third-party logos'],
  ['CHS-025', 'CH02', 'new', 'Compare ON: "Choose 2-4 models", counter n/4, checkboxes, first two preselected, 5th blocked with "Up to 4 models", chip "3 models selected"', 'DM SV-PICK-06, CMP-04', '', '', 'design only'],
  ['CHS-026', 'CH02', 'new', 'Compare OFF restores the last single model (or Auto); Skill and web search come back', 'DM SV-PICK-06', '', '', 'design only'],
  ['CHS-027', 'CH02', 'new', 'Locked row (Free + Premium, credits mode): lock glyph, click opens "Top up to unlock"', 'DM 5, CMP-07', '', '', 'design only'],
  ['CHS-028', 'CH02', 'new', 'BYOK picker: only models the key can serve, no cost meter, footer "Some models need a different provider key"', 'DM 6.3, CMP-03', '', '', 'design only'],
  ['CHS-029', 'CH02', 'partial', 'Attach: schedule files today, images when a vision model is chosen (disabled with a tooltip otherwise; limits by plan, 413 attachment_limit)', 'DM SV-COMP-04, CMP-13', 'Attach for schedule files (home-cmp-attach, ACCEPT list)', 'image attach, the vision rule, plan limits', 'checked in app 2026-11-07: the hidden file input accepts .xer .xlsx .xlsm .json .xml .p6xml .sprj .sm .txt .csv, no image types'],
  ['CHS-030', 'CH02', 'new', 'Skill menu "Choose skill": six rows plus All skills… (14 presets from app/src/agent/presets.js), the selected skill is a preset id, never editable text', 'DM SV-SKILL-01, 7.1', '', '', 'design only'],
  // ---- CH03 Compare result columns
  ['CHS-040', 'CH03', 'new', '2 to 4 result columns inside the thread, each streams on its own (min 260 px; narrow screens stack)', 'DM SV-CMP-01, CMP-20, CT', '', '', 'design only; today a thread shows one answer (HomeThread.jsx)'],
  ['CHS-041', 'CH03', 'new', 'Column header: vendor mark, model, Premium, status Streaming / Done / Error, menu (Copy, Continue with this model)', 'CMP-20', '', '', 'design only'],
  ['CHS-042', 'CH03', 'new', 'Per-column cost hint and a Total line (credits mode); tokens in API-key mode', 'CMP-20, CMP-21', '', '', 'design only'],
  ['CHS-043', 'CH03', 'new', 'One column fails: error and Retry in that column only, hold released, others continue', 'DM 9.5, CT', '', '', 'design only'],
  ['CHS-044', 'CH03', 'new', 'Free plan: Compare 2 models and 3 compare runs a day (Paid: 2 to 4 models, no daily cap, fair use 60 messages in 10 minutes); compare_limit shows a gate card with the server text', 'DM 5, 10.4, CMP-22, OWN 4', '', '', 'design only; numbers decided 2026-11-07'],
  ['CHS-045', 'CH03', 'built', 'Thread keeps Back, Open in Assist, New question, source line and Accept / Reject on proposals', 'HOM-040.., HM05, HM10', '', '', 'read HomeThread.jsx'],
  // ---- CH04 Credits mode
  ['CHS-050', 'CH04', 'new', 'Balance chip "240 credits" opens the wallet sheet', 'DM 6.2, CMP-10', '', '', 'design only: no credits in server/ or app/src'],
  ['CHS-051', 'CH04', 'new', 'Wallet sheet: Personal / Organisation switch, balance, starter vs purchased bar, last 10 rows, Top up', 'OWN 5, CMP-16', '', '', 'design only'],
  ['CHS-052', 'CH04', 'partial', 'Top-up sheet: four packs at Rp100 a credit (Rp25.000 = 250, Rp50.000 = 525, Rp100.000 = 1.100, Rp250.000 = 2.750, bonus capped at +10%), pay by Xendit only (QRIS, e-wallet and cards for every pack; virtual account only from Rp100.000)', 'DM 9.2, CMP-17, OWN 5', 'server/billing/xendit.mjs creates IDR invoices for plans; Paddle for USD', 'credit packs, an order table, the verified callback that grants credits', 'read server/billing/*'],
  ['CHS-053', 'CH04', 'new', 'Top-up states: pending, success "+525 credits added", failed "No credits were charged"; draft kept', 'DM 9.2, CMP-17', '', '', 'design only'],
  ['CHS-054', 'CH04', 'new', 'Low balance banner under 10 credits: "Low balance - Top up · Use my API key"; never shown with a key', 'DM 6.2, CMP-12', '', '', 'design only'],
  ['CHS-055', 'CH04', 'new', 'Out-of-credits card: Send disabled, draft kept, Top up and Use my API key', 'DM 9.4, CMP-19', '', '', 'design only'],
  ['CHS-056', 'CH04', 'new', 'Starter credits: 50 for every new account, used first, expire after 14 days (expiry is still an assumption)', 'DM 5, 9.1, OWN 3', '', '', 'design only; 50 decided 2026-11-07'],
  ['CHS-057', 'CH04', 'new', 'Credits are granted only by the verified Xendit callback, never from the browser return', 'DM 10.2', '', '', 'design only (server rule, shown as a note)'],
  // ---- CH05 API key mode
  ['CHS-060', 'CH05', 'new', 'Key chip: "OpenRouter · sk-or-…a1F9 · Connected" / Invalid / Not set; notice that usage is billed by the provider', 'DM 6.3, CMP-11', '', '', 'design only'],
  ['CHS-061', 'CH05', 'partial', 'Key sheet: provider list (Popular: Anthropic, OpenAI, Google Gemini, OpenRouter; More providers: DeepSeek, andalai.com, 9router, TypeSafe Jev, Custom OpenAI-compatible; line to Settings for local models and Claude login), paste, Test connection, Save, masked hint, Replace, Remove', 'DM 9.3, CMP-18', 'Models tab provider card with Base URL, write-only API key, Model, Save & test, Save and Forget key; twelve provider presets (agent/models.js); server/ai.mjs keeps per-org encrypted keys', 'the sheet in the composer, the grouped provider list, "Connected · n models", Replace and Remove confirm', 'checked in app 2026-11-07: #tab=models, card model-card-openrouter shows those controls; read ModelSetupTab.jsx, server/ai.mjs'],
  ['CHS-062', 'CH05', 'new', 'Mode switch rules: no key opens the sheet and the mode stays until the test passes; invalid key allowed with Send disabled; locked while streaming', 'DM 6.4', '', '', 'design only'],
  ['CHS-063', 'CH05', 'new', 'byok_key_invalid: "Your API key was rejected by {provider}. Update key or use credits." with Fix key; never falls back to credits', 'DM 6.4, CT', '', '', 'design only'],
  ['CHS-064', 'CH05', 'new', 'rate_limited from the provider: "Use credits for this message" (explicit consent, one turn)', 'DM 6.4, CT', '', '', 'design only'],
  ['CHS-065', 'CH05', 'new', 'model_not_in_provider: toast "Switched to Auto - {model} isn\'t available with this key"', 'DM 6.4, CMP-22', '', '', 'design only'],
  ['CHS-066', 'CH05', 'new', 'Reply hint in key mode "≈ 1,204 tok", never credits or USD', 'DM 6.3, CMP-21', '', '', 'design only'],
  ['CHS-067', 'CH05', 'new', 'Gate cards from server codes (daily_limit_reached, feature_locked, attachment_limit, concurrent_turn, upstream_error): server text verbatim, one CTA from the cta field', 'CT, CMP-22', '', '', 'design only'],
  // ---- CH06 Onboarding
  ['CHS-070', 'CH06', 'new', 'Welcome screen: Get started, Skip and start chatting (signup to first streamed reply under 60 s)', 'OY, DM goal 4', '', '', 'design only'],
  ['CHS-071', 'CH06', 'new', 'Question 1: your role (planner or scheduler, project manager, site or project engineer, cost or QS, document control, owner or client)', 'OWN 3', '', '', 'design only'],
  ['CHS-072', 'CH06', 'new', 'Question 2 (multi-select): the apps you use today (Primavera P6, Microsoft Project, Excel or Google Sheets, Spider Project, Asta Powerproject, Power BI, none)', 'OWN 3', '', '', 'design only; names are text, no logos'],
  ['CHS-073', 'CH06', 'new', 'Question 3 (multi-select): what you want help with', 'OWN 3', '', '', 'design only'],
  ['CHS-074', 'CH06', 'new', 'Question 4: team (just me, my team, my company) decides personal or organisation wallet', 'OWN 3, 5', '', '', 'design only'],
  ['CHS-075', 'CH06', 'new', 'Question 5: how you will pay for AI (credits, 50 starter, or your own key; key opens the key sheet)', 'OWN 3, DM 6.4', '', '', 'design only'],
  ['CHS-076', 'CH06', 'new', 'Question 6: default model (Auto recommended)', 'OWN 3', '', '', 'design only'],
  ['CHS-077', 'CH06', 'new', 'Finish: personalised Home (greeting, starts that match the answers, setup box at 2 of 5)', 'OWN 3', '', '', 'design only'],
  ['CHS-078', 'CH06', 'new', 'One question per screen: round Back, big heading, one-line subtitle, tappable rows (tap advances), note "You can also do this later in Settings › …", stage illustration reacts to the answer', 'OY', '', '', 'design only'],
  ['CHS-079', 'CH06', 'partial', 'Answers are saved per user, can be skipped at any step, and are editable later in Settings › Onboarding checklist', 'OWN 3, 4', 'onboarding/checklist.js stores progress per user (done, skipped, finishedAt) and skipOnboarding / restartOnboarding exist', 'answers, the question screens, the Settings page (board CH08); shown to every new account once, returning users never see it, the "!" box reopens it', 'checked in app 2026-11-07: no onboarding UI renders; read onboarding/checklist.js'],
];
export const BOARD_NAMES = {
  CH01: 'Home chat: sessions, composer and the "!" setup box',
  CH02: 'Model picker, Compare and Skill',
  CH03: 'Compare result columns',
  CH04: 'Credits mode: balance, wallet, top-up, low balance',
  CH05: 'Use my API key: key chip, key sheet, switch rules, errors',
  CH06: 'Onboarding: one question per screen',
};
