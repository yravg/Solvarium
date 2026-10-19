// F116 Reports (XLG-10..12, design board 5): pick a report type, see it as an A4 page, save it as Word, PDF (print) or PowerPoint. The numbers come from the
// report models (analysis/xlg/reportModel.js), which call the functions the screens call: the CPM on screen (api.cpm(), Spider / P6 profile included), the
// active metric set (F85), the vessel import meta and the F80 scenario plans.
import React from 'react';
import { useAppRev, Btn, downloadBytes, printHtml } from './c08kit.jsx';
import * as E from '../../engine/engine.js';
import { bestEffort } from '../../util/safe.js';
import { healthModel, dcma14Model, vesselModel, scenarioModel } from '../../analysis/xlg/reportModel.js';
import { runHealth } from '../../agent/dcma.js';
import { activeScheme } from '../logic/healthView.js';
import { planFor, scenarioEngine } from '../logic/scenarioPlan.js';
import { build, toHtml } from '../logic/reportFormats.js';
import { toPptx, PPTX_MIME } from '../../io/pptxWrite.js';
import { addStrings } from '../../i18n/index.js';
import xlgrep from '../../i18n/ws/xlgrep.js';
addStrings(xlgrep);

const TYPES = ['health', 'dcma14', 'vessel', 'scenario'];

export default function F116Window({ api }) {
  const t = api.t, app = api.app, rev = useAppRev(api);
  const [type, setType] = React.useState('health'), [msg, setMsg] = React.useState('');
  const project = api.project(), cpm = api.cpm(), solved = !!(cpm && cpm.ok);
  const meta = app._custom && project.key === 'custom' ? app._custom.meta : null, hasVessel = !!(meta && meta.layout && meta.layout.vessels && meta.day0);
  const scenarios = app.scenarios || [];
  const off = { vessel: !hasVessel && t('ws.xlgrep.no_vessel'), scenario: !scenarios.length && t('ws.xlgrep.no_scenario') };
  const model = React.useMemo(() => {
    if (!solved || off[type]) return null;
    if (type === 'health') { const scheme = activeScheme(project); return healthModel({ project, cpm, scheme, findings: runHealth(project, cpm, scheme, app.healthOpts ? app.healthOpts() : {}), fmtDate: (d) => app.fmtDate(d) }); }
    if (type === 'dcma14') return dcma14Model({ project, cpm });
    if (type === 'vessel') return vesselModel({ project, cpm, meta });
    // the F80 plans: same engine, same plan per scenario as the Scenarios window and its Excel book
    const engine = scenarioEngine(app), withCal = (p) => (p.calendars ? p : { ...p, calendars: project.calendars });
    const plan = (raw, order) => planFor(app, raw, { engine, order, p: withCal(raw) }).res;
    const entries = [{ name: t('ws.xlgrep.open'), project, res: plan(project, app.order) }, ...scenarios.map(s => ({ name: s.name, creator: s.creator, project: withCal(s.project), base: s.base, res: plan(s.project, s.order) }))];
    const resOf = new Map(entries.map(e => [e.project, e.res]));
    const solve = (p) => { const r = resOf.get(p); let cost = null; try { cost = E.computeCosts(p, r).total; } catch (e) { bestEffort('report: no cost model')(e); } return { makespan: app.span(r), finish: app.fmtDate(E.finishDayOf(r.makespan)), critical: r.critical ? r.critical.size : '', cost }; };
    return scenarioModel({ entries, solve, unit: app.unit() });
  }, [type, rev, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  const html = model ? toHtml(model) : '', base = (app.exportBase ? app.exportBase() : 'schedule') + '-' + type;
  const saveWord = () => { const f = build(model, 'docx', base); downloadBytes(api, f.name, f.bytes, f.mime); setMsg(t('ws.xlgrep.saved', { name: f.name })); };
  const savePptx = () => { const name = base.replace(/[^\w.-]+/g, '_') + '.pptx'; downloadBytes(api, name, toPptx(model), PPTX_MIME); setMsg(t('ws.xlgrep.saved', { name })); };

  return (
    <div className="c4" data-testid="f116" data-help="F116" style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 12, height: '100%' }}>
      <div role="radiogroup" aria-label={t('ws.xlgrep.type')} style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
        {TYPES.map(k => (
          <button key={k} type="button" role="radio" aria-checked={type === k} disabled={!!off[k]} title={off[k] || t('ws.xlgrep.d_' + k)} data-testid={'f116-type-' + k}
            onClick={() => { setType(k); setMsg(''); }}
            style={{ textAlign: 'left', padding: '8px 10px', border: '1px solid ' + (type === k ? '#2F5347' : '#CFC6B2'), borderRadius: 6, background: type === k ? '#EFE8D6' : '#FFF', cursor: off[k] ? 'not-allowed' : 'pointer', opacity: off[k] ? 0.55 : 1 }}>
            <b style={{ display: 'block', fontSize: 12 }}>{t('ws.xlgrep.t_' + k)}</b>
            <span style={{ fontSize: 11, color: '#5C6B60' }}>{off[k] || t('ws.xlgrep.d_' + k)}</span>
          </button>
        ))}
        <Btn kind="primary" onClick={saveWord} disabled={!model} data-testid="f116-docx">{t('ws.xlgrep.word')}</Btn>
        <Btn onClick={() => printHtml(html)} disabled={!model} data-testid="f116-pdf">{t('ws.xlgrep.pdf')}</Btn>
        <Btn onClick={savePptx} disabled={!model} data-testid="f116-pptx">{t('ws.xlgrep.pptx')}</Btn>
        {msg ? <span role="status" data-testid="f116-msg" style={{ fontSize: 11 }}>{msg}</span> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr', gap: 4, minHeight: 0 }}>
        <span style={{ fontSize: 11, color: '#5C6B60' }}>{t('ws.xlgrep.preview')}</span>
        {!solved ? <div role="alert" data-testid="f116-unsolved">{t('ws.xlgrep.unsolved')}</div>
          : <iframe title={t('ws.xlgrep.preview')} srcDoc={html} data-testid="f116-preview" style={{ width: '100%', height: '100%', minHeight: 420, border: '1px solid #CFC6B2', background: '#FFF', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} />}
      </div>
    </div>
  );
}
