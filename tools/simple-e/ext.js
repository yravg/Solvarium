// tools/simple-e/ext.js: app behaviour for the ported board, appended inside createEngine(root, host) by port.mjs.
// Adapted from the Clausarium sibling (same canvas). Everything the board draws as a static mock-up control is made to
// work here on the read-only sample "Riverside Depot (canvas sample)": the chat box, Ask before changes, the agent's
// Allow / Take over / Hand back / Stop, exports (PDF, .xlsx, one-file page), Copy link, Rename, the New tab page
// search / ask box with starters and the app views, the Gantt / S-curve tabs (real app views, drawn by the host over
// the .sme-xt slot), the report tab, and the host actions (Full mode, Reset, leave the sample).
// Stage 1 (owner 13-Dec-2026) is the sample; stage 2 (same day) gives the board a real project through host.data():
// cards from the schedule, the chat to Skedy, and Run as the app's real CPM, levelling and checks (host.run*). The
// project changes only through host.apply (snapshot + Undo); this file never writes a project or a source file.

const REALSHARE = new Set(['Link copied', 'Report saved as PDF', 'Trace saved to Excel', 'Snapshot added to chat', 'Renamed']);
let CHATQ = '', HQV = '', ASKM = 'ask', ASKPOP = false, RENAMING = false, RNQ = '';
let AG = 'acting';        // acting | paused (you took over) | stopped
let PENDING = null;       // a change waiting for Allow / Deny: { q, steps }
let REAL = false;         // stage 2: the board shows the open project (host.data)
let RUNST = null;         // the host's run: { status, i, steps, run, task, phase, changes, note }
const sfx = () => (REAL ? '' : ' (sample)');
function shareToast(s) { return REALSHARE.has(s) ? s : REAL ? s + ': not built yet on a real project' : s + ' (sample)'; }
function pinSel() { return REAL ? N(SEL[APP]) || null : null; }
const REALSTARTERS = ['Why does the finish land where it does?', 'What is critical?', 'Which checks fail?', 'What is overloaded?'];
const STARTERS = ['Why does the finish land on 20-Nov-24?', 'Which checks need attention?', 'What is critical?', 'trace Gantt'];
const SCREENS = [['res', 'Resources', 'Resource Gantt, crews and limits'], ['timeline', 'Timeline', 'Time-scaled logic'], ['dash', 'Dashboard', 'KPIs and charts'], ['data', 'Data', 'Activities, links, calendars'], ['checks', 'Checks', 'DCMA 14-point and Solvarium checks'], ['pipeline', 'Pipeline (F207)', 'The pipeline as a Full mode window']];
const XT = ['x1', 'x2', 'x3'];
const h = escH;

// ---- markup helpers used by the patched board templates ----
function composerIn() {
  return `<textarea id="cq" class="ph3 cq" rows="1" aria-label="Message" placeholder="Reply, @ for an item, or &quot;trace line 3.1&quot;…">${h(CHATQ)}</textarea>`;
}
function projPick() {
  if (REAL) return `<div class="smx projpick" role="group" aria-label="Project"><button data-cur="1" aria-pressed="true">${h(A().chip || '')}<span>open · ${A().nodes.length} cards</span></button><button data-sample="1" title="Open the read-only sample project, as the canvas shows it">Riverside Depot (canvas sample)<span>read-only sample</span></button><button data-sleave="1" title="Open the Projects page">Your projects<span>pick another project</span></button></div>`;
  return `<div class="smx projpick" role="group" aria-label="Project"><button data-sample="1" aria-pressed="true">Riverside Depot (canvas sample)<span>open · read-only</span></button><button data-sreset="1" title="Puts the sample back as the canvas shows it: cards, chat, tabs, layout">Reset the sample<span>as on the canvas</span></button><button data-sleave="1" title="Leave the sample and open your own projects">Your projects<span>leave the sample</span></button></div>`;
}
// Gantt, S-curve and Progress report.docx: static on the canvas, real here (owner 13-Dec-2026)
function xTab(t, i, et) { if (!t) return ''; const id = XT[i]; return `<button class="tab hide${et == id ? ' on' : ''}" role="tab" aria-selected="${et == id}" data-etab="${id}">${t}</button>`; }
function xtTitle(et) { return A().tabs[XT.indexOf(et) + 1]; }
function xtBody(et, att) {
  const side = `${FOCUS ? '' : pinCard()}${SIDEON ? sidePanel(att) : ''}`;
  if (et == 'x3') return `<div class="ebody"><div class="cvw sme-xrepw"><div class="rep sme-xrep">${report()}</div></div>${side}</div>`;
  return `<div class="ebody"><div class="cvw"><div class="sme-xt" data-xt="${et == 'x1' ? 'gantt' : 'scurve'}"></div></div>${side}</div>`;
}
function askChip() {
  return `<button class="chip askc" data-askm="1" aria-expanded="${ASKPOP}" aria-haspopup="menu" title="When Claude wants to change something">${ASKM == 'ask' ? 'Ask before changes' : 'Act without asking'} ▾</button>`;
}
function askPop() {
  if (!ASKPOP) return '';
  if (REAL) return `<div class="pop askp" role="menu" aria-label="When Claude changes something"><button data-askset="ask" aria-pressed="true">Ask before changes<span>Run and Claude show the changes first; the project changes only after Apply</span></button><button data-askset="auto" aria-pressed="false" disabled title="A real project always asks">Act without asking<span>Not on a real project: every change waits for Apply</span></button></div>`;
  return `<div class="pop askp" role="menu" aria-label="When Claude changes something"><button data-askset="ask" aria-pressed="${ASKM == 'ask'}">Ask before changes<span>Claude shows the plan; nothing changes before Allow</span></button><button data-askset="auto" aria-pressed="${ASKM == 'auto'}">Act without asking<span>Claude changes the sample straight away</span></button></div>`;
}
function homeIn() {
  return `<input id="hq2" class="ph3 hqin" value="${h(HQV)}" autocomplete="off" aria-label="${HQ == 'ask' ? 'Ask about this pipeline' : 'Search items, sheets and letters'}" placeholder="${HQ == 'ask' ? 'Ask about this pipeline…' : 'Search items, sheets and letters…'}">`;
}
function homeHits() {
  const q = HQV.trim().toLowerCase();
  return A().nodes.filter(n => (n.l + ' ' + n.id + ' ' + (n.s || '') + ' ' + (KIND[n.k] || '')).toLowerCase().includes(q)).slice(0, 9);
}
function homeMore() {
  const starters = REAL ? REALSTARTERS : STARTERS;
  return `<div class="cards smx"><div class="ch"><b>Ask or open</b><span class="sp"></span></div><div class="grid3">${starters.map(s => `<button class="card" data-ask="${h(s)}"><small>Ask</small><b>${h(s)}</b><span>${REAL ? 'Asks Claude about this project' : 'Answered from the canvas sample'}</span></button>`).join('')}${SCREENS.map(([k, l, d]) => `<button class="card" data-screen="${k}"><small>Full mode</small><b>${l}</b><span>${d}</span></button>`).join('')}</div></div>`;
}
function ttlH(t) {
  if (!RENAMING) return `<span class="ttl">${t}</span>`;
  return `<input id="rnq" class="ttl rnq" value="${h(RNQ)}" aria-label="New name" autocomplete="off">`;
}
function agentNow(done, g) {
  if (REAL && RUNST) return runNow();
  if (AG == 'acting') return `<span class="spin" aria-hidden="true"></span><span>Claude is working · step ${done + 1} of ${g.steps.length}</span>`;
  if (AG == 'paused') return `<span class="agst">You have control · Claude waits at step ${done + 1} of ${g.steps.length}</span>`;
  return `<span class="agst">Stopped at step ${done + 1} of ${g.steps.length} · nothing more will change</span>`;
}
function agentCtl() {
  if (REAL && RUNST) return runCtl();
  if (AG == 'acting') return `<div class="agctl"><button class="btn" data-ag="take">Take over</button><button class="btn" data-ag="stop">Stop</button></div>`;
  if (AG == 'paused') return `<div class="agctl"><button class="btn pri" data-ag="back">Hand back</button><button class="btn" data-ag="stop">Stop</button></div>`;
  return `<div class="agctl"><button class="btn" data-ag="resume">Resume</button></div>`;
}

// ---- chat answers from the canvas sample ----
const CHANGE = /\b(update|change|add|remove|fix|re-?run|rebuild|re-?price|insert|issue)\b/i;
function findNodes(q) {
  const a = A(), lc = q.toLowerCase();
  const ids = a.nodes.filter(n => lc.includes(n.id.toLowerCase()) || (n.l.length > 3 && lc.includes(n.l.toLowerCase()))).map(n => n.id);
  if (ids.length) return ids.slice(0, 5);
  const words = lc.split(/[^a-z0-9.\-]+/).filter(w => w.length > 3 && !['what', 'which', 'where', 'show', 'open', 'trace', 'line', 'does', 'from', 'this', 'that', 'with', 'about', 'still', 'need', 'needs'].includes(w));
  return a.nodes.filter(n => words.some(w => (n.l + ' ' + (n.s || '')).toLowerCase().includes(w))).map(n => n.id).slice(0, 5);
}
function say(role, html, ids) { if (REAL) { if (role == 'a' && host.note) host.note(html.replace(/<[^>]+>/g, '')); return; } APPS[APP].chat.push(ids ? [role, html, ids] : [role, html]); }
function ask(q) {
  q = String(q || '').trim();
  if (!q) return;
  CHATON = true; FOCUS = false;
  if (REAL) { if (host.ask) host.ask(q); return; }
  say('u', h(q));
  const a = A(), lc = q.toLowerCase(), ids = findNodes(q);
  const tr = lc.match(/^trace\s+(.+)/);
  if (tr) {
    const id = ids[0];
    if (id) { SEL[APP] = id; SIDEON = true; SIDE = 'trace'; say('a', `Here is where ${h(N(id).l)} comes from. The trace is open in the right pane.`, [id]); }
    else say('a', `No card on this pipeline matches “${h(tr[1])}”. Try a card name, such as “trace Gantt”.`);
    return;
  }
  if (CHANGE.test(lc)) {
    const target = ids[0] ? N(ids[0]).l : 'the pipeline';
    const steps = ['Read the cards it depends on', 'Make the change on ' + target, 'Re-run the steps after it', 'Show what changed'];
    if (ASKM == 'ask') { PENDING = { q, steps, ids, at: APPS[APP].chat.length }; say('a', `I would change ${h(target)} on the sample. Plan:<ol class="agplan">${steps.map(s => `<li>${h(s)}</li>`).join('')}</ol><div class="agok"><button class="btn pri" data-allow="1">Allow</button><button class="btn" data-deny="1">Deny</button></div>`, ids.length ? ids : null); }
    else { startAgent(q, steps); say('a', `Working on it: ${h(target)}. Progress is in the pinned summary.`, ids.length ? ids : null); }
    return;
  }
  if (/finish|20-nov|critical/.test(lc)) { say('a', h(a.crs), ['CPM', 'LOGIC', 'CAL', 'WX', 'GANTT'].filter(N)); return; }
  if (/check|dcma|attention/.test(lc)) {
    const l = attention();
    say('a', `${l.length} card${l.length == 1 ? '' : 's'} need attention on this pipeline: ${l.slice(0, 6).map(n => h(n.l)).join(', ')}${l.length > 6 ? '…' : ''}. The list is in the side panel under Needs attention.`, l.map(n => n.id).slice(0, 5));
    return;
  }
  if (ids.length) { say('a', `${ids.length == 1 ? 'This card matches' : 'These cards match'}: ${ids.map(id => h(N(id).l) + (N(id).why ? ' — ' + h(N(id).why) : '')).join('; ')}.`, ids); return; }
  say('a', 'In this sample I can answer about the cards on the Riverside Depot pipeline. Try “trace Gantt”, “why does the finish land on 20-Nov-24?” or “re-run the report”.');
}
// an answered plan keeps its text; its Allow / Deny buttons give way to the answer
function answered(p, word) { const m = APPS[APP].chat[p.at]; if (m) m[1] = String(m[1]).replace(/<div class="agok">[\s\S]*?<\/div>/, `<div class="agok"><small>${word}</small></div>`); }
function startAgent(q, steps) {
  const a = APPS[APP];
  if (a.agent) { a.agent = { ...a.agent, task: q.charAt(0).toUpperCase() + q.slice(1), steps: steps.map((s, i) => [i == 0 ? 'w' : 'n', s, (a.agent.steps[i] || a.agent.steps[0])[2]]) }; }
  EV[APP] = null; AG = 'acting'; PINON[APP] = true;
}
// ---- exports and links (real files from the sample) ----
function save(name, type, text) {
  try { const b = new Blob([text], { type }), u = URL.createObjectURL(b), l = RD.createElement('a'); l.href = u; l.download = name; RD.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); } catch (x) { /* no download in this viewer */ }
}
function cssText() { let s = ''; for (const sh of RD.styleSheets) { try { for (const r of sh.cssRules) if (/\.sme\b/.test(r.cssText)) s += r.cssText + '\n'; } catch (x) { /* cross-origin sheet */ } } return s; }
function download() {
  const fr = root.querySelector('.frame');
  const page = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' (' + (REAL ? 'snapshot' : 'sample snapshot') + ')</title><style>html,body{margin:0;height:100%}' + cssText() + '</style></head><body><div class="sme" style="height:100vh">' + (fr ? fr.outerHTML : '') + '</div></body></html>';
  save(A().tabs[0].replace(/[^\w.\- ·]+/g, '') + sfx() + '.html', 'text/html', page);
  TOAST = 'Download started';
}
function traceXlsx() {
  const a = A(), rows = [['Stage', 'Card', 'Kind', 'Status', 'Comes from', 'Feeds', 'Why']];
  for (const n of a.nodes) rows.push([a.stages[n.st] || '', n.l, KIND[n.k] || n.k, RS[badge(n)] || '', a.edges.filter(e => e[1] == n.id).map(e => N(e[0]) ? N(e[0]).l : e[0]).join('; '), a.edges.filter(e => e[0] == n.id).map(e => N(e[1]) ? N(e[1]).l : e[1]).join('; '), n.why || '']);
  host.xlsx(a.tabs[0].replace(/[^\w.\- ·]+/g, '') + ' trace' + sfx() + '.xlsx', 'Trace', rows);
}
function reportPdf() {
  const wdw = RW.open('', '_blank');
  if (!wdw) { TOAST = 'The browser blocked the print window'; return; }
  wdw.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' report' + sfx() + '</title><style>' + cssText() + 'body{margin:24px}</style></head><body class="sme"><div class="rep" style="position:static;max-width:none">' + report() + '</div></body></html>');
  wdw.document.close(); try { wdw.focus(); wdw.print(); } catch (x) { /* print not offered */ }
}
function copyText(t) {
  const fb = () => { const ta = RD.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; RD.body.appendChild(ta); ta.select(); try { RD.execCommand('copy'); } catch (x) { /* nothing */ } ta.remove(); };
  try { if (RW.navigator.clipboard && RW.isSecureContext) RW.navigator.clipboard.writeText(t).catch(fb); else fb(); } catch (x) { fb(); }
}
function link() { return REAL ? RW.location.href : RW.location.origin + RW.location.pathname + '?simple=sample'; }

// ---- events ----
root.addEventListener('click', (e) => {
  if (dead) return;
  const t = e.target.closest && e.target.closest('[data-mmgo],[data-host],[data-screen],[data-askm],[data-askset],[data-send],[data-allow],[data-deny],[data-ag],[data-rename],[data-ask],[data-share],[data-em],[data-dl],[data-sample],[data-sreset],[data-sleave],[data-cur],[data-run],[data-branch],[data-byp]');
  if (!t) { if (ASKPOP) { ASKPOP = false; queueMicrotask(draw); } return; }
  const d = t.dataset;
  if (d.em && d.em === EMODE) return; // the board's own handler (Show me #1 closes the list)
  if (d.host || d.screen || d.em) {
    e.stopPropagation(); e.preventDefault(); POP = '';
    if (d.screen) host.openScreen(d.screen);
    else if (d.host == 'full') host.openFull();
    else host.onMode(d.em);
    return;
  }
  if (d.mmgo && REAL) { e.stopPropagation(); e.preventDefault(); goCard(d.mmgo); draw(); return; } // the pinned minimap on a real project: a card goes to the card (the sample keeps the canvas: the whole minimap fits)
  if (REAL && (d.run || d.branch)) { e.stopPropagation(); e.preventDefault(); POP = ''; startRun(); draw(); return; }
  if (REAL && d.byp) { e.stopPropagation(); e.preventDefault(); TOAST = 'Bypass: not built yet on a real project'; draw(); return; }
  if (d.run || d.branch || d.byp) return; // the sample: the board's own run
  if (d.cur) { e.stopPropagation(); POP = ''; draw(); return; }
  if (d.dl) { e.stopPropagation(); POP = ''; download(); queueMicrotask(draw); return; }
  if (d.sample) { e.stopPropagation(); POP = ''; if (REAL) { host.openSample(); return; } TOAST = 'Riverside Depot (canvas sample) is open'; draw(); return; }
  if (d.sreset) { e.stopPropagation(); e.preventDefault(); POP = ''; host.reset(); return; }
  if (d.sleave) { e.stopPropagation(); e.preventDefault(); POP = ''; host.leave(); return; }
  if (d.share) {
    if (d.share == 'Link copied') copyText(link());
    else if (d.share == 'Report saved as PDF') reportPdf();
    else if (d.share == 'Trace saved to Excel') traceXlsx();
    else if (d.share == 'Snapshot added to chat') { const a = A(); CHATON = true; say(REAL ? 'a' : 'a', `Snapshot of ${h(a.tabs[0])}: ${a.nodes.length} cards, ${attention().length} need attention, ${rerunSet().length} to re-run.`); }
    return; // the board's own handler shows the toast and closes the menu
  }
  e.stopPropagation();
  if (d.askm) ASKPOP = !ASKPOP;
  else if (d.askset) { if (!REAL) ASKM = d.askset; ASKPOP = false; }
  else if (d.send) { const q = CHATQ; CHATQ = ''; ask(q); }
  else if (d.ask) ask(d.ask);
  else if (d.allow && PENDING) { const p = PENDING; PENDING = null; answered(p, 'Allowed'); startAgent(p.q, p.steps); say('a', 'Allowed. Claude is working on it; the pinned summary shows each step, with Take over and Stop.'); }
  else if (d.deny && PENDING) { answered(PENDING, 'Denied'); PENDING = null; say('a', 'OK, nothing was changed.'); }
  else if (REAL && d.ag) runAct(d.ag);
  else if (d.ag == 'take') AG = 'paused';
  else if (d.ag == 'back') AG = 'acting';
  else if (d.ag == 'stop') AG = 'stopped';
  else if (d.ag == 'resume') AG = 'acting';
  else if (d.rename) { POP = ''; RENAMING = true; RNQ = A().tabs[0]; }
  draw();
}, true);
root.addEventListener('input', (e) => {
  if (e.target.id == 'cq') CHATQ = e.target.value;
  else if (e.target.id == 'rnq') RNQ = e.target.value;
  else if (e.target.id == 'hq2') { HQV = e.target.value; if (HQ == 'search') draw(); }
});
root.addEventListener('keydown', (e) => {
  const id = e.target && e.target.id;
  if (id == 'cq' && e.key == 'Enter' && !e.shiftKey) { e.preventDefault(); const q = CHATQ; CHATQ = ''; ask(q); draw(); }
  else if (id == 'hq2' && e.key == 'Tab') { e.preventDefault(); HQ = HQ == 'ask' ? 'search' : 'ask'; draw(); }
  else if (id == 'hq2' && e.key == 'Enter') {
    e.preventDefault();
    if (HQ == 'ask') { const q = HQV; HQV = ''; ask(q); ETAB[APP] = 'pipe'; }
    else { const hit = homeHits()[0]; if (hit) { if (!OPEN[APP].includes(hit.id)) OPEN[APP].push(hit.id); ETAB[APP] = hit.id; SEL[APP] = hit.id; } }
    draw();
  } else if (id == 'rnq' && (e.key == 'Enter' || e.key == 'Escape')) {
    e.preventDefault();
    if (e.key == 'Enter' && RNQ.trim()) { APPS[APP].tabs[0] = RNQ.trim(); EV[APP] = null; TOAST = 'Renamed'; if (REAL && host.rename) host.rename(RNQ.trim()); }
    RENAMING = false; draw();
  } else if (e.key == 'Escape' && ASKPOP) { ASKPOP = false; draw(); }
});
// keep the caret in a text box across redraws (the board redraws the whole frame on every change)
const __draw = draw;
draw = function () {
  const ae = RD.activeElement, fid = ae && root.contains(ae) ? ae.id : '', pos = ae && typeof ae.selectionStart == 'number' ? ae.selectionStart : null;
  __draw();
  if (fid) { const el = RD.getElementById(fid); if (el && el.focus) { el.focus(); if (pos != null && el.setSelectionRange) { try { el.setSelectionRange(pos, pos); } catch (x) { /* not a text box */ } } } }
  if (RENAMING) { const el = RD.getElementById('rnq'); if (el && RD.activeElement !== el) { el.focus(); el.select(); } }
  if (REAL) skedy();
  if (host.onDraw) host.onDraw();
};
// the real project's assistant is Skedy; the canvas text (and the sample) says Claude (owner, Q2)
function skedy() {
  const w = RD.createTreeWalker(root, 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.indexOf('Claude') >= 0) n.nodeValue = n.nodeValue.replace(/Claude/g, 'Skedy');
  for (const el of root.querySelectorAll('[aria-label*="Claude"],[title*="Claude"],[placeholder*="Claude"]')) {
    for (const k of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(k); if (v && v.indexOf('Claude') >= 0) el.setAttribute(k, v.replace(/Claude/g, 'Skedy')); }
  }
}

// a C112 window in Full mode has no mock-up chrome around it: the app window is the chrome
const __geo = geo;
geo = function () { return host.window ? { top: 0, rail: 0, rr: 0 } : __geo(); };

// The board always opens at full width; its first fit runs before the canvas is drawn, from the full-width frame's
// size, and its 1024 button only narrows the frame afterwards (the zoom stays). The app's first fit at 1024 does the
// same (W=1600 for that one estimate), so 1024 opens at the board's zoom and offset. Later fits use the real width.
let FIRSTFIT = true;
const __fitView = fitView;
fitView = function () {
  const first = FIRSTFIT; FIRSTFIT = false;
  if (!first || W != 1024) return __fitView();
  W = 1600;
  try { return __fitView(); } finally { W = 1024; }
};

// ---- stage 2: the real project (host.data) and its Run (host.run*) ----
function runNow() {
  const R = RUNST, n = (R.steps || []).length, i = Math.min((R.i || 0) + 1, n), w = (R.steps || []).some(x => x.state == 'w');
  if (R.status == 'running') return `<span class="spin" aria-hidden="true"></span><span>Claude is working · step ${i} of ${n}</span>`;
  if (R.status == 'paused') return `<span class="agst">You have control · Claude ${w ? 'finishes step ' + i + ', then waits' : 'waits at step ' + i + ' of ' + n}</span>`;
  if (R.status == 'stopped') return `<span class="agst">Stopped at step ${i} of ${n} · nothing was changed</span>`;
  return `<span class="agst">${R.phase == 'applied' ? 'Applied' : R.phase == 'undone' ? 'Undone' : 'Finished'} · ${h(R.run || '')}</span>`;
}
function runCtl() {
  const R = RUNST, btn = (k, l, pri) => `<button class="btn${pri ? ' pri' : ''}" data-ag="${k}">${l}</button>`;
  if (R.status == 'running') return `<div class="agctl">${btn('take', 'Take over')}${btn('stop', 'Stop')}</div>`;
  if (R.status == 'paused') return `<div class="agctl">${btn('back', 'Hand back', 1)}${btn('stop', 'Stop')}</div>`;
  if (R.status == 'stopped') return `<div class="agctl">${btn('rerun', 'Run again')}${btn('close', 'Close')}</div>`;
  const rows = (R.changes || []).map(r => `<div><b>${h(r[0])}</b> ${h(r[1])}${r[2] != null ? ' → ' + h(r[2]) : ''}</div>`).join('');
  if (R.phase == 'applied') return `<div class="agres ok">${h(R.note || '')}</div><div class="agctl">${btn('undo', 'Undo')}${btn('close', 'Close')}</div>`;
  if (R.phase == 'proposed') return `<div class="agres">${rows}<div>${h(R.note || '')}</div></div><div class="agctl">${btn('apply', 'Apply', 1)}${btn('side', 'Side by side')}${btn('discard', 'Discard')}</div>`;
  return `<div class="agres">${rows}<div>${h(R.note || '')}</div></div><div class="agctl">${btn('rerun', 'Run again')}${btn('close', 'Close')}</div>`;
}
function runAct(k) {
  const m = { take: 'runPause', back: 'runResume', stop: 'runStop', rerun: 'run', resume: 'run', apply: 'apply', side: 'side', discard: 'discard', undo: 'undo', close: 'runClose' }[k];
  if (m && host[m]) host[m]();
}
function startRun() {
  if (RUNST && (RUNST.status == 'running' || RUNST.status == 'paused')) { TOAST = 'A run is already going: Take over or Stop it first'; return; }
  if (host.run) host.run();
}
function agentOfRun() {
  if (!RUNST || RUNST.phase == 'closed') return null;
  return { task: RUNST.task, steps: (RUNST.steps || []).map(x => [x.state, x.label + (x.sum ? ' · ' + x.sum : x.error ? ' · ' + x.error : ''), x.node]) };
}
function setRun(st) {
  const a = APPS.sv, prev = RUNST;
  RUNST = st && st.phase != 'closed' ? st : null;
  for (const x of (st && st.steps) || []) {
    if (!x.node || !N(x.node)) continue;
    if (x.state == 'd') { FAILED.sv.delete(x.node); REC.sv[x.node] = { ms: x.ms, cached: false, sum: x.sum || x.label }; const ti = a.todo.indexOf(x.node); if (ti >= 0) a.todo.splice(ti, 1); CHG.sv.delete(x.node); STALE.sv.delete(x.node); }
    else if (x.state == 'x') { FAILED.sv.add(x.node); REC.sv[x.node] = { ms: x.ms, cached: false, sum: 'Failed: ' + x.error }; a.fail[x.node] = x.error; }
  }
  if (st && st.status == 'done' && (!prev || prev.status != 'done' || prev.run != st.run)) {
    const ran = st.steps.filter(x => x.state == 'd' || x.state == 'x').length, f = st.steps.filter(x => x.state == 'x').length;
    a.run.id = st.no || a.run.id; RAN.sv = ran; LAST.sv = '';
    RUNBAR.sv = `Ran ${ran} step${ran == 1 ? '' : 's'} · run ${st.run}${f ? ` · ${f} failed` : ''}`; RUNS.sv.unshift({ id: st.run, n: ran, f, t: hhmm() }); REPORT = false; // the changes wait in the pinned summary; the report opens from the run strip
  }
  a.agent = agentOfRun(); EV.sv = null; PINON.sv = PINON.sv || !!RUNST;
  draw();
}
function applyData(ds) {
  const a = APPS.sv, keep = { W: a.W, H: a.H, top: a.top, rail: a.rail, rr: a.rr, st: a.st }, chat = REAL ? a.chat : [], first = !REAL;
  for (const k of Object.keys(a)) delete a[k];
  Object.assign(a, ds, keep, { chat: chat || [] });
  REAL = true;
  CHX.sv = {}; CHSUG.sv = ['hist', 'line', 'radar', 'donut'];
  if (first) { CHG.sv = new Set(); FAILED.sv = new Set(); STALE.sv = new Set(); BYP.sv = new Set(); REC.sv = {}; RUNS.sv = []; RUNBAR.sv = ''; }
  a.agent = agentOfRun(); EV.sv = null;
  if (!N(SEL.sv)) SEL.sv = (a.nodes.find(n => n.id == 'CPM') || a.nodes[0] || {}).id;
  OPEN.sv = OPEN.sv.filter(id => XT.includes(id) ? !!a.tabs[XT.indexOf(id) + 1] : !!N(id));
  if (!validTab(ETAB.sv)) ETAB.sv = 'pipe';
  if (POS.sv && A().nodes.some(n => !POS.sv[n.id])) tidy();
}
// on a real project the charts come from the schedule: the + Chart menu offers what it holds (no sample figures)
const __sampleCh = sampleCh;
sampleCh = function (t) {
  if (!REAL) return __sampleCh(t);
  const nd = (id) => { const n = N(id); return n && n.ch ? JSON.parse(JSON.stringify(n.ch)) : null; };
  if (t == 'hist') return nd('RH') || nd('FD');
  if (t == 'radar') return nd('DR');
  if (t == 'line') return nd('SC');
  if (t == 'donut') { const f = (nd('FD') || {}).vals; return f ? { t: 'donut', unit: '', cats: ['Critical', 'Near-critical', 'More float'], vals: [f[0] || 0, f[1] || 0, f.slice(2).reduce((x, y) => x + y, 0)] } : null; }
  return null;
};
const __useTpl = useTpl;
useTpl = function (tid) { if (REAL) { TOAST = 'Templates: not built yet on a real project'; POP = ''; return; } return __useTpl(tid); };
const __appPop = appPop;
appPop = function () {
  if (!REAL) return __appPop();
  return `<div class="cpop" style="right:10px" role="dialog" aria-label="Schedule risk"><h4><b>Schedule risk</b><button class="ib" data-tog="sim" aria-label="Close">${IC.x}</button></h4><div style="color:var(--ink2)">Monte Carlo is not run from this board yet. The Risk screen in Full mode runs it on this project.</div><div style="display:flex;gap:6px"><button class="btn" data-screen="F66">Open Risk in Full mode</button></div></div>`;
};
const __doRun = doRun;
doRun = function () { if (REAL) { startRun(); return; } return __doRun(); };

const EXT_API = {
  redraw() { const nw = host.width() <= 1100 ? 1024 : 1600; if (nw != W) { W = nw; } draw(); },
  state() { return { APP, V, W, EMODE, ETAB: ETAB[APP], SEL: SEL[APP], CHATON, PINON: PINON[APP], SIDEON, SIDE, POP, AG, ASKM, MODE: MODE[APP], FOCUS, chat: APPS[APP].chat.length, title: APPS[APP].tabs[0], REAL, run: RUNST ? { status: RUNST.status, phase: RUNST.phase, i: RUNST.i } : null, cards: REAL ? A().nodes.map(n => n.id) : null }; },
  setData(ds) { applyData(ds); draw(); },
  setChat(list) { APPS.sv.chat = list; EV.sv = null; draw(); },
  setRun,
  select(id) { if (N(id)) { SEL[APP] = id; draw(); } },
};
function __start() {
  APP = 'sv'; V = 'E'; EMODE = host.window ? 'full' : 'simple'; W = host.width() <= 1100 ? 1024 : 1600;
  if (host.data) applyData(host.data());
  if (host.startToast) TOAST = host.startToast;
  draw();
  if (EMODE != (host.window ? 'full' : 'simple')) { EMODE = host.window ? 'full' : 'simple'; draw(); }
  addEventListener('resize', () => EXT_API.redraw());
}
