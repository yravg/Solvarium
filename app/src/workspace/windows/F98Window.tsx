import DeliveryRaw from '../../views/whatif/Delivery.tsx';
const Delivery = DeliveryRaw as any;
import { threeSpec } from '../../views/whatif/deliverySources.ts';
// F98 Risk results (board S-04): the four dialogs reached from the Risk menu - Set project values from Monte Carlo, Import three scenarios, Export three
// scenarios (a JSON file in the import format) and Delete risk results. Logic in logic/riskResults.js; every write saves a version first and is one
// api.commit (one Undo step). Opened with props { dlg: 'setvalues' | 'import' | 'export' | 'delete', only?: 'mc' | 'impact' }.
import React from 'react';
import { Chip, Btn, Sec, Callout, lead, Check, useRev, download } from './c07kit.tsx';
import { setupOf } from '../logic/mcSetup.ts';
import * as R from '../logic/riskResults.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const TITLE = { setvalues: 'sv_title', import: 'im_title', export: 'ex_title', delete: 'dl_title' };
const day = (iso: any) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }) : '—');
const sgn = (n: any) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const money = (n: any) => (n == null ? '—' : n.toLocaleString('en-GB'));
/** note box: error / warning / info as a Callout (bold lead sentence), done / busy as the plain green / neutral box */
const Note = ({ kind, id, lock, children }: any) => (kind === 'good' || id === 'rr-busy'
  ? <div className={'c7-sec' + (kind ? ' ' + kind : '')} role="status" data-testid={id}>{children}</div>
  : <Callout kind={(kind || 'info') + (lock ? ' lock' : '')} testid={id}>{kind === 'warn' && !lock ? children : lead(children)}</Callout>);

function Foot({ t, api, children }: any) {
  return <div className="c7-row" style={{ marginTop: 10 }}>{children}<Btn onClick={() => api.close('F98')} data-testid="rr-cancel">{t('cancel')}</Btn></div>;
}

function SetValues({ api, t, project, startIso, locked }: any) {
  const runs = setupOf(project).runs, [ri, setRi] = React.useState(runs.length - 1), [p, setP] = React.useState(80);
  const [tick, setTick] = React.useState({ finish: true, duration: true }), [prev, setPrev] = React.useState(false), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState(''), [err, setErr] = React.useState('');
  const run = runs[Math.min(ri, runs.length - 1)];
  const pcts = run ? R.percentilesOf(run) : [], pp = pcts.includes(p) ? p : pcts[0];
  const model = React.useMemo(() => (run && pp ? R.valuesModel(project, run, pp, startIso) : null), [project, run, pp, startIso]);
  const ap = React.useMemo(() => (run && pp ? R.applyValues(project, run, pp) : null), [project, run, pp]);
  const after = React.useMemo(() => (ap && ap.changed.length && prev ? R.afterWd(ap.project) : null), [ap, prev]);
  if (!runs.length) {
    return <div data-testid="rr-sv-empty"><Note id="rr-sv-empty-note">{t('sv_empty')}</Note><Foot t={t} api={api}><Btn kind="primary" onClick={() => api.open('F66', { tab: 'setup' })} data-testid="rr-open-f66">{t('open_f66')}</Btn></Foot></div>;
  }
  const cell = (r: any) => {
    if (r.key === 'finish') return [day(r.now), day(r.mc), r.change == null ? '—' : t('days', { n: sgn(r.change) })];
    if (r.key === 'duration') return [r.now == null ? '—' : t('wd', { n: r.now }), r.mc == null ? '—' : t('wd', { n: r.mc }), r.change == null ? '—' : t('wd', { n: sgn(r.change) })];
    return [money(r.now), money(r.mc), r.pct == null ? '—' : sgn(r.pct) + ' %'];
  };
  const apply = async () => {
    setErr(''); setMsg('');
    if (model!.refused) { setErr(t('sv_before_dd')); return; }
    setBusy(true);
    try {
      if (!(await R.saveFirst(api)).ok) { setErr(t('save_failed')); return; }
      const r = R.applyValues(api.project(), run, pp);
      if (!r.changed.length) { setMsg(t('sv_none', { p: pp })); return; }
      const c = api.commit(r.project, t('sv_label', { p: pp }));
      if (c && c.ok === false) { setErr(String(c.error)); return; }
      setMsg(t('sv_applied', { n: r.changed.length, p: pp })); setPrev(false);
    } finally { setBusy(false); }
  };
  const mode = R.writeModeOf(project), nd = ap ? ap.changed.length : 0, n = R.applyCount(tick, mode, nd), durOn = tick.finish || tick.duration;
  return (
    <div data-testid="rr-sv">
      <label className="c7-lab inl">{t('sv_run')}
        <select value={Math.min(ri, runs.length - 1)} onChange={(e: any) => { setRi(+e.target.value); setPrev(false); }} data-testid="rr-sv-run" disabled={busy}>
          {runs.map((r: any, i?: any) => i).reverse().map((i: any) => <option key={i} value={i}>{t('sv_run_l', { n: i + 1, d: day((runs[i].at || '').slice(0, 10)), i: (runs[i].iterations || 0).toLocaleString('en-GB') })}</option>)}
        </select></label>
      <div className="c7-lab inl">{t('sv_use')}
        <span className="c7-seg" role="radiogroup" aria-label={t('sv_use')}>
          {R.PCTS.map((q: any) => <label key={q}><input type="radio" name="rr-p" disabled={!pcts.includes(q) || busy} checked={pp === q} onChange={() => { setP(q); setPrev(false); }} data-testid={'rr-sv-p' + q} />{'P' + q}</label>)}
        </span><Chip kind="na">{t('assumed')}</Chip></div>
      {model ? (
        <Sec title={t('sv_table')} testid="rr-sv-sec">
          <table className="c7-tbl" data-testid="rr-sv-table"><caption className="c7-vh">{t('sv_table')}</caption>
            <thead><tr><th scope="col" className="c7-vh">{t('sv_fields')}</th><th scope="col">{t('c_value')}</th><th scope="col" className="n">{t('c_now')}</th><th scope="col" className="n">{t('c_mc', { p: pp })}</th><th scope="col" className="n">{t('c_change')}</th></tr></thead>
            <tbody>{model.rows.map((r: any) => { const c = cell(r), cost = r.key === 'cost', on = cost ? durOn && mode !== 'dur' : (tick as any)[r.key];
              return <tr key={r.key} data-testid={'rr-sv-row-' + r.key}><td><input type="checkbox" checked={!!on} disabled={locked || busy || (cost && !durOn)} aria-label={t('r_' + r.key)} data-testid={'rr-sv-tick-' + r.key}
                onChange={(e: any) => { if (cost) api.setExt('F66', R.setWriteMode(project, e.target.checked ? 'durcost' : 'dur').ext.F66, t('sv_write')); else setTick({ ...tick, [r.key]: e.target.checked }); setPrev(false); }} /></td><th scope="row">{t('r_' + r.key)}</th><td className="n">{c[0]}</td><td className="n">{c[1]}</td><td className="n">{c[2]}</td></tr>; })}</tbody>
          </table>
        </Sec>
      ) : null}
      <label className="c7-lab">{t('sv_write')}
        <select value={R.writeModeOf(project)} onChange={(e: any) => api.setExt('F66', R.setWriteMode(project, e.target.value).ext.F66, t('sv_write'))} disabled={locked || busy} aria-describedby="rr-sv-write-help" data-testid="rr-sv-write">
          {R.WRITE_MODES.map((m: any) => <option key={m} value={m}>{t('sv_write_' + m)}</option>)}
        </select></label>
      <div className="c7-note" id="rr-sv-write-help" data-testid="rr-sv-write-help">{t('sv_write_help')}</div>
      <div className="c7-note" data-testid="rr-sv-note2">{t('sv_note2')} <Chip kind="na">{t('assumed')}</Chip></div>
      {!durOn ? <div className="c7-note" data-testid="rr-sv-nodur">{t('sv_nodur')}</div> : null}
      <div className="c7-note" data-testid="rr-sv-note">{t('sv_note', { n: nd, p: pp })}{ap && ap.costChanged.length ? ' ' + t('sv_cost_note', { n: ap.costChanged.length }) : ''}</div>
      {!ap || !ap.snapshot ? <div className="c7-note" data-testid="rr-sv-nosnap">{t('sv_nosnap')}</div> : null}
      {prev && ap && durOn ? (
        <Sec title={t('sv_prop_title', { n: nd })} testid="rr-sv-proposal">
          <table className="c7-tbl"><caption className="c7-vh">{t('sv_prop_title', { n: nd })}</caption><tbody>
            {ap.changed.slice(0, 12).map((c: any) => <tr key={c.id}><td className="c7-mono">{c.id}</td><td className="n">{c.from} → {c.to}</td></tr>)}</tbody></table>
          {nd > 12 ? <div className="c7-note">{t('sv_prop_more', { n: nd - 12 })}</div> : null}
          {after != null ? <div className="c7-note" data-testid="rr-sv-after">{t('sv_after', { n: after })}</div> : null}
        </Sec>
      ) : null}
      {busy ? <Note id="rr-busy">{t('busy')}</Note> : null}
      {err ? <Note kind="bad" id="rr-err">{err}</Note> : null}
      {msg ? <Note kind="good" id="rr-msg">{msg}</Note> : null}
      <Foot t={t} api={api}>
        <Btn kind="primary" onClick={apply} disabled={locked || busy || n === 0} title={locked ? t('lock') : n === 0 ? t(durOn ? 'sv_none' : 'sv_nodur', { p: pp }) : undefined} data-testid="rr-sv-apply">{t('sv_apply', { n })}</Btn>
        <Btn onClick={() => setPrev((v: any) => !v)} disabled={n === 0 || busy} data-testid="rr-sv-preview">{prev ? t('sv_hide') : t('sv_preview')}</Btn>
      </Foot>
    </div>
  );
}

function ImportScen({ api, t, project, startIso, locked }: any) {
  const [file, setFile] = React.useState<any>(null), [replace, setReplace] = React.useState(false), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState(''), [err, setErr] = React.useState('');
  const [step, setStep] = React.useState(0), [over, setOver] = React.useState(false), pick = React.useRef<any>(null);
  const parsed = React.useMemo(() => (file ? R.parseScenarios(file.text, project, startIso) : null), [file, project, startIso]);
  const take = async (list: any) => { const f = list && list[0]; if (!f) return; setMsg(''); setErr(''); setFile({ name: f.name, text: await f.text() }); };
  const refusal = parsed && !parsed.ok ? t('im_err_' + parsed.error, { n: parsed.n, id: parsed.id }) : '';
  const go = async () => {
    setErr(''); setMsg('');
    if (!parsed || !parsed.ok) return;
    if (!R.applyImport(project, parsed, replace).ok) { setErr(t('im_err_exists')); return; }
    setBusy(true);
    try {
      // Scenario 1 = most likely (the open plan, kept), 2 = optimistic, 3 = pessimistic: each step pauses a moment so the bar paints and the count is readable
      const tick = (i: any) => { setStep(i); return new Promise((res: any) => setTimeout(res, 120)); };
      await tick(1);
      if (!(await R.saveFirst(api)).ok) { setErr(t('save_failed')); return; }
      await tick(2); await tick(3);
      const r = R.applyImport(api.project(), parsed, replace);
      if (!r.ok) { setErr(t('im_err_' + r.error)); return; }
      const c = api.commit(r.project, t('im_label'));
      if (c && c.ok === false) { setErr(String(c.error)); return; }
      setMsg(t('im_done', { n: r.n })); setFile(null);
    } finally { setBusy(false); setStep(0); }
  };
  return (
    <div data-testid="rr-im">
      <div className={'c7-drop' + (over ? ' over' : '')} data-testid="rr-im-drop" onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e: any) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
        <div>{t('im_drop')}</div>
        <div style={{ marginTop: 8 }}>
          <Btn onClick={() => pick.current && pick.current.click()} disabled={locked || busy} data-testid="rr-im-pick">{t('im_choose')}</Btn>
          <input ref={pick} type="file" accept=".json,application/json" style={{ display: 'none' }} aria-label={t('im_choose')} data-testid="rr-im-input" onChange={(e: any) => { take(e.target.files); e.target.value = ''; }} />
          {file && parsed && parsed.ok ? <span className="c7-note" data-testid="rr-im-found">{' ' + t('im_found', { f: file.name, n: 3 })}</span> : null}
        </div>
      </div>
      {parsed && parsed.ok ? (
        <Sec title={t('im_map')} testid="rr-im-map">
          <table className="c7-tbl" data-testid="rr-im-table"><caption className="c7-vh">{t('im_map')}</caption>
            <thead><tr><th scope="col">{t('c_slot')}</th><th scope="col">{t('c_file')}</th><th scope="col" className="n">{t('c_finish')}</th></tr></thead>
            <tbody>{(parsed as any)!.rows.map((r: any, i?: any) => <tr key={r.slot} data-testid={'rr-im-row-' + r.slot}><th scope="row">{t('slot_' + r.slot)}</th><td>{r.name || t('im_scn', { n: i + 1 })}</td><td className="n">{day(r.finish)}</td></tr>)}</tbody>
          </table>
          {parsed.unknown ? <div className="c7-note" data-testid="rr-im-unknown">{t('im_unknown', { n: parsed.unknown })}</div> : null}
          {parsed.mlDiff ? <div className="c7-note" data-testid="rr-im-mldiff">{t('im_ml_diff', { n: parsed.mlDiff })}</div> : null}
        </Sec>
      ) : null}
      <Check checked={replace} onChange={setReplace} label={t('im_replace')} sub={t('im_replace_note')} testid="rr-im-replace" off={locked || busy} />
      <div className="c7-note" data-testid="rr-im-format">{t('im_format')} <Chip kind="na">{t('assumed')}</Chip></div>
      {refusal ? <Note kind="bad" id="rr-im-refused">{refusal}</Note> : null}
      {busy ? <Note id="rr-busy">{t('im_busy')}<div><progress max={3} value={step} aria-label={t('im_busy')} style={{ width: '100%' }} data-testid="rr-im-progress" /></div><div data-testid="rr-im-step">{t('im_prog', { i: step || 1, n: 3 })}</div></Note> : null}
      {err ? <Note kind="bad" id="rr-err">{err}</Note> : null}
      {msg ? <Note kind="good" id="rr-msg">{msg}</Note> : null}
      <Foot t={t} api={api}>
        <Btn kind="primary" onClick={go} disabled={locked || busy || !parsed || !parsed.ok} title={locked ? t('lock') : undefined} data-testid="rr-im-go">{t('im_import')}</Btn>
      </Foot>
    </div>
  );
}

function ExportScen({ api, t, project, startIso }: any) {
  const [opt, setOpt] = React.useState({ dates: true, costs: true, loads: false }), [msg, setMsg] = React.useState('');
  const go = () => {
    const x = R.exportScenarios(project, opt, startIso, { opt: t('slot_opt'), exp: t('slot_exp'), pes: t('slot_pes') });
    download(api, x.name, x.text, 'application/json'); setMsg(t('ex_done', { f: x.name }));
  };
  return (
    <div data-testid="rr-ex">
      <Sec title={t('ex_what')} testid="rr-ex-what">
        {['dates', 'costs', 'loads'].map((k: any) => <Check key={k} checked={(opt as any)[k]} onChange={(on: any) => { setOpt({ ...opt, [k]: on }); setMsg(''); }} label={t('ex_' + k)} sub={t('ex_' + k + '_sub')} testid={'rr-ex-' + k} />)}
      </Sec>
      <div className="c7-lab inl">{t('ex_format')}
        <span className="c7-seg" role="radiogroup" aria-label={t('ex_format')}>
          {['JSON', 'Excel', 'HTML'].map((f: any) => <label key={f}><input type="radio" name="rr-fmt" disabled={f !== 'JSON'} checked={f === 'JSON'} readOnly data-testid={'rr-ex-fmt-' + f.toLowerCase()} />{f}</label>)}
        </span></div>
      <div className="c7-note" data-testid="rr-ex-note">{t('ex_note')}</div>
      {msg ? <Note kind="good" id="rr-msg">{msg}</Note> : null}
      <Foot t={t} api={api}>
        (<Delivery test="rr-present" make={()=>threeSpec(project,startIso,{opt:t('slot_opt'),exp:t('slot_exp'),pes:t('slot_pes')})}/> as any)
        <Btn kind="primary" onClick={go} data-testid="rr-ex-go">{t('ex_btn')}</Btn>
      </Foot>
    </div>
  );
}

function DeleteResults({ api, t, project, only, locked }: any) {
  const model = R.deleteModel(project), has = model.filter((m: any) => m.n > 0).map((m: any) => m.key);
  const [sel, setSel] = React.useState(() => (only ? [only].filter((k: any) => has.includes(k)) : has));
  const [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState(''), [err, setErr] = React.useState('');
  const keys = sel.filter((k: any) => has.includes(k));
  const go = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      if (!(await R.saveFirst(api)).ok) { setErr(t('save_failed')); return; }
      const c = api.commit(R.applyDelete(api.project(), keys), t('dl_label'));
      if (c && c.ok === false) { setErr(String(c.error)); return; }
      setMsg(t('dl_done', { n: keys.length })); setSel([]);
    } finally { setBusy(false); }
  };
  const note = (m: any) => (m.key === 'scen' ? t('dl_scen_n')
    : m.key === 'mc' ? (m.n ? t('dl_mc_n', { n: m.runs, d: day((m.last || '').slice(0, 10)) }) + (m.trends ? ', ' + t('dl_mc_t', { n: m.trends }) : '') : t('dl_mc_none'))
      : m.n ? t('dl_imp_n') : t('dl_imp_none'));
  return (
    <div data-testid="rr-dl">
      <Sec title={t('dl_what')} testid="rr-dl-what">
        {model.map((m: any) => <Check key={m.key} off={locked || busy || m.n === 0} checked={keys.includes(m.key)} onChange={(on: any) => setSel(on ? [...sel, m.key] : sel.filter((k: any) => k !== m.key))}
          label={t('dl_' + (m.key === 'mc' ? 'mc' : m.key === 'scen' ? 'scen' : 'imp'))} sub={note(m)} testid={'rr-dl-' + m.key} />)}
      </Sec>
      {has.length ? null : <Note id="rr-dl-none">{t('dl_none')}</Note>}
      <Note kind="warn" id="rr-dl-warn">{t('dl_warn')}</Note>
      {busy ? <Note id="rr-busy">{t('busy')}</Note> : null}
      {err ? <Note kind="bad" id="rr-err">{err}</Note> : null}
      {msg ? <Note kind="good" id="rr-msg">{msg}</Note> : null}
      <Foot t={t} api={api}>
        <Btn kind="danger" onClick={go} disabled={locked || busy || !keys.length} title={locked ? t('lock') : undefined} data-testid="rr-dl-go">{t('dl_btn', { n: keys.length })}</Btn>
      </Foot>
    </div>
  );
}

export default function F98Window({ api, props }: WinWindowProps) {
  const t = React.useCallback((k: any, v?: any) => api.t('ws.s4.' + k, v), [api]);
  useRev(api);
  const project = api.project();
  if (!project) return <div className="c7" data-testid="rr"><div className="c7-body"><div className="c7-sec" data-testid="rr-noproject">{t('no_project')}</div></div></div>;
  const dlg = (TITLE as any)[props && props.dlg] ? props.dlg : 'setvalues', locked = api.role() === 'viewer', startIso = (api.app.state && api.app.state.startDate) || '';
  const common = { api, t, project, startIso, locked };
  return (
    <div className="c7" data-testid="rr" data-dlg={dlg}>
      <div className="c7-head"><span className="c7-title" data-testid="rr-title">{t((TITLE as any)[dlg])}</span><span className="c7-grow" /><Chip kind="na" testid="rr-project">{project.name}</Chip></div>
      <div className="c7-main" style={{ padding: 12 }}>
        {locked && dlg !== 'export' ? <Note kind="warn" lock id="rr-lock">{t('lock')}</Note> : null}
        {dlg === 'setvalues' ? <SetValues {...common} key={dlg} /> : dlg === 'import' ? <ImportScen {...common} key={dlg} /> : dlg === 'export' ? <ExportScen {...common} key={dlg} />
          : <DeleteResults {...common} only={props && props.only} key={dlg + (props && props.only)} />}
      </div>
    </div>
  );
}
