// F18 Resource-constrained scheduling options: method, priority field and order, resources to level, run control with a time budget, progress and
// Cancel that keeps the best, what the leveller honours (and what it does not), the script equivalent and Spider's published reference results.
// Runs through logic/levelRun.js on the app's own engines (AIRL on the day grid, Spider RSC on the Spider profile). Saved with the version (ext F18).
import React from 'react';
import { normalizeRcsOptions, rcsMethod, rcsScriptLine, RCS_METHODS, RCS_SUPPORT, levelledResources } from '../logic/calcOptions.js';
import { createRunLog } from '../logic/calcReport.js';
import { peaksOf } from '../logic/calcCommands.js';
import { startLevel } from '../logic/levelRun.js';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { spiderVariableLoad } from '../../io/spider.js';
import { useAppRev, Chip, Btn, Sec, Check, Radio, Tabs, Bar, runKey } from './c04kit.jsx';

// Spider tutorial reference rows (published values, not SchedMate results): scenario, method, priority, finish, days, cost
const CASA_FELIZ = [
  ['s2', 'standard', 'Start [ALAP]', '19/11/2009', 124, 'R$579,234.40'],
  ['s2', 'standard', 'AlapStart', '11/11/2009', 118, 'R$568,928.80'],
  ['s2', 'standard', 'AsapStart desc', '26/11/2009', 129, 'R$576,878.40'],
  ['s3', 'optimization', '—', '30/10/2009', 110, 'R$551,768.00'],
];
const lc = (s) => String(s).toLowerCase().replace(/-/g, '_');

export default function F18Window({ api }) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const profile = app.calcProfile ? app.calcProfile() : 'day', spider = profile === 'spider';
  const src = app.project && app.project.spiderSource;
  const [page, setPage] = React.useState('method');
  const [d, setD] = React.useState(() => {
    const r = normalizeRcsOptions(api.ext('F18'));
    const lv = levelledResources(app.project); // the source is the truth for resources to level
    if (lv) { r.levelRes = {}; for (const [k, on] of Object.entries(lv)) if (!on) r.levelRes[k] = false; }
    return r;
  });
  const [prog, setProg] = React.useState(null);
  const [result, setResult] = React.useState(null);
  const handle = React.useRef(null);
  const set = (patch) => setD(x => ({ ...x, ...patch }));
  const save = (rec = d) => api.setExt('F18', normalizeRcsOptions(rec));
  const m = rcsMethod(d.method, profile);
  const levelNow = () => {
    save();
    setResult(null);
    const log = createRunLog(api.prefs('F10'), runKey(api));
    setProg({ pct: 0, done: 0, total: 0, label: '' });
    handle.current = startLevel(api, d, {
      onProgress: (p) => setProg(p),
      onDone: (run) => { handle.current = null; setProg(null); setResult(run); if (d.showReport && run.status === 'ok') api.open('F44'); },
    }, { log });
  };
  React.useEffect(() => () => { if (handle.current) handle.current.cancel(); }, []);
  const vl = src ? spiderVariableLoad(src) : { n: 0 };
  const counts = src ? { crews: (src.resourcesMults || []).length, skills: (src.resourcesSkills || []).length, resourceCalendars: (src.resources || []).filter(r => r.Calen).length, prior: (src.activities || []).filter(a => parseFloat(a.Prior) > 0).length, variableLoad: vl.n } : {};
  const peaks = React.useMemo(() => peaksOf(app, 'cpm'), [app.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const resRows = spider && src ? (src.resources || []).map(r => ({ id: String(r.Code), name: String(r.Name || r.Code), cap: r.Number })) : (app.project.resources || []).map(r => ({ id: r.id, name: r.name, cap: r.cap }));
  const pages = [{ v: 'method', label: t('ws.rcs.p_method') }, { v: 'general', label: t('ws.rcs.p_general') }, { v: 'prio', label: t('ws.rcs.p_prio') }, { v: 'res', label: t('ws.rcs.p_res') }];
  return (
    <div className="c4" data-testid="f18">
      <div className="c4-head">
        <span className="c4-title">{t('ws.rcs.title')}</span>
        <Chip>{t('ws.opts.prof_' + profile)}</Chip>
        <span className="c4-grow" />
        <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.rcs.budget')}
          <input type="number" min="0.5" step="0.5" style={{ width: 70 }} value={d.budgetMs / 1000} onChange={(e) => set({ budgetMs: Math.round((parseFloat(e.target.value) || 10) * 1000) })} data-testid="f18-budget" /></label>
        <Btn kind="primary" disabled={!m.run || !!prog} onClick={levelNow} data-testid="f18-level">{t('ws.rcs.level_now')} <span className="c4-key">Ctrl+F9</span></Btn>
      </div>
      <Tabs tabs={pages} value={page} onChange={setPage} />
      <div className="c4-body">
        {prog ? (
          <Sec kind="warn" testid="f18-progress">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <b>{t('ws.c4.calculating', { what: t('ws.rcs.m_' + lc(d.method)) })}</b>
              <span className="c4-mono">{t('ws.rcs.progress', { done: prog.done || 0, total: prog.total || '…', best: prog.label || '—' })}</span>
              <span className="c4-grow" />
              <Btn onClick={() => handle.current && handle.current.cancel()} data-testid="f18-cancel">{t('ws.rcs.cancel_keep')}</Btn>
            </div>
            <div style={{ marginTop: 6 }}><Bar pct={prog.pct} /></div>
          </Sec>
        ) : null}
        {result ? (
          <Sec kind={result.status === 'ok' ? 'good' : 'bad'} testid="f18-result">
            {result.status === 'unsupported' ? t('ws.rcs.unsupported') : result.status !== 'ok' ? (result.error || result.status) : t('ws.rcs.result', {
              method: t('ws.rcs.m_' + lc(result.method)) + (result.picked ? ' (' + result.picked + ')' : ''), finish: result.finishText || '—', wd: result.finishWd ?? '—', ms: result.ms ?? '—',
              extra: result.cancelled || result.timedOut ? t('ws.rcs.stopped', { n: result.variantsDone ?? result.iterations ?? '?', total: result.variantsTotal ?? '' }) : '',
            })}
            {result.status === 'ok' ? <> <Btn kind="link" onClick={() => api.open('F44')} data-testid="f18-open-f44">F44</Btn><Btn kind="link" onClick={() => api.open('F10')}>F10</Btn></> : null}
          </Sec>
        ) : null}
        {page === 'method' ? (
          <Sec title={t('ws.rcs.p_method')} testid="f18-methods">
            {RCS_METHODS.map(k => {
              const mm = rcsMethod(k, profile);
              return (
                <label key={k} className="c4-row" style={{ cursor: 'pointer', alignItems: 'flex-start' }} data-testid={'f18-m-' + k}>
                  <input type="radio" checked={d.method === k} onChange={() => set({ method: k })} style={{ marginTop: 3 }} />
                  <div style={{ flex: 1 }}>
                    <b>{t('ws.rcs.m_' + lc(k))}</b> {mm.run ? <Chip kind="good">{mm.run}</Chip> : <Chip kind="na">{t('ws.c4.not_in_engine')}</Chip>}
                    <div className="c4-note">{t('ws.rcs.d_' + lc(k))}</div>
                    <div className="c4-note"><i>{t('ws.rcs.n_' + lc(mm.note))}</i></div>
                  </div>
                </label>
              );
            })}
          </Sec>
        ) : null}
        {page === 'general' ? (<>
          <Sec title={t('ws.rcs.field')} testid="f18-field">
            {spider ? (<>
              <Radio value={d.field} onChange={(v) => set({ field: v })} options={LEVEL_FIELDS.map(v => ({ v, label: t('ws.rcs.f_' + lc(v)) }))} testid="f18-field" />
              <div style={{ height: 8 }} />
              <Radio value={d.direction} onChange={(v) => set({ direction: v })} options={[{ v: 'asc', label: t('ws.rcs.asc') }, { v: 'desc', label: t('ws.rcs.desc') }]} testid="f18-dir" />
            </>) : <div className="c4-note">{t('ws.rcs.day_rule')} <b>{(app.tw && app.tw().rule) || 'LST'}</b> <Btn kind="link" onClick={() => api.open('F19', { page: 'rcs' })}>F19</Btn></div>}
            <div style={{ height: 8 }} />
            <Radio value="forward" onChange={() => {}} options={[{ v: 'forward', label: t('ws.opts.d_fwd') }, { v: 'backward', label: t('ws.opts.d_bwd'), no: true, title: t('ws.c4.not_in_engine') }]} />
          </Sec>
          <Sec title={t('ws.rcs.p_general')}>
            <Check checked={d.createDeps} onChange={(v) => set({ createDeps: v })} label={t('ws.rcs.create_deps')} sub={t('ws.rcs.create_deps_sub')} />
            <Check checked={d.showReport} onChange={(v) => set({ showReport: v })} label={t('ws.rcs.show_report')} testid="f18-show-report" />
            <Check checked={d.showBefore} onChange={(v) => set({ showBefore: v })} label={t('ws.opts.show_before')} />
          </Sec>
          <Sec title={t('ws.rcs.script')} testid="f18-script"><div className="c4-stamp">{rcsScriptLine(d)}</div></Sec>
        </>) : null}
        {page === 'prio' ? (<>
          <Sec title={t('ws.rcs.honours')} testid="f18-honours">
            <table className="c4-tbl"><tbody>
              {Object.entries(RCS_SUPPORT).map(([k, v]) => (
                <tr key={k}><td>{t('ws.rcs.h_' + lc(k))}</td><td>{v === 'yes' ? <Chip kind="good">{t('ws.c4.yes')}</Chip> : <Chip kind="na">{t('ws.c4.not_in_engine')}</Chip>}</td>
                  <td className="c4-muted">{counts[k] != null ? t('ws.rcs.in_file', { n: counts[k] }) : ''}</td></tr>
              ))}
            </tbody></table>
          </Sec>
          <Sec title={t('ws.rcs.p_prio')}><div className="c4-note">{t('ws.rcs.prio_note')}</div></Sec>
        </>) : null}
        {page === 'res' ? (
          <Sec title={t('ws.rcs.p_res')} testid="f18-res">
            <table className="c4-tbl"><thead><tr><th>{t('ws.calc.col_res')}</th><th className="n">{t('ws.calc.col_cap')}</th><th className="n">{t('ws.calc.col_peak_cpm')}</th><th>{t('ws.rcs.res_level')}</th></tr></thead>
              <tbody>{resRows.map(r => {
                const pk = peaks.find(p => p.res === r.id), on = d.levelRes[r.id] !== false;
                return (
                  <tr key={r.id} data-testid={'f18-res-' + r.id}><td><b>{r.id}</b> <span className="c4-muted">{r.name}</span></td><td className="n">{r.cap}</td><td className={'n ' + (pk && pk.peakCpm > (+r.cap || 0) ? 'c4-bad' : '')}>{pk ? pk.peakCpm : '—'}</td>
                    <td><Radio value={on ? 'on' : 'off'} onChange={(v) => set({ levelRes: { ...d.levelRes, [r.id]: v === 'on' ? undefined : false } })}
                      options={[{ v: 'on', label: t('ws.rcs.res_level'), no: !spider && !on }, { v: 'off', label: t('ws.rcs.res_free'), no: !spider, title: spider ? '' : t('ws.rcs.res_day') }]} testid={'f18-lv-' + r.id} /></td></tr>
                );
              })}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{spider ? t('ws.rcs.res_note') : t('ws.rcs.res_day')}</div>
          </Sec>
        ) : null}
        <Sec title={t('ws.rcs.ref')} testid="f18-ref">
          <table className="c4-tbl"><thead><tr><th>Run</th><th>{t('ws.rcs.p_method')}</th><th>{t('ws.rcs.field')}</th><th>Finish</th><th className="n">d</th><th className="n">Cost</th></tr></thead>
            <tbody>{CASA_FELIZ.map((r, i) => <tr key={i}><td>Casa Feliz {r[0]}</td><td>{t('ws.rcs.m_' + r[1])}</td><td>{r[2]}</td><td className="c4-mono">{r[3]}</td><td className="n">{r[4]}</td><td className="n">{r[5]}</td></tr>)}</tbody></table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.rcs.ref_note')} <Btn kind="link" onClick={() => api.open('F41')}>F41</Btn></div>
        </Sec>
      </div>
    </div>
  );
}
