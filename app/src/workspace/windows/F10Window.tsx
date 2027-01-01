// F10 Calculation report panel: aborts (no schedule), warnings (schedule produced), the change against the run before, the rules checked, the run
// history and the calculation stamp. Live on the plan on screen (calcCommands.evaluate) and on the runs the commands record (calcReport.createRunLog).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { evaluate, runCommandAsync } from '../logic/calcCommands.ts';
import F10DgResult from './F10DgResult.tsx';
import { warnTarget, warnIndex, openMode } from '../logic/warnTarget.ts';
import { createRunLog, runDelta, resolvedItems } from '../logic/calcReport.ts';
import { normalizeCalcOptions, normalizeRcsOptions } from '../logic/calcOptions.ts';
import { startLevel } from '../logic/levelRun.ts';
import { calcState } from '../logic/calcState.ts';
import { dayGridPlan } from '../logic/dayGridCalc.ts';
import { jobs } from '../shell/jobStore.ts';
import { detectPlatform } from '../logic/keys.js';
import { useAppRev, showInGantt, Chip, Btn, Sec, Check, Bar, signed, money, runKey } from './c04kit.tsx';
import AskButton from '../../community/AskButton.tsx';
import { explainScheduleLogItem, explainOutOfSequence } from '../../analysis/explain/scheduleExplain.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const lc = (s: any) => String(s).toLowerCase();
const snapKey = (s: any) => [s.kind, s.status, s.finishWd, s.cost, s.critical, s.overResDays, (s.aborts || []).join(','), (s.warnings || []).length].join('|');

// a finished command: the status bar stamps it, and the diagrams that waited for it (auto-recalc off) are brought up to date
function endRun(api: any, run?: any, cmd?: any) {
  calcState.end();
  if (run && run.status === 'aborted') { calcState.fail({ kind: cmd, error: run.error || null }); return; }
  if (!run) return;
  if (cmd === 'cpm' || cmd === 'level') { api.app._calcSnap = null; if (api.app.wsBind) api.app.wsBind({ trigger: 'calc_after' }); } // script bindings (S-03)
  calcState.calculated({ kind: cmd, ms: run.ms == null ? null : run.ms, n: api.app.project ? api.app.project.activities.length : null });
}

/** run a calculation command from any c04 window: options first when asked, the report panel afterwards when asked. Returns the run (or null). */
export function calcCommand(api: any, cmd?: any, setBusy?: any, onRun?: any) {
  if ((cmd === 'cpm' || cmd === 'level') && api.app.wsBind) api.app.wsBind({ trigger: 'calc_before' }); // script bindings (S-03): the calculation goes on at once
  const prefs = api.prefs('F10');
  const log = createRunLog(prefs, runKey(api));
  const opts = normalizeCalcOptions(api.ext('F19'));
  const after = (run: any) => {
    if (onRun) onRun(run);
    if (run && run.status === 'aborted' && run.error && api.app.toastCalcFailed) api.app.toastCalcFailed(run.error, () => calcCommand(api, cmd, setBusy, onRun));
    if (prefs.get('showReports', true)) api.open('F10');
  };
  if (cmd === 'level') {
    let shown = false;
    const t0 = Date.now(), jid = 'level:' + t0;
    const n = api.app.project ? api.app.project.activities.length : null;
    let h: any = null;
    // the levelling is a job: the activity centre lists it and a progress toast with Cancel shows after 300 ms (U11)
    jobs.start({ id: jid, kind: 'level', cancel: () => h && h.cancel() } as any);
    calcState.begin({ label: 'rcs', n, cancel: () => h && h.cancel() } as any); // before the run: an instant run ends it at once
    h = startLevel(api, normalizeRcsOptions(api.ext('F18')), {
      onProgress: (p: any) => { calcState.progress(p.pct); jobs.update(jid, { pct: p.pct == null ? null : p.pct, label: p.label || '' }); if (setBusy && (shown || Date.now() - t0 >= 300)) { shown = true; setBusy({ ...p, cancel: () => h.cancel() }); } },
      onDone: (run: any) => { jobs.done(jid); endRun(api, run, 'level'); if (setBusy) setBusy(null); after(run); },
    }, { log });
    if (h.mode === 'instant' || h.mode === 'none') jobs.done(jid);
    if (setBusy && h.mode !== 'instant' && h.mode !== 'none') setTimeout(() => { if (!shown) { shown = true; setBusy((b: any) => b || { pct: 0, label: '', cancel: () => h.cancel() }); } }, 300);
    return null;
  }
  // CPM, peaks and costs run in steps: when the run lasts more than 300 ms the toast shows the progress with Cancel (the work inside one step cannot be interrupted)
  let shown = false, over = false, last = { label: '', pct: 0 };
  const t0 = Date.now();
  const show = () => { if (!over && setBusy) { shown = true; setBusy({ ...last, cmd, since: t0, cancel: () => h.cancel() }); } };
  const timer = setTimeout(show, 300);
  const h = runCommandAsync(api, cmd, opts, { log, onProgress: (p: any) => { last = p; calcState.progress(p.pct); if (shown) show(); } });
  calcState.begin({ label: cmd, n: api.app.project ? api.app.project.activities.length : null, cancel: () => h.cancel() } as any);
  h.promise.then((run: any) => {
    over = true; clearTimeout(timer);
    if (setBusy) setBusy(null);
    if (run && run.cancelled) { calcState.end(); api.toast(api.t('ws.c4.cancelled')); return; }
    endRun(api, run, cmd);
    after(run);
  });
  return null;
}

/** One calculation command the way the F10 buttons run it (options window first when asked): also the F02 menu bar, toolbar and F9 / F8 keys. */
export function shellCalc(api: any, c?: any, setBusy?: any, onRun?: any) {
  if (c === 'level' && normalizeRcsOptions(api.ext('F18')).showBefore) { api.open('F18'); return; } // the RCS options window first
  if ((c === 'cpm' || c === 'level') && normalizeCalcOptions(api.ext('F19')).showBefore) { api.open('F19', { cmd: c }); return; }
  calcCommand(api, c, setBusy, onRun);
}

export default function F10Window({ api }: WinWindowProps) {
  const t = api.t, rev = useAppRev(api);
  const prefs = api.prefs('F10');
  const [, bump] = React.useReducer((n: any) => n + 1, 0);
  const [busy, setBusy] = React.useState<any>(null);
  const [pickedW, setPickedW] = React.useState<any>(null), [pickedKey, setPickedKey] = React.useState<any>(null); // L-10: the warning row last opened (its line is read out for screen readers)
  const [tyOff, setTyOff] = React.useState(() => new Set());
  const key = runKey(api);
  const log = React.useMemo(() => createRunLog(prefs, key), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ev = React.useMemo(() => evaluate(api.app), [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  // a calculation made elsewhere (Header Level, Data-tab Apply, the agent) is recorded as a run the first time the panel sees it
  React.useEffect(() => {
    const last = log.last();
    if (!last || snapKey(last) !== snapKey(ev.snap)) { const st = calcState.get().last; log.push({ ...ev.snap, cmd: 'seen', ms: st && (st as any).ms != null ? (st as any).ms : null }); bump(); } // ms: the stamp of the calculation made elsewhere, when it has one
  }, [ev]); // eslint-disable-line react-hooks/exhaustive-deps
  const runs = log.list(), last = runs[runs.length - 1] || null, prev = runs.length > 1 ? runs[runs.length - 2] : null;
  const good = log.lastGood();
  const delta = runDelta(prev, last), resolved = resolvedItems(prev, last);
  const cur = api.app.project ? api.app.project.currency || '£' : '£';
  const viewer = api.role() === 'viewer', noCalc = viewer ? t('ws.calc.dg_viewer') : undefined; // board L-05: a viewer reads the panel, Calculate is greyed with the reason
  const cmd = (c: any) => { if (!viewer) shellCalc(api, c, setBusy, () => bump()); };
  const dayGrid = (api.app.calcProfile ? api.app.calcProfile() : 'day') === 'day'; // on the day grid the section below carries the aborted state
  // board L-05 Calculating: a backward day-grid run names its pass
  const what = (c: any) => (c === 'cpm' && dayGrid && api.app.project && dayGridPlan(api.app.project, (api as any)!.app.state.startDate)?.opts.direction === 'backward' ? t('ws.c4.what_cpm_bwd') : t('ws.c4.what_' + c));
  const itemText = (r: any, it?: any) => t('ws.calc.item_' + lc(r), it.vals || {});
  const aborted = last && last.status === 'aborted';
  const abortRows = ev.aborts, warnRows = ev.warnings;
  const known = warnIndex(api.app.project); // one id set for every warning row (each warnTarget call rebuilt it)
  const oosRows = React.useMemo(() => explainOutOfSequence({ project: api.app.project, fmtDate: api.app.fmtDate ? (d: any) => api.app.fmtDate(d) : undefined }), [api.app.project, rev]);
  const totalWarns = warnRows.length + oosRows.length;
  const loops = abortRows.filter((a: any) => a.rule === 'linkCycle');
  const kindLabel = (r: any) => t('ws.calc.cmd_' + (r.cmd === 'seen' ? 'seen' : r.cmd || 'cpm'));
  const stamp = last ? t('ws.calc.stamp', { engine: last.engine || '', kind: kindLabel(last), ms: last.ms == null ? '—' : last.ms + ' ms', seed: last.seed ?? (api.app.tw ? api.app.tw().seed ?? 12 : 12), res: resolved.length }) : '';
  // F9 CPM, Ctrl+F9 Level, F8 Costs, Ctrl+F8 Peaks while the panel has the focus (the same keys as the scheduling options window)
  const onKey = (e: any) => {
    const modified = e.ctrlKey || (e.metaKey && detectPlatform() === 'mac');
    if (e.key === 'F9') { e.preventDefault(); cmd(modified ? 'level' : 'cpm'); }
    else if (e.key === 'F8') { e.preventDefault(); cmd(modified ? 'peaks' : 'costs'); }
  };
  // L-10: a row with an object is one button: select it, open (or re-aim) the window that fixes it, read the choice out. Used by the warnings and by an abort that names a property.
  const go = ({ w, g }: any) => {
    if (!g || g.gone) return;
    if (g.open) { (api.open as any)(g.open.id, g.open.props, (openMode as any)(api.app.state && api.app.state.ws, g.open.id)); if (g.type === 'assignment') api.select(w.ids.slice(0, 1)); } else showInGantt(api, g.ids);
    setPickedKey(w.key); setPickedW(t('ws.calc.sel_' + g.dest, { obj: g.obj }));
  };
  const rowBtn = (w: any, g?: any, mark?: any) => {
    const on = pickedKey === w.key;
    const ex = explainScheduleLogItem(w.rule, w.vals);
    return (
      <button type="button" key={w.key} className={'c4-row c4-rowbtn c4-wrow c4-exp-row' + (on ? ' on' : '')} aria-current={on || undefined} disabled={g.gone} onClick={() => go({ w, g })} data-testid={'f10-' + mark + '-' + w.rule}>
        <Chip kind={g.gone ? 'na' : (mark === 'abort' ? 'bad' : 'warn') + ' sym'}>{t('ws.calc.ty_' + g.type)}</Chip>
        <span className="c4-exp-col">
          <span className="c4-exp-main">{ex.plain}{g.gone ? <i className="c4-muted"> {t('ws.calc.gone')}</i> : null}</span>
          <span className="c4-exp-fix" data-testid="f10-plain-fix"><b>{t('ws.ph.exp_suggested_fix')}</b> {ex.fix}</span>
        </span>
        {w.rule === 'overload' && w.vals.from >= 0 && api.app.fmtDate ? <span className="c4-muted c4-mono">{api.app.fmtDate(w.vals.from)} – {api.app.fmtDate(w.vals.to + 1)}</span> : null}
        <span className="c4-grow" />
        <span className="c4-link">{g.gone ? t('ws.calc.recalc_first') : t('ws.calc.dest_' + g.dest, { n: g.n }) + ' ›'}</span>
      </button>
    );
  };
  return (
    <div className="c4" data-testid="f10" tabIndex={-1} onKeyDown={onKey} style={{ outline: 'none' }}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.calc.title')}</span>
        {abortRows.length || aborted ? <Chip kind="bad" testid="f10-status">{t('ws.calc.st_aborted')} · {t('ws.calc.n_abort', { n: abortRows.length || (last.aborts || []).length })}</Chip>
          : <Chip kind={totalWarns ? 'warn' : 'good'} testid="f10-status">{t('ws.calc.st_ok')} · {t('ws.calc.n_warn', { n: totalWarns })}</Chip>}
        {last ? <span className="c4-sub" data-testid="f10-run">{t('ws.calc.run_n', { n: last.n })} · {kindLabel(last)}{last.ms != null ? ' · ' + last.ms + ' ms' : ''}</span> : null}
        <span className="c4-grow" />
        <Btn kind="primary" onClick={() => cmd('cpm')} disabled={viewer} title={noCalc} data-testid="f10-cpm">{t('ws.calc.cpm')} <span className="c4-key">F9</span></Btn>
        <Btn onClick={() => cmd('level')} disabled={viewer} title={noCalc} data-testid="f10-level">{t('ws.calc.rcs')} <span className="c4-key">Ctrl+F9</span></Btn>
        <Btn onClick={() => cmd('peaks')} disabled={viewer} title={noCalc} data-testid="f10-peaks">{t('ws.calc.peaks')} <span className="c4-key">Ctrl+F8</span></Btn>
        <Btn onClick={() => cmd('costs')} disabled={viewer} title={noCalc} data-testid="f10-costs">{t('ws.calc.costs')} <span className="c4-key">F8</span></Btn>
        <Btn kind="link" onClick={() => api.open('F19')} data-testid="f10-options">{t('ws.calc.options')}</Btn>
        <AskButton from="calc" className="c4-btn link" info={{ status: abortRows.length || aborted ? t('ws.calc.st_aborted') : t('ws.calc.st_ok'), fails: abortRows.length || warnRows.length }} />
      </div>
      <div className="c4-body">
        {aborted && dayGrid ? null : aborted ? <Sec kind="bad" testid="f10-noschedule"><b>{good ? t('ws.calc.no_schedule', { n: good.n }) : t('ws.calc.no_schedule_first')}</b></Sec>
          : abortRows.length ? <Sec kind="bad" testid="f10-noschedule"><b>{t('ws.calc.blocked')}</b></Sec> : null}
        <F10DgResult api={api} last={last} aborted={!!aborted} abortRows={abortRows} good={good} itemText={itemText} onCalc={() => cmd('cpm')} viewer={viewer} />
        <Sec title={<>{t('ws.calc.aborts')} <Chip kind={(abortRows.length ? 'bad' : 'good') + ' sym'}>{abortRows.length}</Chip></>} kind={(abortRows.length ? 'bad' : null) as any} testid="f10-aborts">
          {abortRows.length ? abortRows.filter((a: any) => a.rule !== 'linkCycle').map((a: any) => {
            const g = warnTarget(a, api.app.project, known);
            return g ? rowBtn(a, g, 'abort') : (() => {
              const ex = explainScheduleLogItem(a.rule, a.vals);
              return (
                <div className="c4-row c4-exp-row" key={a.key} data-testid={'f10-abort-' + a.rule}>
                  <span className="c4-bad">x</span>
                  <span className="c4-exp-col">
                    <span className="c4-exp-main"><b>{ex.title}:</b> {ex.plain}</span>
                    <span className="c4-exp-fix" data-testid="f10-plain-fix"><b>{t('ws.ph.exp_suggested_fix')}</b> {ex.fix}</span>
                  </span>
                  <span className="c4-grow" />
                  {a.ids.length ? <Btn kind="link" onClick={() => showInGantt(api, a.ids)}>{t('ws.calc.show')}</Btn> : null}
                </div>
              );
            })();
          }) : <div className="c4-note">{t('ws.calc.none_aborts')}</div>}
          {loops.map((l: any) => {
            const ex = explainScheduleLogItem('linkCycle', l.vals);
            return (
              <div className="c4-sec" key={l.key} style={{ marginTop: 8 }} data-testid="f10-loop">
                <h4>{t('ws.calc.loop', { n: l.ids.length })}</h4>
                <div className="c4-mono" style={{ marginBottom: 6 }}>{l.vals.path}</div>
                <div className="c4-exp-fix" style={{ marginBottom: 6 }} data-testid="f10-plain-fix"><b>{t('ws.ph.exp_suggested_fix')}</b> {ex.fix}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{l.ids.map((id: any) => <Btn key={id} kind="link" onClick={() => showInGantt(api, [id])} data-testid={'f10-loop-' + id}>{t('ws.calc.show')}: {id}</Btn>)}</div>
              </div>
            );
          })}
        </Sec>
        <Sec title={<>{t('ws.calc.warnings')} <Chip kind={(totalWarns ? 'warn' : 'good') + ' sym'}>{totalWarns}</Chip></>} kind={(totalWarns ? 'warn' : null) as any} testid="f10-warnings">
          {totalWarns ? (() => {
            const rows = warnRows.map((w: any) => ({ w, g: warnTarget(w, api.app.project, known) })), types = [...new Set(rows.map((r: any) => r.g && r.g.type).filter(Boolean))];
            const shown = rows.filter((r: any) => !(r.g && tyOff.has(r.g.type)));
            return (<>
              <div className="c4-note">{t('ws.calc.warn_hint')}</div>
              {warnRows.length > 60 ? <div className="c4-row" style={{ flexWrap: 'wrap', gap: 6 }} data-testid="f10-warn-types">{types.map((ty: any) => <button key={ty} type="button" className={'c4-chip' + (tyOff.has(ty) ? ' na' : ' warn')} aria-pressed={!tyOff.has(ty)} onClick={() => setTyOff((x: any) => { const n = new Set(x); n.has(ty) ? n.delete(ty) : n.add(ty); return n; })}>{t('ws.calc.ty_' + ty)}</button>)}</div> : null}
              {shown.slice(0, 60).map(({ w, g }: any) => g ? rowBtn(w, g, 'warn')
                : (() => {
                  const ex = explainScheduleLogItem(w.rule, w.vals);
                  return (
                    <div className="c4-row c4-wrow c4-exp-row" key={w.key} data-testid={'f10-warn-' + w.rule}>
                      <span className="c4-warn">!</span>
                      <span className="c4-exp-col">
                        <span className="c4-exp-main">{ex.plain}</span>
                        <span className="c4-exp-fix" data-testid="f10-plain-fix"><b>{t('ws.ph.exp_suggested_fix')}</b> {ex.fix}</span>
                      </span>
                    </div>
                  );
                })())}
              {oosRows.slice(0, 20).map((o: any, idx?: any) => (
                <button type="button" key={'oos:' + o.from + ':' + o.to + ':' + idx} className="c4-row c4-rowbtn c4-wrow c4-exp-row" data-testid="f10-warn-outOfSequence" onClick={() => showInGantt(api, [o.to])}>
                  <Chip kind="warn sym">{t('ws.ph.exp_oos_chip')}</Chip>
                  <span className="c4-exp-col">
                    <span className="c4-exp-main">{o.summary}</span>
                    <span className="c4-exp-fix" data-testid="f10-plain-fix"><b>{t('ws.ph.exp_suggested_fix')}</b> {o.fix}</span>
                  </span>
                  <span className="c4-grow" />
                  <span className="c4-link">{t('ws.calc.show')} ›</span>
                </button>
              ))}
              {warnRows.length > 60 ? <div className="c4-note" data-testid="f10-warn-cap">{t('ws.calc.warn_cap', { n: 60, total: warnRows.length })}</div> : null}
            </>);
          })() : <div className="c4-note">{t('ws.calc.none_warnings')}</div>}
          {pickedW ? <div className="c4-mono c4-pickline" role="status" data-testid="f10-warn-picked">{pickedW}</div> : null}
        </Sec>
        <div className="c4-grid">
          <Sec title={prev ? t('ws.calc.delta', { n: prev.n }) : t('ws.calc.delta', { n: '—' })} testid="f10-delta">
            {prev && last ? (
              <table className="c4-tbl"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th className="n">{t('ws.calc.run_n', { n: prev.n })}</th><th className="n">{t('ws.calc.run_n', { n: last.n })}</th><th className="n">Δ</th></tr></thead><tbody>
                {[['f_finish', 'finishWd', 1], ['f_cost', 'cost', 2], ['f_crit', 'critical', 0], ['f_over', 'overResDays', 0]].map(([lab, k, dg]: any) => (
                  <tr key={k} data-testid={'f10-delta-' + k}><td>{t('ws.calc.' + lab)}</td>
                    <td className="n">{k === 'cost' ? money(cur, prev[k]) : prev[k] ?? '—'}</td><td className="n">{k === 'cost' ? money(cur, last[k]) : last[k] ?? '—'}</td>
                    <td className={'n ' + ((delta as any)![k] > 0 ? 'c4-bad' : (delta as any)![k] < 0 ? 'c4-good' : '')}><b>{k === 'cost' ? ((delta as any)![k] == null ? '—' : signed((delta as any)![k], 2)) : signed((delta as any)![k], dg)}</b></td></tr>
                ))}
              </tbody></table>
            ) : <div className="c4-note">{t('ws.calc.delta_none')}</div>}
          </Sec>
          <Sec title={t('ws.calc.resolved')} testid="f10-resolved">
            {resolved.length ? resolved.slice(0, 12).map((it: any) => <div key={it.key} className="c4-row" data-testid="f10-resolved-item"><span className="c4-good">ok</span><span>{itemText(it.rule, it)}</span></div>) : <div className="c4-note">{t('ws.calc.resolved_n', { n: 0 })}</div>}
          </Sec>
        </div>
        {last && (last.peaks || last.costs) ? (
          <div className="c4-grid">
            {last.peaks ? <Sec title={t('ws.calc.peaks')} testid="f10-peaks-table">
              <table className="c4-tbl"><thead><tr><th>{t('ws.calc.col_res')}</th><th className="n">{t('ws.calc.col_cap')}</th><th className="n">{t('ws.calc.col_peak_cpm')}</th><th className="n">{t('ws.calc.col_peak')}</th><th className="n">{t('ws.calc.col_over')}</th></tr></thead>
                <tbody>{last.peaks.map((p: any) => <tr key={p.res}><td><b>{p.res}</b> <span className="c4-muted">{p.name}</span></td><td className="n">{p.cap === Infinity || p.cap == null ? '∞' : p.cap}</td><td className="n">{p.peakCpm}</td><td className="n">{p.peak}</td><td className={'n ' + (p.over ? 'c4-bad' : '')}>{p.over}</td></tr>)}</tbody></table>
            </Sec> : null}
            {last.costs ? <Sec title={t('ws.calc.costs')} testid="f10-costs-table">
              <table className="c4-tbl"><tbody>
                {[['c_time', 'time'], ['c_idle', 'idle'], ['c_pen', 'penalty'], ['c_total', 'total']].map(([l, k]: any) => <tr key={k}><td>{t('ws.calc.' + l)}</td><td className="n">{money(last.costs.currency, last.costs[k])}</td></tr>)}
              </tbody></table>
              {last.costs.spider ? <div className="c4-note">{t('ws.calc.c_spider', { sum: money(last.costs.currency, last.costs.spider.sum), exp: last.costs.spider.exported == null ? '—' : money(last.costs.currency, last.costs.spider.exported) })}</div> : null}
            </Sec> : null}
          </div>
        ) : null}
        <div className="c4-grid">
          <Sec title={t('ws.calc.rules_abort') + ' · ' + ev.abortRules.length} testid="f10-rules">
            {ev.abortRules.map((r: any) => <div key={r.id} className="c4-row" title={r.reason || ''}><Chip kind={r.state === 'fail' ? 'bad' : r.state === 'pass' ? 'good' : 'na'}>{t('ws.c4.' + (r.state === 'na' ? 'na' : r.state))}</Chip>{t('ws.calc.rule_' + lc(r.id))}</div>)}
          </Sec>
          <Sec title={t('ws.calc.rules_warn') + ' · ' + ev.warnRules.length}>
            {ev.warnRules.map((r: any) => <div key={r.id} className="c4-row" title={r.reason || ''}><Chip kind={r.state === 'fail' ? 'warn' : r.state === 'pass' ? 'good' : 'na'}>{r.state === 'fail' ? r.items.length : t('ws.c4.' + (r.state === 'na' ? 'na' : 'pass'))}</Chip>{t('ws.calc.rule_' + lc(r.id))}</div>)}
          </Sec>
        </div>
        <Sec title={t('ws.calc.runs')} testid="f10-runs">
          <table className="c4-tbl"><thead><tr><th>#</th><th>{t('ws.calc.cmd_cpm')} / {t('ws.calc.cmd_level')}</th><th>{t('ws.calc.st_ok')}</th><th className="n">{t('ws.calc.f_finish')}</th><th className="n">{t('ws.calc.f_cost')}</th><th className="n">ms</th></tr></thead>
            <tbody>{runs.slice().reverse().slice(0, 12).map((r: any) => <tr key={r.n}><td className="n">{r.n}</td><td>{kindLabel(r)}{r.method ? ' · ' + r.method : ''}</td><td><Chip kind={r.status === 'ok' ? 'good' : 'bad'}>{r.status}</Chip></td><td className="n">{r.finishWd ?? '—'}</td><td className="n">{money(cur, r.cost)}</td><td className="n">{r.ms ?? '—'}</td></tr>)}</tbody></table>
        </Sec>
        <div className="c4-grid">
          <Check checked={prefs.get('showReports', true) as any} onChange={(v: any) => { prefs.set('showReports', v); bump(); }} label={t('ws.calc.show_reports')} sub={t('ws.calc.show_reports_sub')} testid="f10-pref-reports" />
          <Check checked={normalizeCalcOptions(api.ext('F19')).showBefore} onChange={(v: any) => api.setExt('F19', { ...normalizeCalcOptions(api.ext('F19')), showBefore: v })} label={t('ws.calc.opts_first')} sub={t('ws.calc.opts_first_sub')} testid="f10-pref-first" />
        </div>
        {stamp ? <div className="c4-stamp" data-testid="f10-stamp">{stamp}</div> : null}
        {busy ? <div className="c4-toast" data-testid="f10-toast"><span>{busy.pct != null ? t('ws.c4.calculating_pct', { what: what(busy.cmd || 'level'), pct: Math.round(busy.pct) }) : t('ws.c4.calculating', { what: what(busy.cmd || 'level') })} {busy.done != null ? busy.done + ' / ' + busy.total : busy.since ? ((Date.now() - busy.since) / 1000).toFixed(2) + ' s' : ''}</span><div style={{ width: 120 }}><Bar pct={busy.pct} /></div><Btn onClick={() => busy.cancel()} data-testid="f10-toast-cancel">{t('ws.c4.cancel')}</Btn></div> : null}
      </div>
    </div>
  );
}
