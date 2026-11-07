# Chat shell: Settings coverage rows (CH07-CH14)

Rows CHS-200 to CHS-296, one per story on the Settings boards. Status: built (exists in the app today), partial (exists, part missing), new (not built). Check for every row: the story is drawn in the board window with its NEW / PARTIAL tag, listed in the board's Stories card, and the canvas lint passes (`lint_boards.mjs project --after-only`, CH07-CH14 ok). The Models tab control map is at the end.

| Code | Board | Requirement | Today in app | Still missing | Status |
|------|-------|-------------|--------------|---------------|--------|
| CHS-200 | CH07 | Settings as a full page with Back to app | avatar SettingsMenu in app/src/views/Header.jsx (popover). | full page and route #tab=settings | partial |
| CHS-201 | CH07 | Search box with Ctrl + F that searches every row | - | - | new |
| CHS-202 | CH07 | Grouped nav with OPTIONAL / BETA badges and update dot | - | - | new |
| CHS-203 | CH07 | Scope bar: Personal, organisation or project | - | - | new |
| CHS-204 | CH07 | General page holds the avatar menu rows (Undo and saving, Sheet ask, Learned export) | SaveSettings.jsx, SheetPick.jsx. | page layout and search | partial |
| CHS-205 | CH07 | Language moves here from the Home side menu; no Theme row (Settings follows the app theme) | HomeTab.jsx side menu EN / ID. | row in Settings; the side menu keeps a shortcut | partial |
| CHS-206 | CH07 | Account, Agent access (F173), Team settings and Help rows open the existing screens | Header.jsx settings-panel. | - | built |
| CHS-210 | CH08 | Checklist page with list left and detail right | - | - | new |
| CHS-211 | CH08 | SETUP and MILESTONES groups with n/N counters | - | - | new |
| CHS-212 | CH08 | Detail panel: title, Done line, text, outcome preview, action | - | - | new |
| CHS-213 | CH08 | Home “!” setup box shows progress and opens this page | - | - | new |
| CHS-214 | CH08 | The existing four steps become checklist items | app/src/onboarding/checklist.js: import, level, optimise, ask the agent. | model, compare, invite, integrate steps and Settings page | partial |
| CHS-215 | CH08 | All set state and Hide checklist | - | - | new |
| CHS-216 | CH08 | Shown to every new account, skippable, once; the “!” box reopens it | - | - | new |
| CHS-217 | CH08 | Done flags saved per user on the server, localStorage only as offline cache; server copy wins on another device | app/src/onboarding/checklist.js: flags in localStorage per user. | server copy on the user record and the sign-in sync | partial |
| CHS-220 | CH09 | One column of provider rows grouped Popular, More providers, Local models, Claude login | ModelSetupTab.jsx (ProviderRow, models-health): list grouped Set up and Add connection, detail on the right. | the single column with status pill and Connect / Manage per row; same list in the composer key sheet | partial |
| CHS-221 | CH09 | Provider fields under the opened row: Base URL, API key, Model, Custom id | ModelSetupTab.jsx ProviderCard. | opening in place under the row, scope (Personal / organisation) and the Settings page | partial |
| CHS-222 | CH09 | API key is write-only; blank keeps it | ProviderCard placeholder “saved · hint — blank keeps it”. | - | built |
| CHS-223 | CH09 | Key storage line, Keep key select, Forget key (static build) | ProviderCard, keyStore (QA-07). | - | built |
| CHS-224 | CH09 | Model select with Custom id…, Model saved, models available | ProviderCard. | - | built |
| CHS-225 | CH09 | Test result, Test chat answer and error alerts | ProviderCard t / ping. | - | built |
| CHS-226 | CH09 | Save & test, Save, Use for chat, Disconnect | ProviderCard acts. | - | built |
| CHS-227 | CH09 | Claude (login): Connect, no base URL or key | ProviderCard cli branch. | - | built |
| CHS-228 | CH09 | Local hosts panel (add, remove) | HostsPanel, local server only. | - | built |
| CHS-229 | CH09 | “How chat is paid” banner linking to Billing & credits | - | - | new |
| CHS-230 | CH09 | Provider presets with their notes | app/src/agent/models.js PROVIDER_PRESETS. | - | built |
| CHS-231 | CH09 | Organisation-shared connections: admins add shared keys, members use but never see or copy them, a personal key wins | server/ai.mjs keeps per-org encrypted keys for hosted calls. | admin UI under the organisation scope, member-side use without key access, personal-over-shared precedence | new |
| CHS-240 | CH10 | Skedy: Answer with, Model, Agent apply | ModelSetupTab.jsx AgentsPane. | - | built |
| CHS-241 | CH10 | Detected local agents with Refresh | AgentsPane (local server only). | - | built |
| CHS-242 | CH10 | Claude Code switch and model | AgentsPane cc row. | - | built |
| CHS-243 | CH10 | Skedy’s team: Memory and Mention | AgentRow, roster.js (26 agents). | - | built |
| CHS-244 | CH10 | Task assignment table | OrchPane. | - | built |
| CHS-245 | CH10 | Fallback order: reorder, remove, add | OrchPane. | - | built |
| CHS-246 | CH10 | Paused notice and Allow now | OrchPane pause(). | - | built |
| CHS-247 | CH10 | Accuracy benchmark, scores, misses | Moved to CH22: covered by CHS-400 to CHS-414. | - | built |
| CHS-248 | CH10 | Solvers table | Moved to CH23: covered by CHS-420 to CHS-431. | - | built |
| CHS-249 | CH10 | Readiness checks | Moved to CH24: covered by CHS-440 to CHS-452. | - | built |
Moved to CH24: covered by CHS-452. | target is Settings › AI Provider Accounts | partial |
| CHS-251 | CH10 | Orchestration rows for credits vs key fallback | - | - | new |
| CHS-260 | CH11 | Default model with Auto | - | - | new |
| CHS-261 | CH11 | Composer options: chip, cost hint, Compare columns | - | - | new |
| CHS-262 | CH11 | Skills = the existing task presets, with a default skill and All skills… | agent/presets.js (14 presets), task preset cards. | default skill and per-skill toggles; no plan limit on skills (all 14 on every plan) | partial |
| CHS-263 | CH11 | History and retention | agent/sessions.js store, cap 200, SessionRail. | retention select, export and delete all | partial |
| CHS-264 | CH11 | Web search switch | - | - | new |
| CHS-265 | CH11 | Attachments: types and size | - | - | new |
| CHS-266 | CH11 | Skedy Answer with and Model | ModelSetupTab.jsx AgentsPane (ChatDefault). | Auto, and this page as the one place | partial |
| CHS-270 | CH12 | Plans Free / Plus / Pro (Team later), current plan and limits by plan (draft prices: Plus Rp 149.000, Pro Rp 399.000) | plans.js has free and pro (draft) and team; Pricing and Billing screens, billing.* strings. | Missing: plus tier in plans.js and its Xendit recurring plan; limits table; the 20-online project cap (code: free 2 active / 2 archives a week, pro unlimited) | partial |
| CHS-277 | CH12 | Own key or desktop app: no limits on any plan (No limit column; Projects 20 online, unlimited on desktop) | plans.js isUnlimited (plan null = no limits). | the no-limit column and key-mode rule | new |
| CHS-271 | CH12 | Currency and provider: Xendit IDR | server/billing/meta.mjs billingDetails. | - | built |
| CHS-272 | CH12 | Credit wallets: personal and organisation | - | - | new |
| CHS-273 | CH12 | Per-member caps | - | - | new |
| CHS-274 | CH12 | Credit packs via Xendit: QRIS, e-wallet, card; VA from Rp 100.000; bonus capped at +10 % (Rp 250.000 = 2.750). Starter 50 credits once per verified email and per phone or device | - | - | new |
| CHS-275 | CH12 | Usage views | AI requests used / limit / reset (Readiness). | by model, by member, wallet rows | partial |
| CHS-276 | CH12 | Invoices, cancel at period end, Keep Pro | billing.* strings. | - | built |
| CHS-280 | CH13 | One Integrations page with status for all | Connections menu, Add-ins tab, F173 window. | the single page | partial |
| CHS-281 | CH13 | P6 XER, MSP XML, Excel import and export | io/ modules. | - | built |
| CHS-282 | CH13 | Spider Project import | Spider mode. | - | built |
| CHS-283 | CH13 | Google Drive and Sheets connections (first provider; OneDrive / SharePoint next, Dropbox later) | io/google/drive.js (Connect, Picker, download, upload, sheetCreate), F188Window.jsx | the Integrations row with account name, folder and Disconnect | partial |
| CHS-284 | CH13 | Agent access, MCP relay, WebMCP switch | F173Window.jsx. | - | built |
| CHS-285 | CH13 | Add-ins | Add-ins tab. | - | built |
| CHS-286 | CH13 | Connect, expired and disconnect states | - | - | new |
| CHS-287 | CH13 | Microsoft OneDrive / SharePoint connection (second); Dropbox (later) | - (SharePoint is only an adapter name in analysis/progress/pulls.js; no OneDrive, Dropbox, Box or S3 code) | all of it | new |
| CHS-290 | CH14 | Update available pop-up with Later and Update now | - | - | new |
| CHS-291 | CH14 | Updates page with check, channel and auto download | - | - | new |
| CHS-292 | CH14 | Licences and third-party notices | - | - | new |
| CHS-293 | CH14 | Orca upstream pin card (orca:check, UPSTREAM.json) | - | - | new |
| CHS-294 | CH14 | Sync branch and gate before merge | - | - | new |
| CHS-295 | CH14 | What’s new entries linked from Updates | New tab / whatsNew.js. | link from the Updates page | partial |
| CHS-296 | CH14 | Web build: quiet “New version ready · Reload” banner; Reload disabled while a save is pending; desktop keeps “Restart to update” | - | all of it | new |

## Models tab control map (today's Models tab, `ModelSetupTab.jsx`)

| Control | Board | Row |
|---------|-------|-----|
| Provider list and presets | CH09 | CHS-220, CHS-230 |
| Card fields (name, base URL, protocol) | CH09 | CHS-221 |
| API key (write-only) | CH09 | CHS-222 |
| Key storage line, Keep key, Forget key | CH09 | CHS-223 |
| Model select, Custom id, Model saved, N models | CH09 | CHS-224 |
| Test result and Test chat | CH09 | CHS-225 |
| Save & test, Save, Use for chat, Disconnect | CH09 | CHS-226 |
| Claude login Connect | CH09 | CHS-227 |
| Local hosts panel (host list, Add host, rules) | CH09 | CHS-228 |
| How chat is paid banner | CH09 | CHS-229 |
| Organisation-shared connections (admin keys, member use) | CH09 | CHS-231 |
| Skedy Answer with, Model, Agent apply | CH10 | CHS-240 |
| Detected agents and Refresh | CH10 | CHS-241 |
| Claude Code switch and model | CH10 | CHS-242 |
| Skedy's team: Memory and Mention | CH10 | CHS-243 |
| Task table | CH10 | CHS-244 |
| Fallback order | CH10 | CHS-245 |
| Paused notice and Allow now | CH10 | CHS-246 |
| Benchmark | CH22 | CHS-247 (CHS-400 to 414) |
| Solvers | CH23 | CHS-248 (CHS-420 to 431) |
| Readiness | CH24 | CHS-249 (CHS-440 to 452) |
| Header readout "Model setup" opens Settings | CH24 | CHS-250 (CHS-452) |
| Billing-mode fallback rows | CH10 | CHS-251 |
