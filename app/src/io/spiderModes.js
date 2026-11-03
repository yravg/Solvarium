// Spider Modes (the `layouts` table of a .sprj or Spider JSON export) -> Gantt layouts + pane widget descriptions (PRD DSH-M01..M03). Pure.
//
//   importModes(layoutsRows) -> { modes: [{ code, name, gantt: { columns, filters, sort, scale }, panes: [description], unknownBits: [{ pane, field, bit }] }],
//                                 report: [{ code, becomes: 'Gantt layout' | 'Gantt + panes', panes, result }] }
//
// A Mode's Source is XML: <Project><GantAct> (columns, filter, scale) with <Diags><Diag> panes; each pane's series are <Graph><Source> and
// <SubGraph><Source> lines "P <Kind>:<code>,Field:..,Name:..,Color:..,<flag>:Y". Pane description shape: app/src/dashboard/describe.js.
// The file is untrusted: nothing throws, unmapped kinds / owner types / style bits are kept in query.raw and reported (DSH-M03).
import { parseXML, kid, kidsOf, txt, findAll } from './p6xml.js';

// Series kind -> query.source. Evidence: the two Spider sample projects (34 + 32 Modes, 120 series): CenterCost / Cost on the cost Modes
// (035, 037, 550, 560), CenterRes / Resource on the resource Modes (050, 055, 057, 060, 120), Material on 045, 047, 110, 115 (SpendType I / E
// on a materials schedule), UserField on a user-field pane. No series kind marks cash: the cash Modes (550-570) are cost centres, so they import as 'cost'.
const SOURCE_OF = { CenterCost: 'cost', Cost: 'cost', CenterRes: 'resource', Resource: 'resource', Material: 'material', UserField: 'userfield' };
const CENTRES = ['CenterCost', 'CenterRes'];
// A series with Field and no object (Modes 055, 059) is a project total of that field.
const FIELD_SOURCE = { CostTotal: 'cost', WorkLoadSum: 'resource', Number: 'resource' };
const MEASURE_OF = { WorkLoadSum: 'hours', Number: 'units' };
// Diag MainObjType -> owner type. Evidence: each pane's MainObjCode matched against the sample tables: 0x82000000 = a wbsCont node
// (MainObjIsMain 1 = the level-1 root, i.e. the project; struct_main nodes are phases), 0x83000000 = an obsCont node, 0x02000000 = an activity.
// 0x03000000 (resources) and 0x04000000 (materials) also occur but the description has no such owner: kept in raw, reported.
const OWNER_OF = { [0x82000000]: 'phase', [0x83000000]: 'obs', [0x02000000]: 'activity' };
const CUMULATIVE = 64; // Style bit 64 = cumulative: the one bit confirmed across the sample
// Style bits set on every pane of both samples (87 panes): they never tell two panes apart, so they stay in raw and are not reported.
const EVERY_PANE = [8, 128, 16384, 8388608, 16777216, 33554432, 67108864];
const SPEND = { I: 'income', E: 'expense' };

const yes = (v) => /^(y|yes|1|true)$/i.test(String(v || '').trim());

/** "P CenterCost:c1,Name:a, b,Color:255" -> { type: 'P', pairs: [['CenterCost', 'c1'], ['Name', 'a, b'], ['Color', '255']] } (a comma inside a value stays in it) */
function parseSeries(text) {
  const m = /^(\S+)\s+([\s\S]*)$/.exec(text.trim()), pairs = [];
  for (const part of (m ? m[2] : text).split(',')) {
    const i = part.indexOf(':'), k = part.slice(0, i).trim();
    if (i > 0 && /^\w+$/.test(k)) pairs.push([k, part.slice(i + 1)]);
    else if (pairs.length) pairs[pairs.length - 1][1] += ',' + part;
  }
  return { type: m ? m[1] : '', pairs };
}

/** non-negative integer -> its set bits (safe beyond 2^31, where JS bit operators wrap) */
const bitsOf = (n) => { const out = []; for (let b = 1; b <= n && out.length < 53; b *= 2) if (Math.floor(n / b) % 2) out.push(b); return out; };

/** Windows COLORREF (0x00BBGGRR, Spider's Color) -> '#rrggbb', or null */
const hex = (v) => {
  const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 0xffffff) return null;
  return '#' + [n % 256, Math.floor(n / 256) % 256, Math.floor(n / 65536)].map(x => x.toString(16).padStart(2, '0')).join('');
};

function modeCode(name, used) {
  const m = /\bmod[eo]\s*(\d+)/i.exec(name);
  const base = m ? m[1] : (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'mode');
  let code = base; for (let n = 2; used.has(code); n++) code = base + '-' + n;
  used.add(code);
  return code;
}

function ganttOf(g) {
  const cols = txt(g, 'Columns2').split(/\s+/).filter(Boolean), columns = [];
  for (let i = 0; i < cols.length; i += 3) columns.push({ field: cols[i], width: Number(cols[i + 1]) || 0, flag: Number(cols[i + 2]) || 0 });
  const n = (k) => (txt(g, k) === '' || !Number.isFinite(Number(txt(g, k))) ? null : Number(txt(g, k)));
  return { columns, filters: txt(g, 'Filter') ? [txt(g, 'Filter')] : [], sort: txt(g, 'Sort') || null, scale: { unit: n('ScaleUnit'), begin: n('ScaleBegin'), end: n('ScaleEnd') } };
}

function paneOf(d, id, unknown) {
  const raw = { diag: {}, series: [] };
  for (const k of d.kids) if (!k.kids.length) raw.diag[k.name] = k.text;
  const lines = [...kidsOf(d, 'Graph'), ...kidsOf(d, 'SubGraph')].flatMap(g => kidsOf(g, 'Source').map(s => ({ text: s.text, sub: g.name === 'SubGraph' })));
  const all = lines.map(({ text, sub }) => { const p = parseSeries(text), f = Object.fromEntries(p.pairs); raw.series.push({ text, sub }); return { ...p, f, sub, kind: p.pairs[0] ? p.pairs[0][0] : '', code: p.pairs[0] ? p.pairs[0][1] : '' }; });
  const note = (field, bit) => unknown.push({ pane: id, field, bit });

  for (const field of ['Style', 'Style1']) {
    const t = txt(d, field), n = Number(t);
    if (t === '') continue;
    if (!Number.isSafeInteger(n) || n < 0) { note(field, t); continue; }
    for (const b of bitsOf(n)) if (!(field === 'Style' && (b === CUMULATIVE || EVERY_PANE.includes(b)))) note(field, b);
  }
  const shape = txt(d, 'f_DiagramShape');
  if (shape && !/^(histogram|line)$/i.test(shape)) note('f_DiagramShape', shape);

  const srcOf = (s) => (s.kind === 'Field' ? FIELD_SOURCE[s.code] : SOURCE_OF[s.kind]);
  const mapped = all.filter(srcOf);
  for (const s of all) if (!srcOf(s)) note('series', s.kind === 'Field' ? 'Field:' + s.code : s.kind || s.text);
  if (!mapped.length) return null;

  const query = { source: srcOf(mapped[0]), period: 'day' }; // shortcut: DurPlan (1 on every sample pane) is not decoded, the period stays 'day' and DurPlan sits in raw; decode it once a sample varies it
  const field = mapped.map(s => s.kind === 'Field' ? s.code : s.f.Field).find(x => MEASURE_OF[x]);
  const spends = [...new Set(mapped.map(s => SPEND[String(s.f.SpendType || '').trim().toUpperCase()]).filter(Boolean))];
  if (field) query.measure = MEASURE_OF[field];
  else if (spends.length) query.measure = spends.length > 1 ? 'inout' : spends[0] === 'income' ? 'in' : 'out';
  const centres = mapped.filter(s => CENTRES.includes(s.kind)), objs = mapped.filter(s => s.kind !== 'Field' && !CENTRES.includes(s.kind));
  const ids = [...new Set(mapped.filter(s => s.kind !== 'Field').map(s => s.code))];
  if (centres.length && (objs.length || mapped.some(s => s.sub))) query.split = 'component';
  else if (centres.length && centres.every(s => s.kind === 'CenterCost')) query.split = 'costCentre';
  else if (new Set(objs.map(s => s.code)).size > 1) query.split = 'member';

  const type = Number(txt(d, 'MainObjType')), code = txt(d, 'MainObjCode');
  let owner = OWNER_OF[type];
  if (owner === 'phase') owner = txt(d, 'MainObjIsMain') === '1' ? 'project' : (txt(d, 'MainObjStructCode') || 'struct_main') === 'struct_main' ? 'phase' : 'wbs';
  if (owner) query.owner = code ? { type: owner, id: code } : { type: owner };
  else if (txt(d, 'MainObjType')) note('MainObjType', Number.isSafeInteger(type) ? type : txt(d, 'MainObjType'));
  if (ids.length) query.ids = ids;
  const style = Number(txt(d, 'Style'));
  query.cumulative = (Number.isSafeInteger(style) && style >= 0 && bitsOf(style).includes(CUMULATIVE)) || mapped.some(s => yes(s.f.Inc));
  const base = mapped.some(s => yes(s.f.BaseType)), alap = mapped.some(s => yes(s.f.Alap));
  if (base) query.baseline = 'baseline';
  if (alap) query.alap = true;
  for (const [k, q] of [['WithPlan', 'withPlan'], ['WithFact', 'withFact']]) { const s = mapped.find(x => x.f[k] != null); if (s) query[q] = yes(s.f[k]); }
  if (spends.length === 1) query.spend = spends[0];
  query.raw = raw;

  const form = spends.length ? 'flow' : alap && mapped.some(s => !yes(s.f.Alap)) ? 'banana' : query.split === 'component' ? 'stacked' : base || /^line$/i.test(shape) ? 'line' : 'histogram';
  const options = {}, h = Number(txt(d, 'Height'));
  if (Number.isFinite(h) && h > 0) options.height = h;
  const colors = {}; for (const s of mapped) { const c = hex(s.f.Color), n = (s.f.Name || s.code).trim(); if (c && n && !(n in colors)) colors[n] = c; }
  if (Object.keys(colors).length) options.colors = colors;
  options.followFilters = true;
  return { v: 1, id, title: txt(d, 'ObjName') || (mapped[0].f.Name || '').trim() || id, form, query, options };
}

/** layoutsRows: the Spider `layouts` table rows ({ Code, Name, Source }) */
export function importModes(layoutsRows) {
  const modes = [], report = [], used = new Set();
  for (const row of Array.isArray(layoutsRows) ? layoutsRows : []) {
    if (!row || typeof row !== 'object') continue;
    const name = String(row.Name ?? row.Code ?? '').trim(), code = modeCode(name, used);
    const source = typeof row.Source === 'string' ? row.Source : '';
    const gantt = source ? findAll(parseXML(source), 'GantAct')[0] : null;
    if (!gantt) { report.push({ code, becomes: 'Gantt layout', panes: 0, result: source ? 'skipped: no Gantt layout (GantAct) in the Mode Source' : 'skipped: the Mode has no Source' }); continue; }
    const unknownBits = [], panes = [];
    kidsOf(kid(gantt, 'Diags'), 'Diag').forEach((d, i) => { const p = paneOf(d, code + '-' + (i + 1), unknownBits); if (p) panes.push(p); });
    modes.push({ code, name, gantt: ganttOf(gantt), panes, unknownBits });
    report.push({ code, becomes: panes.length ? 'Gantt + panes' : 'Gantt layout', panes: panes.length, result: unknownBits.length ? 'imported, bits kept' : 'imported' });
  }
  return { modes, report };
}
