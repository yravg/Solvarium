// Boards CH01-CH06 (worker A). Each board is { id, slug, title, tier, html, logic, h }; build.mjs writes them.
// Status of every element is checked against app/src/views/HomeTab.jsx, HomeComposer.jsx, agent/sessions.js, onboarding/checklist.js (see chat-rows.mjs).
import { ic, gl, nw, pt, note, pnote, homeV, hello, starts, composer, sideMenu, chatRow, mkBoard } from './chat-ui.mjs';

// Board heights, tuned from the render (node render.mjs prints nothing about them; measure with the .board scrollHeight).
export const HEIGHTS = { CH01: 2230, CH02: 1900, CH03: 1900, CH04: 1900, CH05: 1900, CH06: 1900 };
const REF = { note: 'Third-party frames, cropped, for parity only. The board above keeps Solvarium\'s own look.' };

// ------------------------------------------------------------------ CH01 Home chat
const setupBox = (open) => pt(`<div class="c-setup" role="region" aria-label="Finish setting up">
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
    , sideMenu({ chats: chats({ mark: true }), setup: setupBox(false) }))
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

export const boards = [ch01];
export default boards;
