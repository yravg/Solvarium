// Agentic run boards CH18-CH21 (canvas-c2, owner decision D13): how Skedy's agent work shows in the Home thread and in Assist.
// Each pattern is ported from the real B1 component in E:/dev/yravgUIUX/src/own/components/<name>.t1.tsx (structure, states, density, motion), in Solvarium tokens (agentic.css).
// The model never edits the schedule: every edit is a proposal the user accepts or rejects (app/src/agent/CLAUDE.md).
import { page, gl, ic, nw, pt, note, pnote, homeV, composer, vmk } from './chat-ui.mjs';
import { STORIES } from './settings-ui.mjs';

// ---- glyphs (24 grid, stroke 1.6)
const P = {
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', chev: '<path d="M6 9l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>', pause: '<path d="M9 5v14M15 5v14"/>', play: '<path d="M7 5l11 7-11 7z"/>',
  retry: '<path d="M4 12a8 8 0 1 1 3 6.2M4 19v-5h5"/>', spin: '<path d="M12 4a8 8 0 1 0 8 8"/>', copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  send: '<path d="M5 12h14M13 6l6 6-6 6"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', flat: '<path d="M5 12h14"/>',
  read: '<path d="M5 4h9l5 5v11H5z"/><path d="M14 4v5h5"/>', gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>', shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', undo: '<path d="M9 7L4 12l5 5M4 12h9a6 6 0 0 1 0 12"/>',
  grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  thumb: '<path d="M8 11v8H4v-8zM8 11l4-7c2 0 3 1 3 3l-.5 3H19a1 1 0 0 1 1 1.2l-1.3 6A2 2 0 0 1 16.8 19H8"/>', table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', branch: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 8v8M18 11c0 4-6 3-12 5"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', file: '<path d="M5 4h9l5 5v11H5z"/>', msg: '<path d="M5 6h14v9H10l-5 4z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
};
const g = (n, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const ST = { run: ['spin', 'Running'], ok: ['check', 'Done'], bad: ['x', 'Failed'], wait: ['pause', 'Waiting'], q: ['clock', 'Queued'] };
const stc = (k, label) => `<span class="ag-st ${k === 'q' ? '' : k}">${k === 'run' ? g('spin', 12).replace('<svg ', '<svg class="ag-spin" ') : g(ST[k][0], 12)}${label || ST[k][1]}</span>`;
const TL = { T0: 'read', T1: 'propose', T2: 'commit', T3: 'export or send' };
const tier = (t) => `<span class="ag-tier t${t[1]}">${t} ${TL[t]}</span>`;
const code = (t) => `<span class="ag-code">${t}</span>`;
const btn = (t, k = '', ico = '', kb = '') => `<button type="button" class="ag-btn ${k.replace('sm', 'ag-sm')}">${ico ? g(ico, 13) : ''}${t}${kb ? `<kbd>${kb}</kbd>` : ''}</button>`;
const skedy = vmk('Auto', 'S');
const by = (label) => `<div class="ag-by">${skedy}<b>Skedy</b><span>${label}</span></div>`;

// ---- Home thread: the Home chrome, the question and the composer, as on CH03
const THR = `<div style="display:flex;align-items:center;gap:12px"><button type="button" class="bg">${ic('arrow').replace('<img ', '<img style="transform:scaleX(-1)" ')}Back</button><b style="font-size:14px">Delay Groundworks and fix what breaks</b><span style="flex:1"></span><button type="button" class="lnk">Open in Assist ${ic('arrow')}</button><button type="button" class="bg">${ic('plus')}New question</button></div>`;
const QST = '<div class="q">Delay Groundworks by 5 days and fix what breaks.</div>';
const thread = (inner, comp = {}, q = QST) => homeV(`${THR}${q}${inner}${composer({ mode: 'credits', model: 'Auto', ready: false, hint: true, ...comp })}`, { side: '' });
const L = (y, html, w = 262) => note(40, y, html, w), R = (y, html, w = 262) => note(1250, y, html, w);

// ---- agent plan (B1 agent-plan): numbered steps, tier chips, live status
const STEPS = [
  ['Read the schedule', 'A12 Groundworks and its 6 successors', 'read', 'T0', '1.2 s'],
  ['Propose the delay', 'A12 duration 10 d to 15 d. A proposal only, nothing is written', 'propose', 'T1', '0.4 s'],
  ['Replan and find what breaks', 'Recalculate the chain, compare finish and float', 'cpm', 'T0', '1.9 s'],
  ['Check schedule health', 'DCMA 14 on the proposed dates', 'health_check', 'T0', '1.1 s'],
  ['Write the summary', 'Finish date, float lost, checks that fail, then Accept or Reject', 'report_draft', 'T1', '1.1 s'],
];
const mk = (s, n) => s === 'done' ? `<span class="amk">${g('check', 13).replace('<svg ', '<svg class="ck" pathLength="1" ')}</span>` : s === 'run' ? `<span class="amk">${g('spin', 13).replace('<svg ', '<svg class="ag-spin" ')}</span>` : s === 'fail' ? `<span class="amk">${g('x', 13)}</span>` : `<span class="amk">${n}</span>`;
const planCard = (mode) => {
  const S = { review: ['pend', 'pend', 'pend', 'pend', 'pend'], run: ['done', 'done', 'run', 'pend', 'pend'], fail: ['done', 'done', 'fail', 'pend', 'pend'], done: ['done', 'done', 'done', 'done', 'done'] }[mode];
  const rv = mode === 'review';
  const li = STEPS.map(([nm, sub, tool, t, tm], i) => {
    const s = S[i], last = i === STEPS.length - 1;
    const as = s === 'done' ? `<span class="as adn">${tm}</span>` : s === 'run' ? `<span class="as">${stc('run', 'Running')}</span>` : s === 'fail' ? `<span class="as">${stc('bad')}</span>` : rv ? `<span class="as">~${tm}</span>` : `<span class="as">${mode === 'fail' ? 'Not started' : 'Waiting'}</span>`;
    const fail = s === 'fail' ? `<div class="ag-fail" role="alert">${g('x', 13)}<span>cpm timed out after 30 s. The schedule was not changed.</span>${btn('Retry from here', 'sm', 'retry')}</div>` : '';
    return `<li class="ag-s ${s}">${rv ? `<span class="grip">${g('grip', 10)}</span>` : ''}${mk(s, i + 1)}${last ? '' : '<i class="rail"></i>'}<div class="amn"><span class="anm">${nm}</span><span class="asub">${code(tool)}${tier(t)}<span>${sub}</span></span>${fail}</div>${as}${rv ? `<span class="arm" aria-label="Remove step">${g('x', 12)}</span>` : ''}</li>`;
  }).join('');
  const head = rv ? `<span class="astt">${g('spark', 14)}Plan ready</span><span class="est">5 steps · about 8 s · ≈ 2 credits</span>` : mode === 'run' ? `<span class="astt">${g('spin', 14).replace('<svg ', '<svg class="ag-spin" ')}Running step 3 of 5</span><span class="est">3.4 s</span>` : mode === 'fail' ? `<span class="astt" style="color:var(--bad-ink)">${g('x', 14)}Stopped at step 3 of 5</span><span class="est">30.6 s</span>` : `<span class="astt" style="color:var(--ok-ink)">${g('check', 14)}Plan done</span><span class="est">7.0 s · ≈ 2 credits</span>`;
  const add = rv ? `<div class="ag-add"><span class="apl">${g('plus', 12)}</span>Add a step</div>` : '';
  const ft = rv ? `<div class="ag-ft"><span class="ahint">Nothing changes in your schedule until you Accept the proposal at the end.</span>${btn('Edit plan', '', 'edit')}${btn('Run plan', 'pri', 'play', 'Enter')}</div>`
    : mode === 'run' ? `<div class="ag-ft"><span class="alb">Step 3 of 5<span class="el">3.4 s</span></span><span class="ac"><button type="button" class="ag-stop"><i></i>Stop</button></span></div>`
      : mode === 'fail' ? `<div class="ag-ft"><span class="ahint">Steps 1 and 2 are kept. Retry runs step 3 again, then 4 and 5.</span>${btn('Stop', '')}${btn('Retry from here', 'pri', 'retry')}</div>`
        : `<div class="ag-ft"><span class="ahint">All 5 steps done. One proposal is waiting for you below.</span></div>`;
  return `<section class="ag-card" aria-label="Plan"><div class="ag-ph">${head}</div><div class="ag-pt">Delay Groundworks by 5 days and fix what breaks</div><ol class="ag-pl">${li}</ol>${add}${ft}</section>`;
};

// ---- thinking state (B1 thinking-state): header, vertical timeline, source chips
const thinkCard = () => `<section class="ag-card ag-th" aria-label="Thinking"><button type="button" class="ahd" aria-expanded="true"><span class="ag-px">${'<i></i>'.repeat(9)}</span><span class="ag-live">Thinking</span><span class="at">3 s</span><span class="acv">${g('chev', 12)}</span></button>
<ol class="ag-tl"><li class="ok" style="animation-delay:0ms"><span class="nd"></span><div><div class="alb">Reading A12 Groundworks and its 6 successors</div><div class="ag-srcs"><span class="ag-src"><i>A</i>A12 Groundworks</span><span class="ag-src" style="animation-delay:90ms"><i>A</i>A14 Piling</span><span class="ag-src" style="animation-delay:180ms"><i>A</i>A16 Pile caps</span><span class="ag-src more" style="animation-delay:270ms">+3 more</span></div></div></li>
<li class="ok" style="animation-delay:120ms"><span class="nd"></span><div class="alb">Pile caps and Slab have no float left, so the finish moves with Groundworks</div></li>
<li class="on" style="animation-delay:240ms"><span class="nd"></span><div class="alb">Checking which of the 14 DCMA checks the new dates would break</div></li></ol></section>`;

// ---- tool call card group (B1 tool-call-card): one row per call, expand for input and output
const tcRow = ({ nm, sm, t, tm, s = 'ok', open = false, inp = '', out = '' }) => `<div class="ag-tc li${open ? ' open' : ''}"><div class="th"><span class="ag-ic">${g({ read: 'read', propose: 'edit', cpm: 'gauge', health_check: 'shield' }[nm], 12)}</span><div class="amn">${code(nm)}<span class="asm">${sm}</span></div>${tier(t)}<span class="atm">${tm}</span>${stc(s)}<span class="acv">${g('chev', 12)}</span></div>${open ? `<div class="bd"><div><div class="albl">Input<span class="acp">${g('copy', 11)}Copy</span></div><pre>${inp}</pre></div><div><div class="albl">Output<span class="acp">${g('copy', 11)}Copy</span></div><pre>${out}</pre></div><span class="ag-mu" style="font-size:11.5px">Gate: <b>${nm}</b> is ${t} and a model may go up to T1. Allowed.</span></div>` : ''}</div>`;
const toolGroup = (n, tmTotal, rows, fail = false) => `<section class="ag-card ag-tg" aria-label="Tool calls"><div class="gh"><span class="stk">${['read', 'edit', 'gauge'].slice(0, n).map(i => `<span class="ag-ic">${g(i, 12)}</span>`).join('')}</span>${n} tool calls<span class="atm">· ${tmTotal}</span>${fail ? '<span class="fl">· 1 failed</span>' : ''}<span class="acv">${g('chev', 12)}</span></div>${rows}</section>`;

// ---- agent tree (B1 agent-tree): root, sub-agents on a connector bus, state chip per node
const node = ({ cls = '', nm, role, s, task, tools = '', meta, extra = '' }) => `<div class="ag-n ${cls}"><div class="atp"><span class="ag-av">${nm[0]}</span><div class="awho"><b>${nm}</b><span>${role}</span></div>${stc(s)}</div><p class="atk">${task}</p><div class="amt"><span class="ag-tools">${tools.split(' ').filter(Boolean).map(x => `<i>${x}</i>`).join('')}</span>${meta}${extra}</div></div>`;
const tree = (pop) => `<section class="ag-card ag-tree" aria-label="Agent tree"${pop ? ' style="padding-bottom:206px"' : ''}>
<div class="ag-bar"><b>Agents</b><span class="ag-mu">4 agents · 5.2 s</span><span class="sp"></span><span class="sum"><span class="r">1 running</span><span class="c">2 done</span><span class="ag-mu">1 queued</span></span></div>
<div style="margin-top:14px"><div class="ag-rootw">${node({ cls: 'root', nm: 'Skedy', role: 'Planner', s: 'run', task: 'Delay Groundworks by 5 days and fix what breaks', tools: 'R P', meta: '<span>≈ 1 credit</span><span class="at">5.2 s</span>' })}</div>
<div class="ag-lv"><div class="ag-hang">${node({ nm: 'Scheduler', role: 'Delay and replan', s: 'ok', task: 'Add 5 d to A12 and recalculate the chain', tools: 'P C', meta: '<span>≈ 1 credit</span><span class="at">2.3 s</span>' })}</div>
<div class="ag-hang">${node({ nm: 'Health checker', role: 'DCMA 14', s: 'run', task: 'Run the 14 DCMA checks on the proposed dates', tools: 'H', meta: '<span>≈ 1 credit</span><span class="at">0.6 s</span>', extra: `<button type="button" class="fd" aria-expanded="${!!pop}">Activity ${g('chev', 10)}</button>` })}${pop ? `<div class="ag-pop" style="top:calc(100% + 6px);right:-34px" role="dialog" aria-label="Health checker activity">
<div class="it"><div class="ahd"><span class="ag-av">H</span><b>Health checker</b><span>now</span></div><div class="atx">Check 6, High float: 3 / 28 (11%), over the 5% limit. Next: check 7, Negative float.</div></div>
<div class="it" style="border-top:1px solid var(--line)"><div class="ahd"><span class="ag-av">H</span><b>Health checker</b><span>0.4 s ago</span></div><div class="atx">Checks 1 to 5 pass on the proposed dates.</div></div>
<div class="ac">${btn('Steer', 'sm', 'msg')}${btn('Stop this agent', 'sm')}</div></div>` : ''}</div>
<div class="ag-hang">${node({ cls: 'wait', nm: 'Reporter', role: 'Summary', s: 'q', task: 'Write the summary and the Accept card', tools: 'R', meta: '<span>Waits for both</span>' })}</div></div></div></section>`;

// ---- trace waterfall (B1 trace-waterfall): rows by depth, bars on a 0 to 8 s axis
const WF = [
  ['agent', 0, 'Run', 'Delay Groundworks', 0, 7.0, ''],
  ['llm', 1, 'Plan', 'Auto', 0, 1.1, ''],
  ['tool', 1, 'read', 'A12 and 6 successors', 1.1, 1.2, ''],
  ['agent', 1, 'Scheduler', '', 2.3, 2.3, ''],
  ['tool', 2, 'propose', 'A12 10 d to 15 d', 2.3, 0.4, ''],
  ['tool', 2, 'cpm', 'recalculate the chain', 2.7, 1.9, 'slowest'],
  ['agent', 1, 'Health checker', '', 4.6, 1.3, ''],
  ['tool', 2, 'health_check', 'DCMA 14', 4.7, 1.1, ''],
  ['llm', 1, 'Summary', 'Auto', 5.9, 1.1, ''],
];
const waterfall = (sel) => `<section class="ag-card ag-wf" aria-label="Trace"${sel >= 0 ? ' style="padding-bottom:300px"' : ''}><div class="ahd"><b>Trace</b><span class="ats">Delay Groundworks · 7.0 s · 9 spans · ≈ 2 credits</span><span style="flex:1"></span><div class="ag-sg"><span class="on">Waterfall</span><span>List</span></div></div>
<div class="ax"><span></span><div class="atk2">${[0, 2, 4, 6, 8].map(t => `<span style="left:${t / 8 * 100}%">${t} s</span>`).join('')}</div></div>
${WF.map(([k, d, nm, dt, t0, du, tag], i) => `<div class="ag-r ${k}${i === sel ? ' on' : ''}" style="--d:${d * 16}px;animation-delay:${i * 40}ms"><div class="anm2">${k === 'agent' ? g('chev', 10).replace('<svg ', '<svg class="acv" ') : '<span class="alf"></span>'}<span class="asw"></span><span class="attl">${nm}</span><span class="rdt">${dt}</span></div><div class="atr"><span class="bar" style="left:${t0 / 8 * 100}%;width:${du / 8 * 100}%;animation-delay:${i * 40}ms"></span><span class="atg" style="left:calc(${(t0 + du) / 8 * 100}% + 6px)">${du.toFixed(1)} s${tag ? `<span class="slow">${tag}</span>` : ''}</span></div></div>`).join('')}
${sel >= 0 ? `<div class="ag-dp" style="left:330px;top:380px" role="dialog" aria-label="cpm span"><div class="ahd" style="margin:0"><b>cpm</b>${tier('T0')}${stc('ok')}</div><dl class="ast"><div><dt>Started</dt><dd>2.7 s</dd></div><div><dt>Duration</dt><dd>1.9 s</dd></div><div><dt>Credits</dt><dd>0, runs on your device</dd></div><div><dt>Parent</dt><dd>Scheduler</dd></div></dl><div class="io"><span>Input</span>A12 duration 15 d, seed 1</div><div class="io"><span>Output</span>Finish 31-Mar-25, 5 d late. Float lost: Pile caps 2 d, Slab 4 d.</div></div>` : ''}</section>`;

// ---- board maker: Home-chat look, own tier, stories pushed to the shared list (build.mjs reads settings-ui STORIES)
const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
const aside = (id, { must, motion, stories, where, open = [] }) => `<div class="aside">
<div class="card" style="grid-area:a"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card" style="grid-area:b"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}<div class="m"><span>Reduce Motion</span><span>No transition: bars, steps and cards appear at once; spinners and shimmer stop.</span></div></div></div>
<div class="card" style="grid-area:s"><span class="lbl">Stories</span><div class="stories">${stories.map(([sid, st, tx, src, ex, mi]) => `<div class="sto"><div class="sti"><span class="sid">${sid}</span><span class="srcl">${src}</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${tx}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${ex}. <b>Missing:</b> ${mi}.</span>` : ''}</div>`).join('')}</div></div>
<div class="card" style="grid-area:c"><span class="lbl">Where it lives</span><div class="where">${where.map(x => `<span>${x}</span>`).join('')}${open.length ? `<span class="lbl" style="margin-top:6px">Open owner decisions</span>${open.map(x => `<span>${x}</span>`).join('')}` : ''}</div></div>
</div>`;
function mkBoard({ id, slug, name, title, ext, lives, states, winH = 0, h, must, motion, stories, where, open }) {
  stories.forEach(([sid, st, tx, src, ex, mi]) => STORIES.push({ id: sid, st, t: tx, today: ex, miss: mi, src, board: id }));
  const s = states[0].id;
  const hd = `<div class="hd"><div class="hdt"><span class="ey"><span class="tier">Agentic runs</span>${id} · CHS · ${name.toUpperCase()}</span><h1 class="ttl">${title}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext"><b>Lives in:</b> ${lives}</p></div><div class="vw vs" role="group" aria-label="States">${states.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
  const swaps = states.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.id === s ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');
  const body = `<div class="board" style="height:${h}px">${hd}<div class="win" style="height:${winH ? winH + "px" : "auto"}">\n${swaps}\n</div>${aside(id, { must, motion, stories, where, open })}</div>`;
  const logic = `state = { v: '${s}' };\nrenderVals() {\nconst v = this.state.v;\nreturn { ${states.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };\n}`;
  const html = page(`${id} ${name}`, body, logic, 1640, h).replace('<link rel="stylesheet" href="chat.css">', '<link rel="stylesheet" href="chat.css">\n<link rel="stylesheet" href="agentic.css">');
  return { id, slug, title: `${id} · ${name}`, tier: 'Agentic runs', html, logic, h };
}
const SRC = 'OWN D13';

// ------------------------------------------------------------------ CH18 Agent run in the thread
const ch18 = (() => {
  const run = (inner, lab = 'working') => `<div class="ag">${by(lab)}${inner}</div>`;
  const plan = thread(nw(run(planCard('review'), 'plan ready'), 'display:block'))
    + L(330, '<b>Read the plan before it runs.</b> Each step names its tool and its tier: T0 reads, T1 proposes. A plan with a T2 or T3 step cannot start without your click.')
    + L(520, '<b>Drag the grip</b> to reorder, <b>x</b> to drop a step, <b>Add a step</b> to name your own. Run plan starts step 1.')
    + R(330, '<b>Press Enter</b> to run the plan. The plan is only a list of calls Skedy may make; no step writes to the schedule.');
  const running = thread(pt(run(planCard('run') + thinkCard()), 'display:block')) + pnote(1250, 640, "agent/steps.js shows processing steps with a label and a state", "tool and tier per step, time per step, done and failed marks")
    + L(330, '<b>One step runs at a time.</b> Done steps keep a teal check and their time; the running step spins; later steps wait with their number.')
    + L(560, '<b>Thinking</b> lists what Skedy reads as it goes, each with its source chips (activities). Click the header to fold it to “Thought for 9 s”.')
    + R(330, '<b>Press Stop</b>: the running tool ends, finished steps stay, only credits already used are charged.');
  const tools = thread(pt(run(planCard('run') + toolGroup(3, '3.5 s', tcRow({ nm: 'read', sm: 'A12 Groundworks and 6 successors', t: 'T0', tm: '1.2 s' }) + tcRow({ nm: 'propose', sm: 'A12 duration 10 d to 15 d', t: 'T1', tm: '0.4 s', open: true, inp: '{ <span class="k">"activity"</span>: "A12", <span class="k">"field"</span>: "duration",\n  <span class="k">"from"</span>: <span class="n">10</span>, <span class="k">"to"</span>: <span class="n">15</span> }', out: '{ <span class="k">"proposal"</span>: "p-0412", <span class="k">"changes"</span>: <span class="n">1</span>,\n  <span class="k">"applied"</span>: <span class="n">false</span> }' }) + tcRow({ nm: 'cpm', sm: 'recalculate the chain', t: 'T0', tm: '1.9 s', s: 'run' }))), 'display:block')) + pnote(1250, 640, "agent/tiers.js tiers T0 to T3 and toolGate", "a card per call in the thread, input and output view, Copy")
    + L(330, '<b>Tool calls fold into one row</b>: stacked icons, the count and the total time. Open one call for its input and output, with Copy.')
    + L(560, '<b>Every call shows its tier</b> and the gate result, so you can see why propose is allowed and a commit is not.')
    + R(330, '<b>A propose call returns a proposal id</b>, never a change. The “applied: false” line is the point of the card.');
  const tr = thread(nw(run(tree(true)), 'display:block'))
    + L(330, '<b>Skedy plans, three sub-agents work.</b> Each node shows its role, state, task, tools used, credits and time.')
    + L(520, '<b>Click Activity</b> on a node: its latest steps in a popover, with Steer and Stop this agent. Stopping one agent does not stop the others.')
    + R(330, '<b>Reporter waits</b> (faded) until Scheduler and Health checker finish; it then writes the summary and the Accept card.');
  const trace = thread(nw(run(waterfall(5), 'done'), 'display:block'))
    + L(330, '<b>Read the run as time.</b> Agents are long pale bars, model calls teal, tools grey. The slowest call is tagged.')
    + L(520, '<b>Click a row</b>: its span opens with start, duration, credits and the input and output summary.')
    + R(330, '<b>Credits per span</b>: cpm shows 0, it runs on your device. Only model calls cost credits.');
  const fail = thread(pt(run(planCard('fail') + toolGroup(3, '33.5 s', tcRow({ nm: 'read', sm: 'A12 Groundworks and 6 successors', t: 'T0', tm: '1.2 s' }) + tcRow({ nm: 'propose', sm: 'A12 duration 10 d to 15 d', t: 'T1', tm: '0.4 s' }) + tcRow({ nm: 'cpm', sm: 'timed out after 30 s', t: 'T0', tm: '30 s', s: 'bad' }), true), 'stopped'), 'display:block')) + pnote(1250, 640, "the Retry line on a failed reply (HomeTab.jsx)", "retry from the failed step only, keeping earlier steps")
    + L(330, '<b>A failed call stops the plan</b> at that step. The error sits on the step, the schedule is untouched, the credit hold is released.')
    + L(560, '<b>Retry from here</b> runs step 3 again and keeps steps 1 and 2. It does not re-read or re-propose.')
    + R(330, '<b>Stop</b> ends the plan. Steps 4 and 5 stay unstarted and show “Not started”.');
  return mkBoard({
    id: 'CH18', slug: 'agent-run', name: 'Agent run in the thread', title: 'Agent run in the thread: plan, steps, tools, agents, trace',
    ext: 'The Home thread reply and the Assist thread (processing steps, steps.js; Stop; Retry line). Keeps Back, Open in Assist, New question and Accept / Reject unchanged.',
    lives: 'Home thread under the question, and the same blocks in the Assist drawer. A run with one tool shows only the step line; the plan, tree and trace open for runs with several.',
    states: [{ id: 'plan', label: 'Plan review', html: plan }, { id: 'run', label: 'Running', html: running }, { id: 'tools', label: 'Tool calls', html: tools }, { id: 'tree', label: 'Agent tree', html: tr }, { id: 'trace', label: 'Trace', html: trace }, { id: 'fail', label: 'Failed step', html: fail }],
    h: 2360,
    must: ['A plan card before a multi-step run: numbered steps, each with its tool, tier chip (T0 read, T1 propose, T2 commit, T3 export or send), a time estimate and the credits.', 'Run plan, Edit plan, reorder, remove and add step; Stop while it runs.', 'Live state per step: waiting, running, done with time, failed with the error and Retry from here.', 'A thinking block with a timeline and source chips (activities read), foldable.', 'Tool calls grouped in one card; each row opens to input, output, tier and gate result.', 'An agent tree when several agents work: role, state, task, tools, credits, time; Activity, Steer, Stop this agent.', 'A trace waterfall of the run: spans by depth on a time axis, slowest tagged, credits per span.', 'The model never edits the schedule: the last step is a proposal with Accept and Reject (CH19).'],
    motion: [['Step done', 'The ring fills teal and the check draws in 420 ms, ease (.32,.72,.24,1). From agent-plan.'], ['Running step', 'The spinner turns 900 ms linear; the label shimmers every 1.4 s. From thinking-state.'], ['Timeline item', 'Each line rises 6 px and fades in 360 ms, 120 ms apart; the live dot pulses once a second.'], ['Tree node', 'Rises 6 px in 360 ms; the connector draws from the parent in 420 ms. From agent-tree.'], ['Trace bar', 'Grows from its start in 520 ms, 40 ms apart; a running bar carries a light sweep. From trace-waterfall.']],
    stories: [
      ['CHS-500', 'new', 'Plan card before a multi-step run: edit, reorder, Run plan', SRC + ' · agent-plan', '', ''],
      ['CHS-501', 'partial', 'Live step list while the agent works', SRC + ' · agent-plan', 'agent/steps.js processing steps with a label and a state', 'tool and tier per step, time per step, done / failed marks in the thread'],
      ['CHS-502', 'partial', 'Stop a running plan and keep finished steps', SRC, 'agent/turn.js openTurn and the Stop button end the turn', 'steps that stay after Stop; credits used only'],
      ['CHS-503', 'new', 'Thinking block with a timeline and source chips', SRC + ' · thinking-state', '', ''],
      ['CHS-504', 'partial', 'Tool call card: name, tier, input, output, gate result', SRC + ' · tool-call-card', 'agent/tiers.js tiers T0 to T3 and toolGate; state/agentChat.js asks the gate', 'a card in the thread, input and output view, Copy'],
      ['CHS-505', 'new', 'Agent tree: planner and sub-agents with state, credits and time', SRC + ' · agent-tree', '', ''],
      ['CHS-506', 'new', 'Activity popover on a node with Steer and Stop this agent', SRC + ' · agent-tree', '', ''],
      ['CHS-507', 'new', 'Trace waterfall of a run with span detail', SRC + ' · trace-waterfall', '', ''],
      ['CHS-508', 'partial', 'A failed step stops the plan; Retry from here', SRC, 'the Retry line on a failed reply (HomeTab.jsx)', 'retry from the failed step only, keeping earlier steps'],
    ],
    where: ['Home thread: <code>app/src/views/HomeTab.jsx</code>; Assist: the Assist drawer (<code>AgentTab.jsx</code>). Steps: <code>app/src/agent/steps.js</code>. Tiers and gate: <code>app/src/agent/tiers.js</code>.', 'Stop: <code>app/src/agent/turn.js</code> (<code>openTurn</code>).', 'Source components (E:/dev/yravgUIUX/src/own/components): <code>agent-plan</code>, <code>thinking-state</code>, <code>tool-call-card</code>, <code>agent-tree</code>, <code>trace-waterfall</code>.', 'Approval and steering: CH19. Answers and changes: CH20.'],
    open: ['Sub-agent names (Scheduler, Health checker, Reporter) are sample roles; the real roster is <code>agent/roster.js</code>.'],
  });
})();

// ------------------------------------------------------------------ CH19 Steering and approvals
const sgm = (items, on) => `<div class="ag-sg">${items.map((x, i) => `<span${i === on ? ' class="on"' : ''}>${x}</span>`).join('')}</div>`;
const steerCard = (applied) => `<section class="ag-card" aria-label="Agent steering"><div class="ag-sh"><span class="ag-av">S</span><div class="ahd"><b>Skedy</b><span><i class="ag-pu"></i>${applied ? 'Working on step 4 of 5' : 'Working on step 3 of 5'}<span class="ag-mu">· 4.1 s</span></span></div><button type="button" class="pz" aria-label="Pause">${g('pause', 12)}</button>${btn('Stop', 'sm', 'stop')}</div>
<div class="ag-nt"><span>Keep Piling A14 where it is. Only move Groundworks.</span><span class="atag">${applied ? 'Applied at step 4' : 'You · queued'}</span></div>
${applied ? `<div class="ag-nt" style="background:var(--card);animation:none;margin-top:6px"><span>${g('check', 12)}</span><span>Understood. A14 Piling stays at 05-Aug. I replan only the chain behind A12.</span><span class="atag" style="color:var(--muted)">Skedy</span></div>`
  : `<div class="ag-qd"><span class="alb">Queued for the next step · 1</span><div class="ach"><span class="atx">Keep Piling A14 where it is. Only move Groundworks.</span><button type="button" class="ap">${g('bolt', 11)}Apply now</button><span class="x">${g('x', 10)}</span></div></div>`}
<div class="ag-cp"><div class="fl ty"><span>${applied ? 'Add another note for the agent' : 'Also check the weekend work calendar'}</span><span class="sd${applied ? ' off' : ''}">${g('send', 13)}</span></div><div class="hn"><span><kbd>Enter</kbd> queue a note</span><span><kbd>Esc</kbd> clear</span><span>A note changes what Skedy proposes. It never edits the schedule.</span></div></div></section>`;
const apDetails = [['A12 Groundworks, duration', '10 d to 15 d', '+5 d', 'up'], ['Project finish', '26-Mar-25 to 31-Mar-25', '+5 d', 'up'], ['Float lost', 'Pile caps 2 d, Slab 4 d', '2 activities', 'up'], ['DCMA 14', '14 pass to 13 pass', 'High float fails', 'up']];
const approvalCard = () => `<section class="ag-card ag-ap" aria-label="Approval"><div class="ahd"><span class="ag-ic" style="width:28px;height:28px">${g('edit', 14)}</span><div class="att"><h3>Accept proposal p-0412?</h3><p>Delay Groundworks by 5 days. One change to A12. Nothing is written until you accept.</p></div><span class="ag-risk"><i></i>Medium impact</span></div>
<div class="pv"><div class="ag-dl">${apDetails.map(([k, v, m, c]) => `<span class="adk">${k}</span><span class="adv">${v}</span><span class="adm ${c}">${m}</span>`).join('')}</div></div>
<div class="al"><span class="ag-ck"></span>Auto-apply proposals up to 50 changes from now on<span class="ag-mu">(off)</span></div>
<div class="aft"><span class="ex">${tier('T2')} Accept commits one change. Reject writes nothing.</span>${btn('Edit', '', 'edit')}${btn('Reject', '', '', 'Esc')}${btn('Accept', 'pri', 'check', 'Enter')}</div></section>`;
const resolved = (ok, t) => `<section class="ag-card ag-ap" aria-label="${ok ? 'Accepted' : 'Rejected'}"><div class="ag-res ${ok ? 'ok' : 'no'}"><span class="mkr">${g(ok ? 'check' : 'x', 12)}</span><span class="rtx">${ok ? 'Accepted p-0412' : 'Rejected p-0409'} <span>${ok ? 'A12 duration 10 d to 15 d, finish 31-Mar-25' : 'Nothing changed. The schedule is as it was.'}</span></span><span class="atm">${t}</span>${ok ? btn('Undo', 'sm', 'undo') : btn('Reopen', 'sm')}</div></section>`;
const permCard = () => `<section class="ag-card ag-pr" aria-label="Permission request"><div class="ahd"><span class="ag-ic" style="width:28px;height:28px">${g('lock', 14)}</span><div class="att"><b>Skedy wants to send the delay report</b><span>${tier('T3')}export or send</span></div>${stc('wait', 'Waiting for you')}</div>
<p class="why">You asked for the delay impact to go to the client. Sending leaves Solvarium, so Skedy can only prepare it. The click is yours.</p>
<div class="alb">Skedy will <em>3</em></div><ul><li>${g('file', 13)}Attach Delay impact, Riverside Depot (PDF)<span class="amt">214 KB</span></li><li>${g('send', 13)}Send to Rina at Riverside Build Co<span class="amt">1 recipient</span></li><li>${g('shield', 13)}Leave out resource rates and cost<span class="amt">redacted</span></li></ul>
<div class="aan"><div class="abt"><span class="ahint">Allow</span>${sgm(['Just this once', 'This chat'], 0)}<span class="sp"></span>${btn('Deny', '', '', 'Esc')}${btn('Send report', 'pri', 'send', 'Enter')}</div><span class="ahint">Always is not offered for T3: every send asks again.</span></div></section>`;
const dialCard = () => `<section class="ag-card ag-ad" aria-label="Autonomy"><div class="ahd"><span class="ag-ic" style="width:28px;height:28px">${g('gauge', 14)}</span><div class="att"><b>How far Skedy goes before it asks</b><span>Applies to this schedule. A model can never go above T1.</span></div></div>
<div class="lv">${sgm(['Ask first', 'Propose and accept', 'Auto-apply small'], 1)}<p>Skedy plans, runs the read steps and proposes. You accept each change. This is the Accept mode today.</p></div>
<div class="gh">Skedy may <em>5 groups</em></div>
<div class="rw"><span class="ag-ic">${g('read', 12)}</span><div class="anm"><b>read, query, cpm, health_check ${tier('T0')}</b><span>Look and calculate. Nothing is written.</span></div><span class="ag-rk">Allowed</span></div>
<div class="rw"><span class="ag-ic">${g('edit', 12)}</span><div class="anm"><b>propose, report_draft ${tier('T1')}</b><span>Prepare a change or a report for you to review.</span></div><span class="ag-rk">Allowed</span></div>
<div class="rw"><span class="ag-ic">${g('check', 12)}</span><div class="anm"><b>commit, apply_changes ${tier('T2')}</b><span>Write to the schedule. Only after your Accept.</span></div><span class="ag-rk r">Asks you</span></div>
<div class="rw"><span class="ag-ic">${g('send', 12)}</span><div class="anm"><b>export_xer, export_report, send_email, share_link ${tier('T3')}</b><span>Leave Solvarium. Every time.</span></div><span class="ag-rk d">Always asks</span></div>
<div class="rw"><span class="ag-ic">${g('x', 12)}</span><div class="anm"><b>delete_version ${tier('T3')}</b><span>Never offered to a model.</span></div><span class="ag-rk d">Blocked</span></div></section>`;
const ch19 = (() => {
  const run = (inner, lab = 'working') => `<div class="ag">${by(lab)}${inner}</div>`;
  const s1 = thread(nw(run(steerCard(false)), 'display:block'))
    + L(330, '<b>Type while it works.</b> A note is queued and shown above the box with Apply now and a remove x. It joins the plan at the next step.')
    + L(520, '<b>Pause and Stop</b> sit in the header. Stop ends the turn, finished steps stay.')
    + R(330, '<b>A note changes the plan, not the schedule.</b> Skedy still proposes; you still accept.');
  const s2 = thread(nw(run(steerCard(true)), 'display:block'))
    + L(330, '<b>The note lands at a step boundary.</b> The tag changes to “Applied at step 4” and Skedy says in one line how the plan changed.')
    + R(330, '<b>The queue is empty again</b>, ready for another note. Notes are kept in the thread.');
  const s3 = thread(pt(run(approvalCard(), 'waiting for you'), 'display:block')) + pnote(1250, 640, "Accept and Reject on a proposal; modes accept and auto (autoApply.js)", "impact rows, tier chip, Edit, Enter and Esc")
    + L(330, '<b>Impact before the click.</b> Four rows: what changes, from and to. High float fails is shown, not hidden.')
    + L(520, '<b>Enter accepts, Esc rejects</b>, Edit opens the proposal. The tier chip says Accept is a T2 commit.')
    + R(330, '<b>Auto-apply is a choice</b>, off by default, capped at 50 changes per proposal (autoApply.js).');
  const s4 = thread(pt(run(resolved(true, '0.4 s ago') + `<div style="height:8px"></div>` + resolved(false, 'earlier'), 'done'), 'display:block')) + pnote(1250, 640, "a version is saved before an applied proposal", "the one-row result with Undo and Reopen")
    + L(330, '<b>After the click the card shrinks to one row</b>: the result, the time and Undo. Undo restores the version saved before the commit.')
    + R(330, '<b>Rejected means nothing changed.</b> Reopen brings the card back with the same preview.');
  const s5 = thread(pt(run(permCard(), 'waiting for you'), 'display:block')) + pnote(1250, 640, "tiers.js T3 export or send and toolGate", "a card that shows what is sent and to whom")
    + L(330, '<b>Anything that leaves the app asks.</b> The card says what will be sent, to whom, and what is left out.')
    + R(330, '<b>T3 never remembers.</b> This once and this chat are the only scopes; Always is not offered for sends and exports.');
  const s6 = thread(pt(run(dialCard(), 'ready'), 'display:block')) + pnote(1250, 640, "two modes accept and auto, AUTO_APPLY_MAX 50", "the Ask first stop and the dial with the tier list")
    + L(330, '<b>Three stops.</b> Ask first (plan review every run), Propose and accept (today), Auto-apply small (today’s auto mode, up to 50 changes).')
    + R(330, '<b>The list below is the real tier map</b> from tiers.js. The dial moves what asks you; it never lifts a model above T1.');
  return mkBoard({
    id: 'CH19', slug: 'steering-approvals', name: 'Steering and approvals', title: 'Steering and approvals: notes mid-run, Accept card, permission, autonomy',
    ext: 'The Accept / Reject proposal card in the Home thread and the composer. Keeps the composer, Stop and credits chip unchanged.',
    lives: 'Home thread and the Assist drawer. The autonomy dial sits in the composer menu next to the Accept / Auto switch.',
    states: [{ id: 'steer', label: 'Steer a run', html: s1 }, { id: 'applied', label: 'Note applied', html: s2 }, { id: 'approve', label: 'Approval', html: s3 }, { id: 'resolved', label: 'Resolved', html: s4 }, { id: 'perm', label: 'Permission', html: s5 }, { id: 'dial', label: 'Autonomy', html: s6 }],
    h: 1900,
    must: ['A note box that stays open while the agent runs; queued notes with Apply now and remove; the tag shows when a note landed.', 'Pause and Stop in the run header.', 'An approval card: title, impact rows (from, to, change), the tier, Edit, Reject (Esc), Accept (Enter).', 'A resolved row with the result and Undo, or “nothing changed” with Reopen.', 'A permission card for anything T3: what is sent, to whom, what is left out; scope once or this chat; Always never offered.', 'An autonomy dial with three stops and the tool list by tier, with what asks you.', 'The model never edits the schedule: even Auto-apply only runs proposals through normalizeArgs and resolveEditIntent.'],
    motion: [['Queued note', 'Drops in 14 px and fades, 620 ms; Apply now pulses the chip once.'], ['Approval card', 'Rises 6 px in 360 ms; on Accept it collapses to the resolved row in 240 ms.'], ['Permission list', 'Items rise 40 ms apart.'], ['Dial change', 'The pill slides 180 ms; the tool rows re-label at once.']],
    stories: [
      ['CHS-509', 'new', 'Queue a note while the agent works; it lands at the next step', SRC + ' · agent-steering', '', ''],
      ['CHS-510', 'partial', 'Pause or Stop a run from its header', SRC + ' · agent-steering', 'Stop ends the turn (agent/turn.js openTurn)', 'Pause, and finished steps kept after Stop'],
      ['CHS-511', 'partial', 'Approval card with impact rows, Edit, Reject, Accept', SRC + ' · approval-card', 'Accept and Reject on a proposal; modes accept and auto (agent/autoApply.js)', 'impact rows, tier chip, Edit, keyboard Enter and Esc'],
      ['CHS-512', 'partial', 'Resolved row with Undo after Accept, Reopen after Reject', SRC + ' · approval-card', 'a version is saved before an applied proposal', 'the one-row result with Undo and Reopen in the thread'],
      ['CHS-513', 'partial', 'Permission card for anything that leaves the app (T3)', SRC + ' · permission-request', 'tiers.js T3 export or send and toolGate; the model is capped at T1', 'a card that shows what is sent and to whom'],
      ['CHS-514', 'partial', 'Autonomy dial: ask first, propose and accept, auto-apply small', SRC + ' · autonomy-dial', 'two modes accept and auto, AUTO_APPLY_MAX 50 (agent/autoApply.js)', 'the Ask first stop and the dial with the tier list'],
    ],
    where: ['Approval: <code>app/src/agent/autoApply.js</code> (modes, <code>AUTO_APPLY_MAX</code>), <code>app/src/agent/tiers.js</code> (<code>toolGate</code>, <code>CALLER_MAX</code>).', 'Edits only through <code>normalizeArgs</code> then <code>agent.resolveEditIntent</code> (agent/CLAUDE.md).', 'Source components: <code>agent-steering</code>, <code>approval-card</code>, <code>permission-request</code>, <code>autonomy-dial</code>.', 'Agent run: CH18. Answers and changes: CH20.'],
    open: ['Should Ask first show the plan card for every run, or only for runs with more than one proposal?'],
  });
})();

// ------------------------------------------------------------------ CH20 Answers and changes
const QST2 = '<div class="q">Which checks fail after the delay, and why?</div>';
const scope = () => `<div class="ag-sc">${[['Schedule', 'Riverside Depot', '214'], ['Check', 'DCMA 14', '14'], ['Run', 'cpm, seed 1', '2.7 s']].map(([a, b, c], i) => `<div class="c" style="animation-delay:${i * 80}ms"><span class="s">${a}<em>${c}</em></span><b>${b}</b></div>`).join('')}</div>`;
const cn = (n, lit) => `<span class="ag-cn${lit === n ? ' lit' : ''}">${n}</span>`;
const PRV = [null, ['A12 Groundworks', 'activity', 'Duration 15 d, <mark>float 0 d</mark>, 6 successors'], ['health_check, check 6', 'tool result', 'High float <mark>3 / 28 (11%)</mark>, limit 5%, FAIL'], ['cpm run 2.7 s', 'tool result', 'Finish 31-Mar-25, 5 d late. <mark>Pile caps 2 d, Slab 4 d</mark> float lost']];
const answerCard = (stage, lit = 0) => {
  const st = stage === 'stream';
  const text = `<div class="ag-tx"><p>One of the 14 checks fails after the delay: <b>High float</b> (check 6). 3 of 28 incomplete activities have float over 44 days, 11%, over the 5% limit.${cn(2, lit)}</p>${st ? `<p>The delay uses up the float of A12 Groundworks${cn(1, lit)}, so Pile caps and Slab slide with it. That leaves more activities with float on the other paths and pushes the share over the limit<span class="ag-cr"></span></p>`
    : `<p>The delay uses up the float of A12 Groundworks${cn(1, lit)}, so Pile caps lose 2 d and Slab 4 d${cn(3, lit)}. The other 13 checks still pass.</p><ul><li>High float: 3 / 28 (11%), limit 5%</li><li>Negative float: 0 activities</li><li>Missing logic: 0 activities</li></ul>`}</div>`;
  const chips = st ? '' : `<div class="ag-chs"><span class="ach${lit === 1 ? ' lit' : ''}"><i>A</i>A12 Groundworks<em>1</em></span><span class="ach${lit === 2 ? ' lit' : ''}"><i>H</i>health_check 6<em>2</em></span><span class="ach${lit === 3 ? ' lit' : ''}"><i>C</i>cpm run<em>3</em></span></div>`;
  const p = PRV[lit];
  const prv = p ? `<div class="ag-prv"><div class="ahd"><span class="ag-ic">${g('file', 12)}</span><b>${p[0]}</b><span class="ag-mu">${p[1]}</span></div><q>${p[2]}</q><span class="ln">Open in the schedule</span></div>` : '';
  const down = g('thumb', 14).replace('<svg ', '<svg style="transform:scaleY(-1)" ');
  const foot = st ? `<div class="ag-ac"><button type="button" class="ag-stop"><i></i>Stop</button><span class="astt2">Reading <b>3 sources</b> · 2.1 s</span></div>`
    : `<div class="ag-an" style="padding-top:0;padding-bottom:4px"><div class="ag-fl"><span class="alb">Follow up</span><button type="button">${g('send', 12)}Show the 3 activities with too much float</button><button type="button">${g('send', 12)}What if I delay only Slab?</button></div></div><div class="ag-ac"><span class="aib on">${g('thumb', 14)}</span><span class="aib">${down}</span><span class="aib">${g('copy', 14)}</span><span class="aib">${g('retry', 14)}</span><span class="astt2"><b>Auto</b> · 3.4 s · 1 credit</span></div>`;
  return `<section class="ag-card" aria-label="Answer"><div class="ag-an">${scope()}<div class="ag-lbl">${st ? `${g('spin', 12).replace('<svg ', '<svg class="ag-spin" ')}<span class="ag-live">Reading the schedule and the checks</span>` : `${g('check', 12)}Answered from 3 sources`}</div>${text}${chips}${prv}</div>${foot}</section>`;
};
const csRows = [['A12 Groundworks duration', 'up', '10 d to 15 d', 'b'], ['Project finish', 'up', '26-Mar-25 to 31-Mar-25 (+5 d)', 'b'], ['Critical path', 'flat', 'unchanged, 7 activities', ''], ['Float lost', 'down', 'Pile caps 2 d, Slab 4 d', 'b'], ['DCMA 14', 'down', '13 of 14 pass, was 14', 'b'], ['Credits', 'flat', '2 used, none more to accept', '']];
const changeCard = () => `<section class="ag-card ag-cs" aria-label="Change summary"><div class="ahd">${g('table', 14)}What changes if you accept<span class="pe">Proposal p-0412</span></div><dl>${csRows.map(([k, d, v, c], i) => `<div class="rw" style="animation-delay:${i * 60}ms"><dt>${k}</dt><dd><span class="atr ${c}">${g(d, 11)}</span>${v}</dd></div>`).join('')}</dl><div class="aft"><span style="flex:1">Nothing is written until you accept.</span>${btn('Reject', '', '', 'Esc')}${btn('Accept', 'pri', 'check', 'Enter')}</div></section>`;
const DIFF = [['A12', 'Groundworks', ['22-Jul-24', null], ['02-Aug-24', '09-Aug-24'], ['10 d', '15 d']], ['A14', 'Piling', ['05-Aug-24', '12-Aug-24'], ['16-Aug-24', '23-Aug-24'], ['10 d', null]], ['A16', 'Pile caps', ['19-Aug-24', '26-Aug-24'], ['30-Aug-24', '06-Sep-24'], ['10 d', null]]];
const chg = (v, st, pop) => v[1] === null ? `<span class="ag-chg">${v[0]}</span>` : `<span class="ag-chg ${st || ''}"><del>${v[0]}</del><ins>${v[1]}</ins>${pop ? `<span class="apop">${btn('Reject change', 'sm')}${btn('Accept change', 'pri sm', 'check')}</span>` : ''}</span>`;
const diffCard = (applied) => `<section class="ag-card" aria-label="Inline diff"><div class="ag-df"><div class="alb">${g('edit', 12)}Proposed dates for p-0412. Old date struck through in red, new date in green.</div><table class="ag-dt${applied ? "" : " pop"}"><thead><tr><th>Activity</th><th>Start</th><th>Finish</th><th>Duration</th></tr></thead><tbody>${DIFF.map(([id, nm, s, f, d], i) => `<tr><td><span class="id">${id}</span>${nm}</td><td>${chg(s, applied ? 'acc' : '')}</td><td>${chg(f, applied ? 'acc' : i === 0 ? 'act' : '', !applied && i === 0)}</td><td>${chg(d, applied ? 'acc' : '')}</td></tr>`).join('')}</tbody></table></div>
<div class="ag-dtf">${applied ? `<span class="aok">${g('check', 14)}Applied 5 changes</span><span class="ac">${btn('Undo', '', 'undo', 'Ctrl+Z')}</span>` : `<span class="ct"><b>5</b> changes in 3 activities</span><span class="ac">${btn('Reject all', '')}${btn('Accept all', 'pri', 'check', 'Enter')}</span>`}</div></section>`;
const ch20 = (() => {
  const w = (inner, working, part = true) => thread((part ? pt : nw)(`<div class="ag">${by(working ? 'answering' : 'answered')}${inner}</div>`, 'display:block'), {}, QST2);
  const a1 = w(answerCard('stream'), true) + pnote(1250, 640, "Stop (turn.js openTurn); steps (steps.js)", "scope cards and the sources-read count")
    + L(330, '<b>Show what it reads.</b> Three scope cards (schedule, check, run) appear first, each with a count. Then the text streams with a caret.')
    + R(330, '<b>Stop</b> ends the stream and keeps what was written. The footer counts the sources read so far.');
  const a2 = w(answerCard('done')) + pnote(1250, 640, "question cards and thumbs (agentCards.js), Retry line", "Copy and the model, time and credits footer")
    + L(330, '<b>Numbers carry a source.</b> The small teal numbers match the chips under the text. A fact without a source is not stated.')
    + R(330, '<b>Follow-ups, thumbs, Copy and Retry</b> sit under the answer. The footer shows the model, the time and the credits used.');
  const a3 = w(answerCard('done', 1)) + pnote(1250, 640, "numbers linked to sources (sources.js)", "source chips and the hover preview")
    + L(330, '<b>Hover a number or a chip</b>: both light up and the preview shows the exact line the claim comes from, with the key value marked.')
    + R(330, '<b>Open in the schedule</b> jumps to the activity. A tool result opens its call in the trace (CH18).');
  const a4 = w(changeCard(), false, false)
    + L(330, '<b>A short list of what moves</b>, before the diff. Red marks what gets worse, grey what stays.')
    + R(330, '<b>Credits and checks are part of the list</b>, so the cost of Accept is never a surprise.');
  const a5 = w(diffCard(false), false, false)
    + L(330, '<b>The diff sits on the dates.</b> Old struck through in red, new in green. Hover a changed date: accept or reject that one change.')
    + R(330, '<b>Accept all and Reject all</b> stay. A mixed choice applies only the accepted changes.');
  const a6 = w(diffCard(true)) + pnote(1250, 640, "a version is saved before an applied proposal", "the Undo button in the thread")
    + L(330, '<b>Applied.</b> Dates show only the new value. Undo restores the version saved before the commit.')
    + R(330, '<b>One undo for the whole proposal</b>, not one per date.');
  return mkBoard({
    id: 'CH20', slug: 'answers-changes', name: 'Answers and changes', title: 'Answers and changes: streamed answer, citations, summary, inline diff',
    ext: 'The Skedy reply in the Home thread and Assist (reply text, sources.js number links, thumbs, follow-up question cards). Keeps Stop and the composer.',
    lives: 'Home thread and Assist. The change summary and the diff sit above the Accept card of CH19.',
    states: [{ id: 'stream', label: 'Streaming', html: a1 }, { id: 'done', label: 'Answer', html: a2 }, { id: 'cite', label: 'Citation', html: a3 }, { id: 'summary', label: 'Change summary', html: a4 }, { id: 'diff', label: 'Inline diff', html: a5 }, { id: 'applied', label: 'Applied', html: a6 }],
    h: 2020,
    must: ['A streamed answer with the scope it reads (schedule, check, run) and a Stop button.', 'Numbered citations in the text that match source chips; hover shows the source line.', 'Follow-ups, thumbs, Copy and Retry, and the model, time and credits used.', 'A change summary: what moves, by how much, what checks and credits it affects.', 'An inline diff of the proposed dates with accept or reject per change, and Accept all.', 'After Accept: new values only, a count and one Undo.', 'The model never edits the schedule: the diff is a proposal shown, not a change made.'],
    motion: [['Streaming', 'Text appears as it arrives; the caret pulses 900 ms; scope cards rise 80 ms apart.'], ['Citation', 'Number and chip light up together; the preview rises in 260 ms.'], ['Summary row', 'Rows rise 60 ms apart in 360 ms.'], ['Diff', 'A changed date gets a 2 px teal ring while its Accept / Reject bubble is open.']],
    stories: [
      ['CHS-515', 'partial', 'Streamed answer with a scope line and Stop', SRC + ' · ai-answer', 'reply with Stop (agent/turn.js openTurn); processing steps (agent/steps.js)', 'scope cards and the sources-read count'],
      ['CHS-516', 'partial', 'Numbered citations that link to a source line on hover', SRC + ' · cited-answer', 'numbers linked to sources (agent/sources.js)', 'source chips and the hover preview'],
      ['CHS-517', 'partial', 'Follow-ups, thumbs, Copy, Retry and the cost footer', SRC + ' · ai-answer', 'question cards and thumbs (agent/agentCards.js), Retry line on a failed reply', 'Copy and the model, time and credits footer'],
      ['CHS-518', 'new', 'Change summary before Accept', SRC + ' · change-summary', '', ''],
      ['CHS-519', 'new', 'Inline diff of proposed dates', SRC + ' · inline-diff', '', ''],
      ['CHS-520', 'new', 'Accept or reject one change inside a proposal', SRC + ' · inline-diff', '', ''],
      ['CHS-521', 'partial', 'Applied state with one Undo for the whole proposal', SRC + ' · inline-diff', 'a version is saved before an applied proposal', 'the Undo button in the thread'],
    ],
    where: ['Answers: <code>app/src/agent/sources.js</code>, <code>agentCards.js</code>, <code>turn.js</code>. Proposals: <code>app/src/agent/autoApply.js</code>.', 'Source components: <code>ai-answer</code>, <code>cited-answer</code>, <code>change-summary</code>, <code>inline-diff</code>.', 'Agent run: CH18. Approval: CH19.'],
    open: ['Per-change accept needs the proposal split into independent edits; today a proposal is applied whole.'],
  });
})();

export const boards = [ch18, ch19, ch20];

