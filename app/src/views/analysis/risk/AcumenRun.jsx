import React, { useState } from 'react';
import { readBook, readActivityUncertainty, readRiskRegister, parseUncertaintyTemplate, parseEventTemplate, sniffAcumen } from '../../../io/acumenRisk.js';
import { acumenModel, simulateAcumen, acumenSummary } from '../../../analysis/risk/acumen.js';
import { networkFromXer } from '../../../analysis/parity/network.js';
import { tr } from '../../../i18n/index.js';

// Risk · Acumen Risk run (ACC-RISK.1): the Acumen files of a workbook (Activity Uncertainty and Risk Register Excel exports,
// .uncertaintytemplate, .eventtemplate) on the P6 file's own minute CPM, with Acumen's rules (analysis/risk/acumen.js),
// reported the way the Acumen Risk Executive Briefing does: Deterministic, Mean (Pxx), P0 Best Case, P50, P75, P100 Worst Case, Range.
// ponytail: the imported files live in the session (ctx.an.risk.acumen), not in the saved version; save them with the version if users ask.
const day = ms => new Date(ms).toISOString().slice(0, 10);
const G = { display: 'grid', gridTemplateColumns: '78px repeat(6, minmax(0, 1fr)) 40px', alignItems: 'center', gap: 4, padding: '0 14px', fontSize: 10.5, minHeight: 20 };

export default function AcumenRun({ ctx }) {
  const A = (ctx.an.risk && ctx.an.risk.acumen) || {};
  const set = patch => ctx.setAn('risk', prev => ({ acumen: { ...prev.acumen, ...patch } }));
  const [busy, setBusy] = useState(false);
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
    set({ ...next, result: null });
  };
  // a template distribution applied to every remaining activity that has no row of its own (Acumen: Uncertainty Factor Editor)
  const rowsOf = net => {
    const rows = A.unc ? A.unc.rows : [], it = A.utpl && A.utpl.items.find(x => x.index === +A.utplPick);
    if (!it || !net) return rows;
    const has = new Set(rows.map(r => r.id));
    return [...rows, ...net.tasks.filter(t => t.status !== 'Complete' && t.type === 'task' && !has.has(t.code))
      .map(t => ({ id: t.code, shape: it.shape, minPct: it.min / 100, mlPct: it.mode / 100, maxPct: it.max / 100, meanPct: it.mean / 100, sd: it.sd != null ? it.sd / 100 * t.dur : null, rem: t.dur, poe: 1 }))];
  };
  const run = () => {
    setBusy(true);
    setTimeout(() => { // let the busy state paint before the run blocks the page
      try {
        const net = networkFromXer(xer, { unit: 60000 }), track = String(A.track || '').split(/[\s,]+/).filter(Boolean);
        const m = acumenModel(net, { unc: rowsOf(net), register: A.register || null, template: A.matrix && A.matrix.tpl, mitigated: !!A.mitigated, hourUnits: 60, track });
        const r = simulateAcumen(net, m, { iterations: +A.iterations || 1000, seed: +A.seed || 1 });
        if (!r) throw new Error(tr('risk.acu_no_cpm'));
        set({ result: { rows: r.track.map((t, k) => ({ code: net.tasks[t].code, name: net.tasks[t].name, ...acumenSummary(r.samples[k], r.det[k], [50, 75]) })), n: r.iterations, unc: m.unc.size, events: m.events.length, missing: m.missing.length } });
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
        {A.utpl ? <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_apply_tpl')}</span>
          <select className="cell" value={A.utplPick || ''} onChange={e => set({ utplPick: e.target.value, result: null })}><option value="">{tr('risk.acu_tpl_none')}</option>{A.utpl.items.map(it => <option key={it.index} value={it.index}>{`${it.name} (${it.min} / ${it.mode} / ${it.max} %)`}</option>)}</select></label> : null}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_iterations')}</span><input className="cell mono" style={{ width: 56 }} value={A.iterations ?? 1000} onChange={e => set({ iterations: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_seed')}</span><input className="cell mono" style={{ width: 40 }} value={A.seed ?? 1} onChange={e => set({ seed: e.target.value })} /></label>
          <div className="seg cream"><button type="button" className={A.mitigated ? '' : 'on'} onClick={() => set({ mitigated: false })}>{tr('risk.acu_unmitigated')}</button><button type="button" className={A.mitigated ? 'on' : ''} onClick={() => set({ mitigated: true })}>{tr('risk.acu_mitigated')}</button></div>
        </div>
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_key_acts')}</span><input className="cell mono" style={{ flexGrow: 1 }} data-testid="risk-acumen-track" value={A.track || ''} placeholder={tr('risk.acu_key_hint')} onChange={e => set({ track: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn ink sm" data-testid="risk-acumen-run" disabled={!xer || busy || !(A.unc || A.register || A.utplPick)} onClick={run}>{busy ? tr('risk.acu_running') : tr('risk.acu_run')}</button>
          {!xer ? <span className="cap">{tr('risk.acu_needs_xer')}</span> : R ? <span className="cap">{tr('risk.acu_ran', { n: R.n, u: R.unc, e: R.events, m: R.missing })}</span> : null}
        </div>
      </div>
      {R ? <div style={{ maxHeight: 220, overflow: 'auto', paddingBottom: 6 }} data-testid="risk-acumen-result">
        <div className="th" style={G}><span className="lbl">{tr('risk.activity')}</span><span className="lbl">{tr('risk.acu_det')}</span><span className="lbl">{tr('risk.acu_mean')}</span><span className="lbl">{tr('risk.acu_p0')}</span><span className="lbl">{tr('risk.acu_p50')}</span><span className="lbl">{tr('risk.acu_p75')}</span><span className="lbl">{tr('risk.acu_p100')}</span><span className="lbl">{tr('risk.acu_range')}</span></div>
        {R.rows.map(r => <div key={r.code} style={{ ...G, borderBottom: '1px solid #EFE6D4' }} title={r.name}><b className="mono">{r.code}</b><span className="mono">{day(r.det)}</span><span className="mono">{`${day(r.mean)} (P${r.meanP})`}</span><span className="mono">{day(r.p0)}</span><span className="mono">{day(r.p[50])}</span><span className="mono">{day(r.p[75])}</span><span className="mono">{day(r.p100)}</span><span className="mono">{r.rangeDays}</span></div>)}
      </div> : null}
    </div>
  );
}
