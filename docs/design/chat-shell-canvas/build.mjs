// Builds the chat-shell canvas: boards CH01-CH06 (worker A), B's CH07-CH14 when their modules load, cover, Index, canvas.json and the PRD matrix.
// Run: node build.mjs (from this folder). Boards of worker B come from boards-settings*.mjs; a missing or throwing file is skipped with a warning.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { page } from './chat-ui.mjs';
import { ROWS, BOARD_NAMES } from './chat-rows.mjs';
import { boards as aBoards } from './boards-chat.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const R = HERE + 'project';
const W = 1640, gx = 80;
mkdirSync(R, { recursive: true });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const TIER = { CH06: 'Onboarding', CH14: 'Updates', CH15: 'Skill Lab', CH16: 'Skill Lab', CH17: 'Skill Lab', CH18: 'Agentic runs', CH19: 'Agentic runs', CH20: 'Agentic runs', CH21: 'Agentic runs' };
const boards = [...aBoards];
let stories = ROWS.map(([id, board, st, t, src]) => ({ id, board, st, t, src }));
for (const f of ['./boards-settings.mjs', './boards-settings2.mjs', './boards-skilllab.mjs', './boards-agentic.mjs', './boards-quality.mjs']) {
  try {
    const m = await import(f);
    boards.push(...(m.boards || m.default || []));
  } catch (e) { console.warn('skipped ' + f + ': ' + e.message); }
}
try {
  const { STORIES } = await import('./settings-ui.mjs');
  stories = stories.concat(STORIES.map(s => ({ id: s.id, board: s.board, st: s.st, t: s.t, src: s.src })));
} catch (e) { console.warn('no settings stories: ' + e.message); }
boards.splice(0, boards.length, ...new Map(boards.map(x => [x.id, x])).values()); // settings.mjs already folds in CH11-CH14
boards.sort((a, b) => a.id.localeCompare(b.id));
boards.forEach(b => { b.tier = TIER[b.id] || (b.id <= 'CH05' ? 'Home chat' : 'Settings'); b.file = `${b.id}-${b.slug}.dc.html`; if (!b.verbatim) writeFileSync(`${R}/${b.file}`, b.html); }); // verbatim = canvas-edited file kept as is (CH06)

const cnt = (s) => stories.filter(x => x.st === s).length;
const tiers = [...new Set(boards.map(b => b.tier))];
const nm = (b) => b.title.replace(/^CH\d+ · /, '');
const NOLOGIC = 'renderVals() { return {}; }';
const li = (a) => a.map(x => `<li>${x}</li>`).join('');

const tierCards = tiers.map(t => {
  const bs = boards.filter(b => b.tier === t);
  const ss = stories.filter(s => bs.some(b => b.id === s.board));
  return `<div class="blk"><h2>${t} · ${bs.length} board${bs.length > 1 ? 's' : ''} · ${ss.length} stories</h2><ul>${li(bs.map(b => `<a href="${b.file}" style="color: var(--accent-ink)">${b.id}</a> ${nm(b)}`))}</ul></div>`;
}).join('');
const cover = `<div class="cvr"><div style="display: flex; flex-direction: column; gap: 12px"><span class="ey">Solvarium · chat shell canvas · draft for owner review · 7 Nov 2026</span><h1>Chat shell</h1><p class="lead">Home becomes a chat: sessions in the side menu, a model picker with Compare and Skill, credits or your own API key, a first-run onboarding and the Settings that run it. Drawn with Solvarium tokens (B1 Clean Neutral, light) on the real app chrome. Sample throughout: project Riverside Depot, user Rina, org Riverside Build Co.</p></div>
<div class="four"><div class="blk"><h2>Boards</h2><span class="big">${boards.length}</span></div><div class="blk"><h2>Stories</h2><span class="big">${stories.length}</span></div><div class="blk"><h2>Built</h2><span class="big">${cnt('built')}</span></div><div class="blk"><h2>Partial · New</h2><span class="big">${cnt('partial')} · ${cnt('new')}</span></div></div>
<div class="two">${tierCards}</div>
<div class="two"><div class="blk"><h2>How to read a board</h2><ul>${li(['Boards show the After state; the strip at the bottom holds the reference frames the layout follows', '<b>NEW</b> (yellow) marks something the app does not have; <b>PARTIAL</b> (amber, dashed) marks something half there, with an Exists and a Missing note', 'Navy notes explain a rule or a motion; the aside lists the stories of that board'])}</ul></div><div class="blk"><h2>Where the stories come from</h2><ul>${li(['DM: PRD Dual-Mode AI Chat; CMP: composer and model picker spec; CT: credits ticket 05 contract', 'OWN: owner direction 7 Nov 2026; OY and OR: oyenza and Orca references (pattern only, text names only)', 'Status is checked against the code: Built, Partial or New; the PRD matrix says how each row was checked: <span style="font-family: var(--font-code); font-size: 13px">docs/requirements/chat-shell.prd.md</span>'])}</ul></div></div></div>`;
const CH = 1200;
writeFileSync(R + '/Main.dc.html', page('Solvarium chat shell', cover, NOLOGIC, W, CH));

const IH = 300 + stories.length * 48; // rows wrap to two lines, measured 5829 for 119 stories
const bname = (id) => { const b = boards.find(x => x.id === id); return b ? `<a href="${b.file}">${id}</a>` : id; };
writeFileSync(R + '/Index.dc.html', page('Index of stories', `<div class="cvr" style="height: ${IH}px"><div style="display: flex; flex-direction: column; gap: 8px"><span class="ey">Index</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Story</th><th style="width:90px">Board</th><th style="width:90px">Status</th><th>What it says</th><th style="width:200px">Source</th></tr></thead><tbody>${stories.map(s => `<tr><td>${s.id}</td><td>${bname(s.board)}</td><td class="st ${s.st}">${s.st}</td><td>${esc(s.t)}</td><td>${esc(s.src || '')}</td></tr>`).join('')}</tbody></table></div>`, NOLOGIC, W, IH));

// canvas.json: cover row at y=300, then one block of rows (4 per row) per tier
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: CH, title: 'Cover: Solvarium chat shell' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every story and its board' } };
const notes = { 'n-start': { x: 0, y: 0, text: 'Chat shell: start here', kind: 'title1', maxW: 3360 } };
let y = 300 + Math.max(CH, IH) + 420;
tiers.forEach(t => {
  const bs = boards.filter(x => x.tier === t);
  notes['n-' + t.replace(/\W/g, '')] = { x: 0, y: y - 300, text: `${t}: ${bs.map(x => x.id).join(', ')}`, kind: 'title1', maxW: 4 * W + 3 * gx };
  for (let i = 0; i < bs.length; i += 4) {
    const row = bs.slice(i, i + 4);
    row.forEach((x, c) => { b[x.file] = { x: c * (W + gx), y, w: W, h: x.h, title: x.title, is_interactive: true }; });
    y += Math.max(...row.map(x => x.h)) + 120 + (i + 4 < bs.length ? 0 : 180);
  }
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString() }, title: 'Solvarium chat shell', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));

// PRD matrix for CH01-CH06
const ST = { built: 'Built', partial: 'Partial', new: 'New' };
const n = (s) => ROWS.filter(r => r[2] === s).length;
const head = `# Chat shell: coverage matrix\n\nGenerated by \`docs/design/chat-shell-canvas/build.mjs\` from \`chat-rows.mjs\`. Do not edit by hand.\n\nCanvas: \`docs/design/chat-shell-canvas/project/canvas.json\` (cover \`Main.dc.html\`, Index \`Index.dc.html\`). Sample: project Riverside Depot, user Rina, org Riverside Build Co.\n\nSources: DM = PRD Dual-Mode AI Chat; CMP = composer and model picker spec; CT = credits ticket 05 contract; OWN = owner direction 2026-11-07; OY, OR = oyenza and Orca references (pattern only). Status: Built = in the app now; Partial = half there (Exists / Missing named); New = design only.\n\nSettings rows CHS-200+ (boards CH07-CH14, worker B): [chat-shell.settings-rows.md](chat-shell.settings-rows.md).\n\n## Decisions 2026-11-07

1. Side menu: Places, Add-ins and Alerts fold into collapsed groups so the chat list fits (approved).
2. Pinned chats: no separate Pinned header. A pinned chat shows a small pin icon and sorts to the top of its date group; pin or unpin from the row menu.
3. Starter credits: 50 for every new account, everywhere (chips, wallet, onboarding, cover).
4. Credit numbers: 1 credit = Rp100. Packs Rp25.000 = 250, Rp50.000 = 525 (+5%), Rp100.000 = 1.100 (+10%), Rp250.000 = 2.750 (+10%; bonus capped at +10%, default model margin 35%, owner round 3). Low-balance banner below 10 credits. Free plan: 20 credit messages a day, Standard models only, Compare 2 models, 3 compare runs a day. Paid: 2 to 4 models, no daily cap, fair use 60 messages in 10 minutes. Plan prices (CH12) come from the real billing code.
5. Payments: Xendit only (QRIS, e-wallet GoPay / ShopeePay / OVO / DANA and cards for every pack; virtual account only from the Rp100.000 pack), the layer Solvarium already has. Starter 50 credits once per verified email and once per phone or device. No other payment provider.
6. Skills are the existing agent task presets (app/src/agent/presets.js). Menu: No skill (default), Schedule health (DCMA), Delay impact, Critical path review, Next-month lookahead, Schedule summary, All skills… (14 presets). All 14 skills and Skill Lab on every plan, Free included.
7. Model picker: the owner chose "opens above the composer", everywhere (Home and docked), so the Start-from cards are never covered. CH02 keeps "Opens below" only as the state "Not chosen".
8. Onboarding shows to every new account (oyenza flow plus the Orca-style checklist), is skippable, and returning users never see it again; the "!" box reopens it.
9. API key providers: the key sheet offers every key-based provider of the Models tab, grouped Popular (Anthropic, OpenAI, Google Gemini, OpenRouter) and More providers (DeepSeek, 9router, TypeSafe Jev, Custom OpenAI-compatible), plus a line to Settings › AI Provider Accounts for local models (Ollama, LM Studio) and Claude login. Same list on CH09. Confirmed by the owner.

Totals for CH01-CH06: ${ROWS.length} rows, ${n('built')} built, ${n('partial')} partial, ${n('new')} new.\n\n`;
const cell = (s) => String(s || '').replace(/\|/g, '/');
const sec = Object.keys(BOARD_NAMES).map(id => {
  const bd = boards.find(x => x.id === id);
  return `## ${id} ${BOARD_NAMES[id]}${bd ? ` (\`${bd.file}\`)` : ''}\n\n| Row | Status | Story | Source | Exists | Missing | How checked |\n|---|---|---|---|---|---|---|\n` + ROWS.filter(r => r[1] === id).map(r => `| ${r[0]} | ${ST[r[2]]} | ${cell(r[3])} | ${cell(r[4])} | ${cell(r[5])} | ${cell(r[6])} | ${cell(r[7])} |`).join('\n');
}).join('\n\n');
writeFileSync(HERE + '../../requirements/chat-shell.prd.md', head + sec + '\n');
console.log(`${boards.length} boards, ${stories.length} stories, ${Object.keys(b).length} canvas entries`);
