import React, { useState } from 'react';
import { readBook, readActivityUncertainty, readRiskRegister, parseUncertaintyTemplate, parseEventTemplate, sniffAcumen } from '../../../io/acumenRisk.js';
import { acumenKey, loadAcumen, saveAcumen, runAcumen, ACUMEN_FILES } from '../../../analysis/risk/acumenState.js';
import AcumenWorkspace, { day } from './AcumenViews.jsx';
import { tr } from '../../../i18n/index.js';

// Risk · Acumen Risk run (ACC-RISK.1 / .2): the Acumen files of a workbook (Activity Uncertainty and Risk Register Excel exports,
// .uncertaintytemplate, .eventtemplate) on the P6 file's own minute CPM, with Acumen's rules (analysis/risk/acumen.js),
// reported the way the Acumen Risk Executive Briefing does: Deterministic, Mean (Pxx), P0 Best Case, P50, P75, P100 Worst Case, Range.
// The files and the run settings are saved with the project version (acumenState.js) and restored on reload; the result is
// re-run. "Open Acumen Risk" shows the S3 // Risk views (AcumenViews.jsx).
const G = { display: 'grid', gridTemplateColumns: '78px repeat(6, minmax(0, 1fr)) 40px', alignItems: 'center', gap: 4, padding: '0 14px', fontSize: 10.5, minHeight: 20 };
const SETTINGS = ['iterations', 'fixedSeed', 'seed', 'scenario', 'track', 'utplPick', 'pValue', 'topN', 'unit', 'probMode'];
// ponytail: the last run's traces live here for the session (drivers at another P-value, mitigation analysis); one run at a time.
let live = null;

export default function AcumenRun({ ctx }) {
  const key = acumenKey(ctx), bag = (ctx.an.risk && ctx.an.risk.acumen) || {};
  // the saved files and settings fill the session bag the first time this version is shown
  const A = bag.acKey === key ? bag : { ...loadAcumen(ctx), acKey: key };
  const set = patch => {
    const next = { ...A, ...patch };
    const what = ACUMEN_FILES.some(k => k in patch) ? 'files' : SETTINGS.some(k => k in patch) ? 'settings' : null;
    const err = what && saveAcumen(ctx, next, what);
    if (err) ctx.toast(tr('ws.acr.save_failed', { error: err }));
    if (what === 'files' && !err) saveAcumen(ctx, next, 'settings');
    ctx.setAn('risk', () => ({ acumen: next }));
  };
  const [busy, setBusy] = useState(false), [open, setOpen] = useState(false);
  const xer = ctx.source && ctx.source.xer;
  const load = async e => {
    const files = [...(e.target.files || [])]; e.target.value = '';
    const next = {};
    for (const f of files) {
      try {
        const buf = new Uint8Array(await f.arrayBuffer()), kind = sniffAcumen(buf);
        if (kind === 'uncertaintytemplate') next.utpl = { name: f.name, ...parseUncertaintyTemplate(buf) };
        else if (kind === 'eventtemplate') next.matrix = { name: f.name, tpl: parseEventTemplate(buf) };
        else if (kind === 'xlsx') {
          const book = readBook(buf);
          if (book.Events && book.Links) next.register = { name: f.name, ...readRiskRegister(book) };
          else next.unc = { name: f.name, rows: readActivityUncertainty(book) };
        } else throw new Error(tr('risk.acu_unknown_file'));
      } catch (err) { ctx.toast(tr('risk.acu_refused', { file: f.name, error: err.message })); }
    }
    if (Object.keys(next).length) set({ ...next, result: null });
  };
  const canRun = !!xer && !!(A.unc || A.register || A.utplPick);
  const run = () => {
    setBusy(true);
    setTimeout(() => { // let the busy state paint before the run blocks the page
      try {
        const r = runAcumen(xer, A);
        if (!r) throw new Error(tr('risk.acu_no_cpm'));
        live = r.live; live.result = r.result;
        set({ result: r.result });
      } catch (err) { ctx.toast(tr('risk.acu_run_failed', { error: err.message })); }
      setBusy(false);
    }, 0);
  };
  const R = A.result;
  return (
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-acumen">
      <div className="hd"><span className="lbl">{tr('risk.acu_title')}</span><span className="cap">{tr('risk.acu_cap')}</span><div style={{ flexGrow: 1 }} />
        <label className="btn cream ghost sm" style={{ cursor: 'pointer' }}>{tr('risk.acu_import')}<input type="file" multiple accept=".xlsx,.uncertaintytemplate,.eventtemplate" data-testid="risk-acumen-import" onChange={load} style={{ display: 'none' }} /></label></div>
      <div style={{ padding: '6px 14px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
        <span className="mono" data-testid="risk-acumen-files">{[A.unc && tr('risk.acu_f_unc', { file: A.unc.name, n: A.unc.rows.filter(r => r.shape).length }), A.register && tr('risk.acu_f_reg', { file: A.register.name, n: A.register.events.length, k: A.register.links.length }),
          A.utpl && tr('risk.acu_f_utpl', { file: A.utpl.name, n: A.utpl.items.length }), A.matrix && tr('risk.acu_f_matrix', { file: A.matrix.name })].filter(Boolean).join(' · ') || tr('risk.acu_none')}</span>
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_key_acts')}</span><input className="cell mono" style={{ flexGrow: 1 }} data-testid="risk-acumen-track" value={A.track || ''} placeholder={tr('risk.acu_key_hint')} onChange={e => set({ track: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn ink sm" data-testid="risk-acumen-run" disabled={!canRun || busy} onClick={run}>{busy ? tr('risk.acu_running') : tr('risk.acu_run')}</button>
          <button type="button" className="btn cream sm" data-testid="risk-acumen-open" onClick={() => setOpen(true)}>{tr('ws.acr.open')}</button>
          {!xer ? <span className="cap">{tr('risk.acu_needs_xer')}</span> : R ? <span className="cap">{`${tr('ws.acr.sc_' + R.scenario)} · ${tr('risk.acu_ran', { n: R.n, u: R.unc, e: R.events, m: R.missing })}`}</span> : null}
        </div>
      </div>
      {R ? <div style={{ maxHeight: 220, overflow: 'auto', paddingBottom: 6 }} data-testid="risk-acumen-result">
        <div className="th" style={G}><span className="lbl">{tr('risk.activity')}</span><span className="lbl">{tr('risk.acu_det')}</span><span className="lbl">{tr('risk.acu_mean')}</span><span className="lbl">{tr('risk.acu_p0')}</span><span className="lbl">{tr('risk.acu_p50')}</span><span className="lbl">{tr('risk.acu_p75')}</span><span className="lbl">{tr('risk.acu_p100')}</span><span className="lbl">{tr('risk.acu_range')}</span></div>
        {R.rows.map(r => <div key={r.code} style={{ ...G, borderBottom: '1px solid #EFE6D4' }} title={r.name}><b className="mono">{r.code}</b><span className="mono">{day(r.det)}</span><span className="mono">{`${day(r.mean)} (P${r.meanP})`}</span><span className="mono">{day(r.p0)}</span><span className="mono">{day(r.p[50])}</span><span className="mono">{day(r.p[75])}</span><span className="mono">{day(r.p100)}</span><span className="mono">{r.rangeDays}</span></div>)}
      </div> : null}
      {open ? <AcumenWorkspace A={A} set={set} run={run} busy={busy} live={live && live.result === R ? live : null} canRun={canRun} close={() => setOpen(false)} toast={ctx.toast} /> : null}
    </div>
  );
}
