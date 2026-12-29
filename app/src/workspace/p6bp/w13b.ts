// P6BP-203..212. Pure behaviour for the live-session-2 tabs. Tabs call these; nothing here writes the project.
import { summaryTable } from './w4.ts';
import { addDoc } from './w5.ts';

const r6 = (n?: any) => Math.round((Number(n) || 0) * 1e6) / 1e6;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function relativeWhen(at?: any, now?: any) {
  const t = +at;
  const n = now == null ? Date.now() : +now;
  if (!Number.isFinite(t) || !Number.isFinite(n)) return { key: 'ws.p6bp13b.less_min', n: 0 };
  const min = Math.floor((n - t) / 60000);
  if (min < 1) return { key: 'ws.p6bp13b.less_min', n: 0 };
  if (min === 1) return { key: 'ws.p6bp13b.one_min', n: 1 };
  if (min < 60) return { key: 'ws.p6bp13b.n_min', n: min };
  const hr = Math.floor(min / 60);
  if (hr === 1) return { key: 'ws.p6bp13b.one_hr', n: 1 };
  if (hr < 24) return { key: 'ws.p6bp13b.n_hr', n: hr };
  const day = Math.floor(hr / 24);
  if (day === 1) return { key: 'ws.p6bp13b.one_day', n: 1 };
  return { key: 'ws.p6bp13b.n_day', n: day };
}

// Live session: the signed-in user's own post is under Received and All, and not under Sent.
export function discussionList(posts?: any, show?: any, author?: any, sort?: any) {
  const who = author || 'You';
  let list = posts || [];
  if (show === 'sent') list = list.filter((p?: any) => p.author !== who);
  else if (show === 'received') list = list.filter((p?: any) => p.author === who);
  const dir = sort === 'oldest' ? 1 : -1;
  return list.slice().sort((a?: any, b?: any) => (a.at - b.at) * dir || String(a.id).localeCompare(String(b.id)));
}

export function p6Date(at?: any) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getUTCDate()).padStart(2, '0') + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(-2);
}

export function noteHeading(at?: any, author?: any) {
  return p6Date(at) + ' : ' + (author || 'You');
}

export function feedbackLine(author?: any, at?: any, text?: any) {
  return (author || 'You') + ' @ ' + p6Date(at) + ' : ' + String(text || '');
}

export function newFeedbackEnabled(row?: any) {
  return !!(((row && row.feedback) || []).length);
}

export function stampLast(bag?: any, aid?: any, key?: any, author?: any) {
  const row = bag && bag[aid];
  const list = row && row[key];
  if (!list || !list.length) return bag;
  const last = list[list.length - 1];
  if (last.author) return bag;
  const next = list.slice();
  next[next.length - 1] = { ...last, author: author || 'You' };
  return { ...bag, [aid]: { ...row, [key]: next } };
}

export const NOTEBOOK_TOPICS = [
  'Constraints', 'Change Management', 'Resource Brokering', 'Sponsor Feedback', 'Recent Accomplishments',
  'Lessons Learned', 'Rationale', 'Objectives', 'Changes', 'Corrective Actions',
];

export function topicChoices(q?: any, extra?: any) {
  const seen = new Set<any>();
  const all: any[] = [];
  for (const t of [...NOTEBOOK_TOPICS, ...(extra || [])]) {
    const n = String(t || '').trim();
    const k = n.toLowerCase();
    if (!n || seen.has(k)) continue;
    seen.add(k);
    all.push(n);
  }
  const s = String(q || '').trim().toLowerCase();
  return s ? all.filter((n?: any) => n.toLowerCase().includes(s)) : all;
}

export function httpHref(raw?: any) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  let u: any;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  return u.href;
}

const ALLOW = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'span', 'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote']);

function styleOf(attrs?: any) {
  const m = /style\s*=\s*"([^"]*)"|style\s*=\s*'([^']*)'/i.exec(attrs || '');
  const raw = (m && (m[1] || m[2])) || '';
  const bits: any[] = [];
  const align = /text-align\s*:\s*(left|center|right)/i.exec(raw);
  if (align) bits.push('text-align: ' + align[1].toLowerCase());
  const font = /font-family\s*:\s*([^;]+)/i.exec(raw);
  if (font) {
    const fam = font[1].replace(/[^A-Za-z0-9 ,\-]/g, '').trim().slice(0, 40);
    if (fam) bits.push('font-family: ' + fam);
  }
  const ml = /margin-left\s*:\s*(\d{1,3})px/i.exec(raw);
  if (ml) bits.push('margin-left: ' + ml[1] + 'px');
  return bits.length ? ' style="' + bits.join('; ') + '"' : '';
}

function cleanOpen(tag?: any, attrs?: any) {
  if (tag === 'br') return '<br>';
  if (tag === 'a') {
    const m = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'|href\s*=\s*([^\s>]+)/i.exec(attrs || '');
    const href = httpHref(m && (m[1] || m[2] || m[3]));
    return href ? '<a href="' + href + '">' : '<a>';
  }
  const style = styleOf(attrs);
  return '<' + tag + style + '>';
}

export function sanitizeHtml(html?: any) {
  let s = String(html == null ? '' : html);
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<script\b[^>]*>[\s\S]*?(?:<\/script>|$)/gi, '');
  s = s.replace(/<style\b[^>]*>[\s\S]*?(?:<\/style>|$)/gi, '');
  s = s.replace(/<img\b([^>]*)>/gi, (_?: any, attrs?: any) => {
    const m = /src\s*=\s*"([^"]*)"|src\s*=\s*'([^']*)'|src\s*=\s*([^\s>]+)/i.exec(attrs || '');
    const href = httpHref(m && (m[1] || m[2] || m[3]));
    return href ? '<a href="' + href + '">' + href + '</a>' : '';
  });
  return s.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full?: any, tag?: any) => {
    const t = tag.toLowerCase();
    if (!ALLOW.has(t)) return '';
    if (full.startsWith('</')) return '</' + t + '>';
    return cleanOpen(t, full.slice(full.indexOf(tag) + tag.length, -1));
  });
}

function richAttrs(raw?: any) {
  const href = /href="([^"]*)"/.exec(raw || '');
  const style = /style="([^"]*)"/.exec(raw || '');
  return { href: href ? href[1] : '', style: style ? style[1] : '' };
}

// A tree the tab paints with React elements. The W4 tabs must not use innerHTML.
export function richTree(html?: any) {
  const s = sanitizeHtml(html);
  const root: any[] = [];
  const stack = [root];
  const re = /<\/?([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m: any;
  while ((m = re.exec(s))) {
    if (m[3] != null) { stack[stack.length - 1].push({ t: '#', v: m[3] }); continue; }
    const tag = m[1].toLowerCase();
    if (m[0].startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
    const node = { t: tag, a: richAttrs(m[2]), c: [] };
    stack[stack.length - 1].push(node);
    if (tag !== 'br') stack.push(node.c);
  }
  return root;
}

function safeFont(raw?: any) {
  return String(raw || 'serif').replace(/[^A-Za-z0-9 ,\-]/g, '').trim().slice(0, 40) || 'serif';
}

function alignOf(raw?: any) {
  return /^(left|center|right)$/i.test(String(raw || '')) ? String(raw).toLowerCase() : 'left';
}

export function editorApply(html?: any, cmd?: any, arg?: any) {
  const body = String(html || '');
  if (cmd === 'font') return '<span style="font-family: ' + safeFont(arg) + '">' + body + '</span>';
  if (cmd === 'align') return '<div style="text-align: ' + alignOf(arg) + '">' + body + '</div>';
  if (cmd === 'bullets') return '<ul><li>' + body + '</li></ul>';
  if (cmd === 'numbering') return '<ol><li>' + body + '</li></ol>';
  if (cmd === 'indent') return '<blockquote>' + body + '</blockquote>';
  if (cmd === 'outdent') return body.replace(/^<blockquote>/, '').replace(/<\/blockquote>$/, '');
  if (cmd === 'link') {
    const href = httpHref(arg);
    return href ? '<a href="' + href + '">' + (body || href) + '</a>' : body;
  }
  if (cmd === 'image') {
    const href = httpHref(arg);
    return href ? '<a href="' + href + '">' + href + '</a>' : body;
  }
  if (cmd === 'table') return body + '<table><tr><td></td><td></td></tr></table>';
  return body;
}

export const NEW_STEP = '(New step)';

export function insertNewStep(steps?: any) {
  const base = steps || [];
  return { steps: [...base, { name: NEW_STEP, weight: 1, pct: 0, desc: '' }], selected: [base.length], editing: base.length };
}

export function appendTemplate(steps?: any, extra?: any) {
  const base = steps || [];
  const add = extra || [];
  return { steps: [...base, ...add], selected: add.map((_?: any, i?: any) => base.length + i) };
}

export function moveAllowed(selected?: any) {
  return Array.isArray(selected) && selected.length === 1;
}

export function deleteSteps(steps?: any, selected?: any) {
  const drop = [...new Set((selected || []).filter((i?: any) => i >= 0))].sort((a?: any, b?: any) => a - b);
  if (!drop.length) return { steps: steps || [], selected: [] };
  const next = (steps || []).filter((_?: any, i?: any) => !drop.includes(i));
  if (!next.length) return { steps: next, selected: [] };
  return { steps: next, selected: [Math.min(Number(drop[0]), next.length - 1)] };
}

export function expenseView(row?: any) {
  const e = row || {};
  const n = (v?: any, d?: any) => (Number(v) || 0).toFixed(d);
  return {
    item: e.item || '',
    accrual: e.accrual || '',
    units: n(e.units, 3),
    price: n(e.price, 2),
    budgeted: n(e.budgeted, 2),
    actual: n(e.actual, 2),
    remaining: n(e.remaining, 2),
    auto: !!e.auto,
  };
}

export const CODE_SCOPES = ['global', 'eps', 'project'];

export function codesInScope(codeTypes?: any, scope?: any) {
  const s = scope || 'global';
  return (codeTypes || []).filter((t?: any) => (t.scope || 'global') === s);
}

export function codeBands(types?: any) {
  return (types || []).map((t?: any) => ({
    type: t.name,
    values: (t.values || []).map((v?: any) => ({ value: v, desc: (t.desc && t.desc[v]) || '' })),
  }));
}

export function filterBands(bands?: any, q?: any) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return bands || [];
  return (bands || []).map((b?: any) => ({
    ...b,
    values: b.values.filter((v?: any) => v.value.toLowerCase().includes(s) || String(v.desc).toLowerCase().includes(s)),
  })).filter((b?: any) => b.values.length || String(b.type).toLowerCase().includes(s));
}

export function currentCode(f16?: any, actId?: any, type?: any) {
  return ((f16 && f16.codes && f16.codes[actId]) || {})[type] || '';
}

export function addCodeValue(project?: any, typeName?: any, value?: any, desc?: any) {
  const v = String(value || '').trim();
  if (!v || !project) return project;
  const f16 = (project.ext && project.ext.F16) || {};
  let hit = false;
  const codeTypes = (f16.codeTypes || []).map((t?: any) => {
    if (t.name !== typeName) return t;
    hit = true;
    if ((t.values || []).includes(v)) return t;
    const next = { ...t, values: [...(t.values || []), v] };
    if (desc) next.desc = { ...(t.desc || {}), [v]: String(desc) };
    return next;
  });
  if (!hit) return project;
  return { ...project, ext: { ...(project.ext || {}), F16: { ...f16, codeTypes } } };
}

const DOC_KEYS = ['ref', 'author', 'version', 'date', 'category', 'privateLoc', 'publicLoc', 'description'];

export function addDocFields(bag?: any, aid?: any, draft?: any) {
  const res = addDoc(bag, aid, draft || {});
  if (!res || res.error || !res.bag) return res;
  const docs = res.bag[aid].docs;
  const last = docs[docs.length - 1];
  const extra: Record<string, any> = {};
  for (const k of DOC_KEYS) if (draft && draft[k] != null && String(draft[k]).trim() !== '') extra[k] = String(draft[k]).trim();
  if (draft && draft.deliverable) extra.deliverable = true;
  const next = docs.slice();
  next[next.length - 1] = { ...last, ...extra };
  return { bag: { ...res.bag, [aid]: { ...res.bag[aid], docs: next } } };
}

export function docGroups(docs?: any) {
  const order: any[] = [];
  const map = new Map<any, any>();
  for (const d of docs || []) {
    const c = d.category || '';
    if (!map.has(c)) { map.set(c, []); order.push(c); }
    map.get(c).push(d);
  }
  return order.map((category?: any) => ({ category, rows: map.get(category) }));
}

export function projectBand(name?: any, rows?: any) {
  return { name: String(name || ''), rows: rows || [] };
}

export function detailFields(doc?: any) {
  const d = doc || {};
  return {
    title: d.title || '', ref: d.ref || '', author: d.author || '', version: d.version || '', date: d.date || '',
    category: d.category || '', status: d.status || '', deliverable: !!d.deliverable,
    privateLoc: d.privateLoc || '', publicLoc: d.publicLoc || '', description: d.description || '',
  };
}

export function launchUrl(raw?: any) { return httpHref(raw); }

export const INDICATORS = [
  { id: '', key: 'ws.p6bp13b.ind_blank' },
  { id: 'red', key: 'ws.p6bp13b.ind_red' },
  { id: 'yellow', key: 'ws.p6bp13b.ind_yellow' },
  { id: 'green', key: 'ws.p6bp13b.ind_green' },
  { id: 'blue', key: 'ws.p6bp13b.ind_blue' },
  { id: 'clear', key: 'ws.p6bp13b.ind_clear' },
];

export function isIndicator(type?: any) {
  return /indicator|statictype/i.test(String(type || ''));
}

export function udfChoices(rows?: any, selected?: any, q?: any) {
  const have = new Set(selected || []);
  const seen = new Set<any>();
  const avail: any[] = [];
  for (const r of rows || []) {
    if (!r || !r.name || seen.has(r.name) || have.has(r.name)) continue;
    seen.add(r.name);
    avail.push({ name: r.name, type: r.type || '' });
  }
  const s = String(q || '').trim().toLowerCase();
  return s ? avail.filter((r?: any) => r.name.toLowerCase().includes(s) || r.type.toLowerCase().includes(s)) : avail;
}

export function moveUdf(selected?: any, name?: any, dir?: any) {
  const list = (selected || []).slice();
  if (dir === 'add') return name && !list.includes(name) ? list.concat(name) : list;
  if (dir === 'remove') return list.filter((n?: any) => n !== name);
  const i = list.indexOf(name);
  const j = i + (dir === 'up' ? -1 : dir === 'down' ? 1 : 0);
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = list.slice();
  const [x] = next.splice(i, 1);
  next.splice(j, 0, x);
  return next;
}

export function visiblePicked(rows?: any, selected?: any) {
  if (!selected || !selected.length) return rows || [];
  const order = new Map(selected.map((n?: any, i?: any) => [n, i]));
  return (rows || []).filter((r?: any) => order.has(r.name)).sort((a?: any, b?: any) => (order as any).get(a.name) - (order as any).get(b.name));
}

function pack(budget?: any, actual?: any, remain?: any) {
  const b = r6(budget), act = r6(actual), rem = r6(remain), at = r6(act + rem);
  const pct = at > 0 ? Math.round(act / at * 100) : 0;
  return [b, act, rem, pct, at, r6(at - b)];
}

function withVar(cells?: any, baseAt?: any) {
  if (baseAt == null) return cells;
  const next = cells.slice();
  next[5] = r6(baseAt - cells[4]);
  return next;
}

function kindOf(type?: any) {
  const t = String(type || '');
  if (/mat/i.test(t) && !/equip|non/i.test(t)) return 'material';
  if (/equip|non|mat/i.test(t)) return 'nonlabor';
  return 'labor';
}

function blankMap() {
  return { labor: { b: 0, a: 0, r: 0 }, nonlabor: { b: 0, a: 0, r: 0 }, material: { b: 0, a: 0, r: 0 } };
}

function costMap(project?: any, a?: any) {
  const map = blankMap();
  const add = (kind?: any, b?: any, act?: any, rem?: any) => { const x = (map as Record<string, any>)[kind]; x.b += b; x.a += act; x.r += rem; };
  if (a && Array.isArray(a.asg)) {
    for (const row of a.asg) {
      const b = Number(row.cost != null ? row.cost : row.costBudget) || 0;
      const act = Number(row.costActual != null ? row.costActual : row.actCost) || 0;
      const rem = row.costRemain != null ? (Number(row.costRemain) || 0) : Math.max(0, b - act);
      const hasCost = row.cost != null || row.costBudget != null || row.costActual != null || row.actCost != null || row.costRemain != null;
      if (hasCost) add(kindOf(row.type || row.rsrcType), b, act, rem);
      else {
        const res = ((project && project.resources) || []).find((x?: any) => x.id === row.rsrc) || {};
        const rate = Number(res.rate) || 0;
        const bud = Number(row.budget != null ? row.budget : row.units) || 0;
        const actU = Number(row.actual) || 0;
        const remU = row.remain != null ? (Number(row.remain) || 0) : Math.max(0, bud - actU);
        add(kindOf(row.type || res.type), bud * rate, actU * rate, remU * rate);
      }
    }
  }
  let eb = 0, ea = 0, er = 0;
  for (const e of (a && a.exp) || []) { eb += Number(e.budgeted) || 0; ea += Number(e.actual) || 0; er += Number(e.remaining) || 0; }
  return {
    laborCost: pack(map.labor.b, map.labor.a, map.labor.r),
    nonlaborCost: pack(map.nonlabor.b, map.nonlabor.a, map.nonlabor.r),
    materialCost: pack(map.material.b, map.material.a, map.material.r),
    expenses: pack(eb, ea, er),
    total: pack(map.labor.b + map.nonlabor.b + map.material.b + eb, map.labor.a + map.nonlabor.a + map.material.a + ea, map.labor.r + map.nonlabor.r + map.material.r + er),
  };
}

const DATE_COLS = ['current', 'original', 'actual', 'remEarly', 'remLate', 'early', 'late', 'baseline'];

function day(obj?: any, key?: any) {
  if (!obj || obj[key] == null || obj[key] === '') return null;
  return obj[key];
}

function datesOf(a?: any, base?: any) {
  const act = a || {};
  const b = base || {};
  const row = (cur?: any, orig?: any, actual?: any, remE?: any, remL?: any, early?: any, late?: any, bl?: any) => ({ cells: [cur, orig, actual, remE, remL, early, late, bl] });
  return {
    mode: 'dates',
    columns: DATE_COLS.slice(),
    rows: [
      { id: 'start', ...row(day(act, 'tgtStart'), day(act, 'origStart'), day(act, 'actStart'), day(act, 'remainStart'), day(act, 'remLateStart'), day(act, 'es'), day(act, 'ls'), day(b, 'tgtStart')) },
      { id: 'finish', ...row(day(act, 'tgtFinish'), day(act, 'origFinish'), day(act, 'actFinish'), day(act, 'remainFinish'), day(act, 'remLateFinish'), day(act, 'ef'), day(act, 'lf'), day(b, 'tgtFinish')) },
    ],
  };
}

export function formatMoney(n?: any) {
  if (n == null || n === '') return '';
  const v = Number(n) || 0;
  const [w, f] = Math.abs(v).toFixed(2).split('.');
  const s = w.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + f;
  return v < 0 ? '($' + s + ')' : '$' + s;
}

export function summaryLive(project?: any, a?: any, mode?: any, baseAct?: any) {
  if (mode === 'dates') return datesOf(a, baseAct);
  if (mode === 'cost') {
    const cur = costMap(project, a);
    const base = baseAct ? costMap(project, baseAct) : null;
    const ids = ['laborCost', 'nonlaborCost', 'materialCost', 'expenses', 'total'];
    return { mode, columns: ['budget', 'actual', 'remain', 'pct', 'at', 'var'], rows: ids.map((id?: any) => ({ id, cells: withVar((cur as Record<string, any>)[id], base ? (base as Record<string, any>)[id][4] : null) })) };
  }
  const t = summaryTable(project, a, 'units');
  const b = baseAct ? summaryTable(project, baseAct, 'units') : null;
  return {
    mode: 'units',
    columns: t.columns,
    rows: t.rows.map((r?: any) => {
      const hit = b && b.rows.find((x?: any) => x.id === r.id);
      return { id: r.id, cells: withVar(r.cells, hit ? hit.cells[4] : null) };
    }),
  };
}

export function baselineOf(project?: any, id?: any, extra?: any) {
  const bags = [extra, project && project.baseline, project && project.ext && project.ext.baseline].filter(Boolean);
  for (const b of bags) {
    if (b.id === id && !b.activities) return b;
    const hit = (b.activities || []).find((x?: any) => x.id === id);
    if (hit) return hit;
  }
  return null;
}

export const RES_GROUPS = [
  'Activity User Defined', 'Assignment Codes', 'Costs', 'Dates', 'Durations', 'Earned Value', 'General',
  'Percent Completes', 'Project Codes', 'Project User Defined', 'Resource Codes', 'Resource User Defined',
  'Units', 'User Defined', 'WBS User Defined',
];

export function resourceGroups(columns?: any) {
  return RES_GROUPS.map((group?: any) => ({ group, columns: (columns || []).filter((c?: any) => c.group === group) }));
}

export function resourceGridMenu() {
  return [{ id: 'columns', key: 'ws.p6bp13b.menu_cols' }];
}

export function columnMoves(pick?: any) {
  const id = pick && pick.id;
  return { right: !!(pick && pick.side === 'available' && id), left: !!(pick && pick.side === 'selected' && id) };
}

export function moveColumn(selected?: any, id?: any, dir?: any) {
  const list = (selected || []).slice();
  if (dir === 'add') return id && !list.includes(id) ? list.concat(id) : list;
  if (dir === 'remove') return list.filter((x?: any) => x !== id);
  const i = list.indexOf(id);
  const j = i + (dir === 'up' ? -1 : dir === 'down' ? 1 : 0);
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = list.slice();
  const [x] = next.splice(i, 1);
  next.splice(j, 0, x);
  return next;
}
