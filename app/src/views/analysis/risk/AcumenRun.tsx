import React, { useEffect, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { openAcumen } from '../../../io/acumenClient.js';
import AcumenArchive from './AcumenArchive.tsx';
import { acumenKey, loadAcumen, saveAcumen, runAcumen, ACUMEN_FILES } from '../../../analysis/risk/acumenState.ts';
import AcumenWorkspace, { day } from './AcumenViews.tsx';
import { tr } from '../../../i18n/index.js';
import { Fold } from '../../../design/ui';

// Risk · Acumen Risk run (ACC-RISK.1 / .2): the Acumen files of a workbook (Activity Uncertainty and Risk Register Excel exports,
// .uncertaintytemplate, .eventtemplate) on the P6 file's own minute CPM, with Acumen's rules (analysis/risk/acumen.js),
// reported the way the Acumen Risk Executive Briefing does: Deterministic, Mean (Pxx), P0 Best Case, P50, P75, P100 Worst Case, Range.
// The files and the run settings are saved with the project version (acumenState.js) and restored on reload; the result is
// re-run. "Open Acumen Risk" goes to Risk > Acumen Risk (AcumenTab), the S3 // Risk views (AcumenViews.tsx).
const G: CSSProperties = { display: 'grid', gridTemplateColumns: '78px repeat(6, minmax(0, 1fr)) 40px', alignItems: 'center', gap: 4, fontSize: 11, minHeight: 20 };
const SETTINGS = ['iterations', 'fixedSeed', 'seed', 'scenario', 'track', 'utplPick', 'pValue', 'topN', 'unit', 'probMode'];
// ponytail: the last run's traces live here for the session (drivers at another P-value, mitigation analysis); one run at a time.
let live: Record<string, any> | null = null;

// The Acumen state of the open version, shared by the run panel (Risk > Inputs) and the Acumen Risk workspace (Risk > Acumen Risk).
function useAcumen(ctx: Record<string, any>) {
  const key = acumenKey(ctx as any), bag = (ctx.an.risk && ctx.an.risk.acumen) || {};
  // the saved files and settings fill the session bag the first time this version is shown (a ribbon button may have set the view first)
  const A: Record<string, any> = bag.acKey === key ? bag : { ...loadAcumen(ctx as any), acKey: key, ...(bag.view ? { view: bag.view } : {}), ...(bag.runReq ? { runReq: bag.runReq } : {}) };
  const set = (patch: Record<string, unknown>): void => {
    const next = { ...A, ...patch };
    const what = ACUMEN_FILES.some(k => k in patch) ? 'files' : SETTINGS.some(k => k in patch) ? 'settings' : null;
    const err = what && saveAcumen(ctx as any, next as any, what);
    if (err) ctx.toast(tr('ws.acr.save_failed', { error: err }));
    if (what === 'files' && !err) saveAcumen(ctx as any, next as any, 'settings');
    ctx.setAn('risk', () => ({ acumen: next }));
  };
  const [busy, setBusy] = useState(false);
  const xer: string | null | undefined = ctx.source && ctx.source.xer;
  const [archive, preview] = useState<Record<string, any> | null>(null);
  const load = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(e.target.files || []); e.target.value = '';
    if (busy || !files.length) return;
    const next: Record<string, unknown> = {};
    let file: File | undefined;
    setBusy(true);
    try {
      for (file of files) {
        const item = await openAcumen(file);
        if (!item.files) {
          if (files.length !== 1) throw new Error(tr('ws.fuse.one'));
          preview({ ...item, key }); return;
        }
        if (Object.keys(item.files).some(k => k in next)) throw new Error(tr('ws.fuse.one'));
        Object.assign(next, item.files);
      }
      set({ ...next, result: null });
    } catch (err) { ctx.toast(tr('risk.acu_refused', { file: file?.name, error: err instanceof Error ? err.message : String(err) })); }
    finally { setBusy(false); }
  };
  const panel = archive?.key === key ? <AcumenArchive archive={archive} xer={xer} close={() => preview(null)} apply={(p, kind) => {
    const patch = kind === 'unc' ? { utplPick: '' } : { matrix: null };
    set({ ...patch, [kind]: { name: archive.name, ...p[kind] }, result: null });
    preview(null);
  }} /> : null;
  const canRun = !!xer && !!(A.unc || A.register || A.utplPick);
  const run = (): void => {
    setBusy(true);
    setTimeout(() => { // let the busy state paint before the run blocks the page
      try {
        const r = runAcumen(xer!, A as any);
        if (!r) throw new Error(tr('risk.acu_no_cpm'));
        live = r.live as unknown as Record<string, any>; live.result = r.result;
        set({ result: r.result });
      } catch (err) { ctx.toast(tr('risk.acu_run_failed', { error: err instanceof Error ? err.message : String(err) })); }
      setBusy(false);
    }, 0);
  };
  return { A, set, xer, load, canRun, run, busy, panel, live: live && live.result === A.result ? live : null };
}

const Files = ({ A }: { A: Record<string, any> }): ReactElement => (
  <span className="mono" data-testid="risk-acumen-files">{[A.unc && tr('risk.acu_f_unc', { file: A.unc.name, n: A.unc.rows.filter((r: { shape?: unknown }) => r.shape).length }), A.register && tr('risk.acu_f_reg', { file: A.register.name, n: A.register.events.length, k: A.register.links.length }),
    A.utpl && tr('risk.acu_f_utpl', { file: A.utpl.name, n: A.utpl.items.length }), A.matrix && tr('risk.acu_f_matrix', { file: A.matrix.name })].filter(Boolean).join(' · ') || tr('risk.acu_none')}</span>);
const ImportBtn = ({ load, testid }: { load: (e: ChangeEvent<HTMLInputElement>) => void; testid: string }): ReactElement => <label className="btn cream sm rk-file" style={{ cursor: 'pointer' }}>{tr('risk.acu_import')}<input className="sr-only" type="file" multiple accept=".afw,.riskoutputs,.xlsx,.uncertaintytemplate,.eventtemplate,.zip" data-testid={testid} onChange={load} /></label>;
const Track = ({ A, set }: { A: Record<string, any>; set: (patch: Record<string, unknown>) => void }): ReactElement => <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span className="lbl">{tr('risk.acu_key_acts')}</span><input className="cell mono" style={{ flexGrow: 1, minWidth: 0 }} data-testid="risk-acumen-track" value={A.track || ''} placeholder={tr('risk.acu_key_hint')} onChange={e => set({ track: e.target.value })} /></label>;

// Risk > Acumen Risk: Acumen's S3 // Risk tab (the Fuse strip's S3 step and the Fuse ribbon's Acumen Risk buttons open it).
let runSeen = 0; // the last ribbon Run request handled, so a revisit does not run again
export function AcumenTab({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const h = useAcumen(ctx), { A } = h;
  useEffect(() => {
    if (!A.runReq || A.runReq === runSeen) return;
    runSeen = A.runReq;
    if (h.canRun && !h.busy) h.run();
    else if (!h.canRun) ctx.toast(tr(h.xer ? 'ws.acr.run_needs_files' : 'risk.acu_needs_xer'));
  }, [A.runReq]); // eslint-disable-line react-hooks/exhaustive-deps
  return <AcumenWorkspace {...h} toast={ctx.toast} files={<>{h.panel}<Files A={A} /><Track A={A} set={h.set} /></>} importBtn={<ImportBtn load={h.load} testid="acr-import" />} />;
}

export default function AcumenRun({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const { A, set, xer, load, canRun, run, busy, panel } = useAcumen(ctx);
  const R = A.result;
  return (
    <Fold testid="risk-acumen" title={tr('risk.acu_title')} meta={tr('risk.acu_cap')} actions={<ImportBtn load={load} testid="risk-acumen-import" />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {panel}<Files A={A} />
        <Track A={A} set={set} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn ink sm" data-testid="risk-acumen-run" disabled={!canRun || busy} onClick={run}>{busy ? tr('risk.acu_running') : tr('risk.acu_run')}</button>
          <button type="button" className="btn cream sm" data-testid="risk-acumen-open" onClick={() => ctx.go('risk', 'acumen')}>{tr('ws.acr.open')}</button>
          {!xer ? <span className="cap">{tr('risk.acu_needs_xer')}</span> : R ? <span className="cap">{`${tr('ws.acr.sc_' + R.scenario)} · ${tr('risk.acu_ran', { n: R.n, u: R.unc, e: R.events, m: R.missing })}`}</span> : null}
        </div>
      </div>
      {R ? <div style={{ maxHeight: 220, overflow: 'auto', paddingBottom: 6 }} data-testid="risk-acumen-result">
        <div className="th" style={G}><span className="lbl">{tr('risk.activity')}</span><span className="lbl">{tr('risk.acu_det')}</span><span className="lbl">{tr('risk.acu_mean')}</span><span className="lbl">{tr('risk.acu_p0')}</span><span className="lbl">{tr('risk.acu_p50')}</span><span className="lbl">{tr('risk.acu_p75')}</span><span className="lbl">{tr('risk.acu_p100')}</span><span className="lbl">{tr('risk.acu_range')}</span></div>
        {R.rows.map((r: Record<string, any>) => <div key={r.code} style={{ ...G, borderBottom: '1px solid var(--line)' }} title={r.name}><b className="mono">{r.code}</b><span className="mono">{day(r.det)}</span><span className="mono">{`${day(r.mean)} (P${r.meanP})`}</span><span className="mono">{day(r.p0)}</span><span className="mono">{day(r.p[50])}</span><span className="mono">{day(r.p[75])}</span><span className="mono">{day(r.p100)}</span><span className="mono">{r.rangeDays}</span></div>)}
      </div> : null}
    </Fold>
  );
}
