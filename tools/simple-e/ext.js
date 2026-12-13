// tools/simple-e/ext.js: app behaviour for the ported board, appended inside createEngine(root, host) by port.mjs.
// Adapted from the Clausarium sibling (same canvas). Everything the board draws as a static mock-up control is made to
// work here on the read-only sample "Riverside Depot (canvas sample)": the chat box, Ask before changes, the agent's
// Allow / Take over / Hand back / Stop, exports (PDF, .xlsx, one-file page), Copy link, Rename, the New tab page
// search / ask box with starters and the app views, the Gantt / S-curve tabs (real app views, drawn by the host over
// the .sme-xt slot), the report tab, and the host actions (Full mode, Reset, leave the sample).
// Never reads or writes the server or the user's projects: stage 1 is the sample only (owner 13-Dec-2026).

const REALSHARE = new Set(['Link copied', 'Report saved as PDF', 'Trace saved to Excel', 'Snapshot added to chat', 'Renamed']);
let CHATQ = '', HQV = '', ASKM = 'ask', ASKPOP = false, RENAMING = false, RNQ = '';
let AG = 'acting';        // acting | paused (you took over) | stopped
let PENDING = null;       // a change waiting for Allow / Deny: { q, steps }
const STARTERS = ['Why does the finish land on 20-Nov-24?', 'Which checks need attention?', 'What is critical?', 'trace Gantt'];
const SCREENS = [['res', 'Resources', 'Resource Gantt, crews and limits'], ['timeline', 'Timeline', 'Time-scaled logic'], ['dash', 'Dashboard', 'KPIs and charts'], ['data', 'Data', 'Activities, links, calendars'], ['checks', 'Checks', 'DCMA 14-point and Solvarium checks'], ['pipeline', 'Pipeline (F207)', 'The pipeline as a Full mode window']];
const XT = ['x1', 'x2', 'x3'];
const h = escH;

// ---- markup helpers used by the patched board templates ----
function composerIn() {
  return `<textarea id="cq" class="ph3 cq" rows="1" aria-label="Message" placeholder="Reply, @ for an item, or &quot;trace line 3.1&quot;…">${h(CHATQ)}</textarea>`;
}
function projPick() {
  return `<div class="smx projpick" role="group" aria-label="Project"><button data-sample="1" aria-pressed="true">Riverside Depot (canvas sample)<span>open · read-only</span></button><button data-sreset="1" title="Puts the sample back as the canvas shows it: cards, chat, tabs, layout">Reset the sample<span>as on the canvas</span></button><button data-sleave="1" title="Leave the sample and open your own projects">Your projects<span>leave the sample</span></button></div>`;
}
// Gantt, S-curve and Progress report.docx: static on the canvas, real here (owner 13-Dec-2026)
function xTab(t, i, et) { const id = XT[i]; return `<button class="tab hide${et == id ? ' on' : ''}" role="tab" aria-selected="${et == id}" data-etab="${id}">${t}</button>`; }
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
  return `<div class="cards smx"><div class="ch"><b>Ask or open</b><span class="sp"></span></div><div class="grid3">${STARTERS.map(s => `<button class="card" data-ask="${h(s)}"><small>Ask</small><b>${h(s)}</b><span>Answered from the canvas sample</span></button>`).join('')}${SCREENS.map(([k, l, d]) => `<button class="card" data-screen="${k}"><small>Full mode</small><b>${l}</b><span>${d}</span></button>`).join('')}</div></div>`;
}
function ttlH(t) {
  if (!RENAMING) return `<span class="ttl">${t}</span>`;
  return `<input id="rnq" class="ttl rnq" value="${h(RNQ)}" aria-label="New name" autocomplete="off">`;
}
function agentNow(done, g) {
  if (AG == 'acting') return `<span class="spin" aria-hidden="true"></span><span>Claude is working · step ${done + 1} of ${g.steps.length}</span>`;
  if (AG == 'paused') return `<span class="agst">You have control · Claude waits at step ${done + 1} of ${g.steps.length}</span>`;
  return `<span class="agst">Stopped at step ${done + 1} of ${g.steps.length} · nothing more will change</span>`;
}
function agentCtl() {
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
function say(role, html, ids) { APPS[APP].chat.push(ids ? [role, html, ids] : [role, html]); }
function ask(q) {
  q = String(q || '').trim();
  if (!q) return;
  CHATON = true; FOCUS = false;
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
  const page = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' (sample snapshot)</title><style>html,body{margin:0;height:100%}' + cssText() + '</style></head><body><div class="sme" style="height:100vh">' + (fr ? fr.outerHTML : '') + '</div></body></html>';
  save(A().tabs[0].replace(/[^\w.\- ·]+/g, '') + ' (sample).html', 'text/html', page);
  TOAST = 'Download started';
}
function traceXlsx() {
  const a = A(), rows = [['Stage', 'Card', 'Kind', 'Status', 'Comes from', 'Feeds', 'Why']];
  for (const n of a.nodes) rows.push([a.stages[n.st] || '', n.l, KIND[n.k] || n.k, RS[badge(n)] || '', a.edges.filter(e => e[1] == n.id).map(e => N(e[0]) ? N(e[0]).l : e[0]).join('; '), a.edges.filter(e => e[0] == n.id).map(e => N(e[1]) ? N(e[1]).l : e[1]).join('; '), n.why || '']);
  host.xlsx(a.tabs[0].replace(/[^\w.\- ·]+/g, '') + ' trace (sample).xlsx', 'Trace', rows);
}
function reportPdf() {
  const wdw = RW.open('', '_blank');
  if (!wdw) { TOAST = 'The browser blocked the print window'; return; }
  wdw.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' report (sample)</title><style>' + cssText() + 'body{margin:24px}</style></head><body class="sme"><div class="rep" style="position:static;max-width:none">' + report() + '</div></body></html>');
  wdw.document.close(); try { wdw.focus(); wdw.print(); } catch (x) { /* print not offered */ }
}
function copyText(t) {
  const fb = () => { const ta = RD.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; RD.body.appendChild(ta); ta.select(); try { RD.execCommand('copy'); } catch (x) { /* nothing */ } ta.remove(); };
  try { if (RW.navigator.clipboard && RW.isSecureContext) RW.navigator.clipboard.writeText(t).catch(fb); else fb(); } catch (x) { fb(); }
}
function link() { return RW.location.origin + RW.location.pathname + '?simple=sample'; }

// ---- events ----
root.addEventListener('click', (e) => {
  if (dead) return;
  const t = e.target.closest && e.target.closest('[data-host],[data-screen],[data-askm],[data-askset],[data-send],[data-allow],[data-deny],[data-ag],[data-rename],[data-ask],[data-share],[data-em],[data-dl],[data-sample],[data-sreset],[data-sleave]');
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
  if (d.dl) { e.stopPropagation(); POP = ''; download(); queueMicrotask(draw); return; }
  if (d.sample) { e.stopPropagation(); POP = ''; TOAST = 'Riverside Depot (canvas sample) is open'; draw(); return; }
  if (d.sreset) { e.stopPropagation(); e.preventDefault(); POP = ''; host.reset(); return; }
  if (d.sleave) { e.stopPropagation(); e.preventDefault(); POP = ''; host.leave(); return; }
  if (d.share) {
    if (d.share == 'Link copied') copyText(link());
    else if (d.share == 'Report saved as PDF') reportPdf();
    else if (d.share == 'Trace saved to Excel') traceXlsx();
    else if (d.share == 'Snapshot added to chat') { const a = A(); CHATON = true; say('a', `Snapshot of ${h(a.tabs[0])}: ${a.nodes.length} cards, ${attention().length} need attention, ${rerunSet().length} to re-run.`); }
    return; // the board's own handler shows the toast and closes the menu
  }
  e.stopPropagation();
  if (d.askm) ASKPOP = !ASKPOP;
  else if (d.askset) { ASKM = d.askset; ASKPOP = false; }
  else if (d.send) { const q = CHATQ; CHATQ = ''; ask(q); }
  else if (d.ask) ask(d.ask);
  else if (d.allow && PENDING) { const p = PENDING; PENDING = null; answered(p, 'Allowed'); startAgent(p.q, p.steps); say('a', 'Allowed. Claude is working on it; the pinned summary shows each step, with Take over and Stop.'); }
  else if (d.deny && PENDING) { answered(PENDING, 'Denied'); PENDING = null; say('a', 'OK, nothing was changed.'); }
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
    if (e.key == 'Enter' && RNQ.trim()) { APPS[APP].tabs[0] = RNQ.trim(); EV[APP] = null; TOAST = 'Renamed'; }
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
  if (host.onDraw) host.onDraw();
};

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

const EXT_API = {
  redraw() { const nw = host.width() <= 1100 ? 1024 : 1600; if (nw != W) { W = nw; } draw(); },
  state() { return { APP, V, W, EMODE, ETAB: ETAB[APP], SEL: SEL[APP], CHATON, PINON: PINON[APP], SIDEON, SIDE, POP, AG, ASKM, MODE: MODE[APP], FOCUS, chat: APPS[APP].chat.length, title: APPS[APP].tabs[0] }; },
};
function __start() {
  APP = 'sv'; V = 'E'; EMODE = host.window ? 'full' : 'simple'; W = host.width() <= 1100 ? 1024 : 1600;
  if (host.startToast) TOAST = host.startToast;
  draw();
  if (EMODE != (host.window ? 'full' : 'simple')) { EMODE = host.window ? 'full' : 'simple'; draw(); }
  addEventListener('resize', () => EXT_API.redraw());
}
