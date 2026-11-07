// Settings boards CH11-CH14 (worker B): Chat, Billing & credits, Integrations, Updates & licences.
import { win, mkBoard, row, card, table, tg, sl, inp, bt, sg, pl, dot, bn, ic, nw, pt, pn, nt, notes } from './settings-ui.mjs';

const W = (a) => ({ scope: 'Personal', wide: false, ...a });

// ------------------------------------------------------------------ CH11 Chat
const ch11 = (() => {
  const models = win(W({
    active: 'chat', hint: 'Defaults are yours. A project can override the default model and skills (Project scope).', title: 'Chat', desc: 'Default model, composer options and skills for the Home chat and Skedy.',
    body: nw(card('Default model', 'Used for every new chat. Each chat can still pick its own in the composer.', row('Default model', 'Auto picks a model for the request and shows which one answered.', sl('Auto (recommended)', 230)) + row('Billing for new chats', 'Switchable in the composer at any time.', sg(['Use Solvarium credits', 'Use my API key'], 0)) + row('If the first model fails', 'Follows the order under Orchestration.', bt('Open Orchestration', 'sm'))))
      + nw(card('Composer', '', row('Show the model chip', 'Model name and picker in the chat box.', tg(true)) + row('Per-reply cost hint', 'Show “about 3 credits” under each reply, or the token count in key mode.', tg(true)) + row('Compare models', 'Allow Compare in the picker: the same message to 2 to 4 models side by side.', tg(true)) + row('Most columns in Compare', 'Each column is billed as one message.', sg(['2', '3', '4'], 2))))
      + nw(card('Skills', 'A skill is a saved way of working Skedy can apply: a short brief plus the tools it may use.', row('Schedule health check (DCMA 14)', 'Runs the strict check and explains each failing item.', tg(true)) + row('Delay and what-if analysis', 'Time impact, fragnets and scenario copies.', tg(true)) + row('Resource levelling', 'Levels to your crews and explains the change.', tg(true)) + row('Report writer', 'Summary and report packs; sending stays with you.', tg(false)) + `<div class="s-r">${bt(ic('plus', 12) + ' Add skill', 'sm')}<span class="s-mu">Skills also appear in the composer’s Skill menu.</span></div>`))
      + notes(nt('<b>Choose Auto</b>: the composer chip reads “Auto” and each reply names the model that answered.'), nt('<b>Turn Compare off</b>: the picker hides “Compare 2–4” and the chip shows one model.'), pn('Skedy “Answer with” and Model (ModelSetupTab.jsx)', 'one provider and model for chat', 'Auto, composer options, skills and per-project override'))
  }));
  const history = win(W({
    active: 'chat', hint: 'History lives in this browser and, signed in, on your account.', title: 'Chat', desc: 'History, web search and attachments.',
    body: nw(card('History and retention', '', row('Keep chat history', 'Older chats are deleted after this time. Pinned chats are kept.', sl('90 days', 160)) + row('Chats kept', '200 chats (the session store cap); the oldest unpinned go first.', '<span class="s-mu">137 of 200</span>') + row('Export chats', 'Download all chats as a JSON file.', bt('Export')) + row('Delete all chats', 'Removes every chat on this device. Schedules are not touched.', bt('Delete all…', 'bad'))))
      + pt(card('Chat sessions today', '', row('Sessions for this schedule', 'Assist keeps sessions per project and version (sessions.js, cap 200). Home chat shares the same store.', '<span class="s-mu">Built</span>')))
      + nw(card('Web search', 'Lets a reply look things up online. Search terms leave your device; schedule content never does.', row('Allow web search', 'Adds a Web search button to the composer.', tg(true)) + row('Ask before searching', 'Show the query first and let me send or skip it.', tg(true))))
      + nw(card('Attachments', '', row('Allow attachments', 'Paperclip in the composer.', tg(true)) + row('Allowed types', 'XER, XML, XLSX, CSV, PDF, PNG, JPG', bt('Edit')) + row('Largest file', 'Bigger files are refused with the size shown.', sl('20 MB', 120)) + row('Read schedule files in chat', 'A dropped XER or Excel file is offered as an import instead of text.', tg(true))))
      + notes(nt('<b>Change retention</b>: a note says how many chats the new setting would delete before you confirm.'), nt('<b>Drop a 40 MB file in the composer</b>: it is refused with “Largest file is 20 MB”, nothing is sent.'))
  }));
  return mkBoard({
    id: 'CH11', slug: 'settings-chat', name: 'Chat', title: 'Settings: Chat (models, skills, history, search, attachments)', start: 'models',
    ext: 'Home chat settings that live nowhere today; Skedy “Answer with” from the Models tab Agents section.', lives: 'Settings › AI capabilities › Chat. Composer chip and picker link here.',
    views: [{ id: 'models', label: 'Models & skills', html: models }, { id: 'history', label: 'History, search, files', html: history }],
    refs: { note: 'andalai picker and skill menu show the composer behaviour; Orca rows for the page pattern.', shots: [{ n: 'S6-picker', cap: 'andalai: model picker with Compare toggle and Skill menu (behaviour only).' }, { n: 'S3-rows', cap: 'Orca: cards of rows with toggles and selects.' }] },
    side: {
      must: ['Default model select with Auto (recommended) first, and the billing choice Use Solvarium credits | Use my API key.', 'Composer options as toggles: model chip, per-reply cost hint, Compare with the largest number of columns (2, 3, 4).', 'Skills as rows with a toggle and a one-line purpose, plus Add skill.', 'History: retention select, count against the 200-chat cap, Export chats, Delete all chats (confirms).', 'Web search toggle with “Ask before searching”; says what leaves the device.', 'Attachments: toggle, allowed types, largest file, how schedule files are handled.'],
      motion: [['Toggle', 'Knob slides 120 ms'], ['Delete all', 'Confirm dialog; focus returns to the button'], ['Reduce Motion', 'Knob jumps']],
      stories: [['CHS-260', 'new', 'Default model with Auto', ''], ['CHS-261', 'new', 'Composer options: chip, cost hint, Compare columns', ''], ['CHS-262', 'new', 'Skills list with toggles and Add skill', ''], ['CHS-263', 'partial', 'History and retention', 'agent/sessions.js store, cap 200, SessionRail.', 'retention select, export and delete all'], ['CHS-264', 'new', 'Web search switch', ''], ['CHS-265', 'new', 'Attachments: types and size', ''], ['CHS-266', 'partial', 'Skedy Answer with and Model', 'ModelSetupTab.jsx AgentsPane (ChatDefault).', 'Auto, and this page as the one place']],
      where: 'Settings › AI capabilities › Chat. Code now: app/src/agent/sessions.js, views/HomeComposer.jsx, ModelSetupTab.jsx (ChatDefault). Behaviour source: PRD-Dual-Mode-AI-Chat §5–§7. Open: skills are drawn as a list; where they are stored (user or org) is for the owner.'
    }
  });
})();

// ------------------------------------------------------------------ CH12 Billing & credits
const ch12 = (() => {
  const plan = win(W({
    active: 'billing', hint: 'Your own plan and wallet. Switch scope to manage the organisation’s.', title: 'Billing & credits', desc: 'Plan, credits and usage.',
    body: pt(card('Plan', 'Every plan runs every feature. Plans differ only in how many projects are active at once.', `<div class="s-g3"><div class="s-pack"><span class="s-mu">Free</span><b>Rp 0</b><span class="s-mu">3 active projects · 2 archives a week</span></div><div class="s-pack on"><span class="s-mu">Pro · current plan</span><b>Rp 149.000 / month</b><span class="s-mu">Unlimited active projects</span></div><div class="s-pack"><span class="s-mu">Team</span><b>Shared seats</b><span class="s-mu">Shared seats and knowledge: coming later</span></div></div>` + row('Billed in IDR through Xendit', 'Charged in IDR. Indonesia pays in IDR, other countries in USD (Paddle). Renews on 7 Dec 2026.', bt('Manage billing')) + row('Cancel at period end', 'After that date, projects beyond the free limit become read-only. Nothing is deleted.', bt('Cancel at period end', 'bad') + bt('Keep Pro'))))
      + `<div class="s-bn warn">${ic('info', 14)}<span>SANDBOX: checkout is a test run. No card is taken and no money moves until a payment provider is chosen.</span></div>`
      + card('Invoices', '', table(['Date', 'Provider', 'Amount', ''], [['7 Nov 2026', 'Xendit', 'Rp 149.000', pl('paid', 'ok')], ['7 Oct 2026', 'Xendit', 'Rp 149.000', pl('paid', 'ok')]], [140, 160, 160, 120]))
      + notes(pn('Pricing and Billing (billing.* strings, server/billing/*)', 'Free / Pro / Team, Xendit IDR and Paddle USD, invoices, cancel and resume', 'placed in Settings with scope; credits are new'), nt('<b>Press Manage billing</b>: opens the provider’s hosted page; Solvarium shows “Billed in IDR through Xendit”.'))
  }));
  const credits = win(W({
    active: 'billing', scope: 'Riverside Build Co', hint: 'Organisation wallet: shared by members within their caps. Personal wallet is under the Personal scope.', title: 'Billing & credits', desc: 'Credits, wallets and per-member limits.',
    body: nw(card('Wallet', '', `<div class="s-r"><div class="s-rt"><b>Credits</b><span>Starter 300 (expire 31 Dec) · purchased 4,520</span></div><div class="s-rc"><b style="font-size:20px">4,820</b>${bt('Top up', 'pri')}</div></div>` + row('Wallet', 'Who pays when you chat with Use Solvarium credits.', sg(['Personal', 'Riverside Build Co'], 1)) + row('Low-balance banner', 'Show a banner in Home below this balance.', inp('500 credits', { min: 110 }))))
      + nw(card('Members and caps', 'Like a team plan: each member has a monthly cap on organisation credits.', table(['Member', 'Role', 'Cap / month', 'Used'], [['Rina', 'Owner', '1,000', '412'], ['Budi', 'Planner', '500', '500 (reached)'], ['Sari', 'Planner', '300', '88'], ['3 more', 'Viewer', '300', '—']], [150, 120, 130, 160]) + row('Members may use their own API key', 'Those messages use no credits.', tg(true))))
      + nw(card('Credit packs', 'Paid in IDR through Xendit: QRIS, virtual account or e-wallet.', `<div class="s-g4"><div class="s-pack"><span class="s-mu">Small</span><b>500</b><span class="s-mu">Rp 75.000</span></div><div class="s-pack on"><span class="s-mu">Standard</span><b>2,000</b><span class="s-mu">Rp 260.000</span></div><div class="s-pack"><span class="s-mu">Large</span><b>6,000</b><span class="s-mu">Rp 720.000</span></div><div class="s-pack"><span class="s-mu">Team</span><b>20,000</b><span class="s-mu">Rp 2.200.000</span></div></div>` + row('Pay with', '', sg(['QRIS', 'Virtual account', 'E-wallet'], 0))))
      + notes(nt('<b>Pick a pack and Pay</b>: Xendit opens; the balance updates when the payment webhook arrives, usually within a minute.'), nt('<b>A member reaches the cap</b>: their messages stop with “Monthly cap reached”; an admin can raise it here.'))
  }));
  const usage = win(W({
    active: 'billing', scope: 'Riverside Build Co', hint: 'Usage of the organisation, last 30 days.', title: 'Billing & credits', desc: 'Usage.',
    body: card('Credits used this month', '', `<div class="s-r"><div class="s-rt"><b>1,000 of 4,820 credits</b><span>Resets on 1 Dec 2026</span></div><div class="s-rc"><div class="s-pb" style="width:260px"><i style="width:21%"></i></div></div></div>` + row('AI requests', '12 of 60 used this window; resets at 15:10.', '<span class="s-mu">hosted limit per organisation</span>'))
      + nw(card('By model', '', table(['Model', 'Messages', 'Credits'], [['Auto', '212', '640'], ['Claude Opus 5.5', '38', '260'], ['Compare runs (2 to 4 models)', '14', '100']], [330, 140, 140])))
      + nw(card('By member', '', table(['Member', 'Messages', 'Credits'], [['Rina', '120', '412'], ['Budi', '96', '500'], ['Sari', '48', '88']], [330, 140, 140])))
      + nw(card('Last 10 wallet rows', '', table(['Date', 'What', 'Credits'], [['7 Nov', 'Chat · Claude Opus 5.5', '-3'], ['7 Nov', 'Top up Standard (Xendit)', '+2,000'], ['6 Nov', 'Compare · 3 models', '-9']], [120, 330, 140])))
      + notes(nt('<b>Click a row</b> in By model: the table below filters to that model.'), nt('<b>Export usage</b> (CSV) is on the card menu.'))
  }));
  return mkBoard({
    id: 'CH12', slug: 'settings-billing', name: 'Billing & credits', title: 'Settings: Billing & credits (plan, wallets, usage)', start: 'plan',
    ext: 'Pricing / Billing pages (billing.* strings, server/billing/*: Xendit IDR, Paddle USD, invoices).', lives: 'Settings › Account › Billing & credits; composer balance chip and wallet sheet open here.',
    views: [{ id: 'plan', label: 'Plan (Personal)', html: plan }, { id: 'credits', label: 'Wallets (Organisation)', html: credits }, { id: 'usage', label: 'Usage', html: usage }],
    refs: { note: 'No source shows a wallet or usage screen; Orca rows give the page pattern only.', shots: [{ n: 'S3-rows', cap: 'Orca: cards of rows. No reference for wallets or credit packs exists; those are ours.' }] },
    side: {
      must: ['Plan card with Free, Pro, Team, the current plan marked, price in IDR or USD by country and the provider named.', 'Manage billing, Cancel at period end and its effect text, Keep Pro when cancelling, invoices with provider and paid pill.', 'Sandbox banner while no payment provider is live.', 'Wallet with starter and purchased credits, Top up, low-balance threshold, Personal | Organisation switch.', 'Members and caps table with used and “reached” state; admin-only edit.', 'Credit packs paid through Xendit: QRIS, virtual account, e-wallet.', 'Usage by model and by member, AI requests used / limit / reset, and the last 10 wallet rows.'],
      motion: [['Pick a pack', 'Outline moves 120 ms'], ['Balance changes', 'Number counts to the new value in 400 ms'], ['Reduce Motion', 'Number changes at once']],
      stories: [['CHS-270', 'built', 'Plans Free / Pro / Team and current plan', 'Pricing and Billing screens, billing.* strings.'], ['CHS-271', 'built', 'Currency and provider: Xendit IDR, Paddle USD', 'server/billing/meta.mjs billingDetails.'], ['CHS-272', 'new', 'Credit wallets: personal and organisation', ''], ['CHS-273', 'new', 'Per-member caps', ''], ['CHS-274', 'new', 'Credit packs via Xendit QRIS, VA, e-wallet', ''], ['CHS-275', 'partial', 'Usage views', 'AI requests used / limit / reset (Readiness).', 'by model, by member, wallet rows'], ['CHS-276', 'built', 'Invoices, cancel at period end, Keep Pro', 'billing.* strings.']],
      where: 'Settings › Account › Billing & credits. Code now: server/billing/*, billing.* i18n. New: wallet tables and packs (PRD-Dual-Mode-AI-Chat §6). Open: prices and pack sizes are placeholders, owner to set them.'
    }
  });
})();

// ------------------------------------------------------------------ CH13 Integrations
const ch13 = (() => {
  const it = (icn, t, d, st, ctl) => `<div class="s-r"><span class="s-tile">${ic(icn, 18)}</span><div class="s-rt"><b>${t}</b><span>${d}</span></div><div class="s-rc">${st}${ctl}</div></div>`;
  const list = win(W({
    active: 'integ', hint: 'Connections here are yours. An admin can connect shared ones for the organisation.', title: 'Integrations', desc: 'Where schedules come from and go to, and which tools agents may use.',
    body: card('Schedule files', '', it('file', 'Primavera P6 (XER)', 'Import and export XER. Files are read in this browser.', pl('Built in', 'ok'), bt('Open Import', 'sm')) + it('file', 'Microsoft Project (XML)', 'Import and export MSPDI XML.', pl('Built in', 'ok'), bt('Open Import', 'sm')) + it('file', 'Excel and Google Sheets', 'Import with sheet and column mapping; learned templates are reused.', pl('Built in', 'ok'), bt('Open Import', 'sm')) + it('file', 'Spider Project', 'Spider-compatible CPM and RSC; imports its files.', pl('Built in', 'ok'), bt('Open Import', 'sm')))
      + nw(card('Cloud', '', it('drive', 'Google Drive', 'Open and save schedules and exports in a folder you choose. Read and write to that folder only.', pl('Not connected'), bt('Connect', 'pri sm')) + it('drive', 'Google Sheets', 'Use a sheet as a live import source.', pl('Not connected'), bt('Connect', 'pri sm')) + it('chart', 'Power BI', 'Export a dataset your report reads.', pl('Not connected'), bt('Connect', 'pri sm'))))
      + pt(card('Agent connectors', '', it('mcp', 'Agent access (MCP relay)', 'MCP relay, the WebMCP switch (off by default), read-only connections and the tools agents may use.', pl('Off', 'warn'), bt('Open window F173', 'sm')) + it('plug', 'Add-ins', 'Excel add-in and other companions that talk to this schedule.', pl('1 installed', 'ok'), bt('Manage', 'sm'))))
      + notes(pn('Connections menu, F173 Agent access window, Add-ins tab', 'each exists as its own screen', 'one page listing all with status'), nt('<b>Press Connect</b>: the provider’s consent page opens; you return here and the row reads Connected with the account name.'), nt('<b>BETA</b>: Cloud connectors can change before release; schedule files never depend on them.'))
  }));
  const connect = win(W({
    active: 'integ', hint: 'Connections here are yours.', title: 'Integrations', desc: 'Where schedules come from and go to, and which tools agents may use.',
    body: card('Google Drive', '', row('Status', 'Connected as rina@… (account name shown, not the address)', pl('Connected', 'ok')) + row('Folder', 'Solvarium reads and writes only inside this folder.', `${inp('Riverside Depot / Schedules', { min: 220 })}${bt('Choose', 'sm')}`) + row('Save exports here', 'PDF, XLSX and XER exports go to the folder.', tg(true)) + row('Disconnect', 'Removes the saved access. Files in Drive stay.', bt('Disconnect', 'bad')))
      + bn('bad', `${ic('x', 14)}<span><b>Google Sheets</b> access expired. Connect again to keep the import source live.</span><span class="s-sp"></span>${bt('Reconnect', 'sm')}`)
      + card('Agent access', '', row('WebMCP', 'Let an agent in your browser call Solvarium tools. Off by default.', tg(false)) + row('Read-only connections', '1 connection can read, none can write.', bt('Review')) + row('Tools agents may use', '14 of 22 allowed.', bt('Edit tools')))
      + notes(nt('<b>Disconnect</b>: confirm in a dialog; the row returns to “Not connected”.'), nt('<b>Turn WebMCP on</b>: a warning lists the tools it exposes before the switch changes.'))
  }));
  return mkBoard({
    id: 'CH13', slug: 'settings-integrations', name: 'Integrations', title: 'Settings: Integrations (BETA)', start: 'list',
    ext: 'The Connections menu, Agent access (F173) and the Add-ins tab, each its own screen today.', lives: 'Settings › Set up › Integrations; Home menu Connections opens here.',
    views: [{ id: 'list', label: 'All integrations', html: list }, { id: 'connect', label: 'Connected / expired', html: connect }],
    refs: { note: 'Orca Settings, for the pattern only.', shots: [{ n: 'S1-nav', cap: 'Orca: Integrations in the Set up group.' }] },
    side: {
      must: ['Rows with an icon tile, name, one-line purpose, state pill and one button.', 'Schedule files (XER, XML, Excel and Google Sheets, Spider) marked Built in with a shortcut to Import.', 'Cloud (Google Drive, Google Sheets, Power BI) with Connect.', 'Connected row shows the account name, the folder, an Off-switchable export option and Disconnect.', 'An expired connection shows an error banner with Reconnect.', 'Agent access (MCP relay, WebMCP default off, read-only connections, tools allowed) and Add-ins.'],
      motion: [['Connect', 'Button shows Connecting… until the provider returns'], ['Reduce Motion', 'No spinners animation, text only']],
      stories: [['CHS-280', 'partial', 'One Integrations page with status for all', 'Connections menu, Add-ins tab, F173 window.', 'the single page'], ['CHS-281', 'built', 'P6 XER, MSP XML, Excel import and export', 'io/ modules.'], ['CHS-282', 'built', 'Spider Project import', 'Spider mode.'], ['CHS-283', 'new', 'Google Drive and Sheets connections', ''], ['CHS-284', 'built', 'Agent access, MCP relay, WebMCP switch', 'F173Window.jsx.'], ['CHS-285', 'built', 'Add-ins', 'Add-ins tab.'], ['CHS-286', 'new', 'Connect, expired and disconnect states', '']],
      where: 'Settings › Set up › Integrations (BETA). Code now: views/AccountMenu.jsx not involved; workspace/windows/F173Window.jsx, io/*. Open: which cloud providers ship first (owner).'
    }
  });
})();

// ------------------------------------------------------------------ CH14 Updates
const ch14 = (() => {
  const upd = (unread, over) => win(W({
    active: 'updates', unread, hint: 'Updates apply to this install, whatever the scope.', title: 'Updates & licences', desc: 'Version, update channel and the licences of what Solvarium is built from.',
    body: (unread ? nw(bn('info', `${ic('refresh', 14)}<span><b>Version 1.3.0 is ready.</b> Restart to finish the update.</span><span class="s-sp"></span>${bt('Restart now', 'pri sm')}`)) : '')
      + card('Solvarium', '', row('Version', '1.2.0 · installed 28 Oct 2026', '<span class="s-mu">up to date as of 14:02</span>') + row('Check for updates', 'Looks for a newer version now.', bt('Check for updates')) + row('Update channel', 'Beta gets features about two weeks earlier.', sg(['Stable', 'Beta'], 0)) + row('Download updates automatically', 'Install happens when you restart, never in the middle of a session.', tg(true)) + row('Release notes', 'What changed in each version.', bt('Open What’s new', 'sm')))
      + pt(card('Licences', '', row('Solvarium licence', 'Pro · Riverside Build Co · 6 seats', bt('Manage')) + row('Third-party notices', 'Open-source parts and their licences (MIT and others).', bt('View notices'))))
      + notes(pn('Licence and notices text in the repo (LICENSE, NOTICE)', 'the files only', 'a screen that shows them with the licence holder'), nt('<b>Press Check for updates</b>: the row reads “Checking…”, then “Version 1.3.0 is available” or “Up to date”.'), nt('<b>Closing with Later</b>: the pop-up returns after 24 hours; the dot on this nav item stays.'))
    , over
  }));
  const popup = `<div class="s-toast" role="dialog" aria-label="Update available"><h4>Update available · 1.3.0</h4><div class="s-mu">You have 1.2.0.</div><ul><li>Chat sessions and a model picker on Home</li><li>Settings page with onboarding checklist</li><li>Faster XER import on large schedules</li></ul><div style="display:flex;gap:8px;justify-content:flex-end">${bt('Later')}${bt('Update now', 'pri')}</div></div>`;
  const pop = upd(true, nw(popup).replace('class="isnew" style=""', 'class="isnew" style="position:absolute;right:16px;bottom:34px;z-index:6"').replace('class="s-toast"', 'class="s-toast" style="position:static;box-shadow:none"'));
  const page = upd(false, '');
  const pin = win(W({
    active: 'updates', hint: 'Developer view: shown to admins of the install.', title: 'Updates & licences', desc: 'Upstream pin of the parts copied from Orca (MIT).',
    body: nw(card('Orca upstream pin', 'vendor/orca holds the copied files, kept close to upstream. Our changes go through a thin adapter layer.', `<dl class="s-kv"><dt>Upstream</dt><dd>stablyai/orca (MIT)</dd><dt>Pinned commit</dt><dd class="s-mono">a41c9e2 · 3 Nov 2026</dd><dt>Tracked files</dt><dd>41, each with its upstream path and blob hash</dd><dt>Behind upstream</dt><dd>7 commits touch our files <span class="s-pl warn">review</span></dd></dl>` + row('Check upstream', 'pnpm orca:check lists upstream commits since the pin that touch our files. Read only.', bt('Run orca:check')) + row('Sync branch', 'pnpm orca:sync makes branch orca-sync/a41c9e2, three-way merges each file and writes SYNC-REPORT.md.', bt('Open sync report', 'sm'))))
      + nw(card('Gate before merge', 'Nothing auto-merges. A green branch is merged by the router or the owner.', `<div class="s-r">${dot('ok')}<div class="s-rt"><b>pnpm check</b><span>lint, typecheck, unit, DB, build, clean-room and key-leak scans</span></div><div class="s-rc">${pl('passed', 'ok')}</div></div><div class="s-r">${dot('warn')}<div class="s-rt"><b>Browser smoke</b><span>/settings/*, onboarding and the session sidebar</span></div><div class="s-rc">${pl('not run', 'warn')}</div></div><div class="s-r">${dot()}<div class="s-rt"><b>Merge</b><span>Fail leaves the branch unmerged; main keeps the old pin.</span></div><div class="s-rc">${pl('waiting')}</div></div>`))
      + card('Third-party notices', '', row('Orca (MIT)', 'Settings shell, session list, onboarding checklist', bt('Licence', 'sm')) + row('GridCraft (upstream pin)', 'Spreadsheet crafts; built from the pin, never committed', bt('Licence', 'sm')))
      + notes(nt('<b>Run orca:check</b>: the list of upstream commits appears with the files they touch; nothing changes on disk.'), nt('<b>A failed gate</b> shows the failing step in red and keeps Merge disabled.'))
  }));
  return mkBoard({
    id: 'CH14', slug: 'settings-updates', name: 'Updates & licences', title: 'Update available pop-up and Settings: Updates & licences', start: 'popup',
    ext: 'Nothing today (no update prompt); the pin pattern is the GridCraft pin in docs/roadmap/gridcraft-link.md.', lives: 'Pop-up anywhere in the app; Settings › Account › Updates & licences. Pin view: admins.',
    views: [{ id: 'popup', label: 'Update available', html: pop }, { id: 'page', label: 'Updates page', html: page }, { id: 'pin', label: 'Orca upstream pin', html: pin }],
    refs: { note: 'No source shows an update pop-up; Orca rows give the page pattern only.', shots: [{ n: 'S3-rows', cap: 'Orca: cards of rows. No reference frame shows an update prompt, so the pop-up is ours.' }] },
    side: {
      must: ['Pop-up “Update available · 1.3.0” with the current version, 2 to 4 changes and the buttons Later and Update now.', 'A dot on the Updates nav item while an update waits; Restart now banner on the page once downloaded.', 'Page: version and install date, Check for updates, channel (Stable | Beta), automatic download, release notes link.', 'Licences card: Solvarium licence and third-party notices.', 'Orca upstream pin: upstream, pinned commit, tracked files, commits behind, Run orca:check, sync branch and report.', 'Gate before merge: pnpm check, browser smoke, merge; a fail keeps the old pin.'],
      motion: [['Pop-up', 'Slides up 8 px and fades in, 160 ms; Esc or Later closes'], ['Download', 'Progress bar fills with the real bytes'], ['Reduce Motion', 'No slide, no fade']],
      stories: [['CHS-290', 'new', 'Update available pop-up with Later and Update now', ''], ['CHS-291', 'new', 'Updates page with check, channel and auto download', ''], ['CHS-292', 'new', 'Licences and third-party notices', ''], ['CHS-293', 'new', 'Orca upstream pin card (orca:check, UPSTREAM.json)', ''], ['CHS-294', 'new', 'Sync branch and gate before merge', ''], ['CHS-295', 'partial', 'What’s new entries linked from Updates', 'New tab / whatsNew.js.', 'link from the Updates page']],
      where: 'Pop-up in the app shell; Settings › Account › Updates & licences. Plan: solvarium-chat/docs/roadmap/orca-shell.md “Updating from Orca”. Open: how a web build updates (reload prompt) vs the desktop build (Restart).'
    }
  });
})();

export default [ch11, ch12, ch13, ch14];
