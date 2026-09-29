import React, { useMemo, useState } from 'react';
import './quality.css';
import { BENCHMARK } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { maturity } from '../../../analysis/quality/scorecard.js';
import { BENCH, SECTORS, CONTRACTORS, THIN, QLABEL, benchValues, entryOf, positionAll, inSet, fmtV, fmtQ, narrative, scoreBands, loadLibrary, saveLibrary, benchMarkdown, demoLibrary } from '../../../analysis/quality/benchmark.js';
import { download } from '../../../analysis/quality/xlsx.js';

// Assurance · Benchmark (Benchmark.dc.html, F33): position this revision against the local library's quartiles.
const RCOLS = '200px 64px minmax(0, 1fr) 150px 120px';
const LCOLS = '14px minmax(0, 1fr) 150px 30px 18px';
const QTAG = [['tag ok', null], ['tag', '#2F6B4F'], ['tag warn', null], ['tag bad', null]];
const DOT = ['#2F6B4F', '#2F6B4F', '#C08A1E', '#D9482B'];
const BANDS = [['TOP', '#B7CFC0', '#EEF3EC', '#2F6B4F'], ['SECOND', '#E0D6C2', '#F6F0E2', '#5C6B60'], ['THIRD', '#E4CD98', '#FBF1DA', '#8A6414'], ['BOTTOM', '#EDB9A9', '#FBE9E2', '#B23A20']];
const store = () => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };
const dmy = iso => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
const tagTxt = e => [(e.sector || 'untagged').toLowerCase(), e.contractor ? e.contractor.replace('Main contractor', 'main contr.') : ''].filter(Boolean).join(' · ');

function Bar({ pos, quart }) {
  return (
    <div style={{ position: 'relative', height: 22 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 7, height: 8, borderRadius: 4, display: 'flex', overflow: 'hidden' }}>
        <span style={{ flex: 1, background: '#D6E6DB' }} /><span style={{ flex: 1, background: '#E8E4D2' }} /><span style={{ flex: 1, background: '#EFE3CB' }} /><span style={{ flex: 1, background: '#F6D3C6' }} /></div>
      <span style={{ position: 'absolute', left: '25%', top: 4, width: 1, height: 14, background: '#B3A88C' }} />
      <span style={{ position: 'absolute', left: '50%', top: 2, width: 2, height: 18, background: '#5C6B60' }} />
      <span style={{ position: 'absolute', left: '75%', top: 4, width: 1, height: 14, background: '#B3A88C' }} />
      {pos == null ? null : <span style={{ position: 'absolute', left: pos + '%', top: 4, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: DOT[quart], border: '2px solid #FBF7EE', boxSizing: 'border-box', boxShadow: '0 0 0 1px ' + DOT[quart] }} />}
    </div>
  );
}
function Seg({ opts, all, value, onPick }) {
  return <div className="seg" style={{ justifySelf: 'start' }}>{[all, ...opts].map(o => <button key={o} type="button" className={'pill' + ((o === all ? !value : value === o) ? ' on' : '')} onClick={() => onPick(o === all ? null : o)}>{o}</button>)}</div>;
}

export default function Benchmark({ ctx }) {
  const demo = ctx.isDemo;
  const [lib, setLib] = useState(() => (demo ? demoLibrary() : loadLibrary(store())));
  const [filter, setFilter] = useState(demo ? BENCHMARK.filter : { sector: null, contractor: null });
  const [runN, setRunN] = useState(0);
  const [more, setMore] = useState(false);
  const setAndSave = next => { setLib(next); if (!demo && !saveLibrary(store(), next)) ctx.toast('Browser storage blocked · library kept for this session only'); };

  const cur = useMemo(() => {
    if (demo) return null;
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const s = scheduleOf(ctx.project, ctx.cpm);
    return { s, ...benchValues(s) };
  }, [demo, ctx.project, ctx.cpm, runN]);
  if (cur && cur.blocked) return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: '#5C6B60' }} data-testid="benchmark-blocked"><b style={{ color: '#B4451F' }}>Not positioned: circular logic.</b> {cur.blocked.ids.join(' → ')} → {cur.blocked.ids[0]}.</div></div>;

  const set = lib.filter(e => inSet(e, filter));
  const setName = [filter.sector ? filter.sector.toLowerCase() : 'all sectors', filter.contractor ? filter.contractor.toLowerCase() : 'any contractor'].join(' · ');
  const pos = demo ? null : positionAll(cur.values, set);
  const nar = demo ? BENCHMARK.narrative : narrative(pos, ctx.meta.rev);
  const K = demo ? BENCHMARK.kpis : (() => {
    const sc = pos.rows.find(r => r.key === 'score'), m = maturity(sc.v);
    const nm = rs => rs.map(r => r.name.toLowerCase().replace('constraints', 'constr').replace('negative', 'neg')).join(' · ') || 'none';
    return { rev: ctx.meta.rev, sub: `${ctx.meta.name} · DD ${ctx.meta.dataDate}`, n: set.length, set: setName, bottom: pos.bottom.length, bottomSub: nm(pos.bottom), top: pos.top.length, topSub: nm(pos.top),
      score: sc.v == null ? '—' : sc.v.toFixed(1), scoreSub: (m ? m.code : '—') + (sc.q.n ? ` · set P50 ${Math.round(sc.q.p50)} · ${QLABEL[sc.quart].toLowerCase()}` : ' · no set') };
  })();
  const rows = BENCH.map(m => {
    if (demo) { const d = BENCHMARK.rows[m.key]; return { m, v: d.v, p: d.p, pos: d.pos, quart: d.quart, note: BENCHMARK.notes[m.key] }; }
    const r = pos.rows.find(x => x.key === m.key), c = cur.counts;
    const note = { hard: `${c.hard} of ${c.pop} incomplete`, neg: `${c.neg} of ${c.pop} incomplete`, float: `${c.float} of ${c.pop} · TF > 44 wd` }[m.key];
    return { m, v: fmtV(m, r.v), p: fmtQ(m, r.q), pos: r.pos, quart: r.quart, note };
  });
  const bands = demo ? BENCHMARK.bands : (() => { const b = scoreBands(set), q = b.q, r = x => Math.round(x); return { n: b.n, total: q.n, lbl: q.n ? ['≥ ' + r(q.p75), r(q.p50) + '–' + r(q.p75), r(q.p25) + '–' + r(q.p50), '< ' + r(q.p25)] : ['—', '—', '—', '—'] }; })();
  const nNote = demo ? BENCHMARK.nNote : (() => {
    const ns = pos.rows.map(r => [r.name.toLowerCase(), r.q.n]); const lo = ns.filter(x => x[1] !== set.length);
    return `every metric n = ${set.length}` + (lo.length ? ' except ' + lo.map(([k, n]) => `${k} n = ${n}`).join(', ') + ' (entries without that value)' : '');
  })();

  const pick = (k, v) => { if (demo) return ctx.toast('Demo project · comparison sets filter on your own projects'); setFilter(f => ({ ...f, [k]: v })); };
  const remove = id => { if (demo) return ctx.toast('Demo library · remove entries from your own library'); setAndSave(lib.filter(e => e.id !== id)); ctx.toast('Removed · its values leave every quartile'); };
  const addRev = () => {
    if (demo) return ctx.toast('Demo project · add revisions from your own projects');
    const e = entryOf(cur.s, { label: ctx.meta.name, rev: ctx.meta.rev, sector: filter.sector, contractor: filter.contractor });
    setAndSave([...lib, e]); ctx.toast('Added ' + ctx.meta.rev + ' · derived values only');
  };
  const seed = () => { setAndSave([...lib, ...demoLibrary()]); ctx.toast('Demo library loaded · 22 synthetic entries'); };
  const exportLib = () => download('benchmark-library.json', JSON.stringify({ format: 'schedmate.benchmark.v1', entries: lib }, null, 2), 'application/json');
  const md = () => { if (demo) return ctx.toast('Demo project · export the benchmark from your own projects'); download('benchmark-' + (ctx.meta.name || 'project').replace(/\W+/g, '-') + '.md', benchMarkdown(pos, nar, { rev: ctx.meta.rev, name: ctx.meta.name, set: setName }), 'text/markdown'); };
  const shown = more ? lib : lib.slice(0, 8);
  const hiddenInSet = lib.slice(8).filter(e => inSet(e, filter)).length;
  const thin = set.length < THIN;

  return (
    <div className="anq" data-testid="benchmark-screen" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 440px', gap: 10, minHeight: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
          <div className="kpi"><span className="lbl">Positioned</span><span className="v">{K.rev}</span><span className="d">{K.sub}</span></div>
          <div className="kpi"><span className="lbl">Comparison set</span><span className="v">{K.n}<small>schedules</small></span><span className="d">{K.set}{thin && !demo ? ' · thin' : ''}</span></div>
          <div className="kpi"><span className="lbl">Bottom quartile</span><span className="v" style={{ color: '#D9482B' }}>{K.bottom}<small>of 9</small></span><span className="d">{K.bottomSub}</span></div>
          <div className="kpi"><span className="lbl">Top quartile</span><span className="v" style={{ color: '#2F6B4F' }}>{K.top}<small>of 9</small></span><span className="d">{K.topSub}</span></div>
          <div className="kpi"><span className="lbl">Overall score</span><span className="v">{K.score}<small>/100</small></span><span className="d">{K.scoreSub}</span></div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
            <button className="btn ink" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(demo ? 'Demo project · positions are the artboard values' : 'Re-positioned against ' + set.length + ' schedules'); }}>Re-position</button>
            <button className="btn ghost" type="button" onClick={md}>↓ Benchmark .md</button></div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px 8px', borderBottom: '1px solid #EAE0CC' }}>
            <span className="lbl">Position vs library · 9 metrics</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>bar = the set split into quartiles; dot = this revision</span><div style={{ flexGrow: 1 }} />
            <span className="mono" style={{ fontSize: 10, color: '#8A8264', display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 7, borderRadius: 2, background: '#D6E6DB' }} />better end<span style={{ width: 14, height: 7, borderRadius: 2, background: '#F6D3C6', marginLeft: 6 }} />worse end</span></div>
          <div style={{ padding: '4px 14px 6px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 24, borderBottom: '1px solid #EAE0CC' }}>
              <span className="th">Metric · direction</span><span className="th">{K.rev}</span>
              <div style={{ position: 'relative', height: 14 }}><span className="th" style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>P25</span><span className="th" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: '#3E4B41' }}>P50</span><span className="th" style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>P75</span></div>
              <span className="th">P25 · P50 · P75</span><span className="th">Quartile</span></div>
            {rows.map((r, i) => (
              <div key={r.m.key} style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 45, ...(i < rows.length - 1 ? { borderBottom: '1px solid #F0E8D8' } : {}) }} data-testid={'bench-' + r.m.key}>
                <div><div style={{ fontSize: 12.5, fontWeight: r.m.key === 'score' ? 700 : 600 }}>{r.m.name}</div><div className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{r.m.dir === 'lower' ? '↓ lower is better' : '↑ higher is better'} · {r.note || r.m.note}</div></div>
                <b className="mono" style={{ fontSize: 13, ...(r.quart === 3 ? { color: '#D9482B' } : {}) }}>{r.v}</b>
                <Bar pos={r.pos} quart={r.quart} />
                <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{r.p}</span>
                {r.quart == null ? <span className="tag" style={{ justifySelf: 'start' }}>no set</span>
                  : <span className={QTAG[r.quart][0]} style={{ justifySelf: 'start', ...(QTAG[r.quart][1] ? { color: QTAG[r.quart][1] } : {}) }}>{r.quart === 1 ? null : <span className="dot" />}{QLABEL[r.quart]}</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="bench-narrative">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px 8px', borderBottom: '1px solid #EAE0CC' }}><span className="lbl">Narrative</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>composed from the positions above</span><div style={{ flexGrow: 1 }} /><span className={'tag ' + (K.bottom ? 'bad' : 'ok')}><span className="dot" />{nar.head}</span></div>
          <div style={{ padding: '9px 14px 11px', fontSize: 12, lineHeight: 1.6, color: '#3E4B41' }}>
            {nar.lines.map((l, i) => <React.Fragment key={i}>{l} <span className="cite">{nar.cite}</span>{i < nar.lines.length - 1 ? ' ' : null}</React.Fragment>)}
            <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: '#8A8264' }}>{nar.foot}</span></div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 8px', borderBottom: '1px solid #EAE0CC' }}><span className="lbl">Comparison set</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>filters the library by tag</span></div>
          <div style={{ padding: '10px 14px 12px', display: 'grid', gridTemplateColumns: '80px minmax(0, 1fr)', gap: '8px 10px', alignItems: 'center' }}>
            <span className="lbl">Sector</span><Seg opts={SECTORS} all="All" value={filter.sector} onPick={v => pick('sector', v)} />
            <span className="lbl">Contractor</span><Seg opts={CONTRACTORS} all="Any" value={filter.contractor} onPick={v => pick('contractor', v)} />
            <span className="lbl">Result</span><span style={{ fontSize: 12, color: '#3E4B41' }} data-testid="bench-result"><b>{set.length} of {lib.length}</b> library schedules match · quartiles recompute on change{thin ? <span className="tag warn" style={{ marginLeft: 6 }}><span className="dot" />thin set</span> : null}</span>
            <span /><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>a set under {THIN} schedules is flagged “thin”</span>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }} data-testid="bench-library">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 8px', borderBottom: '1px solid #EAE0CC' }}><span className="lbl">Library</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>{lib.length} schedules</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={exportLib}>Export</button><button className="btn sm" type="button" onClick={addRev}>＋ Add revision</button></div>
          <div style={{ padding: '10px 14px 4px' }}>
            <div className="lbl" style={{ marginBottom: 6 }}>Quartiles based on · overall score · n = {bands.total}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {BANDS.map(([t, bd, bg, fg], i) => (
                <div key={t} style={{ border: '1px solid ' + bd, borderRadius: 8, padding: '6px 8px', background: bg }} data-testid={'bench-band-' + i}>
                  <span className="mono" style={{ fontSize: 9.5, color: fg }}>{t}</span><br /><b style={{ fontSize: 15 }}>{bands.n[i]}</b><span style={{ fontSize: 10.5, color: '#8A8264' }}> schedules</span><br /><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{bands.lbl[i]}</span></div>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 9.5, color: '#8A8264', marginTop: 5 }}>{nNote}</div>
          </div>
          <div style={{ padding: '6px 14px 0', display: 'flex', flexDirection: 'column', overflow: 'auto', minHeight: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid #EAE0CC' }}><span /><span className="th">Entry</span><span className="th">Tags</span><span className="th">Score</span><span /></div>
            {shown.map(e => {
              const on = inSet(e, filter);
              return (
                <div key={e.id} style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', height: 30, borderBottom: '1px solid #F0E8D8', fontSize: 12, ...(on ? {} : { color: '#8A8264' }) }} data-testid="bench-entry">
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: on ? '#2F6B4F' : '#D8CFBC' }} />
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><b>{e.label}</b> <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>{e.rev} · {on ? 'added ' + dmy(e.added) : 'not in set'}</span></span>
                  <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{tagTxt(e)}</span>
                  <span className="mono" style={{ fontSize: 11 }}>{e.values.score == null ? '—' : Math.round(e.values.score)}</span>
                  <button className="btn ghost sm" type="button" title="Remove from the library" style={{ padding: '0 5px' }} onClick={() => remove(e.id)}>×</button>
                </div>
              );
            })}
            {lib.length > 8 && !more ? <div className="mono lnk" style={{ fontSize: 10.5, color: '#8A8264', padding: '6px 0', cursor: 'pointer' }} onClick={() => setMore(true)}>+ {lib.length - 8} more · {hiddenInSet} of them in the set</div> : null}
            {!lib.length ? <div style={{ padding: '10px 0', fontSize: 12, color: '#8A8264' }}>The library is empty. Add this revision, or <button className="btn ghost sm" type="button" onClick={seed}>Use demo library · 22 synthetic entries</button></div> : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ padding: '8px 14px 10px', borderTop: '1px solid #EAE0CC', fontSize: 10.5, lineHeight: 1.45, color: '#8A8264' }}><b style={{ color: '#3E4B41' }}>Derived values only.</b> Each entry stores its nine metric values, tags, revision label and date added. No activities, logic, dates or names from the schedule are kept. Removing an entry (×) drops its values from every quartile.</div>
        </div>
      </div>
    </div>
  );
}
Benchmark.caption = () => <span style={{ fontSize: 11.5, color: '#8A8264' }}>Position this revision against past schedules in the local library</span>;
