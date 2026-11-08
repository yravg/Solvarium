// G40 · Schedule difference report (ALICE AI-03).
// diffReport(a, b, opts) -> { summary, metrics, changes, markdown }
//
// a and b are revisions, the same shape diffRevisions takes ({ label, project, startDate }).
// opts:
//   settings     field settings forwarded to diffRevisions
//   diff         an existing diffRevisions result; when set, the diff is not run again
//   locale       'en' (default) or 'id'
//   limit        rows kept per key-change section (default 10); the rest read "and N more"
//   finishDays   levelled finish delta the caller already computed (Explore solutions).
//                The CPM finish from the rollup note stays on summary.diffFinishDays.
//   costA, costB, peakA, peakB   figures the caller already has. Left out when unknown.
//
// Counts, the finish note, chips and the duration shift are read off that diff, the same
// object changeListMd renders. This module does not solve CPM and does not re-walk activities.
// No model call. reports/rewrite.js rewords citation-locked findings, a different shape, so
// there is no wording step to fall back from. This text is the report.
import { fmt } from '../../i18n/index.js';
import { diffRevisions } from './diff.js';
import { rowsMd } from './xlsx.js';
import { REPORT_TEXT } from './diffReportStrings.js';

const LIMIT = 10;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r2 = (n) => Math.round(n * 100) / 100;
const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const wdOf = (note) => {
  const m = /([+−-]?)(\d+)\s*wd/.exec(note || '');
  return m ? ((m[1] === '−' || m[1] === '-') ? -1 : 1) * Number(m[2]) : null;
};
const say = (lang, key, vals) => fmt((REPORT_TEXT[lang] || REPORT_TEXT.en)[key] ?? REPORT_TEXT.en[key], vals);
const emptyChanges = () => ({ moved: [], movedMore: 0, added: [], addedMore: 0, removed: [], removedMore: 0, logic: [], logicMore: 0, resources: [], resourcesMore: 0 });
const cap = (rows, limit) => ({ rows: rows.slice(0, limit), more: Math.max(0, rows.length - limit) });
const present = (x) => !!(x && x.project);

function blank(missing, lang) {
  return {
    summary: {
      missing, identical: false, base: '', compare: '', finishDays: null, diffFinishDays: null,
      cost: null, peak: null, criticalPathChanged: false, added: 0, removed: 0, logic: 0, total: 0, durShiftWd: 0,
    },
    metrics: [],
    changes: emptyChanges(),
    markdown: `# ${say(lang, 'title')}\n\n${say(lang, missing === 'both' ? 'missing_both' : 'missing_one')}\n`,
  };
}

export function diffReport(a, b, opts = {}) {
  const lang = opts.locale === 'id' ? 'id' : 'en';
  const limit = opts.limit > 0 ? opts.limit : LIMIT;
  if (!present(a) || !present(b)) return blank(!present(a) && !present(b) ? 'both' : !present(a) ? 'a' : 'b', lang);

  const d = opts.diff || diffRevisions(a, b, opts.settings);
  const fin = d.changes.find(r => r.cat === 'rollup' && r.field === 'Finish');
  const diffFinishDays = fin ? wdOf(fin.note) : 0;
  const givenFinish = num(opts.finishDays);
  const finishDays = givenFinish == null ? diffFinishDays : givenFinish;
  const costA = num(opts.costA), costB = num(opts.costB), peakA = num(opts.peakA), peakB = num(opts.peakB);
  const cost = costA == null || costB == null ? null : r2(costB - costA);
  const peak = peakA == null || peakB == null ? null : r2(peakB - peakA);
  const criticalPathChanged = d.changes.some(r => r.fkey === 'crit');
  const summary = {
    missing: null, identical: d.total === 0, base: d.base, compare: d.compare,
    finishDays, diffFinishDays, cost, peak, criticalPathChanged,
    added: d.chips.added || 0, removed: d.chips.deleted || 0, logic: d.chips.logic || 0,
    total: d.total, durShiftWd: d.durShiftWd,
  };
  const byMove = d.changes.filter(r => r.fkey === 'EF').slice().sort((p, q) => Math.abs(wdOf(q.note) || 0) - Math.abs(wdOf(p.note) || 0) || String(p.id).localeCompare(String(q.id)));
  const moved = cap(byMove, limit);
  const added = cap(d.changes.filter(r => r.cat === 'activities' && r.field === 'Added'), limit);
  const removed = cap(d.changes.filter(r => r.cat === 'activities' && r.field === 'Deleted'), limit);
  const logic = cap(d.changes.filter(r => r.cat === 'relationships' || r.cat === 'lags'), limit);
  const resources = cap(d.changes.filter(r => r.cat === 'resources'), limit);
  const changes = {
    moved: moved.rows, movedMore: moved.more, added: added.rows, addedMore: added.more,
    removed: removed.rows, removedMore: removed.more, logic: logic.rows, logicMore: logic.more,
    resources: resources.rows, resourcesMore: resources.more,
  };

  const metric = (id, label, av, bv, delta) => ({ id, label, a: av, b: bv, delta });
  const metrics = [
    metric('finish', say(lang, 'm_finish'), fin ? fin.a : '—', fin ? fin.b : '—', fin ? fin.note : '0'),
    metric('shift', say(lang, 'm_shift'), '—', '—', signed(d.durShiftWd || 0)),
    metric('added', say(lang, 'm_added'), '—', '—', String(summary.added)),
    metric('removed', say(lang, 'm_removed'), '—', '—', String(summary.removed)),
    metric('logic', say(lang, 'm_logic'), '—', '—', String(summary.logic)),
    metric('crit', say(lang, 'm_crit'), '—', '—', say(lang, criticalPathChanged ? 'crit_changed' : 'crit_same')),
  ];
  if (cost != null) metrics.splice(1, 0, metric('cost', say(lang, 'm_cost'), String(costA), String(costB), signed(cost)));
  if (peak != null) metrics.splice(cost != null ? 2 : 1, 0, metric('peak', say(lang, 'm_peak'), String(peakA), String(peakB), signed(peak)));

  if (summary.identical) {
    return { summary, metrics, changes, markdown: `# ${say(lang, 'title')}\n\n${d.base} → ${d.compare}\n\n${say(lang, 'none')}\n` };
  }

  const out = [`# ${say(lang, 'title')}`, '', `${d.base} → ${d.compare}`, '', `## ${say(lang, 'summary')}`, ''];
  out.push(finishDays ? say(lang, 'finish', { n: signed(finishDays) }) : say(lang, 'finish_same'));
  if (fin && givenFinish != null && givenFinish !== diffFinishDays) out.push(say(lang, 'cpm', { n: fin.note }));
  out.push(cost == null ? say(lang, 'cost_none') : say(lang, 'cost', { n: signed(cost) }));
  out.push(criticalPathChanged ? say(lang, 'crit_yes') : say(lang, 'crit_no'), '');
  out.push(`## ${say(lang, 'metrics')}`, '', rowsMd([[say(lang, 'col_metric'), d.base, d.compare, say(lang, 'col_change')], ...metrics.map(m => [m.label, m.a, m.b, m.delta])]));
  out.push(`## ${say(lang, 'changes')}`, '');
  const table = (rows) => rowsMd([[say(lang, 'col_id'), say(lang, 'col_activity'), say(lang, 'col_field'), d.base, d.compare, say(lang, 'col_note')], ...rows.map(r => [r.id, r.item, r.field, r.a, r.b, r.note])]);
  const section = (title, part) => {
    const n = part.rows.length + part.more;
    out.push(`### ${title} (${n})`, '');
    if (!part.rows.length) { out.push(say(lang, 'none_section'), ''); return; }
    out.push(table(part.rows));
    if (part.more) out.push(say(lang, 'more', { n: part.more }), '');
  };
  section(say(lang, 'moved'), moved);
  section(say(lang, 'added'), added);
  section(say(lang, 'removed'), removed);
  section(say(lang, 'logic'), logic);
  out.push(`### ${say(lang, 'peaks')}`, '', peak == null ? say(lang, 'peak_none') : say(lang, 'peak_line', { n: signed(peak) }), '');
  if (resources.rows.length) out.push(table(resources.rows));
  if (resources.more) out.push(say(lang, 'more', { n: resources.more }), '');
  return { summary, metrics, changes, markdown: out.join('\n') };
}
