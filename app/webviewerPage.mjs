// I-06 the pages of the hosted web viewer (served by webviewer.mjs): sign in, my activities with the entry form, Gantt and dashboard (read-only), phone layout.
// Script and style are separate files (CSP: script-src 'self', no inline code). Text of every user comes in through textContent, never innerHTML.
// ASSUMED: Spider documents no layout for its web access; this is the proposal of the mock (I-06). The page text is English only.
export const PAGE_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>{{TITLE}}</title><link rel="stylesheet" href="{{BASE}}/page.css"></head>
<body>
<a class="skip" href="#main">Skip to content</a>
<main id="main">
  <section id="v-login" class="center" aria-labelledby="h-login">
    <form id="f-login" class="card" autocomplete="on">
      <h1 id="h-login">Sign in to {{TITLE}}</h1><p id="login-sub" class="note">{{SUB}}</p>
      <p id="session-msg" class="msg warn" role="status" hidden><b class="tag">! session</b> Your session ended. Sign in again; unsent changes are kept in this browser.</p>
      <label for="u">{{ULABEL}}</label><input id="u" name="username" type="text" autocomplete="username" required>
      <label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required>
      <label class="check"><input id="show" type="checkbox"> Show password</label>
      <button id="go" type="submit" class="btn primary">Sign in</button>
      <p id="login-err" class="msg bad" role="alert" hidden></p>
      <p class="note">{{FORGOT}}</p>
    </form>
    <div id="loading" class="note" role="status" hidden>Loading your activities...<div class="skel"></div><div class="skel s2"></div><div class="skel s3"></div></div>
  </section>
  <section id="v-main" hidden>
    <header class="bar"><h1 id="title"></h1><span id="who" class="chip"></span><span class="grow"></span><button id="out" type="button" class="btn">Sign out</button></header>
    <div role="tablist" class="tabs" aria-label="Pages"><button id="t-act" role="tab" aria-selected="true" aria-controls="p-act" type="button">My activities</button><button id="t-gantt" role="tab" aria-selected="false" aria-controls="p-gantt" type="button" tabindex="-1">Gantt and dashboard</button></div>
    <div id="p-act" role="tabpanel" aria-labelledby="t-act">
      <p id="banner" class="msg good" role="status" hidden></p>
      <div class="split">
        <p id="empty" class="msg info" hidden><b class="tag">&ndash; empty</b> <span id="empty-t"></span></p>
        <div id="tblwrap" class="scroll"><table id="tbl"><caption id="cap"></caption><thead><tr><th scope="col">ID</th><th scope="col">Activity</th><th scope="col">Plan finish</th><th scope="col" class="n">% done</th><th scope="col">Status</th></tr></thead><tbody id="rows"></tbody></table></div>
        <form id="f-entry" class="card" hidden>
          <h2 id="e-title"></h2>
          <label for="e-pct">Percent complete</label><input id="e-pct" type="number" min="0" max="100" step="1" inputmode="numeric" aria-describedby="e-pct-err"><p id="e-pct-err" class="msg bad" hidden>Enter 0 to 100.</p>
          <div class="two"><div><label for="e-start">Actual start</label><input id="e-start" type="date"></div><div><label for="e-fin">Actual finish</label><input id="e-fin" type="date"></div></div>
          <label for="e-rem">Remaining duration (days) <span class="tag assumed">ASSUMED</span></label><input id="e-rem" type="number" min="0" max="9999" step="1" inputmode="numeric">
          <label for="e-note">Note to the planner</label><textarea id="e-note" rows="2" maxlength="500"></textarea>
          <p id="e-err" class="msg bad" role="alert" hidden></p>
          <div class="row"><button id="draft" type="button" class="btn">Save draft</button><button id="submit" type="button" class="btn primary">Submit</button></div>
          <p id="view-only" class="note" hidden>Your access is "view" (as Round managers with access view in F67). You can read the plan, not enter progress.</p>
        </form>
      </div>
    </div>
    <div id="p-gantt" role="tabpanel" aria-labelledby="t-gantt" hidden>
      <div id="kpis" class="kpis"></div>
      <div class="scroll"><svg id="gantt" role="img" aria-label="Read-only Gantt chart"></svg></div>
      <table id="gtable" class="sr"><caption>Gantt as a table</caption><thead><tr><th scope="col">ID</th><th scope="col">Activity</th><th scope="col">Start</th><th scope="col">Finish</th><th scope="col">% done</th></tr></thead><tbody id="grows"></tbody></table>
    </div>
  </section>
</main>
<script src="{{BASE}}/page.js" defer></script>
</body></html>`;

export const PAGE_CSS = String.raw`
:root { --bg:#faf7f0; --card:#fff; --text:#1d2b27; --muted:#6b6650; --line:#d8cdb8; --accent:#1f3d36; --bar:#2f7a64; --bar2:#bcd9cf; --crit:#c8452b; --good:#2f6b3f; --bad:#a63a22; --warnbg:#fcf7ea; --warnline:#e6cf9f; --tagbg:#f3e3b8; --tagtx:#5a4a1a; --infobg:#e4edf6; --infoline:#8fb0d2; }
@media (prefers-color-scheme: dark) { :root { --bg:#14201d; --card:#1c2b27; --text:#e8efe9; --muted:#9db3aa; --line:#33463f; --accent:#7fd0b4; --bar:#5fb899; --bar2:#2d4a41; --crit:#ef7a60; --good:#7fd09a; --bad:#f19a85; --warnbg:#3a3320; --warnline:#6b5a2a; --tagbg:#5a4a1a; --tagtx:#f3e3b8; --infobg:#1f3140; --infoline:#46688a; } }
* { box-sizing: border-box; }
[hidden] { display:none !important; }
body { margin:0; background:var(--bg); color:var(--text); font:14px/1.45 system-ui, "Segoe UI", sans-serif; }
.skip { position:absolute; left:-999px; } .skip:focus { left:8px; top:8px; background:var(--card); padding:6px 10px; z-index:9; }
main { max-width:1100px; margin:0 auto; padding:12px 16px 32px; }
h1 { font-size:18px; margin:0; } h2 { font-size:15px; margin:0 0 6px; }
.center { display:grid; place-items:center; min-height:70vh; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:8px; width:100%; max-width:360px; }
.split .card { max-width:none; }
.note { color:var(--muted); font-size:12px; margin:0; }
label { font-size:12px; color:var(--muted); font-weight:600; }
input, textarea, button { font:inherit; color:inherit; }
input[type=text], input[type=password], input[type=number], input[type=date], textarea { min-height:44px; padding:8px 10px; border:1px solid var(--line); border-radius:6px; background:var(--bg); width:100%; }
input[type=number] { max-width:120px; } textarea { min-height:70px; resize:vertical; }
.check { display:flex; align-items:center; gap:8px; font-weight:400; } .check input { width:20px; height:20px; }
.btn { min-height:44px; padding:8px 16px; border:1px solid var(--line); border-radius:6px; background:var(--card); cursor:pointer; font-weight:600; }
.btn.primary { background:var(--accent); color:var(--bg); border-color:var(--accent); } .btn:disabled { opacity:.5; cursor:not-allowed; } .btn.ro:disabled { opacity:1; background:transparent; border-style:dashed; color:var(--muted); }
:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.bar { display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:6px 0 10px; } .grow { flex:1; }
.chip { font-size:12px; padding:2px 8px; border:1px solid var(--line); border-radius:99px; background:var(--card); }
.tabs { display:flex; gap:4px; border-bottom:1px solid var(--line); margin-bottom:10px; flex-wrap:wrap; }
.tabs [role=tab] { min-height:44px; padding:8px 14px; border:none; background:none; cursor:pointer; border-bottom:3px solid transparent; font-weight:600; color:var(--muted); }
.tabs [aria-selected=true] { color:var(--text); border-bottom-color:var(--accent); }
.split { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:12px; align-items:start; }
.scroll { overflow:auto; border:1px solid var(--line); border-radius:8px; background:var(--card); }
table { width:100%; border-collapse:collapse; font-size:13px; } caption { text-align:left; padding:6px 10px; color:var(--muted); font-size:12px; }
th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); padding:6px 10px; border-bottom:1px solid var(--line); } td { padding:4px 10px; border-bottom:1px solid var(--line); }
.n { text-align:right; font-variant-numeric:tabular-nums; } tr.sel td { background:var(--bar2); }
td .pick { background:none; border:none; padding:10px 0; min-height:44px; cursor:pointer; text-decoration:underline; font-family:ui-monospace, monospace; }
.row, .two { display:flex; gap:8px; flex-wrap:wrap; } .two > div { flex:1; min-width:130px; display:flex; flex-direction:column; gap:4px; }
.msg { margin:0; padding:8px 12px; border-radius:6px; border:1px solid var(--line); } .msg.bad { color:var(--bad); border-color:var(--bad); } .msg.good { color:var(--good); border-color:var(--good); }
.msg.bad::before { content:"\2715  "; } .msg.good::before { content:"\2713  "; }
input[aria-invalid=true] { border-color:var(--bad); }
.msg.info { color:var(--text); border-color:var(--infoline); background:var(--infobg); } .tag.assumed { background:none; border:1px dashed var(--warnline); font-family:ui-monospace, monospace; font-size:10px; }
.msg.warn { color:var(--text); border-color:var(--warnline); background:var(--warnbg); } .msg.warn::before { content:""; } .tag { font-size:11px; padding:1px 6px; border-radius:99px; background:var(--tagbg); color:var(--tagtx); }
#e-pct-err { border:none; padding:0; background:none; font-size:12px; }
.skel { height:10px; border-radius:5px; background:var(--bar2); margin-top:8px; width:100%; } .skel.s2 { width:60%; } .skel.s3 { width:80%; }
.kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:8px; margin-bottom:10px; }
.kpi { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:8px 12px; } .kpi span { display:block; font-size:11px; color:var(--muted); text-transform:uppercase; } .kpi b { font-size:20px; }
#gantt { min-width:760px; }
#gantt text { fill:var(--text); font-size:11px; } #gantt .m { fill:var(--muted); } #gantt .bg { fill:var(--bar2); } #gantt .fg { fill:var(--bar); } #gantt .crit .fg { fill:var(--crit); } #gantt .today { stroke:var(--accent); stroke-dasharray:3 3; }
.sr { position:absolute; left:-9999px; width:1px; height:1px; overflow:hidden; }
@media (max-width: 720px) { .split { grid-template-columns:1fr; } main { padding:8px 10px 24px; } .card { max-width:none; } }
`;

export const PAGE_JS = String.raw`(function () {
  'use strict';
  var base = location.pathname.replace(/\/+$/, ''), $ = function (id) { return document.getElementById(id); };
  var data = null, sel = '', edits = {}, tab = 'act', KEEP = 'sm_unsent:' + base;
  function stash(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEEP) || 'null'); if (v) localStorage.setItem(KEEP, JSON.stringify(v)); else localStorage.removeItem(KEEP); } catch (e) { return null; } }
  function remBad(v) { return v !== '' && v != null && !(/^\d{1,4}$/.test(String(v))); }
  function pctBad(v) { return v !== '' && v != null && !(/^\d{1,3}$/.test(String(v)) && +v <= 100); }
  function pctErr(on) { show('e-pct-err', on); $('e-pct').setAttribute('aria-invalid', String(on)); }
  function api(call, body) {
    var o = { credentials: 'same-origin', method: body === undefined ? 'GET' : 'POST' };
    if (body !== undefined) { o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(body); }
    return fetch(base + '/api/' + call, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'HTTP ' + r.status); e.status = r.status; if (r.status === 401 && data && call !== 'login') ended(); throw e; } return j; }); });
  }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function show(id, on) { $(id).hidden = !on; }
  function say(id, text) { var e = $(id); e.textContent = text || ''; e.hidden = !text; if (id === 'e-err') $('e-pct').setAttribute('aria-invalid', String(/percent/i.test(text || ''))); }
  function roundName() { var d = data && data.round.dataDate; return d ? 'round ' + new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'this round'; }
  function dm(iso) { return iso && iso.length === 10 ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : ''; }
  function pctOf(r) { var e = edits[r.id]; return e && e.pct !== '' && e.pct != null ? +e.pct : r.now; }
  function changed() { return Object.keys(edits).filter(function (k) { var e = edits[k]; return (e.pct !== '' && e.pct != null) || (e.rem !== '' && e.rem != null) || e.actStart || e.actFinish || e.note; }); }

  function ended() {   // the cookie is gone (8 h, planner republish, restart): keep the unsent entries here and go back to the sign-in form
    keep(); var list = payload(); if (list.length) stash({ round: data.round.id, managerId: data.user.managerId, entries: list });
    data = null; edits = {}; sel = ''; show('v-main', false); show('v-login', true); show('session-msg', true); $('u').focus();
  }
  function load() {
    return api('data').then(function (d) {
      data = d; show('v-login', false); show('v-main', true);
      document.title = d.title; $('title').textContent = d.title;
      $('who').textContent = d.user.name + ' · ' + (d.user.access === 'enter' ? 'can enter progress' : 'view only');
      var from = d.draft ? d.draft.entries : []; edits = {};
      from.forEach(function (e) { edits[e.id] = { pct: e.pct == null ? '' : e.pct, actStart: e.actStart || '', actFinish: e.actFinish || '', rem: e.remDays == null ? '' : e.remDays, note: e.note || '' }; });
      var st = stash(), n = 0;
      if (st && st.round === d.round.id && st.managerId === d.user.managerId && d.user.access === 'enter') st.entries.forEach(function (e) { if (d.rows.some(function (r) { return r.id === e.id; })) { edits[e.id] = { pct: e.pct == null ? '' : e.pct, actStart: e.actStart || '', actFinish: e.actFinish || '', rem: e.remDays == null ? '' : e.remDays, note: e.note || '' }; n++; } });
      if (d.submitted) say('banner', 'Submitted ' + d.submitted.entries.length + ' changes at ' + new Date(d.submitted.at).toLocaleString() + '. The planner reviews every line before the schedule changes.'); else say('banner', '');
      draw(); drawGantt(); if (location.hash === '#gantt') setTab('gantt');
      if (n) say('banner', n + ' unsent change' + (n === 1 ? '' : 's') + ' from your last session restored. Save a draft or submit to keep them on the server.');
    });
  }
  function draw() {
    var rows = $('rows'); rows.textContent = '';
    $('cap').textContent = 'My activities this round (' + data.rows.length + ')'; show('empty', !data.rows.length); show('tblwrap', !!data.rows.length); $('empty-t').textContent = 'Nothing is assigned to you in ' + roundName() + '. Ask the planner to include you.';
    if (!sel && data.user.access !== 'enter' && data.rows.length) sel = data.rows[0].id;   // view only: show the entry form disabled, with the reason under it
    data.rows.forEach(function (r) {
      var tr = el('tr'); if (r.id === sel) tr.className = 'sel';
      var b = el('button', r.id, 'pick'); b.type = 'button'; b.setAttribute('aria-pressed', r.id === sel ? 'true' : 'false'); b.addEventListener('click', function () { sel = r.id; draw(); });
      var td = el('td'); td.appendChild(b); tr.appendChild(td); tr.appendChild(el('td', r.name)); tr.appendChild(el('td', dm(r.planFinish)));
      tr.appendChild(el('td', pctOf(r) + '%', 'n')); tr.appendChild(el('td', edits[r.id] ? 'edited' : r.status || ''));
      rows.appendChild(tr);
    });
    var r = data.rows.filter(function (x) { return x.id === sel; })[0], form = $('f-entry');
    form.hidden = !r; if (!r) { counts(); return; }
    var e = edits[r.id] || { pct: '', actStart: '', actFinish: '', rem: '', note: '' }, ro = data.user.access !== 'enter';
    $('e-title').textContent = r.id + ' ' + r.name; $('e-pct').value = e.pct === '' ? '' : e.pct; $('e-start').value = e.actStart; $('e-fin').value = e.actFinish; $('e-rem').value = e.rem === '' || e.rem == null ? '' : e.rem; $('e-note').value = e.note;
    ['e-pct', 'e-start', 'e-fin', 'e-rem', 'e-note', 'draft'].forEach(function (id) { $(id).disabled = ro; }); $('submit').classList.toggle('ro', ro); show('view-only', ro);
    say('e-err', ''); pctErr(pctBad(e.pct)); counts();
  }
  function counts() { var n = changed().length; $('submit').textContent = 'Submit ' + n + ' change' + (n === 1 ? '' : 's'); $('submit').disabled = data.user.access !== 'enter' || !n; }
  function keep() {
    if (!sel) return;
    var e = { pct: $('e-pct').value, actStart: $('e-start').value, actFinish: $('e-fin').value, rem: $('e-rem').value, note: $('e-note').value };
    if (e.pct !== '' || e.rem !== '' || e.actStart || e.actFinish || e.note) edits[sel] = e; else delete edits[sel];
  }
  function payload() { return changed().map(function (k) { var e = edits[k], o = { id: k }; if (e.pct !== '') o.pct = +e.pct; if (e.actStart) o.actStart = e.actStart; if (e.actFinish) o.actFinish = e.actFinish; if (e.rem !== '' && e.rem != null) o.remDays = +e.rem; if (e.note) o.note = e.note; return o; }); }
  function send(final) {
    keep(); say('e-err', '');
    var bad = Object.keys(edits).filter(function (k) { return pctBad(edits[k].pct); });
    if (bad.length) { sel = bad[0]; draw(); pctErr(true); $('e-pct').focus(); return Promise.resolve(); }
    var badRem = Object.keys(edits).filter(function (k) { return remBad(edits[k].rem); });
    if (badRem.length) { sel = badRem[0]; draw(); say('e-err', 'Remaining duration must be a whole number of days from 0 to 9999.'); $('e-rem').focus(); return Promise.resolve(); }
    return api('entries', { round: data.round.id, entries: payload(), submit: final }).then(function (j) {
      stash(null); if (final) { edits = {}; sel = ''; }
      return load().then(function () { say('banner', final ? 'Submitted ' + j.count + ' changes. The planner reviews every line before the schedule changes.' : 'Draft saved (' + j.count + ' changes).'); });
    }).catch(function (e) { say('e-err', e.message); });
  }

  function drawGantt() {
    var k = data.kpi, kp = $('kpis'); kp.textContent = '';
    [['Finish', dm(k.finish) || 'not scheduled'], ['Complete', k.pct + '%'], ['Critical left', String(k.criticalLeft)], ['Data date', dm(k.dataDate) || '-']].forEach(function (x) { var d = el('div', null, 'kpi'); d.appendChild(el('span', x[0])); d.appendChild(el('b', x[1])); kp.appendChild(d); });
    var g = data.gantt.filter(function (r) { return r.start && r.finish; }), svg = $('gantt'), NS = 'http://www.w3.org/2000/svg';
    svg.textContent = ''; $('grows').textContent = '';
    data.gantt.forEach(function (r) { var tr = el('tr'); [r.id, r.name, dm(r.start), dm(r.finish), r.pct + '%'].forEach(function (v) { tr.appendChild(el('td', v)); }); $('grows').appendChild(tr); });
    if (!g.length) return;
    var t0 = Math.min.apply(null, g.map(function (r) { return Date.parse(r.start); })), t1 = Math.max.apply(null, g.map(function (r) { return Date.parse(r.finish); })), span = Math.max(t1 - t0, 86400000), L = 190, W = 640, H = 24 + g.length * 22;
    svg.setAttribute('viewBox', '0 0 ' + (L + W) + ' ' + H); svg.setAttribute('width', '100%'); svg.setAttribute('height', String(H)); svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    function mk(tag, attrs, text) { var e = document.createElementNS(NS, tag); for (var a in attrs) e.setAttribute(a, attrs[a]); if (text != null) e.textContent = text; return e; }
    svg.appendChild(mk('text', { x: L, y: 12, class: 'm' }, dm(g.reduce(function (m, r) { return r.start < m ? r.start : m; }, g[0].start))));
    var dd = data.kpi.dataDate ? Date.parse(data.kpi.dataDate) : NaN;
    g.forEach(function (r, i) {
      var y = 22 + i * 22, x0 = L + (Date.parse(r.start) - t0) / span * W, w = Math.max((Date.parse(r.finish) - Date.parse(r.start)) / span * W, 3), grp = mk('g', { class: r.critical ? 'crit' : '' });
      grp.appendChild(mk('text', { x: 2, y: y + 12 }, (r.id + ' ' + r.name).slice(0, 30)));
      grp.appendChild(mk('rect', { x: x0, y: y, width: w, height: 14, rx: 3, class: 'bg' })); grp.appendChild(mk('rect', { x: x0, y: y, width: w * r.pct / 100, height: 14, rx: 3, class: 'fg' }));
      svg.appendChild(grp);
    });
    if (!isNaN(dd) && dd >= t0 && dd <= t1) { var xd = L + (dd - t0) / span * W; svg.appendChild(mk('line', { x1: xd, x2: xd, y1: 16, y2: H, class: 'today' })); }
    svg.setAttribute('aria-label', 'Read-only Gantt chart of ' + g.length + ' activities. The same data follows as a table.');
  }

  function setTab(t) { tab = t; ['act', 'gantt'].forEach(function (k) { $('t-' + k).setAttribute('aria-selected', String(k === t)); $('t-' + k).tabIndex = k === t ? 0 : -1; show('p-' + k, k === t); }); }
  $('t-act').addEventListener('click', function () { setTab('act'); }); $('t-gantt').addEventListener('click', function () { setTab('gantt'); });
  document.querySelector('[role=tablist]').addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { setTab(tab === 'act' ? 'gantt' : 'act'); $('t-' + tab).focus(); } });
  $('show').addEventListener('change', function () { $('pw').type = $('show').checked ? 'text' : 'password'; });
  $('f-login').addEventListener('submit', function (ev) {
    ev.preventDefault(); say('login-err', ''); show('session-msg', false); $('go').disabled = true; show('loading', true);
    api('login', { user: $('u').value, password: $('pw').value }).then(function () { $('pw').value = ''; return load(); }).catch(function (e) { say('login-err', e.message); if (/tries? left/.test(e.message)) { $('login-err').appendChild(document.createTextNode(' ')); $('login-err').appendChild(el('span', 'ASSUMED', 'tag assumed')); } }).then(function () { $('go').disabled = false; show('loading', false); });
  });
  $('out').addEventListener('click', function () { api('logout', {}).then(function () { data = null; edits = {}; sel = ''; show('v-main', false); show('v-login', true); $('u').focus(); }); });
  ['e-pct', 'e-start', 'e-fin', 'e-rem', 'e-note'].forEach(function (id) { $(id).addEventListener('input', function () { keep(); if (id === 'e-pct') pctErr(pctBad($('e-pct').value)); var r = data.rows.filter(function (x) { return x.id === sel; })[0]; counts(); if (r) { var tr = $('rows').querySelector('.sel'); if (tr) { tr.children[3].textContent = pctOf(r) + '%'; tr.children[4].textContent = edits[sel] ? 'edited' : r.status || ''; } } }); });
  $('draft').addEventListener('click', function () { send(false); }); $('submit').addEventListener('click', function () { send(true); });
  $('f-entry').addEventListener('submit', function (ev) { ev.preventDefault(); });
  fetch(base + '/api/data', { credentials: 'same-origin' }).then(function (r) { return r.ok ? load() : null; }).catch(function () {});
})();
`;
