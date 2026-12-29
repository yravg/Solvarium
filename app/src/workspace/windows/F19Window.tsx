// F19 Scheduling options dialog: the four calculation commands with their chained options, scope and direction, the semantics profile (day grid,
// Spider, P6) with where they differ, the RCS page (the AIRL search settings and the Spider RSC field) and the imported P6 SCHEDOPTIONS. Options the
// engines do not have are shown and marked, never faked. The record is saved on the project (api.setExt('F19')) and so with every version.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { normalizeCalcOptions, applyCalcRecord, CALC_SUPPORT, FLOW_STEPS, PROFILE_DIFFS, RESTORE_MODES, restoreUnknown, restoreAffects, restoreEnabled, p6Options, p6WhatIf } from '../logic/calcOptions.js';
import { dayGridPlan, targetCheck, backwardSummary, negativeFloat, targetDay } from '../logic/dayGridCalc.js';
import { mostLikelyOf } from '../logic/switches.js';
import { createRunLog } from '../logic/calcReport.js';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { checkpointG1 } from '../logic/levelBench.js';
import { effectiveReview, applyReview, BASES, DRAG_CALS } from '../logic/critThreshold.js';
import { determinism } from '../logic/perfMonitor.js';
import { costsOf } from '../logic/calcCommands.js';
import { calcCommand } from './F10Window.tsx';
import F19Adjust from './F19Adjust.tsx';
import { adjustChanged, alignAdjust } from '../logic/dayAdjust.js';
import { useAppRev, Chip, Btn, Sec, Check, Radio, Tabs, Bar, runKey } from './c04kit.tsx';
import { isoOfDay } from '../../util/dates.js';
import type { WinWindowProps } from './winApi.ts';

// L-02 mock order and wording of the restore choices (the engine record and RESTORE_MODES are unchanged; F18 keeps its own list)
const F19_RESTORE: any = [['none', 'ws.opts.r_none'], ['inProgress', 'ws.opts.r_prog'], ['all', 'ws.opts.r_all'], ['exceptInProgress', 'ws.opts.r_except']];
const PHASES: any = ['check', 'scope', 'cpm', 'level', 'report', 'peaks']; // the steps commandSteps reports
const RULES: any = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
const EFFORTS: any = ['quick', 'standard', 'deep'];

function liveRcs(app: any) {
  const tw: any = app.tw ? app.tw() : {};
  return { rule: tw.rule || 'LST', objective: app.state.objective || 'time', effort: tw.searchEffort || 'standard', iters: tw.saIterations ?? null, samples: tw.saSamples ?? null, seed: tw.seed ?? 12, links: tw.showDependencyLinks ?? true };
}
const sameRcs: any = (a: any, b: any) => ['rule', 'objective', 'effort', 'iters', 'samples', 'seed', 'links'].every((k: any) => a[k] === b[k]);

export default function F19Window({ api, props, close }: WinWindowProps) {
  const t: any = api.t, app: any = api.app;
  useAppRev(api);
  const mlOn: any = !!(mostLikelyOf(app.project) || {}).on; // the F61 record / Spider source is the one switch (applyCalcRecord)
  const saved: any = { ...normalizeCalcOptions(api.ext('F19')), mostLikely: mlOn };
  const savedRcs: any = (api.ext('F19') || {}).rcs || null;
  const [page, setPage] = React.useState((props && props.page) || 'general');
  const asked: any = props && props.page;
  React.useEffect(() => { if (asked) setPage(asked); }, [asked]);
  const [d, setD] = React.useState(() => ({ ...saved, rcs: { ...liveRcs(app) } }));
  const [busy, setBusy] = React.useState<any>(null);
  const restoreLocked: any = api.role() === 'viewer';
  const affects: any = React.useMemo(() => restoreAffects(app.project, d.restoreBroken), [app.project, d.restoreBroken]); // L-02: live count of what the chosen restore touches
  const [det, setDet] = React.useState<any>(null);
  const [, bump] = React.useReducer((n: any) => n + 1, 0);
  const set: any = (patch: any) => setD((x: any) => ({ ...x, ...patch }));
  const setR: any = (patch: any) => setD((x: any) => ({ ...x, rcs: { ...x.rcs, ...patch } }));
  const dirty: any = JSON.stringify(normalizeCalcOptions(d)) !== JSON.stringify(saved) || !sameRcs(d.rcs, liveRcs(app)) || (!!savedRcs && !sameRcs(d.rcs, savedRcs));
  const profile: any = app.calcProfile ? app.calcProfile() : 'day', spider: any = profile === 'spider', p6prof: any = profile === 'p6';
  const avail: any = app.calcAvail ? app.calcAvail() : { spider: false, xer: false };
  const xer: any = app._custom && app.project && app.project.key === 'custom' ? app._custom.xer : null;
  const day0: any = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const dayOf: any = (iso: any) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return null; const v = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - day0) / 86400000); return v >= 0 ? v : null; };
  const isoOf: any = (day: any) => isoOfDay(day0, day); // util/dates.js

  // Apply: the record on the project (one Undo step) and the search settings into the engine
  const apply: any = () => {
    if (badTarget || viewer) return;
    const al: any = alignAdjust(app.project, { ...normalizeCalcOptions(d), rcs: { ...d.rcs } }), rec: any = al.rec; // L-04: the Adjustable flags and the exclude list say the same
    if (rec.mostLikely !== mlOn || al.project !== app.project) { const r = api.commit(applyCalcRecord(al.project, rec), t('ws.opts.title')); if (r && r.error) api.toast(r.error); } // the branches / flags change: one commit, CPM re-solved
    else api.setExt('F19', rec, t('ws.opts.title'));
    const live: any = liveRcs(app), r: any = d.rcs;
    if (r.rule !== live.rule && app.setRule) app.setRule(r.rule);
    if (app.setTweak) app.setTweak({ ...(app.tw ? app.tw() : {}), rule: r.rule, searchEffort: r.effort, saIterations: r.iters, saSamples: r.samples, seed: r.seed, showDependencyLinks: r.links });
    if (r.objective !== live.objective) app.setState({ objective: r.objective });
    bump();
  };
  const run: any = (cmd: any) => { if (badTarget || viewer) return; apply(); setTimeout(() => calcCommand(api, cmd, setBusy, () => bump()), 0); };
  const onKey: any = (e: any) => {
    if (e.key === 'F9') { e.preventDefault(); run(e.ctrlKey ? 'level' : 'cpm'); }
    else if (e.key === 'F8') { e.preventDefault(); run(e.ctrlKey ? 'peaks' : 'costs'); }
  };
  const log: any = createRunLog(api.prefs('F10'), runKey(api)), runs: any = log.list();
  const lastOf: any = (cmd: any) => runs.slice().reverse().find((r: any) => r.cmd === cmd);
  const lastTxt: any = (r: any) => (r ? (r.status === 'ok' ? (r.finishText || '') + (r.finishWd != null ? ' · ' + r.finishWd + ' wd' : '') : r.status) : '—');
  const no: any = (k: any, v: any) => { const s = (CALC_SUPPORT as any)[k]; const x = typeof s === 'string' ? s : s[v]; return x === 'no'; };
  const tag: any = (k: any, v: any) => { const s = (CALC_SUPPORT as any)[k]; const x = typeof s === 'string' ? s : s[v]; return x === 'no' ? t('ws.c4.not_in_engine') : x === 'same' ? t('ws.c4.same_here') : x === 'always' ? t('ws.c4.always') : ''; };
  const dayProf: any = profile === 'day', fwdFin: any = app.baseline ? app.baseline.makespan : 0;
  const tc: any = dayProf && d.direction === 'backward' ? targetCheck(app.state.startDate, d.targetFinish, fwdFin, app.project) : { state: 'empty' };
  const nf: any = React.useMemo(() => (tc.state === 'early' ? negativeFloat(app.project, app.state.startDate, d.targetFinish) : null), [tc.state, app.project, app.state.startDate, d.targetFinish]); // L-01: what the early target costs, from a real backward solve
  const badTarget: any = tc.state === 'invalid'; // L-01: Apply and the run commands stay off until the date is valid
  const tcInfo: any = tc.state === 'empty' && dayProf ? <div className="c4-note" data-testid="f19-target-hint">{t('ws.opts.target_hint', { fin: app.fmtDate(Math.max(0, fwdFin - 1)) })}</div>
    : badTarget ? <div className="c4-note c4-bad c4-err" role="alert" data-testid="f19-target-bad">{t('ws.opts.target_bad', { date: app.fmtDate(0) })}</div>
    : tc.state === 'early' ? <div className="c4-note c4-warnstrip" role="status" data-testid="f19-target-early"><b>{t('ws.opts.target_early', { target: app.fmtDate(Math.max(0, (targetDay(app.state.startDate, d.targetFinish) as any) - 1)), n: tc.late })}</b>{nf && nf.n > 0 ? <div data-testid="f19-target-early-body">{t('ws.opts.target_early_body', { k: nf.n, w: '−' + Math.abs(nf.worst) })}</div> : null}</div> : null;
  const targetField: any = d.direction === 'backward' && !p6prof ? <label className="c4-field" style={{ marginTop: 6 }}><span>{t('ws.opts.target')}{(d.targetFinish || null) !== (saved.targetFinish || null) ? <> <span className="c4-tag" data-testid="f19-target-changed">{t('ws.opts.tag_changed')}</span></> : null}</span>
    {dayProf ? <input type="date" value={d.targetFinish ? d.targetFinish.slice(0, 10) : ''} aria-invalid={badTarget || undefined} onChange={(e: any) => set({ targetFinish: e.target.value ? e.target.value + 'T23:59' : null })} data-testid="f19-target" />
      : <input type="datetime-local" value={d.targetFinish || ''} onChange={(e: any) => set({ targetFinish: e.target.value || null })} data-testid="f19-target" />}
    {tc.state === 'empty' && dayProf ? null : <span className="c4-note">{dayProf ? t('ws.opts.target_note_dg', { fin: app.fmtDate(Math.max(0, fwdFin - 1)) }) : t(spider ? 'ws.opts.target_note' : 'ws.opts.target_note_day')}</span>}{tcInfo}</label> : null;
  // L-03: one stored value (ext.F06 floats) behind the Reserves page and the CPM page
  const rvAll: any = effectiveReview(app.project), viewer: any = api.role() === 'viewer'; // the viewer role cannot commit: the box is greyed with its reason
  const setRv: any = (patch: any) => { const r = api.commit(applyReview(app.project, patch), t('ws.opts.p_reserves')); if (r && r.ok && patch.unit && app.gtSet) app.gtSet('floatUnit', patch.unit); if (r && r.ok && patch.dragCal && app.gtSet) app.gtSet('dragCal', patch.dragCal); };
  const levelled: any = !!app.leveled;
  const dg: any = profile === 'day' ? dayGridPlan(app.project, app.state.startDate) : null; // the SAVED record's placed dates (Apply first)
  const dgResult: any = dg ? <><LastBackward dg={dg} api={api} t={t} fmt={(day: any) => app.fmtDate(day)} /><DgResult dg={dg} t={t} fmt={(day: any) => app.fmtDate(day)} stale={dirty} /></> : null;
  const flowOn: any = { validate: 1, durations: 1, forward: 1, backward: 1, hammocks: profile === 'spider' ? 1 : 0, floats: 1, level: levelled ? 1 : 0, peaks: d.chainPeaks ? 1 : 0, costs: d.chainCosts ? 1 : 0 };
  const cmdCard: any = (cmd: any, key: any, label: any, sub: any, lastRun: any) => (
    <div className="c4-sec" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="c4-key">{key}</span><b>{label}</b></div>
      <div className="c4-note">{sub}</div>
      <div className="c4-mono" style={{ fontSize: 11 }}>{t('ws.opts.last', { v: lastTxt(lastRun) })}</div>
      <Btn kind={cmd === 'cpm' ? 'primary' : undefined} disabled={viewer} onClick={() => run(cmd)} data-testid={'f19-run-' + cmd}>{label}</Btn>
    </div>
  );
  const familyPage: any = page === 'cpm' || page === 'costs' || page === 'peaks';
  const pages: any = familyPage
    ? [{ v: page, label: t('ws.bar.opt_' + page) }, { v: 'general', label: t('ws.opts.p_all') }]
    : [{ v: 'general', label: t('ws.opts.p_general') }, { v: 'reserves', label: t('ws.opts.p_reserves') }, { v: 'profile', label: t('ws.opts.p_profile') }, { v: 'rcs', label: t('ws.opts.p_rcs') }, { v: 'p6', label: t('ws.opts.p_p6') }];
  const algo: any = (id: any, on: any, name: any, detail: any, pick: any, block: any) => (
    <button key={id} type="button" className="c4-sec" data-testid={'f19-algo-' + id} disabled={!!block} onClick={block ? undefined : pick}
      style={{ textAlign: 'left', cursor: block ? 'default' : 'pointer', opacity: block ? 0.72 : 1, boxShadow: on ? 'inset 0 0 0 2px #171717' : 'none', font: 'inherit', color: 'inherit' }}>
      <b>{name}</b> {on ? <> <Chip kind="good">{t('ws.c4.on')}</Chip></> : block === 'engine' ? <> <Chip kind="na">{t('ws.c4.not_in_engine')}</Chip></> : block ? <> <Chip kind="na">{t('ws.opts.prof_unavail', { src: block })}</Chip></> : null}
      <div className="c4-note">{detail}</div>
    </button>
  );
  const p6: any = page === 'p6' && xer ? p6Options(xer) : null;
  const wi: any = page === 'p6' && xer ? p6WhatIf(xer, d.p6) : null;
  const P6EDIT: any = { progress: ['Retained logic', 'Progress override', 'Actual dates'], lagCal: ['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project'], float: ['FT_FF', 'FT_SF', 'FT_Smallest'] };
  const p6Key: any = { progress: 'progress', lagCal: 'lagCal', float: 'floatType' };
  return (
    <div className="c4 c4-l01" data-testid="f19" tabIndex={-1} onKeyDown={onKey}>
      <div className="c4-head">
        <span className="c4-title" data-testid="f19-title">{page === 'cpm' || page === 'costs' || page === 'peaks' ? t('ws.bar.opt_' + page) : t('ws.opts.title')}</span>
        <Chip testid="f19-profile">{t('ws.opts.prof_' + profile)}</Chip>
        <span className="c4-grow" />
        {dirty ? <span className="c4-sub c4-warn" data-testid="f19-dirty">{t('ws.opts.unsaved')}</span> : savedRcs ? <span className="c4-sub c4-good" data-testid="f19-saved">{t('ws.opts.applied')}</span> : <span className="c4-sub">{t('ws.opts.defaults')}</span>}
        {badTarget ? <span className="c4-sub c4-bad" data-testid="f19-apply-off">{t('ws.opts.apply_off')}</span> : null}
        {familyPage ? null : <Btn disabled={viewer} onClick={() => setD((x: any) => ({ ...normalizeCalcOptions(null), p6: {}, rcs: { rule: 'LST', objective: 'time', effort: 'standard', iters: null, samples: null, seed: 12, links: true } }))} data-testid="f19-reset">{t('ws.c4.reset')}</Btn>}
        <Btn onClick={() => close && close()} data-testid="f19-cancel">{t('ws.c4.cancel')}</Btn>
        <Btn kind="primary" onClick={apply} disabled={badTarget || viewer} title={badTarget ? t('ws.opts.target_bad', { date: app.fmtDate(0) }) : viewer ? t('ws.opts.viewer_note') : undefined} data-testid="f19-apply">{t('ws.c4.apply')}</Btn>
      </div>
      <Tabs tabs={pages} value={page} onChange={setPage} />
      <div className="c4-body">
        {viewer && (page === 'general' || page === 'cpm') ? <div className="c4-note" role="status" data-testid="f19-viewer">{t('ws.opts.viewer_note')}</div> : null}
        {page === 'cpm' ? (<>
          <Sec title={t('ws.algo.which')} testid="f19-algos">
            <div className="c4-grid" title={t('ws.algo.switch')}>
              {algo('cpm-day', profile === 'day', t('ws.algo.cpm_day'), t('ws.algo.cpm_day_d'), () => app.setCalcProfile && app.setCalcProfile('day'))}
              {algo('cpm-spider', profile === 'spider', t('ws.algo.cpm_spider'), t('ws.algo.cpm_spider_d'), () => app.setCalcProfile('spider'), avail.spider ? null : 'Spider')}
              {algo('cpm-p6', profile === 'p6', t('ws.algo.cpm_p6'), t('ws.algo.cpm_p6_d'), () => app.setCalcProfile('p6'), avail.xer ? null : 'P6 XER')}
            </div>
            <hr className="c4-hr" />
            <Check checked={rvAll.floats === false} off={viewer} onChange={(v: any) => setRv({ floats: !v })} label={<>{t('ws.opts.rv_nofloats')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></>} sub={viewer ? t('ws.opts.rv_viewer') : t('ws.opts.rv_nofloats_hint')} testid="f19-cpm-nofloats" />
            <div className="c4-note">{t('ws.opts.rv_nofloats_same')}</div>
          </Sec>
          <fieldset className="c4-fs c4-grid c4-pair" disabled={viewer}>
            <Sec title={t('ws.opts.scope')} testid="f19-cpm-scope">
              <Radio stack value={d.scope} onChange={(v: any) => set({ scope: v })} testid="f19-cpm-scope-r" options={['all', 'afterDataDate', 'afterDate'].map((v: any) => ({ v, label: t('ws.opts.s_' + (v === 'all' ? 'all' : v === 'afterDataDate' ? 'dd' : 'date')), title: tag('scope', v) }))} />
              {d.scope === 'afterDate' ? <label className="c4-field" style={{ marginTop: 6 }}>{t('ws.opts.s_date')}<input type="date" value={isoOf(d.scopeDay)} onChange={(e: any) => set({ scopeDay: dayOf(e.target.value) })} data-testid="f19-cpm-scope-date" /></label> : null}
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.s_note')}</div>
            </Sec>
            <Sec title={<>{t('ws.opts.direction')}{d.direction !== saved.direction || d.asap !== saved.asap ? <> <span className="c4-tag" data-testid="f19-cpm-dir-changed">{t('ws.opts.tag_changed')}</span></> : null}</>}>
              <Radio stack value={d.direction} onChange={(v: any) => set({ direction: v })} options={[{ v: 'forward', label: t('ws.opts.d_fwd') }, { v: 'backward', label: t('ws.opts.d_bwd'), no: p6prof, title: p6prof ? t('ws.opts.not_p6') : '' }]} testid="f19-cpm-dir" />
              <Radio stack value={d.asap} onChange={(v: any) => set({ asap: v })} options={[{ v: 'asap', label: 'ASAP' }, { v: 'alap', label: 'ALAP', no: p6prof, title: p6prof ? t('ws.opts.not_p6') : '' }]} testid="f19-asap" />
              {targetField}
            </Sec>
          </fieldset>
          <Sec title={t('ws.opts.chain')}>
            <Check checked={d.chainPeaks} onChange={(v: any) => set({ chainPeaks: v })} label={t('ws.opts.chain_peaks')} sub="Ctrl+F8" testid="f19-cpm-chain-peaks" />
            <Check checked={d.chainCosts} onChange={(v: any) => set({ chainCosts: v })} label={t('ws.opts.chain_costs')} sub="F8" testid="f19-cpm-chain-costs" />
          </Sec>
          <details className="c4-other" data-testid="f19-cpm-other">
            <summary>{t('ws.opts.other_cpm')}</summary>
            <Sec>
              <Check checked={d.fillDelay} onChange={(v: any) => set({ fillDelay: v })} label={t('ws.opts.fill_delay')} sub={t('ws.opts.fill_delay_sub')} testid="f19-cpm-fill-delay" />
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><Btn kind="link" onClick={() => setPage('reserves')}>{t('ws.opts.p_reserves')}</Btn><Btn kind="link" onClick={() => setPage('p6')}>{t('ws.opts.p_p6')}</Btn></div>
            </Sec>
            {dgResult}
          </details>
        </>) : null}
        {page === 'costs' ? (
          <Sec title={t('ws.algo.which')} testid="f19-algos">
            <div className="c4-grid">
              {algo('costs-roll', true, t('ws.algo.costs_roll'), t('ws.algo.costs_roll_d'), () => {})}
              {algo('costs-mat', false, t('ws.algo.costs_mat'), t('ws.algo.costs_mat_d'), null, 'engine')}
              {algo('costs-fin', false, t('ws.algo.costs_fin'), t('ws.algo.costs_fin_d'), null, 'engine')}
            </div>
          </Sec>
        ) : null}
        {page === 'peaks' ? (
          <Sec title={t('ws.algo.which')} testid="f19-algos">
            <div className="c4-grid">
              {algo('peaks-use', true, t('ws.algo.peaks_use'), t('ws.algo.peaks_use_d'), () => {})}
              {algo('peaks-opt', false, t('ws.algo.peaks_opt'), t('ws.algo.peaks_opt_d'), null, 'engine')}
            </div>
          </Sec>
        ) : null}
        {page === 'general' ? (<>
          <Sec title={t('ws.opts.commands')} testid="f19-commands">
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              {cmdCard('cpm', 'F9', t('ws.opts.c_cpm'), t('ws.opts.c_cpm_sub'), lastOf('cpm'))}
              {cmdCard('level', 'Ctrl+F9', t('ws.opts.c_rcs'), t('ws.opts.c_rcs_sub'), lastOf('level'))}
              {cmdCard('peaks', 'Ctrl+F8', t('ws.opts.c_peaks'), t('ws.opts.c_peaks_sub'), lastOf('peaks'))}
              {cmdCard('costs', 'F8', t('ws.opts.c_costs'), t('ws.opts.c_costs_sub'), lastOf('costs'))}
            </div>
          </Sec>
          {/* L-01 / L-02 mock order: Scope | Direction, the last backward line, Restore | Durations, and the unchanged sections folded */}
          <fieldset className="c4-fs c4-grid c4-pair" disabled={viewer}>
            <Sec title={t('ws.opts.scope')} testid="f19-scope">
              <Radio stack value={d.scope} onChange={(v: any) => set({ scope: v })} testid="f19-scope" options={['all', 'afterDataDate', 'afterDate'].map((v: any) => ({ v, label: t('ws.opts.s_' + (v === 'all' ? 'all' : v === 'afterDataDate' ? 'dd' : 'date')), title: tag('scope', v) }))} />
              {d.scope === 'afterDate' ? <label className="c4-field" style={{ marginTop: 6 }}>{t('ws.opts.s_date')}<input type="date" value={isoOf(d.scopeDay)} onChange={(e: any) => set({ scopeDay: dayOf(e.target.value) })} data-testid="f19-scope-date" /></label> : null}
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.s_note')}</div>
            </Sec>
            <Sec title={<>{t('ws.opts.direction')}{d.direction !== saved.direction || d.asap !== saved.asap ? <> <span className="c4-tag" data-testid="f19-dir-changed">{t('ws.opts.tag_changed')}</span></> : null}</>} testid="f19-direction">
              <Radio stack value={d.direction} onChange={(v: any) => set({ direction: v })} options={[{ v: 'forward', label: t('ws.opts.d_fwd') }, { v: 'backward', label: t('ws.opts.d_bwd'), no: p6prof, title: p6prof ? t('ws.opts.not_p6') : '' }]} testid="f19-dir" />
              <Radio stack value={d.asap} onChange={(v: any) => set({ asap: v })} options={[{ v: 'asap', label: 'ASAP' }, { v: 'alap', label: 'ALAP', no: p6prof, title: p6prof ? t('ws.opts.not_p6') : '' }]} testid="f19-asap" />
              {targetField}
            </Sec>
          </fieldset>
          {dayProf ? <LastBackward dg={dg} api={api} t={t} fmt={(day: any) => app.fmtDate(day)} /> : null}
          <fieldset className="c4-fs c4-grid c4-pair" disabled={viewer}>
            <Sec title={<>{t('ws.opts.restore')}{d.restoreBroken !== saved.restoreBroken ? <> <span className="c4-tag" data-testid="f19-restore-changed">{t('ws.opts.tag_changed')}</span></> : null}</>}>
              <Radio stack value={d.restoreBroken} onChange={(v: any) => set({ restoreBroken: v })} testid="f19-restore"
                options={F19_RESTORE.map(([v, key]: any) => ({ v, label: t(key), tag: v === 'all' || v === 'exceptInProgress' ? t('ws.props.tag_new') : null, no: !restoreEnabled(v, profile, restoreLocked), sub: v !== 'none' && !spider && !restoreLocked ? t('ws.opts.r_spider_only') : null }))} />
              {restoreLocked ? <div className="c4-note" data-testid="f19-restore-ro">{t('ws.opts.adj_ro')}</div> : null}
              <div className="c4-note" style={{ marginTop: 4 }} data-testid="f19-restore-affects" role="status">{d.restoreBroken === 'none' ? t('ws.opts.restore_affects_none') : t('ws.opts.restore_affects', { links: affects.links, acts: affects.acts, p: affects.onProgress, o: affects.onOther })}</div>
              <div className="c4-note" style={{ marginTop: 4 }} data-testid="f19-restore-note">{t(spider ? 'ws.opts.restore_note' : 'ws.opts.restore_note_day')}</div>
              {restoreUnknown(api.ext('F19')) ? <div className="c4-note c4-warn" role="status" data-testid="f19-restore-unknown">{t('ws.opts.restore_unknown', { v: restoreUnknown(api.ext('F19')) })}</div> : null}
            </Sec>
            <Sec title={<>{t('ws.opts.durations')}{adjustChanged(d, saved) ? <> <span className="c4-tag" data-testid="f19-adj-changed">{t('ws.opts.tag_changed')}</span></> : null}</>} testid="f19-durations">
              <F19Adjust api={api} d={d} set={set} hasSpider={!!(app.project && app.project.spiderSource)} onProfile={() => setPage('profile')} />
            </Sec>
          </fieldset>
          <details className="c4-other" data-testid="f19-other">
            <summary>{t('ws.opts.other')}</summary>
            <Sec title={t('ws.opts.flow')} testid="f19-flow">
              <div className="c4-flow">{FLOW_STEPS.map((s: any, i: any) => <span key={s} className={flowOn[s] ? 'on' : 'off'}>{i + 1} {t('ws.opts.f_' + s)}</span>)}</div>
            </Sec>
            {(() => {
              const sp: any = app.spiderOn && app.spiderOn() && app.spiderHeadline ? app.spiderHeadline('cpm') : null;
              const c: any = costsOf(app, 'cpm'), g: any = checkpointG1({ wd: sp ? sp.dur : (app.baseline ? app.baseline.makespanWd : null), cost: c.total });
              const money: any = (x: any) => (x == null ? '—' : x.toLocaleString('en-GB', { minimumFractionDigits: 2 }));
              return (
                <div className="c4-grid">
                  <Sec title={t('ws.opts.g1')} kind={g.met ? 'good' : undefined} testid="f19-g1">
                    <div className="c4-mono" data-testid="f19-g1-target">{t('ws.opts.g1_target', { wd: g.target.days, cost: money(g.target.cost) })}</div>
                    <div className="c4-mono" data-testid="f19-g1-ours">{t('ws.opts.g1_ours', { wd: g.ours.days ?? '—', cost: money(g.ours.cost) })}</div>
                    <div style={{ marginTop: 4 }}><Chip kind={g.met ? 'good' : 'na'} testid="f19-g1-chip">{g.met ? t('ws.opts.g1_met') : t('ws.opts.g1_open')}</Chip></div>
                    <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.g1_note')} <Btn kind="link" onClick={() => api.open('F41')}>F41</Btn></div>
                  </Sec>
                  <Sec title={t('ws.opts.det')} testid="f19-det">
                    <Btn onClick={() => setDet(determinism(app.E, app.project, { runs: 3, iters: 120, seed: d.rcs.seed }))} data-testid="f19-det-run">{t('ws.opts.det_run')}</Btn>
                    {det ? <div style={{ marginTop: 6 }}>{det.map((x: any) => <div key={x.id} className="c4-row"><Chip kind={x.identical ? 'good' : 'bad'}>{x.identical ? t('ws.opts.det_same') : t('ws.opts.det_diff')}</Chip><b>{x.id}</b><span className="c4-key">{x.runs}x · {x.hashes[0]}</span></div>)}</div> : <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.determinism')}</div>}
                  </Sec>
                </div>); })()}
            <Sec title={t('ws.opts.chain')}>
              <Check checked={d.chainPeaks} onChange={(v: any) => set({ chainPeaks: v })} label={t('ws.opts.chain_peaks')} sub="Ctrl+F8" testid="f19-chain-peaks" />
              <Check checked={d.chainCosts} onChange={(v: any) => set({ chainCosts: v })} label={t('ws.opts.chain_costs')} sub="F8" testid="f19-chain-costs" />
              <Check checked={d.showBefore} onChange={(v: any) => set({ showBefore: v })} label={t('ws.opts.show_before')} testid="f19-show-before" />
              <Check checked={d.openReport} onChange={(v: any) => { set({ openReport: v }); api.prefs('F10').set('showReports', v); }} label={t('ws.opts.open_report')} testid="f19-open-report" />
              <Check checked={d.updateBaseline} onChange={(v: any) => set({ updateBaseline: v })} label={t('ws.opts.base_update')} sub={t('ws.opts.base_update_sub')} testid="f19-update-baseline" />
            </Sec>
            <Sec>
              <Check checked={d.mostLikely} onChange={(v: any) => set({ mostLikely: v })} label={t('ws.opts.most_likely')} sub={t('ws.opts.most_likely_sub')} testid="f19-most-likely" />
              <Check checked={d.fillDelay} onChange={(v: any) => set({ fillDelay: v })} label={t('ws.opts.fill_delay')} sub={t('ws.opts.fill_delay_sub')} testid="f19-fill-delay" />
            </Sec>
            <Sec title={t('ws.opts.p6_lag_float')} testid="f19-lagfloat">
              <label className="c4-field">{t('ws.opts.p6_lagcal')}
                <select disabled={!xer} value={d.p6.lagCal || ''} onChange={(e: any) => set({ p6: { ...d.p6, lagCal: e.target.value || undefined } })} data-testid="f19-lagcal" title={xer ? '' : t('ws.opts.p6_only')}>
                  <option value="">{t('ws.opts.p6_as_file')}</option>{['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project'].map((v: any) => <option key={v} value={v}>{v}</option>)}</select></label>
              <label className="c4-field">{t('ws.opts.p6_floattype')}
                <select disabled={!xer} value={d.p6.floatType || ''} onChange={(e: any) => set({ p6: { ...d.p6, floatType: e.target.value || undefined } })} data-testid="f19-floattype" title={xer ? '' : t('ws.opts.p6_only')}>
                  <option value="">{t('ws.opts.p6_as_file')}</option>{['FT_FF', 'FT_SF', 'FT_Smallest'].map((v: any) => <option key={v} value={v}>{v}</option>)}</select></label>
              <div className="c4-note">{xer ? t('ws.opts.p6_lagfloat_note') : t('ws.opts.p6_only')}</div>
            </Sec>
            {dg ? <DgResult dg={dg} t={t} fmt={(day: any) => app.fmtDate(day)} stale={dirty} /> : null}
          </details>
        </>) : null}
        {page === 'reserves' ? (() => { const rv = effectiveReview(app.project); return (
          <Sec title={t('ws.opts.p_reserves')} testid="f19-reserves">
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <label className="c4-field">{t('ws.opts.rv_threshold')}<input type="number" min="0" step="0.5" value={rv.thresholdH} onChange={(e: any) => setRv({ thresholdH: Math.max(0, +e.target.value || 0) })} data-testid="f19-rv-threshold" /></label>
              <div className="c4-field">{t('ws.opts.rv_basis')}<Radio value={rv.basis} onChange={(v: any) => setRv({ basis: v })} options={BASES.map((v: any) => ({ v, label: t('ws.opts.rv_basis_' + v) }))} testid="f19-rv-basis" /></div>
              <div className="c4-field">{t('ws.opts.rv_units')}<Radio value={rv.unit} onChange={(v: any) => setRv({ unit: v })} options={[{ v: 'h', label: t('ws.opts.rv_hours') }, { v: 'd', label: t('ws.opts.rv_days') }]} testid="f19-rv-unit" /></div>
              <div className="c4-field">{t('ws.opts.rv_dragcal')}<Radio value={rv.dragCal} onChange={(v: any) => setRv({ dragCal: v })} options={DRAG_CALS.map((v: any) => ({ v, label: t('ws.opts.rv_cal_' + (v === 'project' ? 'main' : v === 'activity' ? 'activity' : '24h')) }))} testid="f19-rv-dragcal" /></div>
            </div>
            <Check checked={rv.floats === false} off={viewer} onChange={(v: any) => setRv({ floats: !v })} label={t('ws.opts.rv_nofloats')} sub={viewer ? t('ws.opts.rv_viewer') : t('ws.opts.rv_nofloats_hint')} testid="f19-rv-nofloats" />
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.rv_note')} <Btn kind="link" onClick={() => api.open('F06')}>F06</Btn> <Btn kind="link" onClick={() => api.open('F23')}>F23</Btn></div>
          </Sec>); })() : null}
        {page === 'profile' ? (<>
          <Sec title={t('ws.opts.p_profile')} testid="f19-profile">
            <div className="c4-grid">
              {['day', 'spider', 'p6'].map((k: any) => {
                const ok: any = k === 'day' || (k === 'spider' ? avail.spider : avail.xer);
                return (
                  <button key={k} type="button" className="c4-sec" data-testid={'f19-prof-' + k} disabled={!ok} onClick={() => ok && app.setCalcProfile(k)}
                    style={{ textAlign: 'left', cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.55, boxShadow: profile === k ? 'inset 0 0 0 2px #171717' : 'none', font: 'inherit', color: 'inherit' }}>
                    <b>{t('ws.opts.prof_' + k)}</b>{profile === k ? <> <Chip kind="good">{t('ws.c4.on')}</Chip></> : null}
                    <div className="c4-note">{ok ? t('ws.opts.prof_' + k + '_sub') : t('ws.opts.prof_unavail', { src: k === 'spider' ? 'Spider' : 'P6 XER' })}</div>
                  </button>
                );
              })}
            </div>
          </Sec>
          <Sec title={t('ws.opts.diff_head')} testid="f19-diffs">
            <table className="c4-tbl"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>P6</th><th>Spider</th></tr></thead>
              <tbody>{PROFILE_DIFFS.map((k0: any) => { const k = k0.toLowerCase(); return <tr key={k}><td><b>{t('ws.opts.diff_' + k)}</b></td><td>{t('ws.opts.diff_' + k + '_p6')}</td><td>{t('ws.opts.diff_' + k + '_sp')}</td></tr>; })}</tbody></table>
          </Sec>
        </>) : null}
        {page === 'rcs' ? (<>
          <div className="c4-grid">
            <Sec title={t('ws.opts.rule')} testid="f19-rcs">
              <Radio value={d.rcs.rule} onChange={(v: any) => setR({ rule: v })} options={RULES.map((v: any) => ({ v, label: v }))} testid="f19-rule" />
              <div style={{ height: 8 }} />
              <div className="c4-field">{t('ws.opts.objective')}</div>
              <Radio value={d.rcs.objective} onChange={(v: any) => setR({ objective: v })} options={[{ v: 'time', label: t('ws.opts.o_time') }, { v: 'cost', label: t('ws.opts.o_cost') }]} testid="f19-objective" />
              <div style={{ height: 8 }} />
              <div className="c4-field">{t('ws.opts.effort')}</div>
              <Radio value={d.rcs.effort} onChange={(v: any) => setR({ effort: v })} options={EFFORTS.map((v: any) => ({ v, label: v }))} testid="f19-effort" />
            </Sec>
            <Sec title={t('ws.opts.seed')}>
              <div className="c4-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                <label className="c4-field">{t('ws.opts.iters')}<input type="number" min="50" max="200000" placeholder={t('ws.opts.auto')} value={d.rcs.iters ?? ''} onChange={(e: any) => setR({ iters: e.target.value === '' ? null : Math.max(50, Math.min(200000, parseInt(e.target.value, 10) || 50)) })} data-testid="f19-iters" /></label>
                <label className="c4-field">{t('ws.opts.samples')}<input type="number" min="0" max="20000" placeholder={t('ws.opts.auto')} value={d.rcs.samples ?? ''} onChange={(e: any) => setR({ samples: e.target.value === '' ? null : Math.max(0, Math.min(20000, parseInt(e.target.value, 10) || 0)) })} /></label>
                <label className="c4-field">{t('ws.opts.seed')}<input type="number" min="1" max="9999" value={d.rcs.seed} onChange={(e: any) => setR({ seed: Math.max(1, Math.min(9999, parseInt(e.target.value, 10) || 12)) })} data-testid="f19-seed" /></label>
              </div>
              <Check checked={d.rcs.links} onChange={(v: any) => setR({ links: v })} label={t('ws.opts.links')} />
              <div className="c4-note">{t('ws.opts.determinism')}</div>
              {savedRcs && !sameRcs(savedRcs, liveRcs(app)) ? <div style={{ marginTop: 6 }}><Btn onClick={() => setR({ ...savedRcs })} data-testid="f19-use-saved">{t('ws.c4.saved_version')}: {savedRcs.rule} · seed {savedRcs.seed}</Btn></div> : null}
            </Sec>
          </div>
          {profile === 'spider' ? <Sec title={t('ws.opts.spider_level')}>
            <div className="c4-note">{LEVEL_FIELDS.join(' · ')}</div>
          </Sec> : null}
          <div><Btn kind="link" onClick={() => api.open('F18')} data-testid="f19-open-f18">{t('ws.opts.rcs_more')}</Btn></div>
        </>) : null}
        {page === 'p6' ? (xer && p6 ? (
          <Sec title={t('ws.opts.p_p6')} testid="f19-p6">
            <table className="c4-tbl"><thead><tr><th>{t('ws.opts.p6_col_opt')}</th><th>{t('ws.opts.p6_col_file')}</th><th>{t('ws.opts.p6_col_here')}</th></tr></thead>
              <tbody>{p6.rows.map((r: any) => (
                <tr key={r.key}><td><b>{r.label}</b></td><td>{r.value}<div className="c4-key">{r.field}</div></td>
                  <td>{(P6EDIT as any)[r.key] ? (
                    <select value={d.p6[p6Key[r.key]] || ''} onChange={(e: any) => set({ p6: { ...d.p6, [p6Key[r.key]]: e.target.value || undefined } })} data-testid={'f19-p6-' + r.key}>
                      <option value="">{t('ws.opts.p6_as_file')}</option>{(P6EDIT as any)[r.key].map((v: any) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  ) : r.key === 'critical' ? (
                    <input type="number" min="0" style={{ width: 90 }} placeholder={t('ws.opts.p6_as_file')} value={d.p6.criticalHours ?? ''} onChange={(e: any) => set({ p6: { ...d.p6, criticalHours: e.target.value === '' ? undefined : Math.max(0, +e.target.value) } })} data-testid="f19-p6-critical" />
                  ) : <span className="c4-muted">{t('ws.opts.p6_as_file')}</span>}</td></tr>
              ))}</tbody></table>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8 }}>
              <Check checked={!!d.p6.useExpectEnd} onChange={(v: any) => set({ p6: { ...d.p6, useExpectEnd: v } })} label={t('ws.opts.p6_expect_end')} testid="f19-p6-expect-end" />
              <Check checked={!!d.p6.multiPath} onChange={(v: any) => set({ p6: { ...d.p6, multiPath: v } })} label={t('ws.opts.p6_multipath')} testid="f19-p6-multipath" />
            </div>
            {wi && wi.file && wi.file.ok && wi.edited && wi.edited.ok ? <div className="c4-stamp" style={{ marginTop: 8 }} data-testid="f19-p6-whatif">{t('ws.opts.p6_whatif', { fin: new Date(wi.edited.finish).toISOString().slice(0, 16).replace('T', ' '), d: ((wi.edited.finish - wi.file.finish) / 3600000).toFixed(1) + ' h', c: wi.edited.critical, cf: wi.file.critical })}</div> : null}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.p6_note')}</div>
          </Sec>
        ) : (
          <Sec title={t('ws.opts.p_p6')} testid="f19-p6">
            <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <label className="c4-field">{t('ws.opts.p6_progress')}
                <select value={d.p6.progress || 'Retained logic'} onChange={(e: any) => set({ p6: { ...d.p6, progress: e.target.value } })} data-testid="f19-p6-progress">
                  {P6EDIT.progress.map((v: any) => <option key={v} value={v}>{v}</option>)}
                </select></label>
              <label className="c4-field">{t('ws.opts.p6_lagcal')}
                <select value={d.p6.lagCal || 'rcal_Predecessor'} onChange={(e: any) => set({ p6: { ...d.p6, lagCal: e.target.value } })} data-testid="f19-p6-lagCal">
                  {P6EDIT.lagCal.map((v: any) => <option key={v} value={v}>{v}</option>)}
                </select></label>
              <label className="c4-field">{t('ws.opts.p6_floattype')}
                <select value={d.p6.floatType || 'FT_FF'} onChange={(e: any) => set({ p6: { ...d.p6, floatType: e.target.value } })} data-testid="f19-p6-float">
                  {P6EDIT.float.map((v: any) => <option key={v} value={v}>{v}</option>)}
                </select></label>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8 }}>
              <Check checked={!!d.p6.useExpectEnd} onChange={(v: any) => set({ p6: { ...d.p6, useExpectEnd: v } })} label={t('ws.opts.p6_expect_end')} testid="f19-p6-expect-end" />
              <Check checked={!!d.p6.multiPath} onChange={(v: any) => set({ p6: { ...d.p6, multiPath: v } })} label={t('ws.opts.p6_multipath')} testid="f19-p6-multipath" />
            </div>
            <div className="c4-note" style={{ marginTop: 6 }} data-testid="f19-p6-none">{t('ws.opts.p6_none')}</div>
          </Sec>
        )) : null}
        <Sec title={t('ws.opts.stamp')} testid="f19-stamp">
          <div className="c4-stamp">{app.calcStamp ? app.calcStamp() : ''} · {d.scope}{d.scope === 'afterDate' && d.scopeDay != null ? ' ' + isoOf(d.scopeDay) : ''} · {d.direction} · {d.rcs.rule} · seed {d.rcs.seed}{runs.length ? ' · ' + t('ws.calc.run_n', { n: runs[runs.length - 1].n }) + (runs[runs.length - 1].ms != null ? ' ' + runs[runs.length - 1].ms + ' ms' : '') : ''}</div>
        </Sec>
        {busy ? <div className="c4-toast" data-testid="f19-toast"><span>{t('ws.c4.calculating', { what: t('ws.c4.what_' + (busy.cmd || 'level')) })} {busy.cmd && PHASES.includes(busy.label) ? '· ' + t('ws.c4.phase_' + busy.label) + ' ' : ''}{busy.pct != null ? Math.round(busy.pct) + ' %' : busy.done != null ? busy.done + ' / ' + busy.total : ''}</span><div style={{ width: 120 }}><Bar pct={busy.pct} /></div><Btn onClick={() => busy.cancel()} data-testid="f19-toast-cancel">{t('ws.c4.cancel')}</Btn></div> : null}
      </div>
    </div>
  );
}


// SCH-002 on the day grid: the placed dates the Gantt shows (backward from a target finish, ALAP), one row per activity and the virtual 00Fin row. Floats are the ASAP network's, or against the target when one is set.
function DgResult({ dg, t, fmt, stale }: any) {
  const { rows, fin, opts } = dg;
  return (
    <Sec title={t('ws.opts.dg_title')} testid="f19-dg">
      <div className="c4-note" data-testid="f19-dg-head">{t(opts.direction === 'backward' ? 'ws.opts.dg_head_bwd' : 'ws.opts.dg_head_alap', { fin: fmt(Math.max(0, fin.S - 1)), n: rows.length })}{stale ? ' · ' + t('ws.opts.dg_stale') : ''}</div>
      <div style={{ maxHeight: 230, overflow: 'auto', marginTop: 6 }}>
        <table className="c4-tbl" data-testid="f19-dg-table"><thead><tr><th>{t('ws.opts.dg_act')}</th><th>{t('ws.opts.dg_asap')}</th><th>{t('ws.opts.dg_start')}</th><th>{t('ws.opts.dg_fin')}</th><th>{t('ws.opts.dg_float')}</th><th>{t('ws.opts.dg_delay')}</th></tr></thead>
          <tbody>
            {rows.map((r: any) => <tr key={r.id} data-testid={'f19-dg-row-' + r.id}><td><b>{r.id}</b> {r.name}</td><td>{fmt(r.asapS)}</td><td>{fmt(r.S)}</td><td>{fmt(r.F > r.S ? r.F - 1 : r.F)}</td><td>{r.tf}</td><td data-testid={'f19-dg-delay-' + r.id}>{r.text}</td></tr>)}
            <tr data-testid="f19-dg-row-00Fin"><td><b>{'00Fin'}</b></td><td>{fmt(Math.max(0, fin.asapS - 1))}</td><td>{fmt(Math.max(0, fin.S - 1))}</td><td>{fmt(Math.max(0, fin.S - 1))}</td><td /><td data-testid="f19-dg-delay-00Fin">{fin.text}</td></tr>
          </tbody></table>
      </div>
    </Sec>
  );
}

// L-01: one line under Direction: what the saved backward / ALAP record gives, so the outcome is visible without opening the result. Margin in working days of the project calendar.
function LastBackward({ dg, api, t, fmt }: any) {
  const b: any = backwardSummary(dg, api.app.project), title: any = <>{t('ws.opts.lb_title')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></>;
  if (!b) return <Sec title={title} testid="f19-lb"><div className="c4-note" data-testid="f19-lb-empty">{t('ws.opts.lb_empty')}</div></Sec>;
  const dir: any = t(b.backward ? 'ws.opts.lb_bwd' : 'ws.opts.lb_fwd'), type: any = b.alap ? 'ALAP' : 'ASAP';
  return (
    <Sec title={title} testid="f19-lb">
      <div className="c4-row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className="c4-mono" data-testid="f19-lb-mode">{t('ws.opts.lb_mode', { dir, type, target: b.targetDay == null ? '—' : fmt(b.targetDay - 1) })}</span>
        <span>{t('ws.opts.lb_fin')} <b data-testid="f19-lb-fin">{fmt(Math.max(0, b.calcFinish - 1))}</b></span>
        {b.marginWd != null ? <Chip kind={b.marginWd >= 0 ? 'good' : 'bad'} testid="f19-lb-margin">{b.marginWd >= 0 ? '✓ ' : ''}{t('ws.opts.lb_margin', { sign: b.marginWd >= 0 ? '+' : '−', n: Math.abs(b.marginWd) })}</Chip> : null}
        <span className="c4-grow" /><Btn kind="link" onClick={() => api.open('F10')} data-testid="f19-lb-open">{t('ws.opts.lb_open')}</Btn>
      </div>
    </Sec>
  );
}
