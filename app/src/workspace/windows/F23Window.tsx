// F23 Project properties: General (name, code, version, storage, data date and time, target finish with its variance, main calendar, notes, the
// critical threshold with a live count, default duration), Additional (format, decimals, baseline, thresholds with live counts), Portfolio, Common
// risks (probability classes re-banding the risk register live) and the New project step. Fields the day-grid project has go through api.commit
// (one Undo step, saved with the version); the rest is the F23 record on the project (project.ext.F23); code / version / notes go to the Projects store.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { limitStrip, dcmaBands, timeUnits, portfolioView, rebandTable, normalizeProps, dayOf, isoOf, deadlineWdOf, finishDayOfWd, floatRows, criticalCount, thresholdCounts, rebandRegister, RISK_CLASSES, checkProjectCode, portfolioPending, NEW_PROJECT_TEMPLATES } from '../logic/projectProps.ts';
import { createFromProperties } from '../logic/createProject.ts';
import { useAppRev, Chip, Btn, Sec, Check, Radio, Tabs, signed } from './c04kit.tsx';
import { normDepth } from '../logic/undoHistory.ts';
import type { WinWindowProps } from './winApi.ts';

export default function F23Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app;
  useAppRev(api);
  const p: any = app.project, start: any = app.state.startDate || '2024-07-15';
  const act: any = app.projActive ? app.projActive() : null, cp: any = act ? app._custom.proj : null; // a saved project version is open
  const row: any = cp ? (app.state.projRows || []).find((r: any) => r.id === cp.id) : null, cut: any = row ? (row.cutoffs || []).find((c: any) => c.id === cp.cutoffId) : null;
  const init: any = () => ({
    rec: normalizeProps(api.ext('F23')), name: p.name || '', code: cp ? cp.code : '', label: cp ? cp.label : '', notes: cut ? cut.notes || '' : '',
    dataDate: isoOf(p.dataDate | 0, start), target: p.deadlineWd != null ? isoOf(finishDayOfWd(p, p.deadlineWd), start) : '', cal: p.defaultCal,
    ld: p.penaltyPerDay || 0, dayCost: p.dayCost || 0, newVer: true,
  });
  const [page, setPage] = React.useState(props && props.mode === 'new' ? 'new' : (props && props.page) || 'general');
  const [d, setD] = React.useState(init);
  React.useEffect(() => { if (props && props.page) setPage(props.page); }, [props]); // L-10: opened from a calculation row: go to its page
  const [msg, setMsg] = React.useState('');
  const [nw, setNw] = React.useState({ code: 'SW001', name: 'Teste de Marcos Decisorios', label: 'v1', dataDate: '2010-05-31', dataTime: '08:00', targetDate: '2010-07-01', targetTime: '08:00', cal: 'wd5', fmt: 'dd/mm/yyyy', crit: 0, dur: 5, template: 'blank' });
  const [nwStep, setNwStep] = React.useState(1);
  const [creating, setCreating] = React.useState(false);
  // another project or version opened (New project, the version picker): the form follows it
  const openKey: any = (cp ? cp.id + ':' + cp.cutoffId : 'demo') + '|' + (p && p.key) + '|' + start;
  const lastKey: any = React.useRef(openKey);
  React.useEffect(() => { if (lastKey.current !== openKey) { lastKey.current = openKey; setD(init()); } }); // eslint-disable-line react-hooks/exhaustive-deps
  const set: any = (patch: any) => setD((x: any) => ({ ...x, ...patch }));
  const setRec: any = (patch: any) => setD((x: any) => ({ ...x, rec: { ...x.rec, ...patch } }));
  const rows: any = floatRows(app), r: any = d.rec;
  const logDepth: any = ((api.ext('F31') || {}).depth > 0) ? api.ext('F31').depth : 200; // the one logbook depth, kept with F31
  const cpm: any = app.baseline;
  const fin: any = app.spiderOn && app.spiderOn() && app.spiderHeadline ? (app.spiderHeadline('cpm') || {}).dur : cpm && cpm.makespanWd;
  const deadlineWd: any = d.target ? deadlineWdOf(p, dayOf(d.target, start)) : null;
  const variance: any = deadlineWd != null && fin != null ? Math.round((deadlineWd - fin) * 10) / 10 : null;
  const register: any = ((app.state.an || {}).risk || {}).register || [];
  const bands: any = rebandRegister(register, r.risk.classes);
  // T-05 Additional page: a project code is checked while typing (ASSUMED rules); Save stays off while any rule fails, and a viewer edits nothing
  const ro: any = api.role() === 'viewer';
  const pending: any = portfolioPending(app.state.datasetKey === 'custom' && app._custom && app._custom.proj, app.state.projRows); // saved project open, its row not listed yet
  const others: any = (app.state.projRows || []).filter((x: any) => !cp || x.id !== cp.id).map((x: any) => x.code);
  const codeChk: any = cp ? checkProjectCode(d.code, others) : null, baseChk: any = checkProjectCode(r.baseline.code, [], { unique: false, allowEmpty: true });
  const errN: any = (codeChk && !codeChk.ok ? 1 : 0) + (baseChk.ok ? 0 : 1);
  const errTxt: any = t(errN === 1 ? 'ws.props.err_1' : 'ws.props.err_n', { n: errN });
  const why: any = (c: any, nm: any) => t('ws.props.cr_' + c.key, { c: c.bad, n: nm });
  const save: any = async () => {
    if (errN || ro) return;
    const dd: any = dayOf(d.dataDate, start), edited: any = { ...p };
    let sched: any = false;
    const renamed: any = !!(d.name && d.name !== p.name), rowName: any = renamed && !!(cp && app.projApi); // a library project's name lives on its row (stored below, awaited), not an unsaved edit
    if (renamed && !rowName) { edited.name = d.name; sched = true; }
    if (dd != null && dd >= 0 && dd !== (p.dataDate | 0)) { edited.dataDate = dd; sched = true; }
    if (deadlineWd !== (p.deadlineWd ?? null)) { edited.deadlineWd = deadlineWd; sched = true; }
    if (d.cal && d.cal !== p.defaultCal && p.calendars[d.cal]) { edited.defaultCal = d.cal; sched = true; }
    if (Number.isFinite(+d.ld) && +d.ld >= 0 && +d.ld !== (p.penaltyPerDay || 0)) { edited.penaltyPerDay = +d.ld; sched = true; }
    if (Number.isFinite(+d.dayCost) && +d.dayCost >= 0 && +d.dayCost !== (p.dayCost || 0)) { edited.dayCost = +d.dayCost; sched = true; }
    const rec: any = normalizeProps(r);
    let res: any = { ok: true };
    // one Undo step: the schedule fields and the record travel in the same commit
    if (sched) res = api.commit({ ...edited, ext: { ...(p.ext || {}), F23: rec } }, t('ws.props.title'));
    else if (JSON.stringify(rec) !== JSON.stringify(normalizeProps(api.ext('F23')))) api.setExt('F23', rec, t('ws.props.title')); // an unchanged record is no edit
    if (!res.ok) { setMsg(res.error || 'error'); return; }
    try {
      if (cp && app.projApi) {
        // a changed data date on a saved version: Apply creates the next version at that date and keeps this one as it is
        const nextVer: any = !!(d.newVer && cut && d.dataDate && d.dataDate !== cut.cutoff_date);
        if (nextVer) {
          const c = await app.projNewUpdate(cp.cutoffId, { cutoff_date: d.dataDate, notes: d.notes });
          if (!c) return;
        }
        if (d.name !== (row && row.name)) await app.projApi.patchProject(cp.id, { name: d.name });
        if (rowName) { app.project.name = d.name; app.setState({ customName: d.name }); }
        const code = d.code && d.code.toUpperCase() !== cp.code ? { code: d.code } : null;
        const notes = !nextVer && d.notes !== ((cut && cut.notes) || '') ? d.notes : null;
        if (code || notes !== null) await app.projSaveNavMeta(cp.id, code, cp.cutoffId, notes);
        const body: any = {};
        if (!nextVer && d.label && d.label !== cp.label) body.label = d.label;
        if (!nextVer && d.dataDate && cut && d.dataDate !== cut.cutoff_date) body.cutoff_date = d.dataDate;
        if (Object.keys(body).length) await app.projPatchCutoff(cp.cutoffId, body);
        await app.projLoad();
      }
      setMsg(t('ws.props.saved'));
    } catch (e: any) { setMsg(String((e && e.message) || e)); }
  };
  const create: any = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const pr: any = await createFromProperties(app, nw);
      if (!pr) return;
      setMsg(t('ws.props.saved') + ': ' + pr.code);
      setPage('general'); setNwStep(1);
    } catch (e: any) { setMsg(String((e && e.message) || e)); }
    finally { setCreating(false); }
  };
  const num: any = (v: any, f: any) => <input type="number" min="0" value={v} onChange={(e: any) => f(e.target.value === '' ? 0 : +e.target.value)} style={{ width: 80 }} />;
  const pages: any = [{ v: 'general', label: t('ws.props.p_general') }, { v: 'calc', label: t('ws.props.p_calc') }, { v: 'additional', label: t('ws.props.p_additional') }, { v: 'portfolio', label: t('ws.props.p_portfolio') }, { v: 'risks', label: t('ws.props.p_risks') }, { v: 'new', label: t('ws.props.new') }];
  return (
    <div className="c4" data-testid="f23">
      <div className="c4-head">
        <span className="c4-title">{t('ws.props.title')}</span><Chip>{cp ? cp.code + ' · ' + cp.label : p.name}</Chip>
        <span className="c4-grow" />{msg ? <span className="c4-sub" data-testid="f23-msg">{msg}</span> : null}
        {page !== 'new' ? <Btn onClick={() => { setD(init()); setMsg(''); }} disabled={ro} title={t('ws.props.cancel_tip')} data-testid="f23-cancel">{t('ws.props.cancel')}</Btn> : null}
        {page !== 'new' ? <Btn kind="primary" onClick={save} disabled={!!errN || ro} title={ro ? t('ws.props.viewer') : errN ? t('ws.props.save_off', { e: errTxt }) : ''} data-testid="f23-save">{t('ws.props.apply')}</Btn> : null}
      </div>
      {page === 'additional' && errN && !ro ? <div className="c4-note" style={{ textAlign: 'right', padding: '2px 14px' }} data-testid="f23-save-why">{t('ws.props.save_off', { e: errTxt })}</div> : null}
      <Tabs tabs={pages} value={page} onChange={setPage} />
      <fieldset className="c4-body" disabled={ro} style={{ border: 0, margin: 0, minWidth: 0 }}>
        {ro ? <div className="c4-note" role="status" data-testid="f23-viewer"><b>{t('ws.props.viewer_hd')}</b> {t('ws.props.viewer')}</div> : null}
        {page === 'general' ? (<>
          <Sec>
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
              <label className="c4-field">{t('ws.props.name')}<input value={d.name} onChange={(e: any) => set({ name: e.target.value })} data-testid="f23-name" /></label>
              <label className="c4-field">{t('ws.props.code')}<input value={d.code} disabled={!cp} onChange={(e: any) => set({ code: e.target.value })} data-testid="f23-code" /></label>
              <label className="c4-field">{t('ws.props.version')}<input value={d.label} disabled={!cp} onChange={(e: any) => set({ label: e.target.value })} data-testid="f23-version" /></label>
              <label className="c4-field">{t('ws.props.storage')}<input value={cp ? t('ws.props.st_my') : t('ws.props.st_unsaved')} readOnly /></label>
            </div>
          </Sec>
          <div className="c4-grid">
            <Sec title={t('ws.props.data_date') + ' / ' + t('ws.props.target')} testid="f23-dates">
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <label className="c4-field">{t('ws.props.data_date')}<input type="date" value={d.dataDate} onChange={(e: any) => set({ dataDate: e.target.value })} data-testid="f23-data-date" /></label>
                <label className="c4-field">&nbsp;<input type="time" value={r.dataTime} onChange={(e: any) => setRec({ dataTime: e.target.value })} data-testid="f23-data-time" title={t('ws.tipfix.data_time')} /></label>
              </div>
              {cp && cut && d.dataDate && d.dataDate !== cut.cutoff_date ? (
                <div data-testid="f23-newver" style={{ marginTop: 6 }}>
                  <Check checked={d.newVer} onChange={(v: any) => set({ newVer: v })} label={t('ws.props.newver', { date: d.dataDate })} sub={t('ws.props.newver_sub', { label: cp.label })} testid="f23-newver-check" />
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
                <label className="c4-field">{t('ws.props.target')}<input type="date" value={d.target} onChange={(e: any) => set({ target: e.target.value })} data-testid="f23-target" /></label>
                <label className="c4-field">&nbsp;<input type="time" value={r.targetTime} onChange={(e: any) => setRec({ targetTime: e.target.value })} title={t('ws.tipfix.target_time')} /></label>
                {d.target ? <Btn kind="link" onClick={() => set({ target: '' })}>x</Btn> : null}
              </div>
              <div style={{ marginTop: 8 }} data-testid="f23-variance">{variance == null ? <Chip kind="na">{t('ws.props.no_target')}</Chip>
                : <Chip kind={variance < 0 ? 'bad' : 'good'}>{t('ws.props.variance', { v: signed(variance, 1), fin })}</Chip>}{deadlineWd != null ? <span className="c4-key"> deadlineWd {deadlineWd}</span> : null}</div>
            </Sec>
            <Sec title={t('ws.props.calendar') + ' / ' + t('ws.props.notes')}>
              <label className="c4-field">{t('ws.props.calendar')}<select value={d.cal} onChange={(e: any) => set({ cal: e.target.value })} data-testid="f23-cal">{Object.keys(p.calendars || {}).map((k: any) => <option key={k} value={k}>{(p.calendars[k] && p.calendars[k].name) || k}</option>)}</select></label>
              <label className="c4-field" style={{ marginTop: 6 }}>{t('ws.props.notes')}<textarea rows={3} value={d.notes} disabled={!cp} onChange={(e: any) => set({ notes: e.target.value })} /></label>
            </Sec>
          </div>
          <Sec title={t('ws.props.critical')} testid="f23-critical">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="number" min="0" step="0.5" value={r.critical.hours} onChange={(e: any) => setRec({ critical: { ...r.critical, hours: Math.max(0, +e.target.value || 0) } })} style={{ width: 80 }} title={t('ws.tipfix.crit_hours')} data-testid="f23-crit-hours" />
              <span>{t('ws.props.hours')}</span>
              <Radio value={r.critical.basis} onChange={(v: any) => setRec({ critical: { ...r.critical, basis: v } })} options={[{ v: 'start', label: t('ws.props.b_start') }, { v: 'finish', label: t('ws.props.b_finish') }]} />
              <Chip kind="warn" testid="f23-crit-count">{t('ws.props.crit_count', { n: criticalCount(rows, r.critical) })}</Chip>
            </div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.crit_note')}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }} data-testid="f23-strip">
              <span className="c4-key">{t('ws.props.strip_hd')}</span>
              {limitStrip(rows, r.critical.basis).map((x: any) => <Chip key={x.hours} kind={x.hours === r.critical.hours ? 'warn' : undefined} testid={'f23-strip-' + x.hours}>{x.hours} h <b>{x.n}</b></Chip>)}
            </div>
            <div className="c4-key" style={{ marginTop: 6 }} data-testid="f23-user">{t('ws.props.cur_user')}: {app.gtUser ? app.gtUser() : 'local'} ({api.role()})</div>
          </Sec>
          <Sec>
            <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{t('ws.props.default_dur')} {num(r.defaultDur, (v: any) => setRec({ defaultDur: v }))}</label>
            <Check checked={r.autoRecalc} onChange={(v: any) => setRec({ autoRecalc: v })} label={t('ws.props.auto')} sub={t('ws.props.auto_sub')} testid="f23-auto" />
          </Sec>
        </>) : null}
        {page === 'calc' ? (
          <Sec title={t('ws.props.calc_hd')} testid="f23-calc">
            <Check checked={r.autoRecalc} onChange={(v: any) => setRec({ autoRecalc: v })} label={t('ws.props.auto')} sub={t('ws.props.calc_auto_sub')} testid="f23-calc-auto" />
            <Check checked={r.incremental} off={api.role() === 'viewer'} onChange={(v: any) => setRec({ incremental: v })} label={<>{t('ws.props.incr')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></>} sub={api.role() === 'viewer' ? t('ws.props.incr_viewer') : t('ws.props.incr_sub')} testid="f23-incr" />
          </Sec>
        ) : null}
        {page === 'additional' ? (<>
          <div className="c4-grid">
            <Sec title={t('ws.props.format')}>
              <select value={r.format.date} onChange={(e: any) => setRec({ format: { ...r.format, date: e.target.value } })}>{['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy'].map((f: any) => <option key={f}>{f}</option>)}</select>
              <label className="c4-field" style={{ marginTop: 6 }}>{t('ws.props.decimals')} {num(r.format.decimals, (v: any) => setRec({ format: { ...r.format, decimals: v } }))}</label>
              <div className="c4-note">{t('ws.props.stored_note')}</div>
            </Sec>
            <Sec title={t('ws.props.baseline')}>
              {['version', 'storage'].map((k: any) => <label key={k} className="c4-field">{t('ws.props.' + k)}<input value={r.baseline[k]} onChange={(e: any) => setRec({ baseline: { ...r.baseline, [k]: e.target.value } })} /></label>)}
            </Sec>
          </div>
          <Sec title={t('ws.props.more_hd')} testid="f23-more" right={<span className="c4-note" style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0 }}><Chip kind="dash" testid="f23-stored-hd">{t('ws.props.stored_only')}</Chip> {t('ws.props.stored_only_note')}</span>}>
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              {[['defaultTeam', 'team'], ['keyNumber', 'key'], ['ifcPath', 'ifc'], ['currentUser', 'user']].map(([k, id]: any) => <div key={k}><div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}><label className="c4-field" style={{ flex: 1 }}>{t('ws.props.m_' + id)}<input value={r[k]} placeholder={id === 'ifc' ? t('ws.props.ifc_ph') : undefined} inputMode={id === 'key' ? 'decimal' : undefined} style={id === 'key' ? { textAlign: 'right' } : undefined} onChange={(e: any) => setRec({ [k]: e.target.value })} data-testid={'f23-m-' + id} /></label><Chip kind="dash" testid={'f23-stored-' + id}>{t('ws.props.stored_only')}</Chip></div>{id === 'ifc' && !r.ifcPath ? <span className="c4-note" data-testid="f23-ifc-empty">{t('ws.props.opt_empty')}</span> : null}</div>)}
              <label className="c4-field">{t('ws.props.m_depth')}<input type="number" min="1" max="100000" style={{ textAlign: 'right' }} defaultValue={logDepth} key={logDepth} onBlur={(e: any) => { if (+e.target.value !== logDepth) api.setExt('F31', { ...(api.ext('F31') || {}), depth: normDepth(e.target.value) }, t('ws.props.m_depth')); }} data-testid="f23-m-depth" /><span className="c4-note">{t('ws.props.m_depth_note')}</span></label>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Check checked={r.chat} onChange={(v: any) => setRec({ chat: v })} label={t('ws.props.m_chat')} testid="f23-m-chat" /><Chip kind="dash" testid="f23-stored-chat">{t('ws.props.stored_only')}</Chip></div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.more_note')}</div>
          </Sec>
          <Sec title={t('ws.props.pcode_hd')} right={<Chip kind="warn">{t('ws.props.assumed')}</Chip>} testid="f23-pcode">
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
              <label className="c4-field">{t('ws.props.code')}<input value={d.code} disabled={!cp} aria-invalid={!!(codeChk && !codeChk.ok)} className={codeChk && !codeChk.ok ? 'bad' : ''} onChange={(e: any) => set({ code: e.target.value })} data-testid="f23-pcode-input" />
                {codeChk && !codeChk.ok ? <span className="c4-bad" role="alert" data-testid="f23-pcode-err">{why(codeChk, d.code)}</span> : null}</label>
              <label className="c4-field">{t('ws.props.baseline_code')}<input value={r.baseline.code} aria-invalid={!baseChk.ok} className={!baseChk.ok ? 'bad' : ''} onChange={(e: any) => setRec({ baseline: { ...r.baseline, code: e.target.value } })} data-testid="f23-pcode-base" />
                {!baseChk.ok ? <span className="c4-bad" role="alert" data-testid="f23-pcode-base-err">{why(baseChk, r.baseline.code)}</span> : null}</label>
            </div>
            {pending ? <div className="c4-note" role="status" aria-live="polite" data-testid="f23-pcode-loading">{t('ws.props.checking')}<div className="c4-bar" style={{ marginTop: 4 }}><i style={{ width: '40%' }} /></div><div>{t('ws.props.checking_why')}</div></div> : null}
            {cp ? <ul className="c4-rules" data-testid="f23-pcode-rules">{[['len', t('ws.props.rule_len', { n: 20 })], ['chars', t('ws.props.rule_chars')], ['unique', t('ws.props.rule_unique')]].map(([k, txt]: any) => { const ok = codeChk.rules[k]; return <li key={k} data-testid={'f23-rule-' + k} data-ok={ok ? 'true' : 'false'} aria-label={txt + ': ' + (ok ? t('ws.props.rule_met') : t('ws.props.rule_not_met'))}><span aria-hidden="true" className={ok ? 'ok' : 'no'}>{ok ? '\u2713' : '\u2717'}</span> {txt}</li>; })}</ul>
              : pending ? null : <div className="c4-note" data-testid="f23-pcode-unsaved">{t('ws.props.pcode_unsaved')}</div>}
          </Sec>
          <Sec title={t('ws.props.dcma_hd')} testid="f23-dcma">
            <table className="c4-tbl"><thead><tr><th>{t('ws.props.dcma_metric')}</th><th className="n">{t('ws.props.band_pass')}</th><th className="n">{t('ws.props.band_warn')}</th><th>{t('ws.props.band_now')}</th></tr></thead>
              <tbody>{dcmaBands(p, app.baseline).map((b: any) => <tr key={b.code} data-testid={'f23-dcma-' + b.code}><td>{b.name}</td><td className="n">{b.pass ?? '—'}</td><td className="n">{b.warn ?? '—'}</td><td><Chip kind={b.status === 'pass' ? 'good' : b.status === 'warn' ? 'warn' : b.status === 'fail' ? 'bad' : 'na'}>{b.status}</Chip> <span className="c4-key">{b.now}</span></td></tr>)}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.dcma_note')}</div>
          </Sec>
          <Sec title={t('ws.props.units_hd')} testid="f23-units">
            {(() => { const u = timeUnits(p); return (
              <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                <label className="c4-field">{t('ws.props.u_hpd')}<input value={u.hpd} disabled data-testid="f23-u-hpd" /></label>
                <label className="c4-field">{t('ws.props.u_deadline')}<input value={deadlineWd ?? ''} disabled data-testid="f23-u-deadline" /></label>
                <label className="c4-field">{t('ws.props.u_ld')}<input type="number" min="0" value={d.ld} onChange={(e: any) => set({ ld: e.target.value })} data-testid="f23-u-ld" /></label>
                <label className="c4-field">{t('ws.props.u_daycost')}<input type="number" min="0" value={d.dayCost} onChange={(e: any) => set({ dayCost: e.target.value })} data-testid="f23-u-daycost" /></label>
              </div>); })()}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.units_note')}</div>
          </Sec>
          <Sec title={t('ws.props.scen_hd')} testid="f23-scen">
            <table className="c4-tbl"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{t('ws.props.scen_code')}</th><th>{t('ws.props.scen_ver')}</th></tr></thead>
              <tbody>{['pes', 'exp', 'opt'].map((w: any) => { const id = (((p.ext || {}).F60 || {}).versions || {})[w]; const pr = id ? (app.state.projRows || []).find((x: any) => (x.cutoffs || []).some((c: any) => c.id === id)) : null, c = pr ? pr.cutoffs.find((x: any) => x.id === id) : null;
                return <tr key={w} data-testid={'f23-scen-' + w}><td><b>{w.toUpperCase()}</b></td><td>{pr ? pr.code : '—'}</td><td>{c ? c.label : '—'}</td></tr>; })}</tbody></table>
          </Sec>
          <Sec title={t('ws.props.thresholds')} testid="f23-thresholds">
            {(() => { const c = thresholdCounts(rows, r.thresholds); return (
              <table className="c4-tbl"><tbody>
                <tr><td>{t('ws.props.high_float')}</td><td>{num(r.thresholds.highFloat, (v: any) => setRec({ thresholds: { ...r.thresholds, highFloat: v } }))}</td><td>{t('ws.props.n_above', { n: c.highFloat })}</td></tr>
                <tr><td>{t('ws.props.upper')} (wd)</td><td>{num(r.thresholds.upper, (v: any) => setRec({ thresholds: { ...r.thresholds, upper: v } }))}</td><td>{t('ws.props.n_above', { n: c.upper })}</td></tr>
                <tr><td>{t('ws.props.average')} (wd)</td><td>{num(r.thresholds.average, (v: any) => setRec({ thresholds: { ...r.thresholds, average: v } }))}</td><td>{t('ws.props.n_above', { n: c.average })}</td></tr>
              </tbody></table>); })()}
          </Sec>
        </>) : null}
        {page === 'portfolio' ? (() => { const pv = portfolioView(p), pf = r.portfolio, setPf = (x: any) => setRec({ portfolio: { ...pf, ...x } }); return (
          <>
            <Sec title={t('ws.props.p_portfolio')} testid="f23-portfolio">
              <Check checked={pf.member} onChange={(v: any) => setPf({ member: v })} label={t('ws.props.member')} testid="f23-member" />
              <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                <label className="c4-field">{t('ws.props.portfolio_name')}
                  <input list="f23-prog-list" value={pf.name} onChange={(e: any) => setPf({ name: e.target.value })} data-testid="f23-portfolio-name" />
                  <datalist id="f23-prog-list">{pv.name ? <option value={pv.name} /> : null}</datalist></label>
                <label className="c4-field">{t('ws.props.prio')}<input type="number" min="1" max="100" value={pf.priority} onChange={(e: any) => setPf({ priority: Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 1)) })} data-testid="f23-prio" /></label>
                <label className="c4-field">{t('ws.props.manager')}<input value={pf.manager} onChange={(e: any) => setPf({ manager: e.target.value })} data-testid="f23-manager" /></label>
              </div>
              <Check checked={pf.include} onChange={(v: any) => setPf({ include: v })} label={t('ws.props.pf_include')} testid="f23-pf-include" />
              <Check checked={pf.share} onChange={(v: any) => setPf({ share: v })} label={t('ws.props.pf_share')} testid="f23-pf-share" />
              <Check checked={pf.lock} onChange={(v: any) => setPf({ lock: v })} label={t('ws.props.pf_lock')} testid="f23-pf-lock" />
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.portfolio_note')}</div>
            </Sec>
            <Sec title={t('ws.props.pf_list')} testid="f23-pf-list">
              {pv.members.length ? <table className="c4-tbl"><tbody>{pv.members.map((m: any) => <tr key={m.id} data-testid={'f23-pf-m-' + m.id}><td><b>{m.name}</b></td><td>{m.version}</td><td className="n">{m.priority ?? '—'}</td></tr>)}</tbody></table>
                : <div className="c4-note" data-testid="f23-pf-none">{t('ws.props.pf_none')}</div>}
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.pf_note')}</div>
            </Sec>
          </>); })() : null}
        {page === 'risks' ? (<>
          <div className="c4-grid">
            <Sec title={t('ws.props.classes')} testid="f23-classes">
              {['vhigh', 'high', 'average', 'low'].map((k: any) => <label key={k} className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}><span style={{ width: 90 }}>{t('ws.props.c_' + k)}</span>{num(r.risk.classes[k], (v: any) => setRec({ risk: { ...r.risk, classes: { ...r.risk.classes, [k]: v } } }))}</label>)}
            </Sec>
            <Sec title={t('ws.props.impact')}>
              <div style={{ display: 'flex', gap: 6 }}>{r.risk.impact.map((v: any, i: any) => <input key={i} type="number" min="0" step="0.5" value={v} style={{ width: 54 }} onChange={(e: any) => setRec({ risk: { ...r.risk, impact: r.risk.impact.map((x: any, j: any) => (j === i ? Math.max(0, +e.target.value || 0) : x)) } })} />)}</div>
            </Sec>
          </div>
          <Sec title={t('ws.props.risk_limits')} testid="f23-risk-limits">
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{t('ws.props.risk_upper')} {num(r.thresholds.upper, (v: any) => setRec({ thresholds: { ...r.thresholds, upper: v } }))}</label>
              <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{t('ws.props.risk_avg')} {num(r.thresholds.average, (v: any) => setRec({ thresholds: { ...r.thresholds, average: v } }))}</label>
              <span className="c4-key">{t('ws.props.risk_was', { n: 8 })}</span>
            </div>
            <div className="c4-note">{t('ws.props.risk_score')}</div>
          </Sec>
          {(() => { const rb = rebandTable(register, r); return (
            <Sec title={t('ws.props.risk_table')} testid="f23-reband">
              {rb.rows.length ? <table className="c4-tbl"><thead><tr><th>{t('ws.props.risk_id')}</th><th className="n">P</th><th className="n">I</th><th className="n">SC</th><th>{t('ws.props.risk_band_was')}</th><th>{t('ws.props.risk_band_now')}</th></tr></thead>
                <tbody>{rb.rows.map((x: any) => <tr key={x.id} data-testid={'f23-reband-' + x.id} style={x.changed ? { background: 'var(--bad-soft)' } : null}><td><b>{x.id}</b> <span className="c4-muted">{x.name}</span></td><td className="n">{x.prob}</td><td className="n">{x.coef}</td><td className="n">{x.score}</td><td>{x.was}</td><td><b>{x.now}</b></td></tr>)}</tbody></table>
                : <div className="c4-note">{t('ws.props.risk_none')}</div>}
              <div className="c4-key" style={{ marginTop: 6 }} data-testid="f23-reband-changed">{t('ws.props.risk_changed', { n: rb.changed })}</div>
            </Sec>); })()}
          <Sec title={t('ws.props.register', { n: Object.values(bands).reduce((a: any, b: any) => a + b, 0) })} testid="f23-register">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{RISK_CLASSES.map((k: any) => <Chip key={k} kind={k === 'vhigh' || k === 'high' ? 'bad' : k === 'average' ? 'warn' : 'good'} testid={'f23-band-' + k}>{t('ws.props.c_' + k)}: {bands[k]}</Chip>)}</div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.props.register_note')}</div>
          </Sec>
        </>) : null}
        {page === 'new' ? (
          <Sec title={t('ws.props.new') + ' · ' + t('ws.props.step', { n: nwStep })} testid="f23-new">
            {nwStep === 1 ? (
              <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                {[['code', 'ws.props.code'], ['name', 'ws.props.name'], ['label', 'ws.props.version']].map(([k, l]: any) => <label key={k} className="c4-field">{t(l)}<input value={(nw as any)[k]} onChange={(e: any) => setNw({ ...nw, [k]: e.target.value })} data-testid={'f23-new-' + k} /></label>)}
                <label className="c4-field">{t('ws.props.start_from')}<select value={nw.template} onChange={(e: any) => setNw({ ...nw, template: e.target.value })} data-testid="f23-new-from">{NEW_PROJECT_TEMPLATES.map((tpl: any) => <option key={tpl.id} value={tpl.id}>{t(tpl.labelKey)}</option>)}</select></label>
              </div>
            ) : (
              <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                <label className="c4-field">{t('ws.props.data_date')}<input type="date" value={nw.dataDate} onChange={(e: any) => setNw({ ...nw, dataDate: e.target.value })} data-testid="f23-new-data" /></label>
                <label className="c4-field">&nbsp;<input type="time" value={nw.dataTime} onChange={(e: any) => setNw({ ...nw, dataTime: e.target.value })} title={t('ws.tipfix.data_time')} /></label>
                <label className="c4-field">{t('ws.props.target')}<input type="date" value={nw.targetDate} onChange={(e: any) => setNw({ ...nw, targetDate: e.target.value })} data-testid="f23-new-target" /></label>
                <label className="c4-field">&nbsp;<input type="time" value={nw.targetTime} onChange={(e: any) => setNw({ ...nw, targetTime: e.target.value })} title={t('ws.tipfix.target_time')} /></label>
                <label className="c4-field">{t('ws.props.calendar')}<select value={nw.cal} onChange={(e: any) => setNw({ ...nw, cal: e.target.value })} data-testid="f23-new-cal"><option value="wd5">{t('ws.props.cal_5')}</option><option value="all7">{t('ws.props.cal_7')}</option></select></label>
                <label className="c4-field">{t('ws.props.format')}<select value={nw.fmt} onChange={(e: any) => setNw({ ...nw, fmt: e.target.value })} data-testid="f23-new-fmt">{['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy'].map((f: any) => <option key={f}>{f}</option>)}</select></label>
                <label className="c4-field">{t('ws.props.crit_if')}<input type="number" min="0" step="0.5" value={nw.crit} onChange={(e: any) => setNw({ ...nw, crit: Math.max(0, +e.target.value || 0) })} data-testid="f23-new-crit" /></label>
                <label className="c4-field">{t('ws.props.default_dur')}<input type="number" min="0" value={nw.dur} onChange={(e: any) => setNw({ ...nw, dur: Math.max(0, parseInt(e.target.value, 10) || 0) })} data-testid="f23-new-dur" /></label>
              </div>
            )}
            <div className="c4-note" style={{ margin: '8px 0' }}>{nwStep === 1 ? t('ws.props.new_note') : t('ws.props.new_note2')}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {nwStep === 2 ? <Btn onClick={() => setNwStep(1)} data-testid="f23-new-back">{t('ws.props.back')}</Btn> : null}
              {nwStep === 1 ? <Btn kind="primary" onClick={() => setNwStep(2)} disabled={!nw.code} data-testid="f23-new-next">{t('ws.props.next')}</Btn>
                : <Btn kind="primary" onClick={create} disabled={creating || !nw.code || !nw.dataDate} data-testid="f23-create">{t('ws.props.create')}</Btn>}
            </div>
          </Sec>
        ) : null}
      </fieldset>
      {errN ? <div className="c4-foot" role="status" data-testid="f23-foot"><b className="c4-bad">{errTxt}</b> {t('ws.props.foot_fix')}</div> : null}
    </div>
  );
}
