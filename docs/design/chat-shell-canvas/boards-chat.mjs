// Boards CH01-CH06 (worker A). Each board is { id, slug, title, tier, html, logic, h }; build.mjs writes them.
// Status of every element is checked against app/src/views/HomeTab.jsx, HomeComposer.jsx, agent/sessions.js, onboarding/checklist.js (see chat-rows.mjs).
import { ic, gl, nw, pt, note, pnote, homeV, hello, starts, composer, sideMenu, chatRow, mkBoard } from './chat-ui.mjs';

// Board heights, tuned from the render (node render.mjs prints nothing about them; measure with the .board scrollHeight).
export const HEIGHTS = { CH01: 2230, CH02: 2160, CH03: 1980, CH04: 2150, CH05: 2210, CH06: 2150 };
const REF = { note: 'Third-party frames, cropped, for parity only. The board above keeps Solvarium\'s own look.' };

// ------------------------------------------------------------------ CH01 Home chat
const setupBox = (open, mk) => (mk ? pt : (x) => x)(`<div class="c-setup" role="region" aria-label="Finish setting up">
<div class="t"><span class="c-bang" aria-hidden="true">!</span>Finish setting up<span class="n">2 of 5</span></div><div class="pr"><i style="width:40%"></i></div>
${open ? `<ul><li class="d"><span class="c-ck">${gl('check', 9)}</span><span>Connect a model or use credits</span></li><li class="d"><span class="c-ck">${gl('check', 9)}</span><span>Import a P6 / XER or Excel schedule</span></li><li><span class="c-ck"></span><span>Run a health check</span></li><li><span class="c-ck"></span><span>Set your default model</span></li><li><span class="c-ck"></span><span>Invite your team</span></li></ul>` : '<ul><li><span class="c-ck"></span><span>Next: Run a health check</span></li></ul>'}
<div class="a"><button type="button" class="bt">Continue</button><button type="button" class="bg">${open ? 'Hide' : 'Later'}</button></div></div>`, 'margin:auto 0 8px;flex:none;padding-top:2px');
const chats = ({ search = '', find = false, menuRow = '', mark = false, hideDel = false, results = null } = {}) => {
  const row = (t, o) => chatRow(t, o);
  const body = results ? `<div class="c-gl">2 chats match “delay”</div>${row('<mark style="background:var(--warn-soft)">Delay</mark> Groundworks scenarios', { on: true, run: true })}${row('Piling start: <mark style="background:var(--warn-soft)">delay</mark> by 5 days', {})}`
    : `<div class="c-gl">Pinned</div>${row('Weekly look-ahead', { pin: true })}<div class="c-gl">Today</div>${row('Delay Groundworks scenarios', { on: true, run: true })}${row('Why does A23 start so late?', { more: !!menuRow })}${row('Compare two models on DCMA', {})}<div class="c-gl">Yesterday</div>${row('Holiday calendar check', {})}<div class="c-gl">Last 7 days</div>${row('Level resources for Crew B', {})}${row('Import the P6 XER', {})}`;
  const inner = `<button type="button" class="smn">${ic('plus')}New chat</button><div class="c-find">${gl('search')}${search || 'Search chats'}<kbd>Ctrl+K</kbd></div>${body}${menuRow}`;
  return mark ? pt(inner, 'display:flex;flex-direction:column;gap:2px;margin:6px 0 4px;flex:none') : inner;
};
const rowMenu = `<div class="c-menu" style="left:100px;top:178px" role="menu"><button type="button" class="hl" role="menuitem">Rename<kbd>F2</kbd></button><button type="button" role="menuitem">Pin to top</button><button type="button" role="menuitem">Archive</button><hr><button type="button" class="bd" role="menuitem">Delete…<kbd>Del</kbd></button></div>`;
const hv = (inner, side) => homeV(inner, { side });
const page1 = (cmpOpt) => `${hello()}${composer(cmpOpt)}${starts()}`;
const ch01 = (() => {
  const home = hv(page1({ m: true, mode: 'credits', model: 'Auto', skill: '', web: 'off', ready: false })
    , sideMenu({ chats: chats({ mark: true }), setup: setupBox(false, true) }))
    + pnote(300, 650, 'agent/sessions.js store (cap 200, pinned) and the Assist session rail; New chat in the Home side menu', 'the chat list in the Home side menu (it lists schedules only), search, groups', 262)
    + pnote(580, 650, 'read-only status chip “Skedy · {model}” that opens Models', 'Auto, the picker and the compare label (CH02)', 262)
    + pnote(860, 650, 'hint “Enter sends · Shift+Enter new line” inside the card', 'the full copy, under the card', 262)
    + pnote(1140, 650, 'onboarding/checklist.js (4 steps) as a panel', 'the “!” box on Home, five steps, link to Settings', 262)
    + note(300, 775, '<b>Click a chat</b> in the side menu: the thread opens in place on Home and the composer keeps its draft.', 262)
    + note(580, 775, '<b>Press Ctrl+K</b>: search takes focus and the list filters as you type, groups collapse into one result list.', 262)
    + note(860, 775, '<b>Switch Use Solvarium credits | Use my API key</b>: the composer stays mounted, the draft and the focus stay; only the status chip changes (CH04, CH05).', 290)
    + note(1160, 775, '<b>Press Enter</b> to send, <b>Shift+Enter</b> for a new line. Send is off while the box is empty.', 262);
  const menu = hv(page1({ mode: 'credits', model: 'Auto' }), sideMenu({ chats: chats({ menuRow: rowMenu }), setup: setupBox(false) }))
    + note(300, 650, '<b>Hover a chat, click the dots</b> (or right-click): Rename, Pin to top, Archive, Delete. Delete needs a second click and is undoable for 8 s.', 262)
    + note(600, 650, '<b>Skedy is working</b> in the first chat: a teal dot stays on its row until the reply ends, even if you open another chat.', 262);
  const search = hv(page1({ mode: 'credits', model: 'Auto' }), sideMenu({ chats: chats({ search: 'delay', results: true }), setup: setupBox(false) }))
    + note(300, 650, '<b>Type in the search box</b>: pinned, today and older chats become one result list, matches marked. Titles and the first question are searched.', 262)
    + note(600, 650, '<b>Press Esc</b> to clear the search and return to the groups. A search with no match says “No chats match” and offers New chat.', 262);
  const del = hv(page1({ mode: 'credits', model: 'Auto' }), sideMenu({ chats: chats({}).replace(/<button type="button" class="smr"><span>Why does A23 start so late\?<\/span><\/button>/, ''), setup: setupBox(false) }))
    + `<div class="c-toast" style="left:calc(50% + 140px);top:830px" role="status">Chat “Why does A23 start so late?” deleted<button type="button">Undo</button></div>`
    + note(300, 650, '<b>Click Undo</b> within 8 s: the chat returns to its place with its messages. After 8 s it is removed from this device and the server.', 262);
  const setup = hv(page1({ mode: 'credits', model: 'Auto' }), sideMenu({ chats: `<button type="button" class="smn">${ic('plus')}New chat</button><div class="c-find">${gl('search')}Search chats<kbd>Ctrl+K</kbd></div><div class="c-gl">Today</div>${chatRow('Delay Groundworks scenarios', { on: true, run: true })}${chatRow('Why does A23 start so late?', {})}`, schedules: false, fold: false, setup: setupBox(true) }))
    + note(300, 650, '<b>Click an item</b> in the box: the matching screen opens (Import, Health, Models, Team). A finished item gets a teal check.', 262)
    + note(600, 650, '<b>Click Continue</b>: Settings opens on Onboarding checklist (CH08) at the next open item. Hide keeps the box for the next visit; Skip in Settings removes it.', 270);
  return mkBoard({
    id: 'CH01', slug: 'home-chat', title: 'Home chat: sessions, composer and the “!” setup box',
    ext: 'The Home tab (HM01) and its composer (HomeComposer.jsx). Keeps Attach, the schedule chip, Send / Stop, the slash list and the Retry line unchanged.',
    lives: 'Home tab › left side menu (Chats, setup box) and the composer under the greeting. Opens from the first tab, no extra route.',
    states: [{ id: 'home', label: 'Chats', html: home }, { id: 'menu', label: 'Row menu', html: menu }, { id: 'search', label: 'Search', html: search }, { id: 'del', label: 'Deleted', html: del }, { id: 'setup', label: 'Setup box', html: setup }],
    winH: 950, h: HEIGHTS.CH01,
    must: ['Side menu lists chats grouped Pinned, Today, Yesterday, Last 7 days, Older; the open chat is highlighted and a working chat shows a dot.', 'Search chats finds by title and first question; results are one list with the match marked.', 'Row menu offers Rename, Pin to top, Archive, Delete; Delete is undoable for 8 s.', 'Composer row 1 reads: Attach, schedule chip, model chip, Skill chip, web-search toggle, Send; row 2 holds the billing switch and the status chip.', 'The “!” box shows “2 of 5”, a progress bar, the next item and Continue; it can expand to five items.', 'The hint “AI can make mistakes - check important info · Enter to send · Shift+Enter for new line” sits under the card.', 'Places, Add-ins and Alerts stay in the side menu as collapsed groups.'],
    motion: [['Open chat', 'Thread swaps in place, 120 ms ease-out; the draft is kept.'], ['Row menu', 'Fades and scales from 96 % to 100 % in 100 ms.'], ['Undo toast', 'Slides up 140 ms, stays 8 s with a thin countdown line.'], ['Working dot', 'Pulses once a second while Skedy streams.']],
    where: ['Home tab › side menu (HomeTab.jsx SideMenu) and composer (HomeComposer.jsx).', 'Sessions: <code>app/src/agent/sessions.js</code> (cap 200, pinned, bucketSessions). Checklist: <code>app/src/onboarding/checklist.js</code>.', 'Settings link opens CH08. Billing switch and chip: CH04, CH05.'],
    open: ['Places, Add-ins and Alerts fold into collapsed groups so the chat list fits (owner to confirm).', 'Pinned chats stay at the top of the list, above Today (owner to confirm).'],
    refs: { ...REF, shots: [{ n: 'CH01-1', cap: 'Chat composer of a reference chat app: model chip, skill, web search, send in one row.' }, { n: 'CH01-2', cap: 'Orca onboarding checklist: the “!” list that Continue opens (pattern only).' }, { n: 'CH01-3', cap: 'Reference chat landing: composer under a greeting, no side list shown.' }] },
  });
})();

// ------------------------------------------------------------------ CH02 Model picker, Compare and Skill
const bars = (n) => `<span class="c-bar" role="img" aria-label="Cost ${n} of 3">${[1, 2, 3].map(i => `<i${i <= n ? ' class="f"' : ''}></i>`).join('')}</span>`;
const mrow = ({ l, nm, v, pre, vis, n, lock, sel, ctl, sub }) => `<div class="c-r${sel ? ' sel' : ''}${lock ? ' lock' : ''}" role="option" aria-selected="${!!sel}">${ctl === 'cb' ? `<span class="c-cb${sel ? ' on' : ''}">${sel ? gl('check', 10) : ''}</span>` : ctl === 'rad' ? `<span class="c-rad${sel ? ' on' : ''}"></span>` : ''}<span class="c-mk l">${l}</span><div class="bd"><span class="nm">${nm}${pre ? '<span class="c-pre">Premium</span>' : ''}${lock ? gl('lock', 12) : ''}</span><span class="sub">${sub || `<span class="c-vb">${v}</span>${vis ? '<span class="c-vb">Vision</span>' : ''}`}</span></div>${n ? bars(n) : ''}</div>`;
const M = {
  auto: { l: 'A', nm: 'Auto <span style="font-weight:500;color:var(--muted)">(Recommended)</span>', sub: 'Picks a model for your request' },
  son: { l: 'C', nm: 'Claude Sonnet 5.5', v: 'Anthropic', vis: true, n: 2 },
  opus: { l: 'C', nm: 'Claude Opus 5.5', v: 'Anthropic', pre: true, vis: true, n: 3 },
  g55: { l: 'G', nm: 'GPT-5.5', v: 'OpenAI', vis: true, n: 2 },
  g55m: { l: 'G', nm: 'GPT-5.5 mini', v: 'OpenAI', n: 1 },
  gfl: { l: 'G', nm: 'Gemini 3.8 Flash', v: 'Google', vis: true, n: 1 },
  gpro: { l: 'G', nm: 'Gemini 3.8 Pro', v: 'Google', pre: true, vis: true, n: 3 },
  dsk: { l: 'D', nm: 'DeepSeek V4.1 Flash', v: 'DeepSeek', n: 1 },
};
const ALL = ['son', 'opus', 'g55', 'g55m', 'gfl', 'gpro', 'dsk'];
const picker = ({ compare = false, rows, q = '', foot = '', cnt = '', left = 150 }) => nw(`<div class="c-pk" role="dialog" aria-label="Choose model"><div class="c-pkh"><span class="cap">${compare ? 'Choose 2–4 models' : 'Choose model'}</span>${cnt ? `<span class="cnt">${cnt}</span>` : ''}<button type="button" class="c-sw" role="switch" aria-checked="${compare}"><i></i>Compare</button></div><div class="c-find2">${gl('search')}${q || 'Search models or vendors…'}</div><div class="c-rows" role="listbox" aria-label="Models">${rows}</div>${foot ? `<div class="c-pkf">${foot}</div>` : ''}</div>`, `position:absolute;left:${left}px;top:calc(100% + 6px);z-index:6`);
const ch02 = (() => {
  const base = { mode: 'credits', ready: true, text: 'Which activities push the finish date out if Groundworks slips 5 days?', cost: '≈ 3 credits' };
  const rowsA = [mrow({ ...M.auto, ctl: 'rad', sel: true }), ...ALL.map(k => mrow({ ...M[k], ctl: 'rad' }))].join('');
  const single = hv(composer({ ...base, model: 'Auto', pa: true, pop: picker({ rows: rowsA }) }) + starts(), '')
    + pnote(40, 470, 'Attach takes schedule files', 'images only with a vision model (disabled with a tooltip otherwise), limits by plan, 413 attachment_limit', 250)
    + note(40, 600, '<b>Click the model chip</b>: the list opens below the card on Home and above it when the composer is docked in a thread.', 250)
    + note(40, 720, '<b>Type in the search box</b>: rows filter by model or vendor. Up and Down move, Enter picks, Esc closes.', 250)
    + note(1230, 470, '<b>Pick a row</b>: the list closes, the chip shows the name, and the draft stays. Premium rows lock when credits cannot cover them (Locked).', 262)
    + note(1230, 620, '<b>Read the three bars</b>: cost per request, one bar is cheapest. Bars show in credits mode only.', 262);
  const rowsC = ALL.map(k => mrow({ ...M[k], ctl: 'cb', sel: ['son', 'g55', 'gfl'].includes(k) })).join('');
  const compare = hv(composer({ ...base, model: '3 models selected', modelKind: 'multi', cost: '≈ 5 credits', pop: picker({ compare: true, rows: rowsC, cnt: '3/4', foot: 'Up to 4 models' }) }) + starts(), '')
    + note(40, 470, '<b>Turn on Compare</b>: Auto leaves the list, rows get checkboxes, the header reads “Choose 2–4 models” and the counter shows 3/4.', 250)
    + note(40, 620, '<b>Tick a 5th model</b>: the box stays off and the footer says “Up to 4 models”. Send is off below 2 models.', 250)
    + note(1230, 470, '<b>Turn Compare off</b>: the last single model (or Auto) returns, with Skill and web search. Both are hidden while comparing.', 262)
    + note(1230, 620, '<b>Press Send</b>: one column per model opens in the thread (CH03). The cost hint adds the models up.', 262);
  const rowsL = [mrow({ ...M.auto, ctl: 'rad' }), mrow({ ...M.son, ctl: 'rad', sel: true }), mrow({ ...M.opus, ctl: 'rad', lock: true }), mrow({ ...M.g55, ctl: 'rad' }), mrow({ ...M.g55m, ctl: 'rad' }), mrow({ ...M.gfl, ctl: 'rad' }), mrow({ ...M.gpro, ctl: 'rad', lock: true }), mrow({ ...M.dsk, ctl: 'rad' })].join('');
  const locked = hv(composer({ ...base, model: 'Claude Sonnet 5.5', pop: picker({ rows: rowsL }) }) + starts(), '')
    + `<div class="c-card w" style="position:absolute;left:1190px;top:330px;width:290px;z-index:8" role="dialog" aria-label="Premium model locked"><b>Top up to unlock</b><p>Claude Opus 5.5 is a Premium model. Premium models open with purchased credits.</p><div class="ra"><button type="button" class="bt">Top up</button><button type="button" class="bg">Not now</button></div></div>`
    + note(40, 470, '<b>Click a locked row</b> (Free plan, credits mode): a card opens with “Top up to unlock” and the Top up button (CH04). The row never selects.', 250)
    + note(40, 620, '<b>Switch to Use my API key</b>: locked rows open at once if the key can serve them.', 250);
  const rowsK = [mrow({ ...M.auto, ctl: 'rad', sel: true }), mrow({ ...M.son, ctl: 'rad', n: 0 }), mrow({ ...M.opus, ctl: 'rad', pre: false, n: 0 })].join('');
  const byok = hv(composer({ ...base, mode: 'key', model: 'Auto', cost: '≈ 1,204 tok', status: '<button type="button" class="c-chip ok"><i></i>Anthropic · sk-ant-…q3Zr · Connected</button>', pop: picker({ rows: rowsK, foot: 'Some models need a different provider key' }) }) + starts(), '')
    + note(40, 470, '<b>With a key</b>, only models that key can serve are listed. No cost meter and no Premium lock: the provider bills you.', 250)
    + note(40, 620, '<b>Click the footer line</b> to open the key sheet and add another provider (CH05).', 250);
  const sk = [['None', 'Plain chat, no extra instructions', 0], ['Delay analysis', 'Find what a slip moves, with the driving path', 1], ['Look-ahead', 'Build a 3-week look-ahead from the data date', 0]];
  const skills = nw(`<div class="c-menu2" role="menu" aria-label="Choose skill"><div class="c-pkh"><span class="cap">Choose skill</span></div>${sk.map(([a, b, c]) => `<div class="c-r${c ? ' sel' : ''}" role="menuitemradio" aria-checked="${!!c}"><span class="c-rad${c ? ' on' : ''}"></span><div class="bd"><span class="nm">${a}</span><span class="sub">${b}</span></div></div>`).join('')}</div>`, 'position:absolute;left:300px;top:calc(100% + 6px);z-index:6');
  const skill = hv(composer({ ...base, model: 'Auto', skill: 'Delay analysis', pop: skills }) + starts(), '')
    + note(40, 470, '<b>Click Skill</b>: three rows. The chosen one is a prompt id kept on the server, never text you can edit in the box.', 250)
    + note(40, 620, '<b>Pick None</b> to clear it. Skill is hidden while Compare is on.', 250);
  const none = `<div class="c-mid" style="padding:36px 0"><b>No models match</b><span style="color:var(--muted);font-size:12.5px">Try a vendor name, such as Google or OpenAI.</span></div>`;
  const empty = hv(composer({ ...base, model: 'Auto', pop: picker({ rows: none, q: 'gemma' }) }) + starts(), '')
    + note(40, 470, '<b>Type a word with no match</b>: the list says “No models match”. Clear the box to see all rows.', 250)
    + note(40, 600, '<b>Press Esc</b> to close the list; focus returns to the model chip.', 250);
  return mkBoard({
    id: 'CH02', slug: 'model-picker', title: 'Model picker, Compare and Skill',
    ext: 'The model status chip in the Home composer (CH01), today a read-only chip that opens the Models tab. Keeps Attach and the schedule chip unchanged.',
    lives: 'Home composer › model chip and Skill chip. The same list opens from a docked composer in a thread and from the Assist drawer.',
    states: [{ id: 'single', label: 'Single', html: single }, { id: 'compare', label: 'Compare', html: compare }, { id: 'locked', label: 'Locked', html: locked }, { id: 'byok', label: 'My API key', html: byok }, { id: 'skill', label: 'Skill', html: skill }, { id: 'empty', label: 'No results', html: empty }],
    winH: 950, h: HEIGHTS.CH02,
    must: ['Header “Choose model” with a Compare switch, default off; search “Search models or vendors…”.', 'Auto (Recommended) is the first row and selected by default: “Picks a model for your request”.', 'Each row: vendor mark, name, vendor badge, Premium badge, Vision tag, cost meter of 1 to 3 bars (credits mode only).', 'Compare on: “Choose 2–4 models”, counter n/4, checkboxes, a 5th is blocked with “Up to 4 models”, the chip reads “3 models selected”.', 'A locked row on the Free plan shows a lock; click opens “Top up to unlock”.', 'With my API key: only models the key can serve, no cost meter, footer “Some models need a different provider key”.', 'Skill menu “Choose skill” lists three rows; Esc or an outside click closes any list.'],
    motion: [['Open list', 'Fades and rises 6 px in 120 ms.'], ['Compare switch', 'Thumb slides 120 ms; rows swap radio for checkbox without moving.'], ['Row pick', 'Highlight moves at once; the list closes after 80 ms.'], ['Lock card', 'Appears at the row in 120 ms, no bounce.']],
    where: ['Composer: <code>app/src/views/HomeComposer.jsx</code> (today a status chip). Models and keys: Models tab, <code>server/ai.mjs</code>.', 'Design source: <code>YRAVG-COMPOSER-MODEL-PICKER-SOT-v1.2.1.md</code> and the Dual-Mode AI Chat PRD.', 'Billing switch and chip: CH04, CH05. Compare columns: CH03.'],
    open: ['The list opens below the card on Home and above it when docked in a thread (owner to confirm).', 'The three skill names are a sample; the owner supplies the final list.'],
    refs: { ...REF, shots: [{ n: 'CH02-1', cap: 'Model list of a reference chat app: search, vendor rows, Premium badge.' }, { n: 'CH02-2', cap: 'Reference compare picker: tick several models, counter beside the title.' }, { n: 'CH02-3', cap: 'Reference skill menu next to the model chip.' }] },
  });
})();

// ------------------------------------------------------------------ CH03 Compare result columns
const THR = `<div style="display:flex;align-items:center;gap:12px"><button type="button" class="bg">${ic('arrow').replace('<img ', '<img style="transform:scaleX(-1)" ')}Back</button><b style="font-size:14px">Groundworks slip, 5 days</b><span style="flex:1"></span><button type="button" class="lnk">Open in Assist ${ic('arrow')}</button><button type="button" class="bg">${ic('plus')}New question</button></div>`;
const QST = '<div class="q">Which activities push the finish date out if Groundworks slips 5 days?</div>';
const TXT = {
  son: 'Groundworks (A12) is on the critical path, so a 5 day slip moves Piling by 5 days and the finish from 24-Mar-25 to 31-Mar-25. Site fencing and Temporary power keep their float.',
  g55: 'Three successors move: Piling, Pile caps and Slab. The finish slips 5 working days to 31-Mar-25. Slab drives the end of the chain, so its float does not absorb the slip.',
  gfl: 'The finish slips 5 working days. Driving path: Groundworks, Piling, Pile caps, Slab. Crash Piling by 2 days with a second rig to bring the finish back to 29-Mar-25.',
};
const colh = (mk, nm, st, cls, pre, menu) => `<div class="c-clh"><span class="c-mk">${mk}</span>${nm}${pre ? '<span class="c-pre">Premium</span>' : ''}<span class="s ${cls}">${st}</span><button type="button" class="ib" style="width:24px;height:24px;box-shadow:none;background:transparent" aria-label="Column menu" aria-haspopup="menu">${gl('more', 14)}</button></div>`;
const col = ({ mk, nm, pre, st = 'Done', cls = 'ok', body, foot = '≈ 1 credit', err = false, menu = false }) => `<div class="c-cl" role="region" aria-label="${nm}">${colh(mk, nm, st, cls, pre)}<div class="c-clb">${err ? `<div class="c-line bad">${gl('x', 13)}${nm} did not answer: the provider timed out.</div><p style="color:var(--muted);font-size:12.5px;line-height:18px">The credit hold for this column was released. The other columns carry on.</p><div class="ra" style="display:flex;gap:8px"><button type="button" class="bt">Retry</button></div>` : body}</div><div class="c-clf">${foot}</div></div>`;
const cols = (n, items) => nw(`<div class="c-cols" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${items.join('')}</div><div class="c-tot" style="margin-top:6px">Total ≈ ${n === 3 ? '5' : '4'} credits</div>`, 'display:block');
const thread = (inner, comp = {}) => hv(`${THR}${QST}${inner}${composer({ mode: 'credits', model: '3 models selected', modelKind: 'multi', ready: false, hint: true, ...comp })}`, '');
const ch03 = (() => {
  const A = { mk: 'C', nm: 'Claude Sonnet 5.5', body: `<p>${TXT.son}</p>` }, B = { mk: 'G', nm: 'GPT-5.5', body: `<p>${TXT.g55}</p>` }, C = { mk: 'G', nm: 'Gemini 3.8 Flash', body: `<p>${TXT.gfl}</p>` };
  const streaming = thread(cols(3, [col({ ...A, foot: '≈ 2 credits' }), col({ ...B, st: 'Streaming…', cls: '', body: `<p>${TXT.g55.slice(0, 110)}<span class="dots">▌</span></p>`, foot: '≈ 2 credits' }), col({ ...C, st: 'Streaming…', cls: '', body: '<p class="dots">▌</p>', foot: '≈ 1 credit' })]))
    + note(40, 650, '<b>Press Send</b> with 2 to 4 models: one column per model opens at once and each streams on its own. A column done first never waits for the others.', 262)
    + note(40, 790, '<b>Press Stop</b>: every running column ends; text already shown stays, and only streamed tokens are charged.', 262)
    + note(1250, 650, '<b>Narrow the window</b> below 880 px: columns stack, one under the other, in the order you ticked them.', 262);
  const done = thread(cols(3, [col({ ...A, foot: '≈ 2 credits' }), col({ ...B, foot: '≈ 2 credits' }), col({ ...C, foot: '≈ 1 credit' })]))
    + note(40, 650, '<b>Read the total</b>: each column shows its own cost hint and the line under them adds it up. In key mode the same places read tokens, never credits or USD.', 262)
    + note(1250, 650, '<b>Click the dots</b> in a column header: Copy answer, Continue with this model (the thread goes on with that model alone).', 262);
  const err = thread(cols(3, [col({ ...A, foot: '≈ 2 credits' }), col({ ...B, foot: '≈ 2 credits' }), col({ ...C, st: 'Error', cls: 'bad', err: true, foot: 'Not charged' })]))
    + note(40, 650, '<b>One column fails</b>: the error and Retry stay in that column, its credit hold is released, the other two are untouched.', 262)
    + note(1250, 650, '<b>Click Retry</b>: only that column restarts and shows Streaming…; the total updates when it is done.', 262);
  const menu = thread(cols(3, [col({ ...A, foot: '≈ 2 credits' }), col({ ...B, foot: '≈ 2 credits' }), col({ ...C, foot: '≈ 1 credit' })]))
    + `<div class="c-menu" style="left:700px;top:382px;width:210px" role="menu"><button type="button" class="hl" role="menuitem">Copy answer</button><button type="button" role="menuitem">Continue with this model</button></div>`
    + note(40, 650, '<b>Pick Continue with this model</b>: the other columns fold into one line “Compared with 2 models” and the thread goes on with GPT-5.5.', 262)
    + note(1250, 650, '<b>A proposal in a column</b> keeps Accept and Reject as today; accepting one never edits the schedule from the other columns.', 262);
  const gate = thread(`<div class="c-card w" role="alert"><b>Compare limit reached</b><p>The Free plan includes 3 compare runs a day. You have used 3 of 3. Runs reset at midnight, or use your own API key now.</p><div class="ra"><button type="button" class="bt">Use my API key</button></div></div>`, { ready: false, text: 'Same question with Gemini 3.8 Pro added' })
    + note(40, 650, '<b>Gate code compare_limit</b>: the server text shows as sent, with one button. Send is off; the draft is kept.', 262)
    + note(1250, 650, '<b>Free plan</b> allows 2 models and 3 compare runs a day. Paid plans lift both (limits are a PRD assumption).', 262);
  return mkBoard({
    id: 'CH03', slug: 'compare-columns', title: 'Compare result columns',
    ext: 'The Home thread (reply, source line, Accept and Reject on proposals) and Assist thread. Keeps Back, Open in Assist, New question unchanged.',
    lives: 'Home thread under the composer. Opens when Send is pressed with Compare on (CH02).',
    states: [{ id: 'streaming', label: 'Streaming', html: streaming }, { id: 'done', label: 'Done', html: done }, { id: 'err', label: 'One fails', html: err }, { id: 'menu', label: 'Column menu', html: menu }, { id: 'gate', label: 'Free limit', html: gate }],
    winH: 950, h: HEIGHTS.CH03,
    must: ['2 to 4 columns inside the thread, each streams alone, minimum 260 px wide, stacked on narrow screens.', 'Column header: vendor mark, model, Premium badge, status Streaming / Done / Error, a menu with Copy and Continue with this model.', 'Per-column cost hint and a Total line in credits mode; tokens in API-key mode.', 'A failing column shows its error and Retry alone, its hold is released and the others carry on.', 'Free plan: 2 models and 3 compare runs a day; compare_limit shows a gate card with the server text.', 'Back, Open in Assist, New question, the source line and Accept / Reject on proposals stay as they are.'],
    motion: [['Columns open', 'All appear together, 120 ms fade; no stagger.'], ['Streaming', 'Text grows in place; the caret blinks once a second.'], ['Retry', 'The error swaps to Streaming… in 120 ms.']],
    where: ['Home thread: <code>app/src/views/HomeTab.jsx</code>; Assist thread: the Assist drawer. Streaming contract: CONTRACT.md (ticket 05).', 'Gate codes: <code>compare_limit</code> and the CTA <code>use_byok</code> from the PRD gate table.', 'Picker that starts a compare: CH02. Credit hold and balance: CH04.'],
    open: ['Free plan limits (2 models, 3 runs a day) are PRD assumptions; the owner sets the final numbers.', 'Whether the gate card also offers Top up for a Free user (owner to confirm).'],
    refs: { ...REF, shots: [{ n: 'CH03-1', cap: 'Reference compare picker: 2 of 4 models ticked (the result columns are not in this frame).' }, { n: 'CH03-2', cap: 'Reference landing: a line under the greeting tells you to turn on compare mode for several answers.' }] },
  });
})();

// ------------------------------------------------------------------ CH04 Credits mode
const sheet = (title, body, foot, { back = false } = {}) => nw(`<div class="c-sh" style="position:relative;inset:auto;top:auto;right:auto;bottom:auto;width:100%;height:100%" role="dialog" aria-label="${title}"><div class="c-shh">${back ? `<button type="button" class="ib" style="margin-right:8px" aria-label="Back to wallet">${gl('chevr', 14).replace('<svg ', '<svg style="transform:scaleX(-1)" ')}</button>` : ''}<b style="font-size:15px">${title}</b><button type="button" class="x" aria-label="Close">${gl('x', 14)}</button></div><div class="c-shb">${body}</div>${foot ? `<div class="c-shf">${foot}</div>` : ''}</div>`, 'position:absolute;z-index:5;top:12px;right:12px;bottom:12px;width:420px;border-radius:var(--radius-xl);outline-offset:-2px');
const LED = [['Chat · Delay Groundworks scenarios', 'Today, 14:02', '−3'], ['Compare · 3 models', 'Today, 13:40', '−5'], ['Chat · Why does A23 start so late?', 'Today, 11:15', '−2'], ['Health check explained', 'Yesterday', '−1'], ['Top-up · SV-CR-25K', 'Mon, 09:12', '+250'], ['Chat · Holiday calendar check', 'Mon, 08:50', '−2'], ['Starter credits', 'Mon, 08:31', '+30']];
const wallet = (org = false) => `<div class="c-seg" role="group" aria-label="Wallet"><button type="button" aria-pressed="${!org}">Personal</button><button type="button" aria-pressed="${org}">Riverside Build Co</button></div>
<div class="c-bal"><span class="cap">${org ? 'Organisation balance' : 'Balance'}</span><b>${org ? '1,240' : '180'} <small>credits</small></b></div>
<div class="c-split" role="img" aria-label="Starter 30, purchased 150"><i style="width:17%;background:var(--accent-soft);box-shadow:inset 0 0 0 1px rgba(10,116,115,.4)"></i><i style="width:83%;background:var(--accent)"></i></div>
<div class="c-leg"><span>Starter 30 · expires in 9 days</span><span>Purchased 150</span></div>
<div><span class="cap">Last 10 changes</span><div class="c-led">${LED.map(([a, b, c]) => `<div><span>${a}<small>${b}</small></span><em${c[0] === '+' ? ' class="p"' : ''}>${c}</em></div>`).join('')}</div></div>`;
const PACKS = [['SV-CR-25K', '250', 'Rp25.000', ''], ['SV-CR-50K', '500', 'Rp50.000', '+25 bonus = 525'], ['SV-CR-100K', '1,000', 'Rp100.000', '+75 bonus'], ['SV-CR-250K', '2,500', 'Rp250.000', '+250 bonus']];
const packs = (sel = 1) => pt(`<div class="c-packs" role="radiogroup" aria-label="Credit packs">${PACKS.map(([k, c, p, o], i) => `<button type="button" class="c-pack${i === sel ? ' on' : ''}" role="radio" aria-checked="${i === sel}">${i === sel ? '<span class="ck">✓</span>' : ''}<span class="k">${k}</span><span class="c">${c}</span><span class="p">${p}</span><span class="o">${o || '&nbsp;'}</span></button>`).join('')}</div>`, 'display:block');
const homeBase = (comp = {}) => hv(`${hello()}${composer({ mode: 'credits', model: 'Auto', ready: false, ...comp })}${starts()}`, '');
const SCR = '<div class="c-scr"></div>';
const ch04 = (() => {
  const wal = homeBase({ status: '<button type="button" class="c-chip" aria-expanded="true"><i></i>180 credits</button>' }) + SCR
    + sheet('Credits', wallet(false), '<button type="button" class="bt">Top up</button><span class="sp"></span><small>Credits are added only after payment is confirmed.</small>')
    + note(40, 300, '<b>Click the balance chip</b> beside the composer: this sheet opens from the right. The draft and the focus in the composer stay.', 262)
    + note(40, 440, '<b>Switch to Riverside Build Co</b>: the balance and the last 10 changes become the organisation wallet. Only owners and admins can top it up.', 262)
    + note(40, 600, '<b>Starter credits</b> are used first and expire after 14 days (a PRD assumption); purchased credits do not expire.', 262);
  const org = homeBase({ status: '<button type="button" class="c-chip" aria-expanded="true"><i></i>1,240 credits</button>' }) + SCR
    + sheet('Credits', wallet(true), '<button type="button" class="bt">Top up</button><span class="sp"></span><small>Shared by your team.</small>')
    + note(40, 300, '<b>Organisation wallet</b>: a member with the role Viewer sees the balance but not the Top up button.', 262);
  const top = homeBase({ status: '<button type="button" class="c-chip"><i></i>180 credits</button>' }) + SCR
    + sheet('Top up credits', `<div class="c-fld"><label>Choose a pack</label><span>One credit is Rp100. Credits never expire once bought.</span></div>${packs(1)}<div class="c-fld"><label>Pay with</label></div><div class="c-pay"><span>QRIS</span><span>Virtual account</span><span>E-wallet</span></div><p style="margin:0;font-size:12px;color:var(--muted)">You choose the exact bank or wallet on the Xendit payment page.</p>`, '<button type="button" class="bt" style="flex:1">Pay Rp50.000 with Xendit</button>', { back: true })
    + pnote(40, 300, 'Xendit plan invoices in <code>server/billing/xendit.mjs</code>', 'credit packs, a credit ledger and the callback that grants credits (the packs here are placeholders)', 262)
    + note(40, 440, '<b>Pick a pack</b>: the button shows the price. Press it and the Xendit payment page opens in a new tab.', 262);
  const pend = homeBase({}) + SCR
    + sheet('Top up credits', `<div class="c-mid"><span class="c-ring" role="img" aria-label="Waiting"></span><b>Waiting for your payment</b><span style="color:var(--muted);font-size:12.5px;max-width:280px">Finish paying in the Xendit tab. This sheet updates by itself, you do not need to refresh.</span></div>`, '<button type="button" class="bg">Cancel</button><span class="sp"></span><button type="button" class="lnk">I paid, check again</button>', { back: false })
    + note(40, 300, '<b>While waiting</b> the composer stays usable with the old balance. Credits arrive only when Xendit confirms, never from the browser return.', 262);
  const okS = homeBase({ status: '<button type="button" class="c-chip"><i></i>705 credits</button>' }) + SCR
    + sheet('Top up credits', `<div class="c-mid"><span class="c-ok" role="img" aria-label="Paid">✓</span><span class="big">+525 credits added</span><span style="color:var(--muted);font-size:12.5px">New balance 705 credits. Receipt sent to rina@riverside.example.</span></div>`, '<button type="button" class="bt" style="flex:1">Done</button>')
    + note(40, 300, '<b>Click Done</b>: the sheet closes, the chip counts up to 705 and the draft is exactly as you left it.', 262);
  const bad = homeBase({}) + SCR
    + sheet('Top up credits', `<div class="c-mid"><span class="c-bad2" role="img" aria-label="Failed">!</span><b>Payment failed</b><span style="color:var(--muted);font-size:12.5px;max-width:290px">No credits were charged. Your draft is kept. You can try again or pick another way to pay.</span></div>`, '<button type="button" class="bg">Close</button><span class="sp"></span><button type="button" class="bt">Try again</button>')
    + note(40, 300, '<b>Click Try again</b>: the pack screen returns with the same pack selected. A payment that expires says so in the same words.', 262);
  const low = hv(`${hello()}${composer({ mode: 'credits', model: 'Auto', ready: true, text: 'Level resources for Crew B and show what moves', cost: '≈ 3 credits', status: '<button type="button" class="c-chip warn"><i></i>12 credits</button>', above: `<div class="c-ban" role="status" style="margin-bottom:8px">Low balance —<button type="button" class="lnk">Top up</button>·<button type="button" class="lnk">Use my API key</button></div>` })}${starts()}`, '')
    + note(40, 470, '<b>Under 20 credits</b> the banner appears above the card. It is never shown in API-key mode, and a click on Top up opens the wallet sheet.', 262)
    + note(40, 600, '<b>Send still works</b> while credits last: each message first holds its cost, then settles to what was used.', 262);
  const out = hv(`${hello()}${composer({ mode: 'credits', model: 'Auto', ready: false, text: 'Level resources for Crew B and show what moves', status: '<button type="button" class="c-chip bad"><i></i>0 credits</button>', above: `<div class="c-card w" style="margin-bottom:8px" role="alert"><b>Out of credits</b><p>Your message is kept. Top up to send it, or use your own API key.</p><div class="ra"><button type="button" class="bt">Top up</button><button type="button" class="bg">Use my API key</button></div></div>` })}${starts()}`, '')
    + note(40, 470, '<b>At 0 credits</b> Send is off and the draft stays. Top up opens the wallet sheet; Use my API key switches mode (CH05).', 262)
    + note(40, 600, '<b>Starter credits</b> run first, so a new account reaches this card only after its first 30 are used.', 262);
  return mkBoard({
    id: 'CH04', slug: 'credits-mode', title: 'Credits mode: balance, wallet, top-up, low balance',
    ext: 'The billing row in the Home composer (CH01) and the Billing area of Settings. The plan invoice flow of <code>server/billing/xendit.mjs</code> stays as it is.',
    lives: 'Home composer › balance chip (right of the billing switch) opens the wallet sheet; Top up opens from the sheet, the low-balance banner and the out-of-credits card.',
    states: [{ id: 'wal', label: 'Wallet', html: wal }, { id: 'org', label: 'Organisation', html: org }, { id: 'top', label: 'Top up', html: top }, { id: 'pend', label: 'Pending', html: pend }, { id: 'ok', label: 'Success', html: okS }, { id: 'bad', label: 'Failed', html: bad }, { id: 'low', label: 'Low balance', html: low }, { id: 'out', label: 'Out of credits', html: out }],
    winH: 950, h: HEIGHTS.CH04,
    must: ['Balance chip “180 credits” opens the wallet sheet; amounts use whole credits.', 'Wallet sheet: Personal / Organisation switch, balance, a starter vs purchased bar, the last 10 changes, Top up.', 'Top-up sheet: four packs (SV-CR-25K, 50K, 100K, 250K at Rp100 a credit), pay by Xendit with QRIS, virtual account or e-wallet.', 'Top-up states: pending, success “+525 credits added”, failed “No credits were charged”; the draft is kept in all three.', 'Low balance banner under 20 credits: “Low balance — Top up · Use my API key”; never shown with a key.', 'Out of credits: Send off, draft kept, Top up and Use my API key.', 'Credits are granted only by the verified Xendit callback, never from the browser return.'],
    motion: [['Sheet', 'Slides in from the right 160 ms, the page behind dims to 24 %.'], ['Balance', 'Counts from the old to the new number in 400 ms after a top-up.'], ['Pending ring', 'Turns once a second until the callback arrives.'], ['Banner', 'Fades in 120 ms; it never pushes the card down more than 44 px.']],
    where: ['Composer billing row: <code>app/src/views/HomeComposer.jsx</code> (new). Plan invoices: <code>server/billing/xendit.mjs</code>.', 'PRD Dual-Mode AI Chat: credits, packs, starter credits, gate codes <code>insufficient_credits</code> and <code>daily_limit_reached</code>.', 'Balance and invoices in Settings › Billing & credits (a board of worker B).'],
    open: ['Starter credits: the PRD says 30 on signup; the Settings boards show 180 as a sample balance (owner to confirm which).', 'The 20-credit low-balance line, pack sizes and bonuses are placeholders (owner to set).', 'Xendit is used for credits, as for plan invoices, not Midtrans (owner to confirm).'],
    refs: { ...REF, shots: [{ n: 'CH04-1', cap: 'Reference composer: model chip, Skill, attach and send; the reference shows no billing row.' }, { n: 'CH04-2', cap: 'Settings rows with a title, a description and a toggle (pattern for the wallet rows only).' }] },
  });
})();

// ------------------------------------------------------------------ CH05 Use my API key
const KNOTE = 'Usage is billed to your provider account. Solvarium doesn\'t charge credits in this mode.';
const HT = 'AI can make mistakes - check important info · <kbd>Enter</kbd> to send · <kbd>Shift+Enter</kbd> for new line';
const keyHome = (comp = {}, extra = '') => hv(`${hello()}${composer({ mode: 'key', model: 'Auto', ready: true, text: 'Level resources for Crew B and show what moves', cost: '≈ 1,204 tok', hint: false, ...comp })}${nw(`<p class="c-hint" style="margin:0">${KNOTE}</p>`, 'margin-top:8px;padding:4px 8px')}<p class="c-hint" style="margin:-16px 0 0">${HT}</p>${extra}${starts()}`, '');
const provs = (on = 0, mk = false) => (mk ? pt : (x) => x)(`<div class="c-prov" role="radiogroup" aria-label="Provider">${[['O', 'OpenRouter', 'One key, many models'], ['O', 'OpenAI', 'GPT models'], ['A', 'Anthropic', 'Claude models'], ['G', 'Google', 'Gemini models']].map(([l, n, d], i) => `<div class="c-pr${i === on ? ' on' : ''}" role="radio" aria-checked="${i === on}"><span class="c-rad${i === on ? ' on' : ''}"></span><span class="c-mk">${l}</span>${n}<small>${d}</small></div>`).join('')}</div>`, 'display:block');
const keySheet = (body, foot) => sheet('Use my API key', body, foot);
const field = (v, er = false) => `<div class="c-fld"><label>API key</label><div class="c-in${er ? ' er' : ''}"><span>${v}</span><em>Paste</em></div><span>Stored encrypted on the server. After saving, only the last 4 characters show.</span></div>`;
const gateCard = (code, title, txt, cta, w = true) => `<div class="c-card${w ? ' w' : ''}" role="alert"><div style="display:flex;align-items:center;gap:8px"><b>${title}</b><span class="c-mono" style="color:var(--muted)">${code}</span></div><p>${txt}</p>${cta ? `<div class="ra"><button type="button" class="bt">${cta}</button></div>` : ''}</div>`;
const thr5 = (inner, comp = {}) => hv(`${QST}${inner}${composer({ mode: 'key', model: 'Auto', ready: false, text: '', hint: true, ...comp })}`, '');
const ch05 = (() => {
  const conn = keyHome({ m: false })
    + note(40, 330, '<b>Switch to Use my API key</b> with a saved key: the composer stays, the chip reads “OpenRouter · sk-or-…a1F9 · Connected” and the hint shows tokens.', 262)
    + note(40, 480, '<b>Switch while Skedy is streaming</b>: the switch is locked until the reply ends, so one message never mixes two billing modes.', 262)
    + note(40, 630, '<b>Switch with no key saved</b>: the key sheet opens and the mode stays on credits until the test passes.', 262)
    + note(1250, 330, '<b>Click the chip</b> to open the key sheet. A key that was rejected turns the chip red (“Invalid key”) and Send is off; the chat is never moved to credits for you.', 270);
  const sh = homeBase({ mode: 'credits', status: '<button type="button" class="c-chip off"><i></i>No key set</button>' }) + SCR
    + keySheet(`<div class="c-fld"><label>Provider</label></div>${provs(0, true)}${field('sk-or-v1-••••••••••••••••••••••')}<button type="button" class="bg" style="align-self:flex-start">Test connection</button>`, '<button type="button" class="bg">Cancel</button><span class="sp"></span><button type="button" class="bt" disabled>Save key</button>')
    + pnote(40, 300, 'Models tab provider card: write-only key, Save &amp; test, Forget key; per-org encrypted keys in <code>server/ai.mjs</code>', 'this sheet in the composer, the four-provider list, “Connected · n models”, Replace and Remove', 262)
    + note(40, 470, '<b>Paste a key and press Test connection</b>: Save key stays off until the test passes. The key is never shown again after saving.', 262);
  const okS = homeBase({ mode: 'key', status: '<button type="button" class="c-chip ok"><i></i>OpenRouter · sk-or-…a1F9 · Connected</button>' }) + SCR
    + keySheet(`<div class="c-fld"><label>Provider</label></div>${provs(0)}${field('sk-or-v1-••••••••••••••••••••••')}<div class="c-line ok">${gl('check', 13)}Connected · 38 models available</div><div class="c-saved"><div class="r"><span class="c-mk">O</span><b>OpenRouter</b><span class="c-chip ok" style="margin-left:auto"><i></i>Connected</span></div><span class="c-mono">sk-or-…a1F9</span><span style="font-size:12px;color:var(--muted)">Added 12-Jul-24 · last used today</span><div style="display:flex;gap:14px"><button type="button" class="lnk">Replace key</button><button type="button" class="lnk dg">Remove key</button></div></div>`, '<button type="button" class="bg">Cancel</button><span class="sp"></span><button type="button" class="bt">Save key</button>')
    + note(40, 300, '<b>Press Save key</b>: the sheet closes, the mode switches to Use my API key and the chip shows the masked hint.', 262)
    + note(40, 440, '<b>Replace key</b> clears the field for a new paste; the old key stays until the new one passes its test.', 262);
  const fail = homeBase({ mode: 'credits', status: '<button type="button" class="c-chip off"><i></i>No key set</button>' }) + SCR
    + keySheet(`<div class="c-fld"><label>Provider</label></div>${provs(2)}${field('sk-ant-••••••••••••••••••••••', true)}<div class="c-line bad">${gl('x', 13)}Anthropic rejected this key. Check it and try again.</div><button type="button" class="bg" style="align-self:flex-start">Test connection</button>`, '<button type="button" class="bg">Cancel</button><span class="sp"></span><button type="button" class="bt" disabled>Save key</button>')
    + note(40, 300, '<b>A failed test</b> names the provider and says what to do. Nothing is saved; the mode stays on credits.', 262);
  const rem = homeBase({ mode: 'key', status: '<button type="button" class="c-chip ok"><i></i>OpenRouter · sk-or-…a1F9 · Connected</button>' }) + SCR
    + keySheet(`<div class="c-saved"><div class="r"><span class="c-mk">O</span><b>OpenRouter</b><span class="c-chip ok" style="margin-left:auto"><i></i>Connected</span></div><span class="c-mono">sk-or-…a1F9</span></div><div class="c-conf" role="alertdialog"><b>Remove this key?</b><span>Your chats keep their history. New messages then need credits or another key.</span><div style="display:flex;gap:8px"><button type="button" class="bt dg">Remove key</button><button type="button" class="bg">Keep key</button></div></div>`, '')
    + note(40, 300, '<b>Press Remove key</b>: the key is deleted on the server at once and the composer returns to credits mode.', 262);
  const inv = thr5(gateCard('byok_key_invalid', 'Your key was rejected', 'Your API key was rejected by OpenRouter. Update key or use credits.', 'Fix key', false), { status: '<button type="button" class="c-chip bad"><i></i>OpenRouter · sk-or-…a1F9 · Invalid key</button>' })
    + note(40, 470, '<b>Click Fix key</b>: the key sheet opens on the provider with the field empty. Solvarium never switches you to credits by itself.', 262)
    + note(1250, 470, '<b>Send stays off</b> until a key passes its test or you switch to credits yourself.', 262);
  const rate = thr5(gateCard('rate_limited', 'Provider limit reached', 'OpenRouter is rate limiting your key. Wait a minute, or send this one message with credits.', 'Use Solvarium credits for this message'), {})
    + note(40, 470, '<b>Click the button</b>: this one message is sent with credits, with your consent shown right on the button. The next message goes back to your key.', 262)
    + note(1250, 470, '<b>No other button</b>: the card never switches the mode for the rest of the chat.', 262);
  const swt = keyHome({ status: '<button type="button" class="c-chip ok"><i></i>Anthropic · sk-ant-…q3Zr · Connected</button>' }, '')
    + `<div class="c-toast" style="left:50%;top:560px" role="status">Switched to Auto — Gemini 3.8 Pro isn't available with this key<button type="button">Change key</button></div>`
    + note(40, 330, '<b>Open a chat that used Gemini 3.8 Pro</b> with an Anthropic key: the model drops to Auto and the toast says why. The chat itself is untouched.', 262)
    + note(1250, 330, '<b>Click Change key</b> to open the key sheet; the toast goes by itself after 8 s.', 262);
  const gates = thr5([['daily_limit_reached', 'Daily limit reached', 'You reached today\'s limit of 20 messages on the Free plan. It resets at midnight.', 'Use my API key'], ['feature_locked', 'Web search is locked', 'Web search is not part of the Free plan.', 'Top up'], ['attachment_limit', 'File too large', 'This file is larger than your plan allows (10 MB).', ''], ['concurrent_turn', 'Skedy is still answering', 'Wait for the last reply to end, or press Stop.', ''], ['upstream_error', 'The model did not answer', 'The provider had a problem. Nothing was charged.', '']].map(([a, b, c, d]) => gateCard(a, b, c, d)).join(''))
    + note(40, 330, '<b>Server text is shown as sent</b>; the single button comes from the code’s cta field (top_up, use_byok, fix_key, use_credits_once or none).', 262)
    + note(1250, 330, '<b>Cards stack under the question</b> they answer and stay when you scroll; the draft is never cleared.', 262);
  return mkBoard({
    id: 'CH05', slug: 'use-my-api-key', title: 'Use my API key: key chip, key sheet, switch rules, errors',
    ext: 'The Models tab provider card (write-only key, Save and test, Forget key) and the billing row of the Home composer (CH01, CH04).',
    lives: 'Home composer › Use my API key and the key chip; the sheet opens from the chip, Fix key and the picker footer (CH02).',
    states: [{ id: 'conn', label: 'Connected', html: conn }, { id: 'sh', label: 'Key sheet', html: sh }, { id: 'ok', label: 'Test passed', html: okS }, { id: 'fail', label: 'Test failed', html: fail }, { id: 'rem', label: 'Remove', html: rem }, { id: 'inv', label: 'Invalid key', html: inv }, { id: 'rate', label: 'Provider limit', html: rate }, { id: 'swt', label: 'Model switched', html: swt }, { id: 'gates', label: 'Gate cards', html: gates }],
    winH: 950, h: HEIGHTS.CH05,
    must: ['Key chip: “OpenRouter · sk-or-…a1F9 · Connected”, or Invalid key, or No key set; the notice says the provider bills the usage.', 'Key sheet: four providers (OpenRouter, OpenAI, Anthropic, Google), paste, Test connection, Save key, masked hint, Replace and Remove with a confirm.', 'No key: switching opens the sheet and the mode stays on credits until the test passes; the switch is locked while streaming.', 'byok_key_invalid: “Your API key was rejected by {provider}. Update key or use credits.” with Fix key; it never falls back to credits.', 'rate_limited: one explicit button “Use Solvarium credits for this message”.', 'model_not_in_provider: toast “Switched to Auto — {model} isn’t available with this key”.', 'Reply hint in key mode reads “≈ 1,204 tok”, never credits or USD; gate cards show server text with one button.'],
    motion: [['Sheet', 'Slides in from the right 160 ms over a 24 % dim.'], ['Test connection', 'Button shows a ring while the test runs; the result line fades in 120 ms.'], ['Toast', 'Rises 140 ms, leaves after 8 s.'], ['Chip colour', 'Changes at once, no fade.']],
    where: ['Today: <code>app/src/views/ModelSetupTab.jsx</code> and <code>server/ai.mjs</code> (encrypted per-org keys, model-setup server).', 'Gate codes and CTAs: Dual-Mode AI Chat PRD, streaming CONTRACT.md. Billing switch design: CMP rows 11, 18, 21, 22.', 'The moved Models tab: Settings › AI Provider Accounts (a board of worker B).'],
    open: ['Four providers only in the sheet; further providers come through OpenRouter (owner to confirm).', 'Gate card texts are samples; the server supplies the final words.'],
    refs: { ...REF, shots: [{ n: 'CH05-1', cap: 'Settings rows with a title, a description and a toggle (pattern for the key sheet rows only).' }, { n: 'CH05-2', cap: 'Reference model list with Auto recommended; a key narrows which rows show.' }] },
  });
})();

// ------------------------------------------------------------------ CH06 Onboarding: one question per screen
const OB_SETTINGS = 'You can also do this later in Settings › Onboarding checklist.';
const opt = ({ ic: i, t, s, on, rec, multi, h }) => `<button type="button" class="ob-o${on ? ' on' : ''}"${h ? ` style="min-height:${h}px;padding-top:6px;padding-bottom:6px"` : ''}${multi ? ` role="checkbox" aria-checked="${!!on}"` : ''}><span class="ob-ic">${i}</span><span class="tx"><b>${t}${rec ? '<span class="rec">Recommended</span>' : ''}</b><span>${s}</span></span>${multi ? `<span class="c-cb${on ? ' on' : ''}">${on ? gl('check', 10) : ''}</span>` : '<span class="ch2">›</span>'}</button>`;
const stage = (items) => `<div class="ob-r" aria-hidden="true"><div class="stg">${items}<div class="sk">S</div></div></div>`;
const it = (cls, x, y, w, inner) => `<div class="it ${cls}" style="left:${x}px;top:${y}px;width:${w}px">${inner}</div>`;
const PPOS = [[70, 110], [330, 80], [150, 250], [400, 230], [90, 400], [340, 420], [220, 560]];
const pills = (names, on) => names.map((n, i) => `<span class="pl${on.includes(i) ? ' on' : ''}" style="left:${PPOS[i][0]}px;top:${PPOS[i][1]}px">${n}</span>`).join('');
const obScreen = ({ n, h, s, body, note: nt = OB_SETTINGS, go = '', first = false, mark = '', st }) => `<div class="ob"><div class="ob-l"><div class="ob-top">${first ? '<b style="font-size:15px">Solvarium</b>' : `<button type="button" class="ob-bk" aria-label="Back">${gl('chevr', 18).replace('<svg ', '<svg style="transform:scaleX(-1)" ')}</button><span class="st">${n} of 6</span>`}<button type="button" class="lnk sk">Skip, start chatting</button></div><div class="ob-m"><h2 class="ob-h">${h}</h2><p class="ob-s">${s}</p>${body}${nt ? (mark ? pt(`<p class="ob-n" style="margin:0"><b>${nt}</b></p>`, 'display:block;margin-top:6px;padding:2px 4px') : `<p class="ob-n"><b>${nt}</b></p>`) : ''}${go}</div></div>${st}</div>`;
const ROLES = [['PL', 'Planner or scheduler', 'Build and check the programme'], ['PM', 'Project manager', 'Own time, cost and risk'], ['SE', 'Site or project engineer', 'Track progress on the ground'], ['QS', 'Cost or QS', 'Link cost to the programme'], ['DC', 'Document control', 'Keep revisions and records'], ['OC', 'Owner or client', 'Review what the contractor sends']];
const APPS = ['Primavera P6', 'Microsoft Project', 'Excel or Google Sheets', 'Spider Project', 'Asta Powerproject', 'Power BI', 'None of these'];
const HELP = [[ic('health'), 'Check schedule health', 'Run the 14 DCMA checks'], [ic('crit'), 'Explain delays', 'See what drives the finish date'], [ic('list'), 'Build a look-ahead', 'Three weeks from the data date'], [ic('build'), 'Level resources', 'Fix over-allocated crews'], [ic('import'), 'Import a schedule', 'P6 XER, Excel or Spider'], [ic('file'), 'Report to the client', 'Progress and delay narrative']];
const ch06 = (() => {
  const welcome = obScreen({ first: true, h: 'Plan, check and fix schedules by asking.', s: 'Skedy reads your programme, explains what drives the finish date and proposes changes you accept one by one. Ready in about a minute.', body: '', nt: '', go: `${nw(`<div class="ob-go"><button type="button" class="bt">Get started</button><button type="button" class="bg2">Skip, start chatting</button></div>`, "display:inline-block")}<p class="ob-n" style="margin-top:14px">Already have an account? <b style="text-decoration:underline">Sign in</b></p>`, st: stage(it('t1', 70, 120, 250, '<b>Riverside Depot — new build</b><small>30 activities · data date 15-Jul-24</small><div class="gb" style="margin-top:8px"><i style="width:70px"></i><i class="o" style="width:46px"></i><i class="w" style="width:34px"></i></div>') + it('t2', 360, 90, 220, '<b>Health check</b><small>12 of 14 checks pass</small>') + it('t3', 220, 330, 300, '<b>Why does A23 start so late?</b><small>Groundworks drives it by 5 days.</small>')) })
    + note(1200, 120, '<b>Click Get started</b>: question 1 opens. <b>Skip, start chatting</b> lands on Home with the composer ready and the setup box at 1 of 5.', 270)
    + note(1200, 260, '<b>No app chrome here</b>: this is a full-screen route with only the stage and the questions, so a new user sees nothing else to learn.', 270);
  const role = obScreen({ n: 1, h: 'What do you do on a project?', s: 'Skedy tunes its answers to your role.', body: `<div style="display:flex;flex-direction:column;gap:8px">${ROLES.map(([a, b, c], i) => opt({ ic: a, t: b, s: c, on: i === 0, h: 60 })).join('')}</div>`, st: stage(pills(ROLES.map(r => r[1]), [0])) })
    + note(1200, 120, '<b>Tap a row</b>: it highlights for a moment and the next question slides in. No Continue button on single-choice questions.', 270)
    + note(1200, 260, '<b>Watch the stage</b>: the picked role lights up on the right; it only reacts, it never asks anything.', 270);
  const apps = obScreen({ n: 2, h: 'Which schedule tools do you use today?', s: 'Pick all that apply. We use it to suggest the right import.', body: `<div style="display:flex;flex-direction:column;gap:6px">${APPS.map((a, i) => opt({ ic: ['P6', 'MP', 'XL', 'SP', 'AP', 'BI', '—'][i], t: a, s: i === 0 ? 'Import an XER file' : i === 2 ? 'Import a spreadsheet' : i === 6 ? 'Start from a blank schedule' : 'Read and compare', on: i === 0 || i === 2, multi: true, h: 46 })).join('')}</div>`, go: '<div class="ob-go"><button type="button" class="bt">Continue</button></div>', st: stage(pills(APPS, [0, 2])) })
    + note(1200, 120, '<b>Tick as many as you like</b>, then press Continue. Names are plain text; no vendor logos are used.', 270)
    + note(1200, 240, '<b>None of these</b> clears the other ticks, and the answer is kept as a choice, not a blank.', 270);
  const help = obScreen({ n: 3, h: 'What do you want help with first?', s: 'Your first suggestions on Home follow this.', body: `<div style="display:flex;flex-direction:column;gap:8px">${HELP.map(([a, b, c], i) => opt({ ic: a, t: b, s: c, on: i === 0, multi: true, h: 52 })).join('')}</div>`, go: '<div class="ob-go"><button type="button" class="bt">Continue</button></div>', st: stage(HELP.map(([, t, s], i) => it(i % 2 ? 't2' : 't1', 60 + (i % 2) * 280, 80 + i * 120, 230, `<b>${t}</b><small>${s}</small>`)).join('')) })
    + note(1200, 120, '<b>Tick one or more</b>: ticked rows become the “Start from” buttons on Home (CH01), in this order.', 270)
    + note(1200, 240, '<b>Press Back</b> at any step: the earlier answers stay ticked.', 270);
  const team = obScreen({ n: 4, h: 'Who will use Solvarium with you?', s: 'This decides whether credits are yours alone or shared.', body: `<div style="display:flex;flex-direction:column;gap:8px">${[['1', 'Just me', 'A personal wallet and your own projects'], ['3', 'My team', 'Share projects and one wallet'], ['Co', 'My company', 'Organisation wallet, roles and an admin']].map(([a, b, c], i) => opt({ ic: a, t: b, s: c, on: i === 2 })).join('')}</div>`, st: stage(it('t1', 90, 140, 250, '<b>Rina</b><small>Personal wallet · 30 credits</small>') + it('t2', 340, 260, 280, '<b>Riverside Build Co</b><small>Organisation wallet · shared by your team</small>') + it('t3', 120, 400, 250, '<b>Roles</b><small>Owner, Admin, Member, Viewer</small>')) })
    + note(1200, 120, '<b>My company</b> creates the organisation Riverside Build Co and makes Rina its owner; the wallet in CH04 then offers Personal and Organisation.', 280)
    + note(1200, 260, '<b>Just me</b> keeps one personal wallet and hides the Organisation switch.', 270);
  const pay = obScreen({ n: 5, h: 'How will you pay for AI?', s: 'You can switch any time from the composer.', body: `<div style="display:flex;flex-direction:column;gap:8px">${opt({ ic: gl('coin', 18), t: 'Solvarium credits', s: '30 starter credits to begin. Top up when needed.', on: true, rec: true })}${opt({ ic: gl('key', 18), t: 'My own API key', s: 'OpenRouter, OpenAI, Anthropic or Google. The provider bills you.' })}</div>`, st: stage(it('t1', 80, 150, 260, '<b>Use Solvarium credits</b><small>30 credits · expire in 14 days</small>') + it('t2', 340, 320, 270, '<b>Use my API key</b><small>OpenRouter · sk-or-…a1F9</small>')) })
    + note(1200, 120, '<b>Pick my own API key</b>: the key sheet of CH05 opens inside this screen; Continue waits for a passing test, or you can finish and add it later.', 280)
    + note(1200, 270, '<b>Credits</b> is the default: no card is needed to start.', 270);
  const mdl = obScreen({ n: 6, h: 'Pick your default model', s: 'Auto chooses a model for each request. Change it any time.', mark: true, body: `<div style="display:flex;flex-direction:column;gap:8px">${[['A', 'Auto', 'Picks a model for your request', true, true], ['C', 'Claude Sonnet 5.5', 'Anthropic · good all-round', false], ['G', 'GPT-5.5', 'OpenAI · strong on tables', false], ['G', 'Gemini 3.8 Flash', 'Google · fast and low cost', false]].map(([a, b, c, on, rec]) => opt({ ic: a, t: b, s: c, on, rec })).join('')}</div>`, go: '<div class="ob-go"><button type="button" class="bt">Finish</button></div>', st: stage(it('t1', 120, 180, 300, '<b>Model: Auto</b><small>Picks a model for your request</small>')) })
    + pnote(1200, 120, 'onboarding/checklist.js saves progress per user (skipped, finishedAt)', 'the answers, these screens and the Settings page (CH08)', 270)
    + note(1200, 250, '<b>Press Finish</b>: Home opens personalised. <b>Edit later</b> in Settings › Onboarding checklist; every answer there is changeable.', 270);
  const SB = (i, t) => `<button type="button" class="sb">${ic(i)}${t}</button>`;
  const fin = homeV(`${hello('Welcome, Rina', '<b>Riverside Depot — new build</b> · set up for a planner at Riverside Build Co')}${composer({ mode: 'credits', model: 'Auto', bal: '30 credits', ready: false })}<section class="sec" aria-label="Start from"><div class="sh"><span class="cap">Start from</span><span class="prc">Chosen for you</span></div><div class="starts">${SB('health', 'Check schedule health')}${SB('crit', 'Explain delays')}${SB('import', 'Import a P6 XER')}</div></section>`, { side: sideMenu({ chats: `<button type="button" class="smn">${ic('plus')}New chat</button><div class="c-find">${gl('search')}Search chats<kbd>Ctrl+K</kbd></div><div class="c-gl">Today</div><p style="margin:4px 10px;font-size:12px;color:var(--muted)">Your chats will appear here.</p>`, setup: setupBox(false) }) })
    + note(300, 650, '<b>Finish</b> lands here: a greeting by name, starts that match the answers (health first, as ticked), 30 starter credits and the setup box at 2 of 5.', 270)
    + pnote(900, 650, 'onboarding/checklist.js (4 steps) as a panel', 'the “!” box with five steps (CH01)', 262)
    + note(620, 650, '<b>Click Continue</b> in the box to go on with the checklist (CH08); nothing blocks the composer.', 262);
  return mkBoard({
    id: 'CH06', slug: 'onboarding', title: 'Onboarding: one question per screen',
    ext: 'The 4-step checklist in <code>onboarding/checklist.js</code> and the Settings › Onboarding checklist page (CH08). Adds a first-run flow before Home.',
    lives: 'Full-screen route after sign-up, no app chrome except the final Home. Reopen it from Settings › Onboarding checklist.',
    states: [{ id: 'w', label: 'Welcome', html: welcome }, { id: 'q1', label: 'Role', html: role }, { id: 'q2', label: 'Tools', html: apps }, { id: 'q3', label: 'Help', html: help }, { id: 'q4', label: 'Team', html: team }, { id: 'q5', label: 'Payment', html: pay }, { id: 'q6', label: 'Model', html: mdl }, { id: 'fin', label: 'Home', html: fin }],
    winH: 950, h: HEIGHTS.CH06,
    must: ['Welcome screen: heading, one line, Get started and Skip, start chatting (sign-up to first streamed reply in under 60 s).', 'One question per screen: round Back, big heading, one-line subtitle, tappable rows, and the line “You can also do this later in Settings › Onboarding checklist.”', 'Question 1 role; 2 tools (multi); 3 help wanted (multi); 4 team; 5 how you pay for AI; 6 default model with Auto recommended.', 'Team answer decides a personal or an organisation wallet; payment answer “my own API key” opens the key sheet (CH05).', 'The stage on the right reacts to each answer; it never asks anything.', 'Skip, start chatting is on every screen and lands on Home; answers are saved per user.', 'Finish: personalised Home with the setup box at 2 of 5.'],
    motion: [['Next question', 'Left panel slides 160 ms; the stage cross-fades 200 ms.'], ['Row tap', 'Row fills teal for 120 ms, then the screen advances.'], ['Stage', 'Picked items lift 4 px and settle in 180 ms.'], ['Finish', 'Fades to Home in 200 ms.']],
    where: ['Flow and state: <code>app/src/onboarding/checklist.js</code> (per-user progress); new screens under <code>app/src/onboarding/</code>.', 'Settings page for the same answers: CH08 (worker B). Wallet and key follow-ups: CH04, CH05.', 'Pattern: a reference onboarding (one question a screen, stage on the right); not copied, only the pattern.'],
    open: ['Whether the flow is shown to every new account or only to the owner of a new organisation (owner to confirm).', 'The list of tools and roles is a draft; the owner adds or removes names.'],
    refs: { ...REF, shots: [{ n: 'CH06-1', cap: 'Reference onboarding welcome: heading, short line, two buttons, picture stage on the right.' }, { n: 'CH06-2', cap: 'Reference question screen: round Back, big question, tappable rows, later-in-settings note.' }, { n: 'CH06-3', cap: 'Orca checklist (Setup 6/6, Milestones 2/2): pattern for the Settings checklist page.' }] },
  });
})();

export const boards = [ch01, ch02, ch03, ch04, ch05, ch06];
export default boards;
