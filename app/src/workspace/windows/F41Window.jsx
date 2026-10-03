// F41 Levelling benchmark vs Spider: SchedMate's levelling against stored Spider results with tolerances (synthetic RSC exports and the open project
// through spiderParity.js, Casa Feliz from the user's own file, the PSPLIB invariants), the goal meter of G2, the days strip, CSV and Markdown.
import React from 'react';
import { benchSynthetic, benchOpenProject, benchCasaFeliz, benchPsplib, goalMeter, benchCsv, benchMarkdown, SYNTHETIC_RSC } from '../logic/levelBench.js';
import { spiderToProject } from '../../io/spider.js';
import { useAppRev, useJ227, Chip, Btn, Sec, signed } from './c04kit.jsx';

const lc = (s) => String(s).toLowerCase();
const RCS = ['standard', 'advanced', 'optimization', 'optimizationplus'];
const BENCH = ['cpm', 'alapstart', 'asapstartdesc', 'hammockcost', 'hammockcostopt'];
const RES_KIND = { pass: 'good', within: 'good', fail: 'bad', skip: 'na' };

export default function F41Window({ api }) {
  const t = api.t, app = api.app, rev = useAppRev(api);
  const j = useJ227(api);
  const [casa, setCasa] = React.useState(null); // { name, project, scen }
  const [scen, setScen] = React.useState('s2');
  const [stamp, setStamp] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const rows = React.useMemo(() => {
    const open = benchOpenProject(app.project);
    return [...benchSynthetic(), ...(open ? [open] : []), ...benchCasaFeliz(casa && casa.project, casa && casa.scen), ...benchPsplib({ tests: app.state.tests || [], j227: j })];
  }, [rev, casa, j, stamp, app.state.tests]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = goalMeter(rows);
  const label = (r) => (RCS.includes(lc(r.method)) ? t('ws.rcs.m_' + lc(r.method)) : BENCH.includes(lc(r.method)) ? t('ws.bench.m_' + lc(r.method)) : r.method);
  const noteTxt = (r) => (r.note === 'fixture' ? t('ws.bench.n_fixture') : r.note === 'cost' ? t('ws.bench.n_cost') : r.note || '');
  const load = (file) => {
    if (!file) return;
    file.text().then(text => {
      const { project } = spiderToProject(text);
      setCasa({ name: file.name, project, scen }); setMsg('');
    }).catch(e => setMsg(String((e && e.message) || e)));
  };
  const useOpen = () => { if (app.project && app.project.spiderSource) setCasa({ name: app.project.name, project: app.project, scen }); };
  const copy = (text) => { try { navigator.clipboard.writeText(text).then(() => setMsg(t('ws.bench.copied')), () => setMsg(t('ws.bench.copied'))); } catch { setMsg(text.slice(0, 80)); } };
  const maxDays = Math.max(1, ...rows.flatMap(r => [r.spider.days || 0, r.ours.days || 0]));
  const barRows = rows.filter(r => r.spider.days && r.ours.days != null);
  return (
    <div className="c4" data-testid="f41">
      <div className="c4-head">
        <span className="c4-title">{t('ws.bench.title')}</span>
        <Chip kind={m.met ? 'good' : 'bad'} testid="f41-goal">{t(m.met ? 'ws.bench.goal_met' : 'ws.bench.goal_not')}</Chip>
        <span className="c4-grow" />
        {msg ? <span className="c4-sub">{msg}</span> : null}
        <Btn kind="primary" onClick={() => setStamp(Date.now())} data-testid="f41-run">{t('ws.bench.run')}</Btn>
        <Btn onClick={() => copy(benchMarkdown(rows, m))} data-testid="f41-md">{t('ws.bench.md')}</Btn>
        <Btn kind="link" onClick={() => app.downloadText && app.downloadText('levelling-vs-spider.csv', benchCsv(rows), 'text/csv')}>{t('ws.bench.csv')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-grid">
          <Sec title={t('ws.bench.goal')} kind={m.met ? 'good' : 'bad'} testid="f41-meter">
            <div style={{ fontSize: 26, fontWeight: 700, fontFamily: 'var(--font-mono)' }} data-testid="f41-score">{m.pass + m.within} / {m.evaluated} <span style={{ fontSize: 14 }}>{m.pct} %</span></div>
            <div className="c4-note">{t('ws.bench.within', { n: m.pass + m.within, m: m.evaluated, pct: m.pct, skip: m.skip })}</div>
            {m.worst ? <div className="c4-note">{t('ws.bench.worst', { pct: signed(m.worst.pct, 1), id: m.worst.id })}</div> : null}
            <div className="c4-note"><b>{t('ws.bench.rule')}</b></div>
          </Sec>
          <Sec title={t('ws.bench.fixtures')} testid="f41-fixtures">
            <div className="c4-row"><Chip kind="good">ok</Chip>{t('ws.bench.fx_syn', { n: SYNTHETIC_RSC.length })}</div>
            <div className="c4-row"><Chip kind={j ? 'good' : 'na'}>{j ? 'ok' : '…'}</Chip>{t('ws.bench.fx_psplib')}</div>
            <div className="c4-row" style={{ flexWrap: 'wrap' }}><Chip kind={casa ? 'good' : 'na'}>{casa ? 'ok' : t('ws.c4.skip')}</Chip>{casa ? t('ws.bench.fx_loaded', { name: casa.name, scen: casa.scen }) : t('ws.bench.fx_casa')}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
              <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.bench.scenario')}
                <select value={scen} onChange={(e) => { setScen(e.target.value); if (casa) setCasa({ ...casa, scen: e.target.value }); }} data-testid="f41-scen">{['s1', 's2', 's3'].map(s => <option key={s} value={s}>{s}</option>)}</select></label>
              <input type="file" accept=".json" onChange={(e) => load(e.target.files && e.target.files[0])} data-testid="f41-file" style={{ fontSize: 11 }} />
              {app.project && app.project.spiderSource ? <Btn kind="link" onClick={useOpen}>{t('ws.bench.fx_open')}</Btn> : null}
            </div>
          </Sec>
        </div>
        <Sec title={t('ws.bench.cmp') + ' · ' + rows.length} testid="f41-table">
          <table className="c4-tbl">
            <thead>
              <tr><th>#</th><th>{t('ws.bench.c_set')}</th><th>{t('ws.bench.c_method')}</th><th colSpan={3}>{t('ws.bench.c_spider')}</th><th colSpan={2}>{t('ws.bench.c_ours')}</th><th className="n">{t('ws.bench.c_delta')}</th><th>{t('ws.bench.c_tol')}</th><th>{t('ws.bench.c_res')}</th></tr>
              <tr><th /><th /><th /><th>{t('ws.bench.c_date')}</th><th className="n">{t('ws.bench.c_days')}</th><th className="n">{t('ws.bench.c_cost')}</th><th>{t('ws.bench.c_date')}</th><th className="n">{t('ws.bench.c_days')}</th><th /><th /><th /></tr>
            </thead>
            <tbody>{rows.map((r, i) => {
              const d = r.spider.days && r.ours.days != null ? Math.round((r.ours.days - r.spider.days) * 100) / 100 : null;
              return (
                <tr key={r.id} data-testid={'f41-row-' + r.id}>
                  <td className="n">{i + 1}</td><td>{r.set}</td><td><b>{label(r)}</b>{noteTxt(r) ? <div className="c4-key">{noteTxt(r)}</div> : null}</td>
                  <td className="c4-mono">{r.spider.date || '—'}</td><td className="n">{r.spider.days ?? '—'}</td><td className="n">{r.spider.cost != null ? 'R$' + r.spider.cost.toLocaleString('en-GB', { minimumFractionDigits: 2 }) : '—'}</td>
                  <td className="c4-mono">{r.ours.date || '—'}</td><td className="n"><b>{r.ours.days ?? '—'}</b></td>
                  <td className={'n ' + (d > 0 ? 'c4-bad' : d < 0 ? 'c4-good' : '')}>{d == null ? '—' : signed(d, 2)}</td>
                  <td className="c4-note">{t('ws.bench.t_' + lc(r.tol))}</td>
                  <td><Chip kind={RES_KIND[r.result]} testid={'f41-res-' + r.id}>{t('ws.bench.r_' + r.result)}</Chip></td>
                </tr>
              );
            })}</tbody>
          </table>
        </Sec>
        <div className="c4-grid">
          <Sec title={t('ws.bench.bars')} testid="f41-bars">
            {barRows.length ? barRows.map(r => (
              <div key={r.id} style={{ margin: '5px 0' }}>
                <div className="c4-key">{r.set} · {label(r)}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="c4-key" style={{ width: 70 }}>Spider</span><div style={{ height: 8, width: (r.spider.days / maxDays * 70) + '%', background: '#C88A2D', borderRadius: 3 }} /><span className="c4-key">{r.spider.days}</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="c4-key" style={{ width: 70 }}>SchedMate</span><div style={{ height: 8, width: (r.ours.days / maxDays * 70) + '%', background: '#14332C', borderRadius: 3 }} /><span className="c4-key">{r.ours.days}</span></div>
              </div>
            )) : <div className="c4-note">—</div>}
          </Sec>
          <Sec title={t('ws.bench.rules')}>
            {['parity', 'bound', 'pct5', 'cost2', 'replay227'].map(k => <div key={k} className="c4-row"><b className="c4-mono" style={{ width: 80 }}>{k}</b><span>{t('ws.bench.t_' + k)}</span></div>)}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.bench.rules_note')}</div>
          </Sec>
        </div>
      </div>
    </div>
  );
}
