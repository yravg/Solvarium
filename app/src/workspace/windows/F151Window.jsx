// F151 Revisions (XLG-233, design board 11): props.cmd 'compare'. Two revisions of the vessel workbook side by side (analysis/xlg/xlgBook.js
// revisionCompare): the base is the linked workbook as imported or another revision file picked here (read only, never changed), the compare
// is the copy Solvarium writes for the schedule on screen. Counts, the changes grouped (moved, duration changed, added, removed) with vessel,
// dates and delta, the milestone (NTP) deltas, and Cell diff: the cells that differ per sheet (logic/xlgView.js changedCells). Add to report keeps
// the counts, the change table and the milestone deltas as report sections (xlgReport.js addSections, key F151) and opens F116 on them.
import React from 'react';
import { Btn, Kpi } from './c08kit.jsx';
import { useLinked, useFacts, gate, val, signed } from './xlgbookkit.jsx';
import { bookFacts, compareSections } from '../logic/xlgBook.js';
import { addSections } from '../logic/xlgReport.js';
import { revisionCompare } from '../../analysis/xlg/xlgBook.js';
import { readBook, changedCells } from '../logic/xlgView.js';
import { serialToIso } from '../../io/xlsxGantt.js';

const side = (f) => ({ bars: f.bars, ntp: f.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) });

export default function F151Window({ api }) {
  const L = useLinked(api), t = L.t, F = useFacts(L);
  const [other, setOther] = React.useState(null), [tab, setTab] = React.useState('list'), [err, setErr] = React.useState('');
  const out = React.useMemo(() => {
    if (!F || F.error) return null;
    try {
      const baseBytes = other ? other.bytes : L.book.raw, base = other ? bookFacts(other.bytes) : F.was;
      const now = readBook(L.written.bytes), cells = changedCells(readBook(baseBytes), now);
      return { cmp: revisionCompare({ base: side(base), compare: side(F.now) }), cells: [...cells].map(([sheet, set]) => ({ sheet, refs: [...set] })).filter(x => x.refs.length) };
    } catch (e) { return { error: e.message || String(e) }; }
  }, [F, other]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = gate(api, L, 'F151', true, F);
  if (g) return g;
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    try { bookFacts(bytes); setOther({ name: f.name, bytes }); setErr(''); } catch (x) { setErr(t('ws.xlgbook.not_vessel', { error: x.message || String(x) })); }
  };
  const d = (s) => serialToIso(s);
  const head = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span>{t('ws.xlgbook.base')} <b data-testid="f151-base">{other ? other.name : t('ws.xlgbook.base_linked', { name: L.book.c.name || '' })}</b></span>
      <label className="c4-btn" style={{ cursor: 'pointer', position: 'relative' }}>{t('ws.xlgbook.pick_rev')}
        <input type="file" accept=".xlsm,.xlsx" onChange={pick} data-testid="f151-file" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
      </label>
      {other ? <button type="button" className="c4-btn" onClick={() => setOther(null)} data-testid="f151-reset">{t('ws.xlgbook.base_back')}</button> : null}
      <span>{t('ws.xlgbook.compare')} <b>{t('ws.xlgbook.compare_now')}</b></span>
      {err ? <span role="alert" className="c4-bad">{err}</span> : null}
    </div>
  );
  if (out.error) return <div className="c4" data-testid="f151" data-help="F151"><div className="c4-body">{head}<span role="alert" className="c4-bad">{t('ws.xlgbook.not_vessel', { error: out.error })}</span></div></div>;
  const { cmp, cells } = out, c = cmp.counts, kind = (n) => F.now.fmt.get(n.sheet + '!' + n.ref);
  const inReport = ((api.ext('F116') || {}).added || []).some(x => x.key === 'F151');
  const toReport = (on) => {
    const r = api.setExt('F116', addSections(api.ext('F116'), 'F151', on ? compareSections(cmp, F.now.fmt) : []), t(on ? 'ws.xlgbook.report_added' : 'ws.xlgbook.report_dropped'));
    if (r && r.ok === false) setErr(r.error || ''); else if (on) api.open('F116', { cmd: 'builder' });
  };
  const group = (kind, list, row) => (list.length ? (
    <section className="c4-sec" data-testid={'f151-g-' + kind}>
      <h4>{t('ws.xlgbook.g_' + kind, { n: list.length })}</h4>
      <table className="c4-tbl"><tbody>{list.map((b, i) => <tr key={i} data-testid="f151-change">{row(b)}</tr>)}</tbody></table>
    </section>
  ) : null);
  return (
    <div className="c4" data-testid="f151" data-help="F151">
      <div className="c4-body">
        {head}
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgbook.r_moved')} value={c.moved} sub={cmp.vessels.map(v => v.moved + ' ' + v.vessel).join(', ')} testid="f151-k-moved" />
          <Kpi label={t('ws.xlgbook.r_duration')} value={c.duration} testid="f151-k-duration" />
          <Kpi label={t('ws.xlgbook.r_added')} value={c.added} testid="f151-k-added" />
          <Kpi label={t('ws.xlgbook.r_removed')} value={c.removed} testid="f151-k-removed" />
          <Kpi label={t('ws.xlgbook.r_ntp')} value={c.ntp} testid="f151-k-ntp" />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn kind="primary" onClick={() => toReport(true)} data-testid="f151-report">{t('ws.xlgbook.add_report')}</Btn>
          {inReport ? <Btn onClick={() => toReport(false)} data-testid="f151-unreport">{t('ws.xlgbook.drop_report')}</Btn> : null}
        </div>
        <div className="c4-tabs" role="tablist" style={{ padding: 0 }}>
          {['list', 'cells'].map(k => <button key={k} type="button" role="tab" className="c4-tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={'f151-tab-' + k}>{t(k === 'list' ? 'ws.xlgbook.changes_n' : 'ws.xlgbook.cell_diff', { n: c.changes })}</button>)}
        </div>
        {tab === 'list' ? (
          <>
            {!c.changes ? <span role="status" className="c4-muted">{t('ws.xlgbook.no_changes')}</span> : null}
            {group('moved', cmp.moved, b => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{signed(b.delta)} d</td></>)}
            {group('duration', cmp.duration, b => <><td>{b.label}</td><td>{b.vessel}</td><td>{b.was} d {'->'} {b.days} d</td><td className="n">{signed(b.delta)} d</td></>)}
            {group('added', cmp.added, b => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{b.days} d</td></>)}
            {group('removed', cmp.removed, b => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{b.days} d</td></>)}
            {group('ntp', cmp.ntp, n => <><td className="c4-mono">{n.sheet}!{n.ref}</td><td>{n.label}</td><td>{val(n.base, kind(n))} {'->'} {val(n.compare, kind(n))}</td><td className="n">{n.delta == null ? '' : signed(n.delta) + ' d'}</td></>)}
          </>
        ) : (
          <table className="c4-tbl" data-testid="f151-cells"><thead><tr><th>{t('ws.xlgbook.sheet')}</th><th className="n">{t('ws.xlgbook.cells_n')}</th><th>{t('ws.xlgbook.cell')}</th></tr></thead>
            <tbody>{cells.map(x => <tr key={x.sheet}><td>{x.sheet}</td><td className="n">{x.refs.length}</td><td className="c4-mono" style={{ wordBreak: 'break-all' }}>{x.refs.slice(0, 40).join(' ')}{x.refs.length > 40 ? ' ...' : ''}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
