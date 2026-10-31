import React, { useEffect, useMemo, useRef, useState } from 'react';
import './quality.css';
import { BENCHMARK } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { maturity } from '../../../analysis/quality/scorecard.js';
import { schemeOf } from './Metrics.jsx';
import { BENCH, SECTORS, CONTRACTORS, THIN, QLABEL, benchValues, entryOf, positionAll, MIN_SET, inSet, fmtV, fmtQ, narrative, scoreBands, loadLibrary, saveLibrary, benchMarkdown, demoLibrary, exportLibrary, importLibrary, sameEntry, addOrReplace, retag } from '../../../analysis/quality/benchmark.js';
import { OFFLINE_BUILD } from '../../../analysis/context.js';
import { openOrgLibrary } from '../../../analysis/quality/benchmarkSync.js';
import { download } from '../../../analysis/quality/xlsx.js';
import { tr } from '../../../i18n/index.js';

// Assurance · Benchmark (Benchmark.dc.html, F33): position this revision against the local library's quartiles.
const RCOLS = '200px 64px minmax(0, 1fr) 150px 120px';
const CCOLS = '128px 56px minmax(0, 1fr) 112px 104px';
const LCOLS = '14px minmax(0, 1fr) 150px 30px 18px';
const QTAG = [['tag ok', null], ['tag', '#2F6B4F'], ['tag warn', null], ['tag bad', null]];
const DOT = ['#2F6B4F', '#2F6B4F', '#C08A1E', '#C2410C'];
const BANDS = [['TOP', '#CFCFCF', '#EEF3EC', '#2F6B4F'], ['SECOND', '#E5E5E5', '#F7F7F7', '#636363'], ['THIRD', '#E4CD98', '#FBF1DA', '#8A6414'], ['BOTTOM', '#EDB9A9', '#FBE9E2', '#B23A20']];
const store = () => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };
const dmy = iso => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
const tagTxt = e => [(e.sector || 'untagged').toLowerCase(), e.contractor ? e.contractor.replace('Main contractor', 'main contr.') : ''].filter(Boolean).join(' · ');

function Bar({ pos, quart }) {
  return (
    <div style={{ position: 'relative', height: 22 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 7, height: 8, borderRadius: 4, display: 'flex', overflow: 'hidden' }}>
        <span style={{ flex: 1, background: '#D6E6DB' }} /><span style={{ flex: 1, background: 'var(--card-2)' }} /><span style={{ flex: 1, background: 'var(--card-2)' }} /><span style={{ flex: 1, background: '#F6D3C6' }} /></div>
      <span style={{ position: 'absolute', left: '25%', top: 4, width: 1, height: 14, background: 'var(--line-2)' }} />
      <span style={{ position: 'absolute', left: '50%', top: 2, width: 2, height: 18, background: 'var(--dim)' }} />
      <span style={{ position: 'absolute', left: '75%', top: 4, width: 1, height: 14, background: 'var(--line-2)' }} />
      {pos == null ? null : <span style={{ position: 'absolute', left: pos + '%', top: 4, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: DOT[quart], border: '2px solid var(--line)', boxSizing: 'border-box', boxShadow: '0 0 0 1px ' + DOT[quart] }} />}
    </div>
  );
}
function Seg({ opts, all, value, onPick }) {
  return <div className="seg" style={{ justifySelf: 'start' }}>{[all, ...opts].map(o => <button key={o} type="button" className={'pill' + ((o === all ? !value : value === o) ? ' on' : '')} onClick={() => onPick(o === all ? null : o)}>{o}</button>)}</div>;
}

// Sector + contractor picker, used by the add form and the tag editor.
function TagForm({ init, label, onSave, onCancel, saveText, testid }) {
  const [t, setT] = useState({ label: init.label || '', sector: init.sector || '', contractor: init.contractor || '' });
  return (
    <div data-testid={testid} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 11.5 }}>
      {label ? <input aria-label={tr('quality.bench_entry_label')} value={t.label} onChange={e => setT({ ...t, label: e.target.value })} style={{ fontSize: 11.5, width: 150 }} /> : null}
      <select aria-label={tr('quality.bench_sector')} value={t.sector} onChange={e => setT({ ...t, sector: e.target.value })} style={{ fontSize: 11 }}>
        <option value="">{tr('quality.bench_untagged')}</option>{SECTORS.map(x => <option key={x} value={x}>{x}</option>)}</select>
      <select aria-label={tr('quality.bench_contractor')} value={t.contractor} onChange={e => setT({ ...t, contractor: e.target.value })} style={{ fontSize: 11 }}>
        <option value="">{tr('quality.bench_untagged')}</option>{CONTRACTORS.map(x => <option key={x} value={x}>{x}</option>)}</select>
      <button className="btn sm" type="button" disabled={label && !t.label.trim()} onClick={() => onSave({ label: t.label.trim(), sector: t.sector || null, contractor: t.contractor || null })}>{saveText}</button>
      <button className="btn ghost sm" type="button" onClick={onCancel}>{tr('quality.bench_cancel')}</button>
    </div>
  );
}

export default function Benchmark({ ctx, compact }) {
  const demo = ctx.isDemo;
  const fixed = demo && !compact; // the Assurance screen shows the artboard fixture; the Validation section always positions live
  const [lib, setLib] = useState(() => (demo ? demoLibrary() : loadLibrary(store())));
  const [filter, setFilter] = useState(demo ? BENCHMARK.filter : { sector: null, contractor: null });
  const [runN, setRunN] = useState(0);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false); // add form open
  const [clash, setClash] = useState(null); // { e, old }: same label + revision already stored
  const [tagging, setTagging] = useState(null); // entry id whose tags are being edited
  const [delId, setDelId] = useState(null); // entry id waiting for delete confirmation
  const fileRef = useRef(null);
  const orgRef = useRef(null); // the organisation library when signed in; null keeps the browser only
  const edited = useRef(false);
  useEffect(() => {
    if (demo) return undefined;
    let live = true;
    openOrgLibrary(store(), { embed: OFFLINE_BUILD }).then(o => {
      if (!live || !o) return;
      orgRef.current = o;
      if (o.entries && !edited.current) { setLib(o.entries); saveLibrary(store(), o.entries); }
      else if (!o.entries) { const mine = loadLibrary(store()); if (mine.length) o.push(mine); }
    });
    return () => { live = false; };
  }, [demo]);
  const setAndSave = next => {
    setLib(next); edited.current = true;
    if (demo) return;
    if (!saveLibrary(store(), next)) ctx.toast(tr('quality.browser_storage_blocked_library_kept'));
    if (orgRef.current) orgRef.current.push(next).then(ok => { if (!ok) ctx.toast(tr('quality.bench_org_save_failed')); });
  };

  const cur = useMemo(() => {
    if (fixed) return null;
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const s = scheduleOf(ctx.project, ctx.cpm);
    return { s, ...benchValues(s, schemeOf(ctx)) };
  }, [fixed, ctx.project, ctx.cpm, runN]);
  if (cur && cur.blocked) return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="benchmark-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_positioned_circular_logic')}</b> {cur.blocked.ids.join(' → ')} → {cur.blocked.ids[0]}.</div></div>;

  const set = lib.filter(e => inSet(e, filter));
  const setName = [filter.sector ? filter.sector.toLowerCase() : tr('quality.all_sectors'), filter.contractor ? filter.contractor.toLowerCase() : tr('quality.any_contractor')].join(' · ');
  const pos = fixed ? null : positionAll(cur.values, set);
  const nar = fixed ? BENCHMARK.narrative : narrative(pos, ctx.meta.rev);
  const K = fixed ? BENCHMARK.kpis : (() => {
    const sc = pos.rows.find(r => r.key === 'score'), m = maturity(sc.v);
    const nm = rs => rs.map(r => r.name.toLowerCase().replace('constraints', 'constr').replace('negative', 'neg')).join(' · ') || 'none';
    return { rev: ctx.meta.rev, sub: `${ctx.meta.name} · DD ${ctx.meta.dataDate}`, n: set.length, set: setName, bottom: pos.bottom.length, bottomSub: nm(pos.bottom), top: pos.top.length, topSub: nm(pos.top),
      score: sc.v == null ? '—' : sc.v.toFixed(1), scoreSub: (m ? m.code : '—') + (sc.q.n ? ` · set P50 ${Math.round(sc.q.p50)} · ${QLABEL[sc.quart].toLowerCase()}` : tr('quality.no_set')) };
  })();
  const rows = BENCH.map(m => {
    if (fixed) { const d = BENCHMARK.rows[m.key]; return { m, v: d.v, p: d.p, pos: d.pos, quart: d.quart, note: BENCHMARK.notes[m.key] }; }
    const r = pos.rows.find(x => x.key === m.key), c = cur.counts;
    const note = { hard: `${c.hard} of ${c.pop} incomplete`, neg: `${c.neg} of ${c.pop} incomplete`, float: `${c.float} of ${c.pop} · TF > 44 wd` }[m.key];
    return { m, v: fmtV(m, r.v), p: fmtQ(m, r.q), pos: r.pos, quart: r.quart, note, verdict: r.verdict };
  });
  const bands = fixed ? BENCHMARK.bands : (() => { const b = scoreBands(set), q = b.q, r = x => Math.round(x); return { n: b.n, total: q.n, lbl: q.n ? ['≥ ' + r(q.p75), r(q.p50) + '–' + r(q.p75), r(q.p25) + '–' + r(q.p50), '< ' + r(q.p25)] : ['—', '—', '—', '—'] }; })();
  const nNote = fixed ? BENCHMARK.nNote : (() => {
    const ns = pos.rows.map(r => [r.name.toLowerCase(), r.q.n]); const lo = ns.filter(x => x[1] !== set.length);
    return tr('quality.every_metric_n', { length: set.length, v1: lo.length ? ' except ' + lo.map(([k, n]) => `${k} n = ${n}`).join(', ') + ' (entries without that value)' : '' });
  })();

  const pick = (k, v) => { if (demo) return ctx.toast(tr('quality.demo_project_comparison_sets_filter_on')); setFilter(f => ({ ...f, [k]: v })); };
  const remove = id => { if (demo) return ctx.toast(tr('quality.demo_library_remove_entries_from_your')); setDelId(null); setAndSave(lib.filter(e => e.id !== id)); ctx.toast(tr('quality.removed_its_values_leave_every_quartile')); };
  const addRev = () => {
    if (demo) return ctx.toast(tr('quality.demo_project_add_revisions_from_your'));
    setAdding(true);
  };
  const submitAdd = (t) => {
    const e = entryOf(cur.s, { label: t.label, rev: ctx.meta.rev, sector: t.sector, contractor: t.contractor, scheme: schemeOf(ctx) });
    setAdding(false);
    const old = sameEntry(lib, e.label, e.rev);
    if (old) return setClash({ e, old });
    setAndSave(addOrReplace(lib, e)); ctx.toast(tr('quality.added_derived_values_only', { rev: ctx.meta.rev }));
  };
  const resolveClash = (how) => {
    const c = clash; setClash(null);
    if (how === 'replace') { setAndSave(addOrReplace(lib, c.e, c.old.id)); ctx.toast(tr('quality.bench_replaced', { label: c.e.label, rev: c.e.rev })); }
    else if (how === 'new') { setAndSave(addOrReplace(lib, c.e)); ctx.toast(tr('quality.added_derived_values_only', { rev: c.e.rev })); }
  };
  const saveTags = (id, t) => { setTagging(null); setAndSave(retag(lib, id, t)); };
  const seed = () => { setAndSave([...lib, ...demoLibrary()]); ctx.toast(tr('quality.demo_library_loaded_22_synthetic_entries')); };
  const exportLib = () => download('benchmark-library.json', exportLibrary(lib), 'application/json');
  const importLib = e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (demo) return ctx.toast(tr('quality.demo_library_remove_entries_from_your'));
    f.text().then(t => {
      const inc = importLibrary(t), have = new Set(lib.map(x => x.id));
      const add = inc.filter(x => !have.has(x.id));
      setAndSave([...lib, ...add]); ctx.toast(tr('quality.library_imported', { n: add.length }));
    }).catch(err => ctx.toast(tr('quality.import_refused', { message: err.message })));
  };
  const md = () => { if (demo) return ctx.toast(tr('quality.demo_project_export_the_benchmark_from')); download('benchmark-' + (ctx.meta.name || 'project').replace(/\W+/g, '-') + '.md', benchMarkdown(pos, nar, { rev: ctx.meta.rev, name: ctx.meta.name, set: setName }), 'text/markdown'); };
  const shown = more ? lib : lib.slice(0, 8);
  const hiddenInSet = lib.slice(8).filter(e => inSet(e, filter)).length;
  const thin = set.length < THIN;

  const clashBox = clash ? (
    <div role="alertdialog" data-testid="bench-replace" style={{ padding: '6px 8px', margin: '6px 0', border: '1px solid var(--warn-line)', borderRadius: 6, background: 'var(--card)', fontSize: 11.5, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <span>{tr('quality.bench_replace_prompt', { label: clash.e.label, rev: clash.e.rev, added: dmy(clash.old.added) })}</span>
      <button className="btn sm" type="button" onClick={() => resolveClash('replace')}>{tr('quality.bench_replace')}</button>
      <button className="btn ghost sm" type="button" onClick={() => resolveClash('new')}>{tr('quality.bench_add_as_new')}</button>
      <button className="btn ghost sm" type="button" onClick={() => resolveClash(null)}>{tr('quality.bench_cancel')}</button>
    </div>
  ) : null;

  // Validation tab section (T-55-01): one column, plain verdict per metric, no percentiles under MIN_SET projects.
  if (compact) {
    const VT = { better: tr('quality.verdict_better'), typical: tr('quality.verdict_typical'), worse: tr('quality.verdict_worse'), below: tr('quality.verdict_below'), within: tr('quality.verdict_within'), above: tr('quality.verdict_above') };
    const VC = { better: '#2F6B4F', typical: '#636363', worse: '#C2410C', below: '#8A6414', within: '#2F6B4F', above: '#8A6414' };
    return (
      <div className="anq panel" data-testid="benchmark-section" style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}>
          <span className="lbl">{tr('quality.bench_section')}</span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.of', { length: set.length, length_: lib.length })} · {setName}</span>
          <div style={{ flexGrow: 1 }} />
          <button className="btn ghost sm" type="button" data-testid="bench-export" onClick={exportLib}>{tr('quality.export')}</button>
          <button className="btn sm" type="button" data-testid="bench-add" onClick={addRev}>{tr('quality.bench_add_this')}</button>
        </div>
        {adding || clash ? <div style={{ padding: '0 14px' }}>{adding ? <TagForm init={{ label: ctx.meta.name, sector: filter.sector, contractor: filter.contractor }} label saveText={tr('quality.add_revision')} testid="bench-add-form" onSave={submitAdd} onCancel={() => setAdding(false)} /> : null}{clashBox}</div> : null}
        {!pos.enough ? (
          <div data-testid="bench-not-enough" style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-2)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span>{tr('quality.bench_not_enough', { n: set.length, min: MIN_SET })}</span>
            <button className="btn sm" type="button" onClick={addRev}>{tr('quality.bench_add_this')}</button>
            {!lib.length ? <button className="btn ghost sm" type="button" data-testid="bench-seed" onClick={seed}>{tr('quality.use_demo_library_22_synthetic_entries')}</button> : null}
          </div>
        ) : (
          <div style={{ padding: '4px 14px 8px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: CCOLS, gap: 10, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}>
              <span className="th">{tr('quality.metric_direction')}</span><span className="th">{K.rev}</span>
              <div style={{ position: 'relative', height: 14 }}><span className="th" style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>P25</span><span className="th" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: 'var(--text-2)' }}>P50</span><span className="th" style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>P75</span></div>
              <span className="th">P25 · P50 · P75</span><span className="th">{tr('quality.verdict')}</span></div>
            {rows.map((r, i) => (
              <div key={r.m.key} style={{ display: 'grid', gridTemplateColumns: CCOLS, gap: 10, alignItems: 'center', height: 36, ...(i < rows.length - 1 ? { borderBottom: '1px solid var(--line)' } : {}) }} data-testid={'bench-' + r.m.key}>
                <span style={{ fontSize: 12, fontWeight: r.m.key === 'score' ? 700 : 600 }}>{r.m.name}</span>
                <b className="mono" style={{ fontSize: 12 }}>{r.v}</b>
                <Bar pos={r.pos} quart={r.quart} />
                <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{r.p}</span>
                <span data-testid="bench-verdict" data-verdict={r.verdict || ''} style={{ fontSize: 11.5, fontWeight: 600, color: VC[r.verdict] || 'var(--muted)' }}>{r.verdict ? VT[r.verdict] : '—'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="anq" data-testid="benchmark-screen" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 440px', gap: 10, minHeight: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
          <div className="kpi"><span className="lbl">{tr('quality.positioned')}</span><span className="v">{K.rev}</span><span className="d">{K.sub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.comparison_set')}</span><span className="v">{K.n}<small>{tr('quality.schedules')}</small></span><span className="d">{K.set}{thin && !demo ? ' · thin' : ''}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.bottom_quartile')}</span><span className="v" style={{ color: 'var(--bad-ink)' }}>{K.bottom}<small>{tr('quality.of_9')}</small></span><span className="d">{K.bottomSub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.top_quartile')}</span><span className="v" style={{ color: 'var(--ok-ink)' }}>{K.top}<small>{tr('quality.of_9')}</small></span><span className="d">{K.topSub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.overall_score')}</span><span className="v">{K.score}<small>/100</small></span><span className="d">{K.scoreSub}</span></div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
            <button className="btn ink" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(demo ? tr('quality.demo_project_positions_are_the_artboard') : tr('quality.re_positioned_against_schedules', { length: set.length })); }}>{tr('quality.re_position')}</button>
            <button className="btn ghost" type="button" onClick={md}>{tr('quality.benchmark_md')}</button></div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}>
            <span className="lbl">{tr('quality.position_vs_library_9_metrics')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.bar_the_set_split_into_quartiles_dot')}</span><div style={{ flexGrow: 1 }} />
            <span className="mono" style={{ fontSize: 10, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 7, borderRadius: 2, background: '#D6E6DB' }} />{tr('quality.better_end')}<span style={{ width: 14, height: 7, borderRadius: 2, background: '#F6D3C6', marginLeft: 6 }} />{tr('quality.worse_end')}</span></div>
          <div style={{ padding: '4px 14px 6px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 24, borderBottom: '1px solid var(--line)' }}>
              <span className="th">{tr('quality.metric_direction')}</span><span className="th">{K.rev}</span>
              <div style={{ position: 'relative', height: 14 }}><span className="th" style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>P25</span><span className="th" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: 'var(--text-2)' }}>P50</span><span className="th" style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>P75</span></div>
              <span className="th">P25 · P50 · P75</span><span className="th">{tr('quality.quartile')}</span></div>
            {rows.map((r, i) => (
              <div key={r.m.key} style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 45, ...(i < rows.length - 1 ? { borderBottom: '1px solid var(--line)' } : {}) }} data-testid={'bench-' + r.m.key}>
                <div><div style={{ fontSize: 12.5, fontWeight: r.m.key === 'score' ? 700 : 600 }}>{r.m.name}</div><div className="mono" style={{ fontSize: 9.5, color: '#6B6B6B' }}>{r.m.dir === 'lower' ? tr('quality.lower_is_better') : tr('quality.higher_is_better')} · {r.note || r.m.note}</div></div>
                <b className="mono" style={{ fontSize: 13, ...(r.quart === 3 ? { color: '#C2410C' } : {}) }}>{r.v}</b>
                <Bar pos={r.pos} quart={r.quart} />
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{r.p}</span>
                {r.quart == null ? <span className="tag" style={{ justifySelf: 'start' }}>{tr('quality.no_set_2')}</span>
                  : <span className={QTAG[r.quart][0]} style={{ justifySelf: 'start', ...(QTAG[r.quart][1] ? { color: QTAG[r.quart][1] } : {}) }}>{r.quart === 1 ? null : <span className="dot" />}{QLABEL[r.quart]}</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="bench-narrative">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}><span className="lbl">{tr('quality.narrative')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.composed_from_the_positions_above')}</span><div style={{ flexGrow: 1 }} /><span className={'tag ' + (K.bottom ? 'bad' : 'ok')}><span className="dot" />{nar.head}</span></div>
          <div style={{ padding: '9px 14px 11px', fontSize: 12, lineHeight: 1.6, color: 'var(--text-2)' }}>
            {nar.lines.map((l, i) => <React.Fragment key={i}>{l} <span className="cite">{nar.cite}</span>{i < nar.lines.length - 1 ? ' ' : null}</React.Fragment>)}
            <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'var(--muted)' }}>{nar.foot}</span></div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}><span className="lbl">{tr('quality.comparison_set')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.filters_the_library_by_tag')}</span></div>
          <div style={{ padding: '10px 14px 12px', display: 'grid', gridTemplateColumns: '80px minmax(0, 1fr)', gap: '8px 10px', alignItems: 'center' }}>
            <span className="lbl">{tr('quality.sector')}</span><Seg opts={SECTORS} all={tr('quality.all')} value={filter.sector} onPick={v => pick('sector', v)} />
            <span className="lbl">{tr('quality.contractor')}</span><Seg opts={CONTRACTORS} all={tr('quality.any')} value={filter.contractor} onPick={v => pick('contractor', v)} />
            <span className="lbl">{tr('quality.result')}</span><span style={{ fontSize: 12, color: 'var(--text-2)' }} data-testid="bench-result"><b>{tr('quality.of', { length: set.length, length_: lib.length })}</b>{' '}{tr('quality.library_schedules_match_quartiles')}{thin ? <span className="tag warn" style={{ marginLeft: 6 }}><span className="dot" />{tr('quality.thin_set')}</span> : null}</span>
            <span /><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('quality.a_set_under_schedules_is_flagged_thin', { THIN })}</span>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }} data-testid="bench-library">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}><span className="lbl">{tr('quality.library')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.schedules_2', { length: lib.length })}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" data-testid="bench-import" onClick={() => fileRef.current && fileRef.current.click()}>{tr('quality.import')}</button>
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={importLib} />
            <button className="btn ghost sm" type="button" onClick={exportLib}>{tr('quality.export')}</button><button className="btn sm" type="button" onClick={addRev}>{tr('quality.add_revision')}</button></div>
          <div style={{ padding: '10px 14px 4px' }}>
            <div className="lbl" style={{ marginBottom: 6 }}>{tr('quality.quartiles_based_on_overall_score_n', { total: bands.total })}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {BANDS.map(([t, bd, bg, fg], i) => (
                <div key={t} style={{ border: '1px solid ' + bd, borderRadius: 8, padding: '6px 8px', background: bg }} data-testid={'bench-band-' + i}>
                  <span className="mono" style={{ fontSize: 9.5, color: fg }}>{t}</span><br /><b style={{ fontSize: 15 }}>{bands.n[i]}</b><span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{' '}{tr('quality.schedules')}</span><br /><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{bands.lbl[i]}</span></div>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)', marginTop: 5 }}>{nNote}</div>
          </div>
          <div style={{ padding: '6px 14px 0', display: 'flex', flexDirection: 'column', overflow: 'auto', minHeight: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><span /><span className="th">{tr('quality.entry')}</span><span className="th">{tr('quality.tags')}</span><span className="th">{tr('quality.score')}</span><span /></div>
            {adding ? <TagForm init={{ label: ctx.meta.name, sector: filter.sector, contractor: filter.contractor }} label saveText={tr('quality.add_revision')} testid="bench-add-form" onSave={submitAdd} onCancel={() => setAdding(false)} /> : null}
            {clashBox}
            {shown.map(e => {
              const on = inSet(e, filter);
              if (tagging === e.id) return <TagForm key={e.id} init={e} saveText={tr('quality.bench_save_tags')} testid="bench-tag-form" onSave={t => saveTags(e.id, t)} onCancel={() => setTagging(null)} />;
              if (delId === e.id) return (
                <div key={e.id} role="alertdialog" data-testid="bench-delete-confirm" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minHeight: 30, borderBottom: '1px solid var(--line)', fontSize: 11.5 }}>
                  <span>{tr('quality.bench_delete_prompt', { label: e.label, rev: e.rev })}</span>
                  <button className="btn sm" type="button" onClick={() => remove(e.id)}>{tr('quality.bench_delete')}</button>
                  <button className="btn ghost sm" type="button" onClick={() => setDelId(null)}>{tr('quality.bench_cancel')}</button>
                </div>
              );
              return (
                <div key={e.id} style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', minHeight: 30, padding: '2px 0', borderBottom: '1px solid var(--line)', fontSize: 12, ...(on ? {} : { color: 'var(--muted)' }) }} data-testid="bench-entry">
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: on ? 'var(--ok)' : 'var(--track)' }} />
                  <span style={{ lineHeight: 1.25 }}><b>{e.label}</b> <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{e.rev} · {on ? 'added ' + dmy(e.added) : tr('quality.not_in_set')}</span></span>
                  <span className="mono" role="button" tabIndex={0} title={tr('quality.bench_edit_tags')} data-testid="bench-tags" style={{ fontSize: 10.5, color: 'var(--muted)', cursor: 'pointer', textDecoration: 'underline dotted', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={() => (demo ? ctx.toast(tr('quality.demo_library_remove_entries_from_your')) : setTagging(e.id))}>{tagTxt(e)}</span>
                  <span className="mono" style={{ fontSize: 11 }}>{e.values.score == null ? '—' : Math.round(e.values.score)}</span>
                  <button className="btn ghost sm" type="button" title={tr('quality.remove_from_the_library')} style={{ padding: '0 5px' }} onClick={() => (demo ? remove(e.id) : setDelId(e.id))}>×</button>
                </div>
              );
            })}
            {lib.length > 8 && !more ? <div className="mono lnk" style={{ fontSize: 10.5, color: 'var(--muted)', padding: '6px 0', cursor: 'pointer' }} onClick={() => setMore(true)}>{tr('quality.more_of_them_in_the_set', { v0: lib.length - 8, hiddenInSet })}</div> : null}
            {!lib.length ? <div style={{ padding: '10px 0', fontSize: 12, color: 'var(--muted)' }}>{tr('quality.the_library_is_empty_add_this_revision')}{' '}<button className="btn ghost sm" type="button" onClick={seed}>{tr('quality.use_demo_library_22_synthetic_entries')}</button></div> : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ padding: '8px 14px 10px', borderTop: '1px solid var(--line)', fontSize: 10.5, lineHeight: 1.45, color: 'var(--muted)' }}><b style={{ color: 'var(--text-2)' }}>{tr('quality.derived_values_only')}</b>{' '}{tr('quality.each_entry_stores_its_nine_metric')}</div>
        </div>
      </div>
    </div>
  );
}
Benchmark.caption = () => <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.position_this_revision_against_past')}</span>;
