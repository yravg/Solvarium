// XLG-10..12 reports: the report models give the numbers the screens give (F85 health, Dashboard float spread, Assurance DCMA 14 point, F80 scenario
// book, vessel import meta), and the Word / PowerPoint packages are valid OOXML. Synthetic data only (construction demo, a hand-made vessel Gantt).
// Usage: node scripts/test-xlg-reports.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as M from '../src/analysis/xlg/reportModel.js';
import { runHealth, dcmaHealthScore, floatHistogram } from '../src/agent/dcma.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { bookTables } from '../src/workspace/logic/scenarioOps.js';
import { ganttToProject } from '../src/io/xlsxGantt.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok  ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ok  ' + m); };
const sec = (m, h) => m.sections.find(s => s.heading === h);
const kpi = (m, h, l) => sec(m, h).kpis.find(k => k.label === l).value;

const p = E.buildConstruction(), cpm = E.solveCPM(p);

console.log('XLG-10 schedule health = F85 + Dashboard');
{
  const m = M.healthModel({ project: p, cpm }), f = runHealth(p, cpm);
  eq(kpi(m, 'Summary', 'Health score'), dcmaHealthScore(f) + '/100', 'health score = dcmaHealthScore(runHealth) (F85)');
  eq(sec(m, 'Health checks').rows.length, f.length, 'one row per finding of the active set');
  eq(sec(m, 'Health checks').rows.map(r => r[4]), f.map(x => x.ids.length), 'activity count per check = finding ids');
  eq(sec(m, 'Float spread').rows.map(r => r[1]), floatHistogram(p, cpm).map(b => b.count), 'float spread = Dashboard floatHistogram');
  const crit = p.activities.filter(a => cpm.TF[a.id] === 0).length;
  ok(kpi(m, 'Summary', 'Critical activities').startsWith(crit + ' '), 'critical count = zero-float activities (no threshold saved)');
  eq(['Summary', 'Health checks', 'Critical path', 'Float spread', 'Top risks'], m.sections.map(s => s.heading), 'PRD order: score, checks, critical path, float spread, risks');
}

console.log('XLG-10 DCMA 14 point = Assurance runDcma14');
{
  const m = M.dcma14Model({ project: p, cpm }), res = runDcma14(scheduleOf(p, cpm));
  const t = sec(m, 'Metrics');
  eq(t.rows.length, 14, '14 metric rows');
  eq(t.rows.map(r => [r[0], r[2], r[3], r[4], r[5], r[7]]), res.rows.map(r => [r.no, r.num ?? '—', r.den ?? '—', r.fmt, r.thr, r.ids.length]), 'num / denom / value / threshold / count = runDcma14');
  eq([kpi(m, 'Result', 'Pass'), kpi(m, 'Result', 'Fail')], [res.counts.pass, res.counts.fail], 'pass / fail counts');
}

console.log('XLG-10 vessel campaign (synthetic vessel Gantt)');
const sp = (label, start, end, col) => ({ label, start, end, days: Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1, col });
const gantt = { sheetName: 'REV1', warnings: [], meta: { title: 'Synthetic campaign', platforms: [{ code: 'PA', 'CD Date': '2027-01-20' }, { code: 'PB', 'CD Date': '2027-01-10' }] },
  rows: [{ kind: 'vessel', label: 'HLV One', row: 7, spans: [sp('Jacket PA', '2027-01-01', '2027-01-05', 1), sp('Topside PB', '2027-01-08', '2027-01-12', 8), sp('Topside PA', '2027-01-13', '2027-01-14', 13)] },
    { kind: 'vessel', label: 'DSV Two', row: 8, spans: [sp('Hookup PA', '2027-01-15', '2027-01-18', 15)] }] };
const vx = ganttToProject(gantt);
{
  const vp = vx.project, vc = E.solveCPM(vp), m = M.vesselModel({ project: vp, cpm: vc, meta: vx.meta });
  eq(sec(m, 'Vessels').rows, [['HLV One', 12, 3, '2027-01-01', '2027-01-14', 'PA > PB > PA'], ['DSV Two', 4, 1, '2027-01-15', '2027-01-18', 'PA']], 'per vessel: days, bars, first / last date, visits in order');
  eq(sec(m, 'Platforms: NTP vs CD date').rows, [['PA', '2027-01-01', '2027-01-18', '2027-01-20', 2], ['PB', '2027-01-08', '2027-01-12', '2027-01-10', -2]], 'NTP start / finish vs CD date, float in calendar days');
  const pushed = { ...vp, activities: vp.activities.map(a => (a.id === 'HLV-ONE-01' ? { ...a, dur: a.dur + 5 } : a)) };
  const m2 = M.vesselModel({ project: pushed, cpm: E.solveCPM(pushed), meta: vx.meta });
  eq(sec(m2, 'Platforms: NTP vs CD date').rows[1], ['PB', '2027-01-13', '2027-01-17', '2027-01-10', -7], 'a 5-day push moves the NTP dates (CPM on screen, not as-planned)');
}

console.log('XLG-10 scenario comparison = F80 bookTables');
{
  const late = { ...p, activities: p.activities.map((a, i) => (i === 3 ? { ...a, dur: a.dur + 4 } : a)) };
  const entries = [{ name: 'Open schedule', project: p }, { name: 'Late', project: late, base: p.activities }];
  const solve = (q) => { const r = E.solveCPM(q); return { makespan: r.makespan, finish: 'day ' + r.makespan, critical: p.activities.filter(a => r.TF[a.id] === 0).length, cost: null }; };
  const m = M.scenarioModel({ entries, solve }), [sum] = bookTables(entries, solve);
  eq(sec(m, 'Summary').rows.map(r => [r[0], r[2], r[3]]), sum.rows.slice(1).map(r => [r[0], r[6], r[7]]), 'finish / change per scenario = scenario book Summary');
  ok(sec(m, 'Changes').rows.length === 1, 'one edit listed');
}

// XML well-formedness without a dependency: one root, every tag closed in order, quoted attributes, known entities, every prefix declared
function xmlError(s) {
  const body = s.replace(/^<\?xml[^?]*\?>/, ''), stack = [], ns = [new Set(['xml'])], tag = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|([^<]+)|(<)/g;
  let m, roots = 0, at = 0;
  while ((m = tag.exec(body))) {
    if (m.index !== at) return 'junk at ' + at; at = tag.lastIndex;
    if (m[6]) return 'bad tag at ' + m.index;
    if (m[5] != null) { if (!stack.length && m[5].trim()) return 'text outside root'; if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(m[5])) return 'bad entity'; continue; }
    const [, close, name, attrs, self] = m, pre = name.includes(':') ? name.split(':')[0] : null;
    if (close) { if (stack.pop() !== name) return 'mismatched </' + name + '>'; ns.pop(); continue; }
    if (!stack.length && roots++) return 'two roots';
    const mine = new Set(ns[ns.length - 1]); for (const a of attrs.matchAll(/xmlns:([\w.-]+)=/g)) mine.add(a[1]);
    if (pre && !mine.has(pre)) return 'undeclared prefix ' + pre;
    for (const a of attrs.matchAll(/([\w.-]+):[\w.-]+=/g)) if (a[1] !== 'xmlns' && !mine.has(a[1])) return 'undeclared attribute prefix ' + a[1];
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(attrs)) return 'bad entity in attribute';
    if (!self) { stack.push(name); ns.push(mine); }
  }
  return at !== body.length ? 'junk at end' : stack.length ? 'unclosed <' + stack.pop() + '>' : roots === 1 ? null : 'no root';
}
ok(xmlError('<a:b xmlns:a="u"><a:c x="1"/>t &amp; u</a:b>') === null && xmlError('<a><b></a></b>') && xmlError('<p:x/>') && xmlError('<a>&nbsp;</a>'), 'the XML checker accepts good XML and refuses bad');

const { unzipSync, strFromU8 } = await import('fflate');
const RF = await import('../src/workspace/logic/reportFormats.js');
const { toPptx } = await import('../src/io/pptxWrite.js');
const models = [M.healthModel({ project: p, cpm }), M.dcma14Model({ project: p, cpm }), M.vesselModel({ project: vx.project, cpm: E.solveCPM(vx.project), meta: vx.meta })];
const listed = (ct, path) => path.endsWith('.rels') || path.endsWith('.xml') && (ct.includes('PartName="/' + path + '"') || ct.includes('Extension="xml"'));

console.log('XLG-11 Word (.docx) and PDF (print page)');
for (const m of models) {
  const z = unzipSync(RF.toDocx(m)), bad = Object.entries(z).map(([k, v]) => [k, xmlError(strFromU8(v))]).filter(([, e]) => e);
  ok(!bad.length, m.title.split(' · ')[0] + ': every docx part is well-formed XML' + (bad.length ? ' ' + JSON.stringify(bad) : ''));
  const doc = strFromU8(z['word/document.xml']), ct = strFromU8(z['[Content_Types].xml']);
  ok(Object.keys(z).every(k => listed(ct, k)) && ct.includes('/word/document.xml'), 'content types cover every part');
  ok(m.sections.every(s => !s.heading || doc.includes('>' + s.heading.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '<')) && (doc.match(/<w:tbl>/g) || []).length === m.sections.filter(s => s.cols).length, 'one heading per section, one table per tabled section');
  ok(m.sections.filter(s => s.kpis).every(s => s.kpis.every(k => doc.includes(String(k.label)))), 'KPI line carries every KPI');
  const html = RF.toHtml(m);
  ok(/@page\{size:A4/.test(html) && m.sections.every(s => !s.bullets || s.bullets.every(b => html.includes('<li>'))) && (html.match(/<table>/g) || []).length === m.sections.filter(s => s.cols).length, 'print page: A4, tables and bullets');
}
{ const pb = { title: 'T', sections: [{ heading: 'A', cols: ['x'], rows: [[1]] }, { heading: 'B', pageBreak: true, bullets: ['b'] }] };
  ok(RF.documentXml(pb).includes('<w:br w:type="page"/>') && RF.toHtml(pb).includes('<section class="pb">'), 'a page break reaches Word and the print page'); }
{ const old = RF.reportFromRows('Old', [['a', 'b'], [1, 2]]);
  ok(RF.documentXml(old).includes('<w:tbl>') && !RF.documentXml(old).includes('<w:br') && !RF.toHtml(old).includes('class="kpi'), 'an existing table-only report writes as before'); }

console.log('XLG-12 PowerPoint (.pptx)');
for (const m of models) {
  const bytes = toPptx(m), z = unzipSync(bytes), parts = Object.keys(z), ct = strFromU8(z['[Content_Types].xml']);
  const bad = parts.map(k => [k, xmlError(strFromU8(z[k]))]).filter(([, e]) => e);
  ok(!bad.length, m.title.split(' · ')[0] + ': every pptx part is well-formed XML' + (bad.length ? ' ' + JSON.stringify(bad) : ''));
  ok(parts.filter(k => k.endsWith('.xml') && k !== '[Content_Types].xml').every(k => ct.includes('PartName="/' + k + '"')), 'content types list every part');
  const slides = parts.filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k));
  eq(slides.length, m.sections.length + 1, 'slide count = sections + 1 (' + slides.length + ')');
  const pres = strFromU8(z['ppt/presentation.xml']), prels = strFromU8(z['ppt/_rels/presentation.xml.rels']);
  ok(/<p:sldSz cx="12192000" cy="6858000"\/>/.test(pres) && (pres.match(/<p:sldId /g) || []).length === slides.length && slides.every(s => prels.includes('Target="' + s.slice(4) + '"')), '16:9, every slide in sldIdLst and the presentation rels');
  const rels = parts.filter(k => k.endsWith('.rels')), missing = rels.flatMap(r => [...strFromU8(z[r]).matchAll(/Target="([^"]+)"/g)].map(t => { const base = r.replace(/_rels\/[^/]*\.rels$/, ''), path = new URL(t[1], 'http://x/' + base).pathname.slice(1); return z[path] ? null : r + ' -> ' + path; })).filter(Boolean);
  ok(!missing.length, 'every relationship target exists' + (missing.length ? ' ' + missing.join(', ') : ''));
  const tabled = m.sections.map((s, i) => [s, strFromU8(z['ppt/slides/slide' + (i + 2) + '.xml'])]);
  ok(tabled.every(([s, xml]) => !!s.cols === xml.includes('<a:tbl>') && (!s.kpis || s.kpis.every(k => xml.includes('>' + String(k.value).replace(/&/g, '&amp;') + '<')))), 'tables as a:tbl, KPI boxes carry their values');
  ok(Buffer.from(toPptx(m)).equals(Buffer.from(bytes)), 'same model, same bytes');
}

console.log('F116 Reports window wiring');
{
  const { readFileSync } = await import('node:fs');
  const S = (await import('../src/i18n/ws/xlgrep.json', { with: { type: 'json' } })).default, F = (await import('../src/workspace/features/F116.js')).default;
  const src = readFileSync(new URL('../src/workspace/windows/F116Window.jsx', import.meta.url), 'utf8');
  eq(Object.keys(S.id), Object.keys(S.en), 'en and id carry the same keys');
  const used = [...new Set([...src.matchAll(/'ws\.xlgrep\.(\w*[a-z0-9])'/g)].map(m => 'ws.xlgrep.' + m[1]))], dyn = ['t_', 'd_'].flatMap(p => ['health', 'dcma14', 'vessel', 'scenario'].map(k => 'ws.xlgrep.' + p + k));
  ok([...used, ...dyn].every(k => S.en[k]), 'every string the window reads exists');
  ok(F.id === 'F116' && F.stories.join() === 'XLG-10,XLG-11,XLG-12' && /f116-docx/.test(src) && /f116-pdf/.test(src) && /f116-pptx/.test(src) && /role="radiogroup"/.test(src), 'descriptor F116, Word / PDF / PowerPoint buttons, type cards as a radio group');
}

console.log(`\n${n} checks passed`);
