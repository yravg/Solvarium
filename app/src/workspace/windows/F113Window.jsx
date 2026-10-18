// F113 TIA wizard (AUD2-D4): pick the updates (windows), the delay events with their fragnets (the TIA screen's event library), the method, run,
// read the completion delta in working and calendar days, the running total and the activities that became critical; export Markdown.
// Reuses analysis/forensics/tia.js (insertFragnets on a copy, the same analysis CPM, MIP 3.6 / 3.7); fragnets are built in the TIA screen.
import React from 'react';
import { TIA_METHOD, methodOf, tiaRun, validateFragnet, tiaReportMd, updateBefore } from '../../analysis/forensics/tia.js';
import { tiaStoreFor } from '../../analysis/forensics/stores.js';
import { prepChain, dataDateIso } from '../../analysis/forensics/rev.js';
import { download } from '../../analysis/forensics/xlsx.js';
import { useVersions } from './F112Window.jsx';
import { useAppRev, Btn, Sec, Chip, Check, Radio, signed, showInGantt } from './c04kit.jsx';

const openTia = (api) => api.app.setState(s => ({ tab: 'forensics', menu: null, sub: { ...s.sub, forensics: 'tia' } }));

export default function F113Window({ api }) {
  useAppRev(api);
  const t = api.t, raw = useVersions(api);
  const events = React.useMemo(() => { try { return tiaStoreFor(api.app.analysisCtx(api.app.renderVals())).events(); } catch { return []; } }, [raw]);
  const chain = React.useMemo(() => (raw ? prepChain(raw) : null), [raw]);
  const [off, setOff] = React.useState({}), [evOff, setEvOff] = React.useState({}), [mode, setMode] = React.useState('sequential'), [into, setInto] = React.useState(0);
  const [run, setRun] = React.useState(null);
  if (!api.project()) return <div className="c4" data-testid="f113"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  if (!chain) return <div className="c4" data-testid="f113"><div className="c4-body"><div className="c4-note">{t('ws.fx2.loading')}</div></div></div>;
  const revs = chain.revs.filter(r => !off[r.key]), evs = events.filter(e => !evOff[e.id]);
  // the update the event goes into: the chosen one (single base), else the latest one on or before the event date
  const check = (ev) => (revs.length ? validateFragnet(revs[mode === 'single' ? Math.min(into, revs.length - 1) : Math.max(0, updateBefore(revs, ev))], ev) : { ok: false, errors: [] });
  const go = () => {
    try { setRun(tiaRun(revs, evs.filter(e => check(e).ok), [], mode, mode === 'single' ? Math.min(into, revs.length - 1) : undefined)); } catch (e) { setRun({ error: (e && e.message) || String(e) }); }
  };
  const md = () => download('tia-report.md', tiaReportMd(run, t('ws.fx2.tia_title')), 'text/markdown');
  return (
    <div className="c4" data-testid="f113">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.tia_title')}</span>
        <Chip testid="f113-method">{TIA_METHOD}</Chip>
        <span className="c4-grow" />
        <Btn onClick={() => openTia(api)} data-testid="f113-build">{t('ws.fx2.tia_build')}</Btn>
      </div>
      <div className="c4-body">
        <Sec title={t('ws.fx2.tia_s1')} testid="f113-updates">
          {chain.skipped.length ? <div className="c4-note c4-warn" role="status">{t('ws.fx2.skipped', { v: chain.skipped.join(', ') })}</div> : null}
          {chain.revs.map(r => <Check key={r.key} checked={!off[r.key]} onChange={(v) => setOff(o => ({ ...o, [r.key]: !v }))} label={r.label} sub={dataDateIso(r)} />)}
        </Sec>
        <Sec title={t('ws.fx2.tia_s2')} testid="f113-events">
          {events.length ? events.map(e => { const c = check(e); return (
            <div key={e.id}>
              <Check checked={!evOff[e.id]} onChange={(v) => setEvOff(o => ({ ...o, [e.id]: !v }))} label={e.id + ' · ' + (e.title || '')} sub={t('ws.fx2.tia_ev_sub', { d: e.date || '', n: ((e.fragnet && e.fragnet.acts) || []).length })} />
              {c.ok ? null : <div className="c4-note c4-warn">{t('ws.fx2.tia_invalid', { v: c.errors.map(x => x.msg).join(' ') })}</div>}
            </div>); }) : <div className="c4-note" data-testid="f113-no-events">{t('ws.fx2.tia_no_events')}</div>}
        </Sec>
        <Sec title={t('ws.fx2.tia_s3')}>
          <Radio stack value={mode} onChange={setMode} testid="f113-mode" options={[{ v: 'sequential', label: t('ws.fx2.tia_mode_37') }, { v: 'single', label: t('ws.fx2.tia_mode_36') }]} />
          {mode === 'single' ? <label className="c4-field">{t('ws.fx2.tia_into')}
            <select value={into} onChange={(e) => setInto(+e.target.value)} data-testid="f113-into">{revs.map((r, i) => <option key={r.key} value={i}>{r.label}</option>)}</select></label> : null}
          <div style={{ marginTop: 8 }}><Btn kind="primary" disabled={!revs.length || !evs.length} onClick={go} data-testid="f113-run">{t('ws.fx2.tia_run')}</Btn></div>
        </Sec>
        {run ? (
          <Sec title={t('ws.fx2.tia_s4')} testid="f113-result" right={run.error ? null : <Btn onClick={md} data-testid="f113-md">{t('ws.fx2.export_md')}</Btn>}>
            {run.error ? <div className="c4-note c4-bad" role="alert">{run.error}</div> : (<>
              <div className="c4-note"><b>{methodOf(run)}</b>. {t('ws.fx2.tia_note')}</div>
              <table className="c4-tbl" data-testid="f113-rows">
                <thead><tr>{['window', 'event', 'into', 'before', 'after', 'wd', 'cd', 'sum', 'crit'].map(k => <th key={k}>{t('ws.fx2.col_' + k)}</th>)}</tr></thead>
                <tbody>{run.rows.map(x => (
                  <tr key={x.ev.id}>
                    <td>{x.window ? 'W' + x.window.n + ' ' + x.window.a + ' → ' + x.window.b : '—'}</td><td>{x.ev.id} {x.ev.title || ''}{x.error ? <div className="c4-note c4-bad">{x.error}</div> : null}</td>
                    <td>{x.into ? x.into.label : '—'}</td><td className="c4-mono">{x.finish ? x.finish.before : '—'}</td><td className="c4-mono">{x.finish ? x.finish.after : '—'}</td>
                    <td className="c4-mono">{x.finish ? signed(x.finish.days) : '—'}</td><td className="c4-mono">{x.finish ? signed(x.finish.cd) : '—'}</td><td className="c4-mono">{signed(x.sum)}</td>
                    <td>{x.crit && x.crit.became.length ? <Btn kind="link" onClick={() => showInGantt(api, x.crit.became.filter(c => !c.fragnet).map(c => c.id))}>{x.crit.became.map(c => c.id).join(', ')}</Btn> : t('ws.fx2.none')}</td>
                  </tr>))}</tbody>
              </table>
            </>)}
          </Sec>) : null}
      </div>
    </div>
  );
}
