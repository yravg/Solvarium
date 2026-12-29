// F18 Resource-constrained scheduling options: method, priority field and order, resources to level, run control with a time budget, progress and
// Cancel that keeps the best, what the leveller honours (and what it does not), the script equivalent and Spider's published reference results.
// Runs through logic/levelRun.js on the app's own engines (AIRL on the day grid, Spider RSC on the Spider profile). Saved with the version (ext F18).
import React from 'react';
import { normalizeRcsOptions, normalizeCalcOptions, rcsMethod, rcsScriptLine, RCS_METHODS, RCS_SUPPORT, HAMMOCK_MIN, RESTORE_MODES, levelledResources } from '../logic/calcOptions.js';
import { createRunLog } from '../logic/calcReport.js';
import { peaksOf } from '../logic/calcCommands.js';
import { referenceRows } from '../logic/levelBench.js';
import { effectivePriorities, phasePriorities, mapUrgencyToPrior, relativeValues } from '../logic/priorityModel.ts';
import { startLevel } from '../logic/levelRun.js';
import { startPortfolioLevel } from '../logic/portfolioRun.ts';
import { inPortfolio, memberLoader } from '../logic/portfolioPage.ts';
import { canPrevious } from '../logic/prevVersion.ts';
import F18Prev, { usePrevInfo } from './F18Prev.tsx';
import F18TeamsRaw from './F18Teams.tsx';
import F18PortfolioRaw from './F18Portfolio.tsx';
const F18Teams = F18TeamsRaw as any;
const F18Portfolio = F18PortfolioRaw as any;
import { VAR_LOAD_MODES } from '../logic/varLoad.ts';
import { LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { spiderVariableLoad } from '../../io/spider.js';
import { setOptions as setInterruptOptions, optionsOf as interruptOptions } from '../logic/interruptions.js';
import F18LimitsRaw from './F18Limits.tsx';
const F18Limits = F18LimitsRaw as any;
import LevellingSummaryCard from './LevellingSummaryCard.tsx';
import { useAppRev, Chip, Btn, Sec, Check, Radio, Tabs, Bar, runKey } from './c04kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

// the engine run id as the board words it ('airl' -> AIRL serial pass); null = the method is not in SchedMate
const runName = (t: any, run?: any) => (run ? t('ws.rcs.run_' + run.replace(/-/g, '_')) : t('ws.c4.not_in_engine'));

// the window that owns the data a 'yes' flag reads (the flag is data the leveller honours, not an option of this window): the honours table links to it
const HONOUR_OPEN = { crews: 'F51', skills: 'F51', teams: 'F51', resourceCalendars: 'F17', variableLoad: 'F11', relativePriority: 'F01', availability: 'F57', delayReason: 'F44', resourceDeps: 'F44' };
const lc = (s: any) => String(s).toLowerCase().replace(/-/g, '_');

export default function F18Window({ api, props, close }: WinWindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const profile = app.calcProfile ? app.calcProfile() : 'day', spider = profile === 'spider';
  const src = app.project && app.project.spiderSource;
  const [page, setPage] = React.useState((props && props.page) || 'method'); // props.page: L-10 warning click-through
  const [d, setD] = React.useState(() => {
    const r = normalizeRcsOptions(api.ext('F18'));
    const lv = levelledResources(app.project); // the source is the truth for resources to level
    if (lv) { r.levelRes = {}; for (const [k, on] of Object.entries(lv)) if (!on) (r as any).levelRes[k] = false; }
    return r;
  });
  const [prog, setProg] = React.useState<any>(null);
  const [imsg, setImsg] = React.useState('');
  const [result, setResult] = React.useState<any>(null);
  const [pfRun, setPfRun] = React.useState<any>(null); // the portfolio part of the last run (L-07)
  const handle = React.useRef<any>(null);
  const set = (patch: any) => setD((x: any) => ({ ...x, ...patch }));
  // F69 interruptions option (source.schedmate.interruptions): the project-wide minimum and the disable switch commit like the F69 window does (undo step, source follows)
  const iopt = interruptOptions(app.project);
  const setIntr = (patch: any) => {
    if (patch.minChunk != null && !(Number(patch.minChunk) >= 0)) { setImsg(t('ws.rcs.cont_perf_err')); return; }
    const c = api.commit(setInterruptOptions(app.project, { ...iopt, ...patch }).project, t('ws.rcs.intr_label'));
    setImsg(c && c.ok ? '' : (c && c.error) || t('ws.rcs.intr_failed'));
  };
  const save = (rec: any = d) => api.setExt('F18', normalizeRcsOptions(rec));
  const hasPrev = canPrevious(app, d, profile), m = rcsMethod(d.method, profile, { previous: hasPrev });
  const pv = usePrevInfo(api, d);
  const levelNow = () => {
    save();
    setResult(null); setPfRun(null);
    const log = createRunLog(api.prefs('F10'), runKey(api));
    setProg({ pct: 0, done: 0, total: 0, label: '' });
    const own = () => { handle.current = startLevel(api, d, {
      onProgress: (p: any) => setProg(p),
      onDone: (run: any) => { handle.current = null; setProg(null); setResult(run); if (d.showReport && run.status === 'ok') api.open('F44'); },
    }, { log }); };
    // L-07: with "Level together with the portfolio members" the members are read and planned first (the Running bar of the board), then this project is levelled as usual
    const pf = (api.ext('F75') || {}).prog;
    if (pf && pf.sharedLevelling && pf.members.length && inPortfolio(app.project)) {
      setProg({ pct: 0, pf: { n: pf.members.length, acts: 0 } });
      handle.current = startPortfolioLevel(api.engine(), pf, memberLoader(api.engine(), app), {
        onProgress: (p: any) => setProg({ pct: p.pct, pf: { n: p.projects, acts: p.acts } }),
        onDone: (run: any) => { setPfRun(run); own(); },
      });
    } else own();
  };
  React.useEffect(() => () => { if (handle.current) handle.current.cancel(); }, []);
  React.useEffect(() => { if (!app.leveled) setResult(null); }, [app.leveled]);
  const vl = src ? spiderVariableLoad(src) : { n: 0 };
  const counts = src ? { crews: (src.resourcesMults || []).length, skills: (src.resourcesSkills || []).length, resourceCalendars: (src.resources || []).filter((r: any) => r.Calen).length, prior: (src.activities || []).filter((a: any) => parseFloat(a.Prior) > 0).length, relativePriority: Object.keys(relativeValues(app.project) || {}).length, variableLoad: vl.n } : {};
  const peaks = React.useMemo(() => peaksOf(app, 'cpm'), [app.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const resRows = spider && src ? (src.resources || []).map((r: any) => ({ id: String(r.Code), name: String(r.Name || r.Code), cap: r.Number })) : ((app as any)!.project.resources || []).map((r: any) => ({ id: r.id, name: r.name, cap: r.cap }));
  const pages = [{ v: 'method', label: t('ws.rcs.p_method') }, { v: 'general', label: t('ws.rcs.p_general') }, { v: 'prio', label: t('ws.rcs.p_prio') }, { v: 'sched', label: t('ws.rcs.p_sched') }, { v: 'res', label: t('ws.rcs.p_res') }, { v: 'port', label: t('ws.rcs.p_port') }];
  const calc = normalizeCalcOptions(api.ext('F19')), setCalc = (patch: any) => api.setExt('F19', { ...(api.ext('F19') || {}), ...normalizeCalcOptions({ ...calc, ...patch }) }, t('ws.opts.title'));
  const eprio = React.useMemo(() => effectivePriorities(app.project), [app.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const prows = [...eprio].filter(([, v]: any) => v.own > 0 || v.eff > 0).map(([id, v]: any) => ({ id, ...v })).sort((a: any, b?: any) => b.eff - a.eff || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const phases = phasePriorities(app.project), urg = ((app as any)!.project.domain && (app as any)!.project.domain.urgency) || null;
  return (
    <div className="c4" data-testid="f18">
      <div className="c4-head">
        <span className="c4-title" data-testid="f18-title">{t('ws.rcs.title')}</span>
        <Chip>{t('ws.rcs.prof_' + profile)}</Chip>
        {(() => { const tw = app.tw ? app.tw() : {}; return <span className="c4-key" data-testid="f18-facts">SEED {tw.seed ?? 12} · RULE {tw.rule || 'LST'} · {t('ws.opts.objective').toUpperCase()} {(app as any)!.state.objective || 'time'}</span>; })()}
        <span className="c4-grow" />
        <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} title={t('ws.rcs.budget_ours')}>{t('ws.rcs.budget')}
          <input type="number" min="0" step="0.5" style={{ width: 70 }} value={d.budgetMs / 1000} onChange={(e: any) => set({ budgetMs: Math.round((parseFloat(e.target.value) || 0) * 1000) })} data-testid="f18-budget" /></label>
        <Btn kind="primary" disabled={!m.run || !!prog} onClick={levelNow} data-testid="f18-level">{t('ws.rcs.level_now')} <span className="c4-key">Ctrl+F9</span></Btn>
      </div>
      <Tabs tabs={pages} value={page} onChange={setPage} />
      <div className="c4-body">
        {prog && prog.pf ? (
          <div className="c4-pfrun" role="status" data-testid="f18-pf-progress">
            <span>{t('ws.rcs.pf_running', { n: prog.pf.n, acts: prog.pf.acts.toLocaleString('en-US'), pct: prog.pct })}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Bar pct={prog.pct} /><Btn onClick={() => handle.current && handle.current.cancel()} data-testid="f18-pf-cancel">{t('ws.rcs.pf_cancel')}</Btn></div>
          </div>
        ) : prog ? (
          <Sec kind="warn" testid="f18-progress">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <b>{t('ws.c4.calculating', { what: t('ws.rcs.m_' + lc(d.method)) })}</b>
              <span className="c4-mono">{t(m.run === 'spider-variants' ? 'ws.rcs.progress_variant' : 'ws.rcs.progress', { done: prog.done || 0, total: prog.total || '…', best: prog.label || '—' })}</span>
              <span className="c4-grow" />
              <Btn onClick={() => handle.current && handle.current.cancel()} data-testid="f18-cancel">{t('ws.rcs.cancel_keep')}</Btn>
            </div>
            <div style={{ marginTop: 6 }}><Bar pct={prog.pct} /></div>
          </Sec>
        ) : null}
        {pfRun ? (
          <Sec kind={pfRun.status === 'ok' ? 'good' : 'bad'} testid="f18-pf-result">
            {pfRun.status !== 'ok' ? t('ws.rcs.pf_run_failed', { e: pfRun.error }) : pfRun.cancelled ? t('ws.rcs.pf_run_stopped', { read: pfRun.read, n: pfRun.projects }) : t('ws.rcs.pf_run_done', { read: pfRun.read, n: pfRun.projects, delayed: pfRun.delayed, over: pfRun.over })}
            {pfRun.status === 'ok' ? <> <Btn kind="link" onClick={() => api.open('F75')} data-testid="f18-pf-result-f75">{t('ws.rcs.pf_open_f75')}</Btn></> : null}
          </Sec>
        ) : null}
        {result ? (() => { const engTxt = [result.engineRun ? runName(t, result.engineRun) : '', result.picked].filter(Boolean).join(' · '); return (
          <Sec title={t('ws.rcs.last_run')} kind={result.status === 'ok' ? 'good' : 'bad'} testid="f18-result">
            {result.status === 'ok' ? <Chip kind="good">{'✓ ' + t('ws.rcs.levelled')}</Chip> : null} {result.status === 'unsupported' ? t('ws.rcs.unsupported') : result.status !== 'ok' ? (result.error || result.status) : t('ws.rcs.result', {
              method: t('ws.rcs.m_' + lc(result.method)) + (engTxt ? ' (' + engTxt + ')' : ''), finish: result.finishText || '—', wd: result.finishWd ?? '—', ms: result.ms ?? '—',
              extra: result.cancelled || result.timedOut ? t('ws.rcs.stopped', { n: result.variantsDone ?? result.iterations ?? '?', total: result.variantsTotal ?? '' }) : '',
            })}
            {result.status === 'ok' ? <> <Btn kind="link" onClick={() => api.open('F44')} data-testid="f18-open-f44">{t('ws.rcs.res_f44')}</Btn><Btn kind="link" onClick={() => api.open('F10')}>F10</Btn>{app.leveled && app.undo ? <Btn onClick={() => { app.undo(); setResult(null); }} data-testid="f18-undo-level">Undo Levelling</Btn> : null}</> : null}
            {result.status === 'ok' && result.limitWarnings ? <div className="c4-note c4-bad" role="alert" data-testid="f18-limit-warn">{t('ws.rcs.warn_limits', { n: result.limitWarnings.length, acts: result.limitWarnings.map((w: any) => w.act + ' (' + w.limit + ')').join(', ') })}</div> : null}
          </Sec>
        ); })() : null}
        {app.leveled && app.leveled.S ? <LevellingSummaryCard api={api} testid="f18-explain-summary" /> : null}
        {page === 'method' ? (
          <Sec title={t('ws.rcs.p_method')} testid="f18-methods">
            <div className="c4-stamp" data-testid="f18-active">{t('ws.rcs.running', { name: t('ws.rcs.m_' + lc(d.method)), profile: t('ws.opts.prof_' + profile), engine: runName(t, m.run) })}</div>
            <div className="c4-note" data-testid="f18-budget-ours">{t('ws.rcs.budget_ours')}</div>
            {RCS_METHODS.map((k: any) => {
              const mm = rcsMethod(k, profile, { previous: hasPrev });
              return (
                <label key={k} className="c4-row" style={{ cursor: 'pointer', alignItems: 'flex-start' }} data-testid={'f18-m-' + k}>
                  <input type="radio" checked={d.method === k} onChange={() => set({ method: k })} style={{ marginTop: 3 }} />
                  <div style={{ flex: 1 }}>
                    <b>{t('ws.rcs.m_' + lc(k))}</b> {mm.run ? <Chip kind="good">{runName(t, mm.run)}</Chip> : <Chip kind="na">{t('ws.c4.not_in_engine')}</Chip>}
                    <div className="c4-note">{t('ws.rcs.d_' + lc(k))}</div>
                    <div className="c4-note"><i>{t('ws.rcs.n_' + lc(mm.note === 'previous-run' && (d.previousVersion || d.previousFile != null) ? 'previous-run-pick' : mm.note))}</i></div>
                  </div>
                </label>
              );
            })}
            {d.method === 'previous' ? <F18Prev api={api} d={d} set={set} hasScreen={canPrevious(app, { previousVersion: null }, profile)} rows={pv.rows} info={pv.info} /> : null}
            {d.method === 'previous' ? <div className="c4-note" data-testid="f18-prev-note">{t('ws.rcs.pv_note')}</div> : null}
          </Sec>
        ) : null}
        {page === 'general' ? (<>
          <Sec title={t('ws.rcs.field')} testid="f18-field">
            {spider ? (<>
              <Radio value={d.field} onChange={(v: any) => set({ field: v })} options={LEVEL_FIELDS.map((v: any) => ({ v, label: t('ws.rcs.f_' + lc(v)) }))} testid="f18-field" />
              <div style={{ height: 8 }} />
              <Radio value={d.direction} onChange={(v: any) => set({ direction: v })} options={[{ v: 'asc', label: t('ws.rcs.asc') }, { v: 'desc', label: t('ws.rcs.desc') }]} testid="f18-dir" />
            </>) : <div className="c4-note">{t('ws.rcs.day_rule')} <b>{(app.tw && app.tw().rule) || 'LST'}</b> <Btn kind="link" onClick={() => api.open('F19', { page: 'rcs' })}>F19</Btn></div>}
            <div style={{ height: 8 }} />
            <Radio value={calc.direction} onChange={(v: any) => setCalc({ direction: v })} options={[{ v: 'forward', label: t('ws.opts.d_fwd') }, { v: 'backward', label: t('ws.opts.d_bwd'), no: !spider, title: spider ? '' : t('ws.opts.spider_only') }]} testid="f18-cpm-dir" />
          </Sec>
          <Sec title={t('ws.rcs.p_general')}>
            <Check off checked label={t('ws.rcs.create_deps')} sub={t('ws.c4.always') + ' · ' + t('ws.rcs.create_deps_sub')} />
            <Check checked={d.showBefore} onChange={(v: any) => set({ showBefore: v })} label={t('ws.opts.show_before')} />
          </Sec>
          <Sec title={t('ws.rcs.output')} testid="f18-output">
            <Check checked={d.output.detailed} onChange={(v: any) => set({ output: { ...d.output, detailed: v } })} label={t('ws.rcs.o_detailed')} sub={t('ws.rcs.o_detailed_sub')} testid="f18-o-detailed" />
            <Check off checked={false} label={t('ws.rcs.o_split')} sub={t('ws.c4.not_in_engine')} testid="f18-o-split" />
            <Check checked={calc.chainPeaks} onChange={(v: any) => setCalc({ chainPeaks: v })} label={t('ws.opts.chain_peaks')} sub="F19 · Ctrl+F8" testid="f18-o-peaks" />
            <Check checked={calc.chainCosts} onChange={(v: any) => setCalc({ chainCosts: v })} label={t('ws.opts.chain_costs')} sub="F19 · F8" testid="f18-o-costs" />
            <Check checked={d.output.compare} onChange={(v: any) => set({ output: { ...d.output, compare: v } })} label={t('ws.rcs.o_compare')} sub={t('ws.rcs.o_compare_sub')} testid="f18-o-compare" />
            <Check checked={d.showReport} onChange={(v: any) => set({ showReport: v })} label={t('ws.rcs.show_report')} testid="f18-show-report" />
          </Sec>
          <Sec title={t('ws.rcs.script')} testid="f18-script"><div className="c4-stamp">{rcsScriptLine(d, ((d as any).previousFile ? { code: d.previousFile, ver: 0, storage: 'file' } : pv.info && pv.info.ok && pv.info.id === d.previousVersion ? { code: pv.info.code, ver: pv.info.verNo, storage: 'project' } : null) as any)}</div></Sec>
        </>) : null}
        {page === 'prio' ? (<>
          <Sec title={t('ws.rcs.honours')} testid="f18-honours">
            <table className="c4-tbl"><tbody>
              {Object.entries(RCS_SUPPORT).map(([k, v]: any) => (
                <tr key={k}><td>{t('ws.rcs.h_' + lc(k))}</td><td>{v === 'yes' ? <Chip kind="good">{t('ws.c4.yes')}</Chip> : v === 'partial' ? <Chip kind="warn" title={t('ws.rcs.h_' + lc(k) + '_partial')}>{t('ws.c4.partial')}</Chip> : <Chip kind="na">{t('ws.c4.not_in_engine')}</Chip>}</td>
                  <td className="c4-muted">{(counts as any)[k] != null ? t('ws.rcs.in_file', { n: (counts as any)[k] }) : ''}</td>
                  <td>{(HONOUR_OPEN as any)[k] ? <Btn kind="link" onClick={() => api.open((HONOUR_OPEN as any)[k])} data-testid={'f18-open-' + k}>{(HONOUR_OPEN as any)[k]}</Btn> : null}</td></tr>
              ))}
            </tbody></table>
          </Sec>
          <Sec title={t('ws.rcs.p_prio')}>
            <div className="c4-note">{t('ws.rcs.prio_note')}</div>
            <Check off={!spider} checked={d.effectivePriority} onChange={(v: any) => set({ effectivePriority: v })} label={t('ws.rcs.eff_opt')} sub={spider ? '' : t('ws.opts.spider_only')} testid="f18-eff-opt" />
            <Check off={!spider} checked={d.phasePriority} onChange={(v: any) => set({ phasePriority: v })} label={t('ws.rcs.phase_opt')} sub={spider ? '' : t('ws.opts.spider_only')} testid="f18-phase-opt" />
            <Check off={!spider || d.ignorePrior} checked={d.priorFirst && !d.ignorePrior} onChange={(v: any) => set({ priorFirst: v })} label={t('ws.rcs.prior_first')} sub={spider ? t('ws.rcs.prior_first_sub') : t('ws.opts.spider_only')} testid="f18-prior-first" />
            <Check off={!spider} checked={d.ignorePrior} onChange={(v: any) => set({ ignorePrior: v })} label={t('ws.rcs.ignore_prior')} sub={spider ? t('ws.rcs.ignore_prior_sub') : t('ws.opts.spider_only')} testid="f18-ignore-prior" />
          </Sec>
          <Sec title={t('ws.rcs.eff_hd')} testid="f18-eff">
            {prows.length ? <table className="c4-tbl"><thead><tr><th>ID</th><th className="n">{t('ws.rcs.eff_own')}</th><th className="n">{t('ws.rcs.eff_eff')}</th></tr></thead>
              <tbody>{prows.slice(0, 30).map((r: any) => <tr key={r.id} data-testid={'f18-eff-' + r.id}><td><b>{r.id}</b></td><td className="n">{r.own}</td><td className={'n ' + (r.eff > r.own ? 'c4-bad' : '')}>{r.eff}</td></tr>)}</tbody></table>
              : <div className="c4-note">{t('ws.rcs.eff_none')}</div>}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.rcs.eff_note')}</div>
            <div className="c4-note">{t('ws.rcs.rel_note')}</div>
          </Sec>
          <Sec title={t('ws.rcs.phase_hd')} testid="f18-phase">
            {phases.filter((x: any) => x.priority != null).length ? phases.filter((x: any) => x.priority != null).map((x: any) => <div key={x.code} className="c4-row"><b className="c4-mono">{x.code}</b><span>{x.path}</span><span className="c4-grow" /><b>{x.priority}</b></div>) : <div className="c4-note">{t('ws.rcs.phase_none')}</div>}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.rcs.phase_note')} <Btn kind="link" onClick={() => api.open('F21')}>F21</Btn></div>
          </Sec>
          <Sec title={t('ws.rcs.urg_hd')} testid="f18-urg">
            <table className="c4-tbl"><thead><tr><th>{t('ws.rcs.urg_level')}</th><th className="n">{t('ws.rcs.urg_prior')}</th><th className="n">{t('ws.rcs.urg_n')}</th></tr></thead>
              <tbody>{[[3, 'high'], [2, 'normal'], [1, 'low']].map(([lv, nm]: any) => <tr key={lv}><td>{lv} · {t('ws.rcs.urg_' + nm)}</td><td className="n">+{lv}</td><td className="n">{urg ? Object.values(urg).filter((x: any) => +x === lv).length : '—'}</td></tr>)}</tbody></table>
            <div style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Btn disabled={!mapUrgencyToPrior(app.project)} onClick={() => { const m = mapUrgencyToPrior(app.project); if (m) api.commit(m.edited, t('ws.rcs.urg_map')); }} data-testid="f18-urg-map" title={urg ? '' : t('ws.rcs.urg_none')}>{t('ws.rcs.urg_map')}</Btn>
              <span className="c4-key">{urg ? t('ws.rcs.urg_keep') : t('ws.rcs.urg_none')}</span>
            </div>
          </Sec>
        </>) : null}
        {page === 'sched' ? (<>
          <Sec title={t('ws.opts.scope')} testid="f18-scope">
            <Radio value={calc.scope} onChange={(v: any) => setCalc({ scope: v })} options={[{ v: 'all', label: t('ws.opts.s_all') }, { v: 'afterDataDate', label: t('ws.opts.s_dd') }, { v: 'afterDate', label: t('ws.opts.s_date') }]} testid="f18-scope-r" />
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.opts.s_note')}</div>
          </Sec>
          <Sec title={t('ws.rcs.p_sched')} testid="f18-sched">
            <Radio value={calc.restoreBroken} onChange={(v: any) => setCalc({ restoreBroken: v })} options={RESTORE_MODES.map((m: any) => ({ v: m.v, label: t(m.key) }))} testid="f18-restore" />
            <Check off checked={false} label={t('ws.opts.adjust')} sub={t('ws.c4.not_in_engine')} />
            <Check off checked={false} label={t('ws.opts.most_likely')} sub={t('ws.c4.not_in_engine')} />
            <Check checked={calc.fillDelay} onChange={(v: any) => setCalc({ fillDelay: v })} label={t('ws.opts.fill_delay')} sub={t('ws.opts.fill_delay_sub')} testid="f18-fill-delay" />
            <label className="c4-field" data-testid="f18-cont-perf" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{t('ws.rcs.cont_perf')} <input type="number" min="0" style={{ width: 60 }} disabled={!spider} title={spider ? '' : t('ws.opts.spider_only')} data-testid="f18-cont-perf-n" key={'cp' + (iopt.minChunk || 0)} defaultValue={iopt.minChunk || ''} placeholder="0" onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} onBlur={(e: any) => { if (e.target.value !== String(iopt.minChunk || '')) setIntr({ minChunk: e.target.value === '' ? 0 : Number(e.target.value) }); }} />
              <select data-testid="f18-cont-perf-u" disabled={!spider} value={iopt.minChunkUnit || 'Hour'} onChange={(e: any) => setIntr({ minChunkUnit: e.target.value })}><option value="Hour">{t('ws.rcs.cont_hours')}</option><option value="Day">{t('ws.rcs.cont_days')}</option></select> <span className="c4-key">{spider ? t('ws.rcs.cont_perf_sub') : t('ws.opts.spider_only')}</span></label>
            <Check off={!spider} checked={iopt.mode === 'off'} onChange={(v: any) => setIntr({ mode: v ? 'off' : 'allow' })} label={t('ws.rcs.no_interrupt')} sub={spider ? t('ws.rcs.no_interrupt_sub') : t('ws.opts.spider_only')} testid="f18-no-interrupt" />
            {imsg ? <div className="c4-note" role="alert" data-testid="f18-intr-msg" style={{ color: 'var(--bad, #b3261e)' }}>{imsg}</div> : null}
            <Check off={!spider} checked={d.minimizeParallel} onChange={(v: any) => set({ minimizeParallel: v })} label={t('ws.rcs.min_parallel')} sub={spider ? t('ws.rcs.min_parallel_sub') : t('ws.opts.spider_only')} testid="f18-min-parallel" />
            <label className="c4-field" data-testid="f18-ham-min">{t('ws.rcs.ham_min')} <select value={d.hammockMin} disabled={!spider} onChange={(e: any) => set({ hammockMin: e.target.value })} title={spider ? '' : t('ws.opts.spider_only')}>{HAMMOCK_MIN.map((v: any) => <option key={v} value={v}>{t('ws.rcs.ham_' + v)}</option>)}</select> <span className="c4-key">{spider ? t('ws.rcs.ham_min_sub') : t('ws.opts.spider_only')}</span></label>
            <label className="c4-field" data-testid="f18-var-load">{t('ws.rcs.var_load')} <select aria-label={t('ws.rcs.var_load')} data-testid="f18-var-load-sel" value={d.varLoad} onChange={(e: any) => { set({ varLoad: e.target.value }); save({ ...d, varLoad: e.target.value }); }}>{VAR_LOAD_MODES.map((v: any) => <option key={v} value={v}>{t('ws.rcs.vl_' + v)}{v === 'spider' ? ' · ' + t('ws.rcs.vl_rec') : ''}</option>)}</select> <span className="c4-key">{t('ws.rcs.var_load_sub')}</span></label>
            <Check off={!spider} checked={d.teams} onChange={(v: any) => set({ teams: v })} label={t('ws.rcs.teams_opt')} sub={spider ? t('ws.rcs.teams_note') + ' ' + t('ws.rcs.tm_rec') : t('ws.opts.spider_only')} testid="f18-teams-opt" />
            <Check off={!spider} checked={d.materials} onChange={(v: any) => set({ materials: v })} label={t('ws.rcs.mat_opt')} sub={spider ? t('ws.rcs.mat_note') : t('ws.opts.spider_only')} testid="f18-materials-opt" />
            <Check off={!spider} checked={d.funding} onChange={(v: any) => set({ funding: v })} label={t('ws.rcs.fund_opt')} sub={spider ? t('ws.rcs.fund_note') : t('ws.opts.spider_only')} testid="f18-funding-opt" />
            <Check off checked label={t('ws.rcs.create_deps')} sub={t('ws.c4.always') + ' · ' + t('ws.rcs.create_deps_sub')} />
          </Sec>
          <F18Teams api={api} d={d} spider={spider} result={result} />
          <F18Limits api={api} spider={spider} limits={d.limits as any} onChange={(limits: any) => { set({ limits }); save({ ...d, limits }); }} />
        </>) : null}
        {page === 'port' ? <F18Portfolio api={api} /> : null}
        {page === 'res' ? (
          <Sec title={t('ws.rcs.p_res')} testid="f18-res">
            <table className="c4-tbl"><thead><tr><th>{t('ws.calc.col_res')}</th><th className="n">{t('ws.calc.col_cap')}</th><th className="n">{t('ws.calc.col_peak_cpm')}</th><th>{t('ws.rcs.res_level')}</th></tr></thead>
              <tbody>{resRows.map((r: any) => {
                const pk = peaks.find((p: any) => p.res === r.id), on = (d as any).levelRes[r.id] !== false;
                return (
                  <tr key={r.id} data-testid={'f18-res-' + r.id}><td><b>{r.id}</b> <span className="c4-muted">{r.name}</span></td><td className="n">{r.cap}</td><td className={'n ' + (pk && pk.peakCpm > (+r.cap || 0) ? 'c4-bad' : '')}>{pk ? pk.peakCpm : '—'}</td>
                    <td><Radio value={on ? 'on' : 'off'} onChange={(v: any) => set({ levelRes: { ...d.levelRes, [r.id]: v === 'on' ? undefined : false } })}
                      options={[{ v: 'on', label: t('ws.rcs.res_level'), no: !spider && !on }, { v: 'off', label: t('ws.rcs.res_free'), no: !spider, title: spider ? '' : t('ws.rcs.res_day') }]} testid={'f18-lv-' + r.id} /></td></tr>
                );
              })}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{spider ? t('ws.rcs.res_note') : t('ws.rcs.res_day')}</div>
          </Sec>
        ) : null}
        <Sec title={t('ws.rcs.ref')} testid="f18-ref">
          <table className="c4-tbl"><thead><tr><th>Run</th><th>{t('ws.rcs.p_method')}</th><th>{t('ws.rcs.field')}</th><th>Finish</th><th className="n">d</th><th className="n">Cost</th><th>{t('ws.rcs.ref_check')}</th></tr></thead>
            <tbody>{referenceRows().map((r: any) => <tr key={r.id} data-testid={'f18-ref-' + r.id}><td>House A {r.scen}</td><td>{t('ws.rcs.m_' + lc(r.method === 'alapStart' || r.method === 'asapStartDesc' ? 'standard' : r.method))}</td><td>{r.field ? t('ws.rcs.f_' + lc(r.field)) + (r.method === 'asapStartDesc' ? ' ' + t('ws.rcs.desc') : '') : '—'}</td><td className="c4-mono">{r.date || '—'}</td><td className="n">{r.days}</td><td className="n">{r.cost != null ? 'R$' + r.cost.toLocaleString('en-GB', { minimumFractionDigits: 2 }) : '—'}</td><td className="c4-note">{r.check === 'pct5' ? t('ws.rcs.chk_pct5') : t('ws.rcs.chk_bound', { d: r.days })}</td></tr>)}</tbody></table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.rcs.ref_note')} <Btn kind="link" onClick={() => api.open('F41')}>F41</Btn></div>
        </Sec>
      </div>
      <div className="c4-head" style={{ borderTop: '1px solid var(--line, #E5E5E5)', borderBottom: 'none' }} data-testid="f18-footer">
        <span className="c4-grow" />
        <Btn onClick={() => setD(normalizeRcsOptions(null))} data-testid="f18-reset">{t('ws.c4.reset')}</Btn>
        <Btn onClick={() => close && close()} data-testid="f18-cancel-win">{t('ws.c4.cancel')}</Btn>
        <Btn kind="primary" disabled={!m.run || !!prog} onClick={levelNow} data-testid="f18-level-foot">{t('ws.rcs.level_now')}</Btn>
      </div>
    </div>
  );
}
