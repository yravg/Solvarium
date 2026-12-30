// F65 Publish: a version of the plan as a self-contained read-only page (Gantt SVG pages, activity table, dashboard tiles, notes, a progress-entry form),
// as an offline ZIP, and the way back: notes keyed by activity id and progress proposals the viewer sends back as files, which the planner reviews
// and accepts. The page holds the dates calculated when it was published and no scheduling engine. Optional hosting target: a plain HTTP endpoint
// (PUT the page, GET the notes, DELETE); `webStore` takes fetch as a parameter. Pure.
import { zipSync, strToU8 } from 'fflate';
import { ganttSvgPages } from '../../analysis/gantt/svgExport.ts';
import { simpleGanttModel, firstWorkDay } from './ganttModel.ts';
import { tableToCsv } from './tableExport.ts';
import { actStartDay, actFinishDay } from '../../util/finishDay.js';
import { isoAddDays as isoOf } from '../../util/dates.ts';
import { digestModel } from './digest.ts';

const DAY = 86400000;
const esc = (s?: any) => String(s == null ? '' : s).replace(/[&<>"]/g, (c?: any) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, any>)[c]);
const dayOf = (startISO?: any, iso?: any) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(startISO + 'T00:00:00Z')) / DAY);
/** which plan the page draws (the "layout" of the publish dialog): 'auto' = the levelled plan when there is one, 'cpm' = the planner's CPM dates, 'levelled' = the levelled plan (CPM when none exists) */
export const PLANS = { auto: 'Levelled plan when there is one, else CPM', cpm: 'Planner (CPM)', levelled: 'Levelled plan' };
export const planCtx = (ctx?: any, plan?: any) => (plan === 'cpm' ? { ...ctx, res: ctx.cpm } : ctx);
export const planName = (ctx?: any, plan?: any) => (plan === 'cpm' || !(ctx.res && ctx.res.S && ctx.res !== ctx.cpm) ? PLANS.cpm : PLANS.levelled);
// who can do what with a published page: owner (admin) and editor (planner) manage it, a viewer only opens it
export const ROLE_COLS = ['owner', 'editor', 'viewer'];
export const PUBLISH_ACTIONS = [{ id: 'upload', roles: [true, true, false] }, { id: 'notes', roles: [true, true, false] }, { id: 'delete', roles: [true, true, false] }, { id: 'open', roles: [true, true, true] }];
export const roleKey = (role?: any) => (role === 'admin' ? 'owner' : role === 'viewer' ? 'viewer' : 'editor');
export const canPublish = (role?: any, action?: any) => { const a = PUBLISH_ACTIONS.find((x?: any) => x.id === action); return !!a && !!a.roles[ROLE_COLS.indexOf(roleKey(role))]; };
export const PAGE_SIZES = { '': 'Single page', A3: 'A3 (1587 px)', A1: 'A1 (3178 px)' };

/** the schedule the page shows: S / F per activity (day-grid placement, F exclusive) and the critical set */
export function pageSchedule(ctx?: any) {
  const c = ctx.cpm, r = ctx.res && ctx.res.S ? ctx.res : null;
  return { S: r ? r.S : c.ES, F: r ? r.F : c.EF, critical: c.critical || new Set<any>() };
}

/** the numbers of the dashboard tiles */
export function dashboardTiles(ctx?: any) {
  const { project } = ctx, sc = pageSchedule(ctx), acts = project.activities;
  const finish = Math.max(0, ...acts.map((a?: any) => (sc.F[a.id] ?? 0)));
  const done = acts.filter((a?: any) => a.status === 'Complete').length;
  return [
    { label: 'Activities', value: String(acts.length) },
    { label: 'Finish', value: isoOf(ctx.startISO, Math.max(0, finish - 1)) },
    { label: 'Duration', value: finish + ' d' },
    { label: 'Critical', value: String([...(sc.critical instanceof Set ? sc.critical : new Set(sc.critical))].filter((id?: any) => acts.some((a?: any) => a.id === id)).length) },
    { label: 'Complete', value: acts.length ? Math.round(100 * done / acts.length) + ' %' : '0 %' },
    { label: 'Links', value: String(acts.reduce((n?: any, a?: any) => n + (a.preds || []).length, 0)) },
  ];
}

/** the activity rows of the table tab (one array per row) */
export function pageRows(ctx?: any) {
  const sc = pageSchedule(ctx), crit = sc.critical instanceof Set ? sc.critical : new Set(sc.critical);
  return ctx.project.activities.map((a?: any) => { const s = firstWorkDay(ctx.project, a, sc.S[a.id] ?? 0), f = Math.max(sc.F[a.id] ?? s, s); return [a.id, a.name, a.wbs || '', a.dur, isoOf(ctx.startISO, actStartDay(a, s)), isoOf(ctx.startISO, actFinishDay(a, f)), ctx.cpm.TF ? ctx.cpm.TF[a.id] : '', crit.has(a.id) ? 'yes' : '']; });
}

const CSS = ':root{--bg:#ffffff;--ink:#171717;--mut:#636363;--line:#d4d4d4;--acc:#1f6f5c;--crit:#c2410c}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,sans-serif}header{padding:14px 20px;border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:6px 18px;align-items:baseline}h1{font-size:18px;margin:0}header span{color:var(--mut);font-size:12px}nav{display:flex;gap:4px;padding:8px 20px;border-bottom:1px solid var(--line);flex-wrap:wrap}nav button{border:1px solid var(--line);background:#fff;border-radius:6px;padding:5px 12px;cursor:pointer;font:inherit}nav button[aria-selected=true]{background:var(--ink);color:#fff;border-color:var(--ink)}main{padding:16px 20px}section[hidden]{display:none}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.tile{border:1px solid var(--line);border-radius:8px;background:#fff;padding:10px 12px}.tile b{display:block;font-size:22px}.tile span{color:var(--mut);font-size:12px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid #ebebeb;padding:4px 8px;text-align:left}th{background:#f7f7f7;position:sticky;top:0}.svgpage{overflow:auto;border:1px solid var(--line);background:#fff;margin-bottom:12px}.svgpage svg{display:block}label{display:block;margin:8px 0 2px;color:var(--mut);font-size:12px}input,select,textarea{font:inherit;padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:#fff;max-width:100%}textarea{width:min(520px,100%);min-height:70px}button.go{margin-top:10px;background:var(--acc);color:#fff;border:0;border-radius:6px;padding:7px 14px;cursor:pointer;font:inherit}.note{border-left:3px solid var(--acc);padding:2px 10px;margin:6px 0;background:#fff}.foot{color:var(--mut);font-size:12px;margin-top:18px}'
  // FEAT-10: the digest tab and a phone layout (390 px): tiles in two columns, tables scroll sideways, nav wraps, the SVG pages scroll inside their box
  + '.dg h2{font-size:15px;margin:16px 0 6px}.dg ul{list-style:none;margin:0;padding:0}.dg li{display:flex;gap:8px;justify-content:space-between;border-bottom:1px solid #ebebeb;padding:6px 0}.dg li span{color:var(--mut);font-size:12px;white-space:nowrap}.tile.bad b{color:var(--crit)}.tile.good b{color:var(--acc)}.up{color:var(--crit)}.down{color:var(--acc)}'
  + '@media (max-width:640px){header{padding:10px 12px}h1{font-size:16px}nav{padding:6px 12px}main{padding:10px 12px}.tiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.tile b{font-size:18px}section table{display:block;overflow-x:auto;white-space:nowrap}header span{flex-basis:100%}textarea{width:100%}}';
/** the viewer page's one inline script, as written into the page (deploy/serve.mjs allows exactly this text by its sha256 in the CSP, QA-06) */
export const viewerScript = () => JS.replace(/<\/script/gi, '<\\/script');
const JS = `(function(){var D=JSON.parse(document.getElementById('d').textContent);
function $(s){return document.querySelector(s)}
document.querySelectorAll('nav button').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll('nav button').forEach(function(x){x.setAttribute('aria-selected',x===b)});document.querySelectorAll('main>section').forEach(function(s){s.hidden=s.id!==b.dataset.t})})});
function show(t){var b=document.querySelector('nav button[data-t="'+t+'"]');if(b)b.click()}var m=/[#&]view=(\\w+)/.exec(location.hash);if(m)show(m[1]);
var q=$('#q');if(q)q.addEventListener('input',function(){var v=q.value.toLowerCase();document.querySelectorAll('#tbl tbody tr').forEach(function(r){r.hidden=v&&r.textContent.toLowerCase().indexOf(v)<0})});
function save(name,obj){var b=new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();a.remove()}
function send(url,obj){if(!url)return;try{fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)})}catch(e){}}
function e(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
var nl=[];function drawNotes(){var h='';D.notes.concat(nl).forEach(function(n){h+='<div class="note"><b>'+e(n.activity)+'</b> '+e(n.text)+'<br><small>'+e(n.by)+' '+e(n.at)+'</small></div>'});$('#notelist').innerHTML=h||'<p>No notes yet.</p>'}
drawNotes();
var an=$('#addnote');if(an)an.addEventListener('click',function(){var t=$('#nt').value.trim(),a=$('#na').value;if(!t)return;nl.push({activity:a,text:t,by:$('#nb').value.trim(),at:new Date().toISOString().slice(0,10)});$('#nt').value='';drawNotes()});
var sn=$('#savenotes');if(sn)sn.addEventListener('click',function(){var o={kind:'schedmate-notes',project:D.project,version:D.version,notes:nl};save('notes-'+D.slug+'.json',o);send(D.notesUrl,o)});
var sp=$('#saveprog');if(sp)sp.addEventListener('click',function(){var rows=[];document.querySelectorAll('#prog tbody tr').forEach(function(r){var i=r.querySelectorAll('input'),s=i[0].value,f=i[1].value,p=i[2].value;if(s||f||p!=='')rows.push({activity:r.dataset.id,actualStart:s||null,actualFinish:f||null,percent:p===''?null:+p})});var o={kind:'schedmate-progress',project:D.project,version:D.version,by:$('#pb').value.trim(),proposals:rows};save('progress-'+D.slug+'.json',o);send(D.progressUrl,o)});
if(D.token){(function(){var KEY='solv.clientLink.'+D.token,cl=D.comments||[];function loadLocal(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return[]}}function saveLocal(rows){try{localStorage.setItem(KEY,JSON.stringify(rows))}catch(e){return false}}function draw(){var all=cl.concat(loadLocal()),h='';all.forEach(function(c){h+='<div class="note" data-id="'+e(c.id)+'"><b>'+e(c.by)+'</b>'+(c.activity?' · '+e(c.activity):'')+(c.parent?' (reply)':'')+'<br>'+e(c.text)+'<br><small>'+e(c.at)+'</small></div>'});var box=$('#clist');if(box)box.innerHTML=h||'<p>No comments yet. Leave the first one below — no sign-in needed.</p>'}$('#cadd')&&$('#cadd').addEventListener('click',function(){var t=$('#ct').value.trim(),by=$('#cb').value.trim()||'Guest',a=$('#ca')?$('#ca').value:'';if(!t)return;var row={id:'c'+Date.now().toString(36),text:t,by:by,activity:a||null,parent:null,at:new Date().toISOString()};var loc=loadLocal();loc.push(row);saveLocal(loc);$('#ct').value='';draw();if(D.commentsUrl)fetch(D.commentsUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(row)}).catch(function(){})});if(D.commentsUrl)fetch(D.commentsUrl).then(function(r){return r.ok?r.json():null}).then(function(j){if(j&&Array.isArray(j.comments)){cl=j.comments;draw()}}).catch(function(){});draw()})()}
})();`;

/** FEAT-10 the digest section: KPI tiles, critical path, next milestones with the move against the baseline, open alerts. dg = digest.js digestModel */
export function digestHtml(dg?: any) {
  const li = (l?: any, r?: any) => '<li><b>' + l + '</b><span>' + r + '</span></li>';
  return '<section id="digest" class="dg"><div class="tiles">' + dg.kpis.map((k?: any) => '<div class="tile' + (k.tone ? ' ' + k.tone : '') + '" data-k="' + k.key + '"><b>' + esc(k.value) + '</b><span>' + esc(k.label) + '</span></div>').join('') + '</div>'
    + '<h2>Next milestones</h2><ul>' + (dg.milestones.map((m?: any) => li(esc(m.id + ' ' + m.name), esc(m.date) + (m.delta != null ? ' <i class="' + (m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : '') + '">' + m.arrow + ' ' + (m.delta > 0 ? '+' : '') + m.delta + ' d</i>' : ''))).join('') || '<li>No milestone ahead.</li>') + '</ul>'
    + '<h2>Critical path</h2><ul>' + (dg.critical.map((c?: any) => li(esc(c.id + ' ' + c.name), esc(c.start + ' → ' + c.finish))).join('') || '<li>Nothing critical is open.</li>') + '</ul>'
    + '<h2>Open alerts</h2><ul>' + (dg.alerts.map((a?: any) => li(esc(a.title), esc(a.status.replace('_', ' ')))).join('') || '<li>No open alert.</li>') + '</ul></section>';
}

/**
 * The viewer page. ctx = { project, cpm, res, startISO, stamp, base, user?, versionLabel? }
 * o = { scope: 'gantt' | 'pack', pageSize: '' | 'A3' | 'A1', title, dataDay, notes ([{ activity, text, by, at }]), notesUrl, progressUrl, progressIds ([ids] of the viewer's activities) }
 */
export function viewerHtml(ctx0?: any, o: any = {}) {
  const ctx = planCtx(ctx0, o.plan), layout = planName(ctx0, o.plan);
  const pack = o.scope !== 'gantt', title = o.title || ctx.project.name || 'Schedule', sc = pageSchedule(ctx);
  const dataDay = o.dataDay != null ? o.dataDay : ctx.project.dataDate ?? null;
  const svgs = ganttSvgPages(simpleGanttModel({ project: ctx.project, sched: sc, startISO: ctx.startISO, title: title + ' - ' + (ctx.stamp || ''), dataDay }) as any, o.pageSize || '');
  const rows = pageRows(ctx), tiles = dashboardTiles(ctx), slug = String(ctx.base || title).replace(/[^\w.-]+/g, '_');
  const progIds = o.progressIds && o.progressIds.length ? new Set(o.progressIds) : null;
  const link = o.clientLink && o.clientLink.token ? o.clientLink : null;
  const data = { project: title, version: ctx.versionLabel || '', slug, notes: o.notes || [], notesUrl: o.notesUrl || '', progressUrl: o.progressUrl || '',
    ...(link ? { token: link.token, commentsUrl: link.commentsUrl || '', comments: link.comments || [] } : {}) };
  const tabs = [...(pack ? [['digest', 'Digest']] : []), ['gantt', 'Gantt'], ...(pack ? [['table', 'Table'], ['dash', 'Dashboard'], ['notes', 'Notes'], ['progress', 'Progress']] : []), ...(link ? [['comments', 'Comments']] : [])];
  const dg = pack ? digestModel({ project: ctx.project, cpm: ctx.cpm, res: ctx.res, startISO: ctx.startISO, baseline: o.baselineDays || null }) : null;
  const acts = ctx.project.activities;
  const commentsSec = link ? '<section id="comments" hidden><h2>Comments</h2><p>Leave a comment for the planner. No sign-in is needed.</p><div id="clist"></div><label for="cb">Your name</label><input id="cb"><label for="ca">Activity (optional)</label><select id="ca"><option value="">(whole plan)</option>' + acts.map((a?: any) => '<option value="' + esc(a.id) + '">' + esc(a.id + ' ' + a.name) + '</option>').join('') + '</select><label for="ct">Comment</label><textarea id="ct"></textarea><div><button class="go" id="cadd" type="button">Post comment</button></div></section>' : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>' + CSS + '</style></head><body>'
    + '<header><h1>' + esc(title) + '</h1><span>' + esc(ctx.versionLabel || '') + (dataDay != null ? ' · data date ' + isoOf(ctx.startISO, dataDay) : '') + '</span><span>Layout: ' + esc(layout) + '</span>' + (ctx.user ? '<span>Published by ' + esc(ctx.user) + '</span>' : '') + '<span>' + esc(ctx.stamp || '') + '</span><span>Read-only. No network needed, no scheduling engine inside: the dates are those calculated when this page was published' + (ctx.user ? ' by ' + esc(ctx.user) : '') + '.</span></header>'
    + '<nav role="tablist">' + tabs.map(([id, l]: any, i?: any) => '<button role="tab" data-t="' + id + '" aria-selected="' + (i === 0) + '">' + l + '</button>').join('') + '</nav><main>'
    + (dg ? digestHtml(dg) : '')
    + '<section id="gantt"' + (pack ? ' hidden' : '') + '>' + svgs.map((s?: any) => '<div class="svgpage">' + s + '</div>').join('') + '</section>'
    + (pack ? '<section id="table" hidden><p><input id="q" type="search" placeholder="Filter rows" aria-label="Filter rows"></p><table id="tbl"><thead><tr>' + ['ID', 'Name', 'WBS', 'Dur (d)', 'Start', 'Finish', 'Float', 'Critical'].map((h?: any) => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>'
      + rows.map((r?: any) => '<tr>' + r.map((v?: any) => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</tbody></table></section>'
      + '<section id="dash" hidden><div class="tiles">' + tiles.map((t?: any) => '<div class="tile"><b>' + esc(t.value) + '</b><span>' + esc(t.label) + '</span></div>').join('') + '</div></section>'
      + '<section id="notes" hidden><h2>Notes</h2><div id="notelist"></div><label for="na">Activity</label><select id="na">' + acts.map((a?: any) => '<option value="' + esc(a.id) + '">' + esc(a.id + ' ' + a.name) + '</option>').join('') + '</select><label for="nb">Your name</label><input id="nb"><label for="nt">Note</label><textarea id="nt"></textarea><div><button class="go" id="addnote" type="button">Add note</button> <button class="go" id="savenotes" type="button">Save notes file</button></div></section>'
      + '<section id="progress" hidden><h2>Progress entry</h2><p>Enter what has happened on your activities, then save the file and send it to the planner. Nothing here changes the schedule: the planner reviews each line.</p><label for="pb">Your name</label><input id="pb"><table id="prog"><thead><tr><th>Activity</th><th>Actual start</th><th>Actual finish</th><th>% complete</th></tr></thead><tbody>'
      + acts.filter((a?: any) => !progIds || progIds.has(a.id)).map((a?: any) => '<tr data-id="' + esc(a.id) + '"><td>' + esc(a.id + ' ' + a.name) + '</td><td><input type="date" aria-label="Actual start of ' + esc(a.id) + '"></td><td><input type="date" aria-label="Actual finish of ' + esc(a.id) + '"></td><td><input type="number" min="0" max="100" aria-label="Percent complete of ' + esc(a.id) + '"></td></tr>').join('') + '</tbody></table><button class="go" id="saveprog" type="button">Save progress file</button></section>' : '')
    + commentsSec
    + '</main><p class="foot" style="padding:0 20px 20px">Published with Solvarium. Dates are working-day grid dates of the version above.</p>'
    + '<script type="application/json" id="d">' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script><script>' + viewerScript() + '</script></body></html>';
}

/** offline package: index.html + data/ (project table, schedule csv, notes) + README.txt; -> { name, bytes, files } */
export function publishZip(ctx0?: any, o: any = {}) {
  const ctx = planCtx(ctx0, o.plan), html = viewerHtml(ctx0, o), slug = String(ctx.base || ctx.project.name || 'plan').replace(/[^\w.-]+/g, '_');
  const rows = pageRows(ctx), table = { title: ctx.project.name, cols: ['ID', 'Name', 'WBS', 'Dur (d)', 'Start', 'Finish', 'Float', 'Critical'], rows };
  const files = {
    'index.html': html,
    'data/schedule.csv': tableToCsv(table, { stamp: ctx.stamp || '' }),
    'data/notes.json': JSON.stringify({ kind: 'schedmate-notes', project: ctx.project.name, notes: o.notes || [] }, null, 1),
    'README.txt': ['Solvarium published plan: ' + (ctx.project.name || ''), '', 'Open index.html in a browser. It works from the file, with no network and no server.', 'The Gantt shows the dates calculated when the page was published; there is no scheduling engine inside.',
      'data/schedule.csv holds the same table; data/notes.json the notes published with the page.', '', 'Notes: on the Notes tab add notes, press Save notes file and send the file to the planner (Publish window, Notes, Read notes file).',
      'Progress: on the Progress tab enter actuals, press Save progress file and send it back. The planner reviews every line before it touches the schedule.'].join('\r\n') + '\r\n',
  };
  return { name: slug + '-published.zip', bytes: zipSync(Object.fromEntries(Object.entries(files).map(([k, v]: any) => [k, strToU8(v)])), { level: 6 }), files: Object.keys(files) };
}

// ---------------------------------------------------------------- notes back
/** a notes file -> { ok, notes: [{ activity, text, by, at, known }], error, unknown: [ids] } (notes keyed by activity id; an id not in the project is reported) */
export function parseNotes(text?: any, project?: any) {
  let j: any; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { return { ok: false, error: 'The file is not valid JSON.', notes: [], unknown: [] }; }
  if (!j || j.kind !== 'schedmate-notes' || !Array.isArray(j.notes)) return { ok: false, error: 'Not a Solvarium notes file (kind schedmate-notes with a notes list).', notes: [], unknown: [] };
  const ids = new Set(project.activities.map((a?: any) => a.id)), notes: any[] = [], unknown = new Set<any>();
  for (const n of j.notes) {
    if (!n || typeof n.text !== 'string' || !n.text.trim() || typeof n.activity !== 'string') continue;
    const known = ids.has(n.activity); if (!known) unknown.add(n.activity);
    notes.push({ activity: n.activity, text: n.text.trim().slice(0, 2000), by: String(n.by || '').slice(0, 80), at: String(n.at || '').slice(0, 10), known });
  }
  return { ok: true, notes, unknown: [...unknown] };
}
/** accept notes into the activity notes kept on the project (ext.F65.notes: { activityId: [{ text, by, at }] }); a note already there is not added twice */
export function acceptNotes(ext?: any, notes?: any) {
  const cur = { ...(ext || {}), notes: { ...((ext && ext.notes) || {}) } };
  let added = 0;
  for (const n of notes) {
    if (!n.known) continue;
    const list = (cur.notes[n.activity] || []).slice();
    if (!list.some((x?: any) => x.text === n.text && x.by === n.by && x.at === n.at)) { list.push({ text: n.text, by: n.by, at: n.at }); added++; }
    cur.notes[n.activity] = list;
  }
  return { ext: cur, added };
}

// ---------------------------------------------------------------- progress proposals back
/** a progress file -> { ok, proposals: [{ activity, actualStart, actualFinish, percent, known, problems[] }] } staged, nothing applied */
export function parseProposals(text?: any, project?: any) {
  let j: any; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { return { ok: false, error: 'The file is not valid JSON.', proposals: [] }; }
  if (!j || j.kind !== 'schedmate-progress' || !Array.isArray(j.proposals)) return { ok: false, error: 'Not a Solvarium progress file (kind schedmate-progress with a proposals list).', proposals: [] };
  const byId = new Map(project.activities.map((a?: any) => [a.id, a])), ok = (d?: any) => d == null || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')));
  const proposals = j.proposals.map((p?: any) => {
    const problems: any[] = [], a = byId.get(p.activity);
    if (!a) problems.push('unknown activity');
    if (!ok(p.actualStart) || !ok(p.actualFinish)) problems.push('date is not YYYY-MM-DD');
    if (p.actualStart && p.actualFinish && p.actualFinish < p.actualStart) problems.push('finish before start');
    if (p.percent != null && !(p.percent >= 0 && p.percent <= 100)) problems.push('percent outside 0-100');
    return { activity: String(p.activity), actualStart: p.actualStart || null, actualFinish: p.actualFinish || null, percent: p.percent == null ? null : +p.percent, by: String(j.by || ''), known: !!a, problems };
  });
  return { ok: true, proposals, by: String(j.by || '') };
}
/**
 * Apply accepted proposals to the day-grid project (P6 semantics of engine.js: status, actStart / actFinish day indices with finish exclusive, remain);
 * the data date moves to the day after the latest actual date. -> { project, applied: [ids], dataDate }
 */
export function applyProposals(project?: any, startISO?: any, proposals?: any) {
  const byId = new Map(proposals.filter((p?: any) => p.known && !p.problems.length).map((p?: any) => [p.activity, p]));
  let latest = (project.dataDate | 0);
  const activities = project.activities.map((a?: any) => {
    const p = byId.get(a.id); if (!p) return a;
    const s = (p as any).actualStart ? dayOf(startISO, (p as any).actualStart) : null, f = (p as any).actualFinish ? dayOf(startISO, (p as any).actualFinish) + 1 : null;
    if (f != null) latest = Math.max(latest, f); else if (s != null) latest = Math.max(latest, s + 1);
    if (f != null || ((p as any).percent != null && (p as any).percent >= 100)) { const st = s != null ? s : Math.max(0, (f != null ? f : latest) - Math.max(1, a.dur)); return { ...a, status: 'Complete', actStart: st, actFinish: f != null ? f : st + Math.max(1, a.dur), remain: 0 }; }
    if (s != null || ((p as any).percent != null && (p as any).percent > 0)) return { ...a, status: 'Active', actStart: s != null ? s : 0, remain: Math.max(0, Math.round(a.dur * (1 - ((p as any).percent || 0) / 100))) };
    return a;
  });
  return { project: { ...project, activities, dataDate: latest }, applied: [...byId.keys()], dataDate: latest };
}

// ---------------------------------------------------------------- hosting target (plain HTTP)
/**
 * A hosting endpoint: PUT <base>/<slug>/index.html, GET <base>/<slug>/notes.json, DELETE <base>/<slug>/, with an optional bearer token. fetchFn is injected.
 * Role gating is the caller's: a viewer never reaches these.
 */
export function webStore(base?: any, slug?: any, { token = '', fetchFn = globalThis.fetch }: any = {}) {
  const root = String(base).replace(/\/+$/, '') + '/' + encodeURIComponent(slug);
  const h = (extra?: any) => ({ ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra });
  return {
    url: root + '/index.html',
    upload: async (html?: any) => { const r = await fetchFn(root + '/index.html', { method: 'PUT', headers: h({ 'Content-Type': 'text/html' }), body: html }); return { ok: r.ok, status: r.status, url: root + '/index.html' }; },
    downloadNotes: async () => { const r = await fetchFn(root + '/notes.json', { headers: h({}) }); return r.ok ? { ok: true, status: r.status, text: await r.text() } : { ok: false, status: r.status }; },
    remove: async () => { const r = await fetchFn(root + '/', { method: 'DELETE', headers: h({}) }); return { ok: r.ok, status: r.status }; },
    check: async () => { const r = await fetchFn(root + '/index.html', { headers: h({}) }); return { ok: r.ok, status: r.status }; },
  };
}
