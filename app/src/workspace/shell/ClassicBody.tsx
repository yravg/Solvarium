// The bottom panel's content (U05): Predecessors, Successors, Assignments, General, Status of the selected activity, Calculation report, Problems, Undo and logbook, Resources, EVA, Console, Notes. A lazy chunk: the dock
// (BottomPanel.jsx) loads it when first opened, the floating window U05Window imports it directly.
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { G as _G } from './glyphs.jsx';
const G: any = _G;
import { selectedIds, criticalIds, overloadDays, usePanels } from './adapter.js';
import { useBus } from '../components/useBus.js';
import { problemsOf } from './problemsFeed.ts';
import { activityFacts, freeFloatOf } from './inspectorFeed.ts';
import { planFacts } from './runs.ts';
import { Chips, stamp } from './bits.tsx';

const hhmm = (ms?: any) => (ms ? stamp(ms).slice(11) : '');
// The mock's .bmain (and .bside beside it): every tab is a main column, a side panel is its sibling inside the dock's .bbody.
const Main = ({ cls, side, children, ...p }: any) => <><div className={'ws-bp-main' + (cls ? ' ' + cls : '')} {...p}>{children}</div>{side || null}</>;
// A control that is a span in the mock (chip, id chip, title) and stays operable from the keyboard.
const press = (fn?: any) => ({ role: 'button', tabIndex: 0, onClick: fn, onKeyDown: (e?: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } } });
import * as RP from '../logic/runReport.js';
import * as PB from '../logic/problems.ts';
import * as H from '../logic/histogram.ts';
import * as I from '../logic/inspector.ts';
import { evaCompute } from '../logic/eva.ts';
import { moneyText } from '../../util/money.ts';
import { activityState } from '../logic/activityProps.ts';
import { runCommand, COMMANDS } from '../logic/console.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import { keyActivate } from '../../util/keyActivate.ts';

function Report({ app, runs }: any) {
  const pf = planFacts(app), pc = PB.counts(problemsOf(app));
  const m = RP.reportModel({ plan: pf && { ...pf.plan, unit: I.bpUnit(app, pf.plan.unit) }, cpmSpan: pf && pf.cpmSpan, runs: RP.withDeltas(runs), problems: pc, stamp: app.calcStamp ? app.calcStamp() : '' });
  const hist = m.runs.slice(0, 8), dd = app.displayData(), P = usePanels();
  const over = dd ? H.overloaded(H.resourceLoad(app.project, dd.usage, dd.makespan, app.startUTC && app.startUTC())) : [];
  const goTab = (t?: any) => { P.patchView('bottom', app.state.tab, { tab: t }); P.patch('bottom', { open: true }); };
  // the mock's six tiles first (Problems counts every finding), then the live-only comparisons
  const rows = ['plan', 'finish', 'duration', 'critical', 'overload', 'problems', 'vs_prev', 'vs_cpm', 'activities'].map((k?: any) => m.rows.find((r?: any) => r.key === k)).filter(Boolean);
  return (
    <Main cls="ws-bp-report" data-testid="bp-report">
      <div className="tiles">
        {rows.map((r?: any, i?: any) => <div key={r.key} className={'tile' + (r.tone && i > 5 ? ' ' + r.tone : '')} data-testid={'bp-rep-' + r.key}><span>{tr('ws.bp.r_' + r.key)}</span><b className="v">{r.key === 'problems' ? pc.error + pc.warn : r.none ? tr('ws.bp.none') : r.value}</b></div>)}
      </div>
      <div className="ws-bp-stamp" data-testid="bp-stamp">{m.stamp}{app.wsFeature('F10') ? <button type="button" className="btn sm ghost" data-testid="bp-full-report" onClick={() => app.wsOpen('F10')}>{tr('ws.bp.full_report')}</button> : null}</div>
      {over.length ? (
        <div className="over-list" data-testid="bp-over-list">
          <div className="ws-bp-h">{tr('ws.bp.over_by_res')}</div>
          {over.map((r?: any) => (
            <div className="r" key={r.id} data-testid={'bp-over-' + r.id}><b>{r.name}</b><span>{tr('ws.bp.peak_vs_limit', { peak: r.peak, cap: r.cap })}</span><span className="muted">{tr(r.over === 1 ? 'ws.bp.over_day_1' : 'ws.bp.over_days_n', { n: r.over })}</span>
              <button type="button" className="btn sm ghost" data-testid={'bp-over-pb-' + r.id} onClick={() => goTab('problems')}>{tr('ws.bp.tab_problems')}</button>
              <button type="button" className="btn sm ghost" data-testid={'bp-over-rs-' + r.id} onClick={() => goTab('resources')}>{tr('ws.bp.tab_resources')}</button></div>
          ))}
        </div>
      ) : null}
      <div className="ws-bp-h">{tr('ws.bp.history')}</div>
      <table className="ws-bp-table" data-testid="bp-runs"><thead><tr><th>{tr('ws.bp.h_when')}</th><th>{tr('ws.bp.h_plan')}</th><th>{tr('ws.bp.h_duration')}</th><th>{tr('ws.bp.h_change')}</th><th>{tr('ws.bp.h_over')}</th><th>{tr('ws.bp.h_finish')}</th></tr></thead>
        <tbody>{hist.map((r?: any, i?: any) => <tr key={i}><td>{stamp(r.at).slice(11)}</td><td>{r.label}</td><td>{r.span} {r.unit}</td><td className={r.spanDelta > 0 ? 'bad' : r.spanDelta < 0 ? 'good' : ''}>{r.spanDelta == null ? '—' : RP.signed(r.spanDelta)}</td><td>{r.over}</td><td>{r.finish}</td></tr>)}</tbody></table>
    </Main>
  );
}

function jump(app?: any, row?: any) {
  const api = app.wsApi();
  if (row.goto && row.goto.kind === 'resource') { app.setState((s?: any) => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'res' } })); return; }
  if (row.ids.length === 1) { api.select([row.ids[0]]); api.goTab('gantt'); return; }
  if (row.ids.length) app.showInGantt(row.ids, row.title);
}

function Problems({ app }: any) {
  const rows = problemsOf(app), [f, setF] = useState('all'), [q, setQ] = useState(''), [cur, setCur] = useState<any>(null), api = app.wsApi();
  const needle = q.trim().toLowerCase();
  const show = rows.filter((r?: any) => (f === 'all' || r.sev === f) && (!needle || (r.title + ' ' + r.message + ' ' + r.ids.join(' ')).toLowerCase().includes(needle)));
  const c = PB.counts(rows);
  // F8: the next problem (wraps), selected in the Gantt like a click on its title
  const next = () => { if (!show.length) return; const i = show.findIndex((r?: any) => r.id === cur), r = show[(i + 1) % show.length]; setCur(r.id); jump(app, r); };
  const copy = () => { const text = show.map((r?: any) => r.sev + '\t' + r.title + '\t' + r.message + '\t' + r.ids.join(' ')).join('\n'); try { navigator.clipboard.writeText(text); } catch { /* clipboard blocked: nothing copied */ } };
  return (
    <Main cls="ws-bp-problems" data-testid="bp-problems" tabIndex={-1} onKeyDown={(e?: any) => { if (e.key === 'F8' && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); next(); } }}>
      <div className="tools">
        {[['all', rows.length], ['error', c.error], ['warn', c.warn]].map(([k, n]: any) => <span key={k} className={'ws-bp-chip' + (f === k ? ' on' : '')} data-testid={'bp-pf-' + k} {...press(() => setF(k))}>{tr('ws.bp.pf_' + k)} {n}</span>)}
        <span className="sp"><input type="search" value={q} placeholder={tr('ws.bp.filter_ph')} aria-label={tr('ws.bp.filter_ph')} data-testid="bp-pfilter" onChange={(e?: any) => setQ(e.target.value)} /></span>
        <button type="button" className="btn sm" data-testid="bp-pnext" title="F8" onClick={next}>{tr('ws.bp.next_problem')}</button>
        <button type="button" className="btn sm ghost" data-testid="bp-pcopy" onClick={copy}>{tr('ws.bp.copy')}</button>
      </div>
      <table className="ws-bp-table"><tbody>
        {show.map((r?: any) => (
          <tr className={'click' + (r.id === cur ? ' cur' : '')} key={r.id} data-testid={'bp-prob-' + r.id} data-sev={r.sev}>
            <td><span className={'sev' + (r.sev === 'error' ? ' e' : '')}>{r.sev === 'error' ? tr('ws.bp.sev_error') : tr('ws.bp.sev_warn')}</span></td>
            <td><b className="ttl" title={tr('ws.bp.jump')} {...press(() => { setCur(r.id); jump(app, r); })}>{r.title}{r.count && r.source === 'dcma' ? ' (' + r.count + ')' : ''}</b></td>
            <td title={r.tip || undefined}>{r.message}</td>
            <td className="ids">{r.ids.slice(0, 6).map((id?: any) => <span className="aid" key={id} {...press(() => { api.select([id]); api.goTab('gantt'); })}>{id}</span>)}{r.ids.length > 6 ? <span className="more">+{r.ids.length - 6}</span> : null}</td>
          </tr>
        ))}
      </tbody></table>
      {!show.length ? <div className="ws-bp-empty">{tr('ws.bp.no_problems')}</div> : null}
    </Main>
  );
}

// Undo and logbook: the undo / redo timeline (state/history.js, F31) and the logbook of field changes (the project's audit trail).
function Log({ app }: any) {
  const info = app.histInfo(), rows = app.histRows(), book = app.histLogbook(30);
  return (
    <Main cls="ws-bp-log" data-testid="bp-log">
      <table className="ws-bp-table" data-testid="bp-log-table"><thead><tr><th>{tr('ws.bp.h_when')}</th><th>{tr('ws.bp.h_change')}</th><th /></tr></thead>
        <tbody>{!rows.length ? <tr><td colSpan={3} className="ws-bp-empty" data-testid="bp-log-empty">{tr('ws.bp.log_empty')}</td></tr> : rows.slice(0, 40).map((r?: any) => (
            <tr className={r.applied ? '' : 'undone'} key={r.id} data-testid="bp-log-row" data-applied={r.applied ? '1' : '0'} title={r.kind}>
              <td className="m">{hhmm(r.at)}</td><td>{r.label}</td>
              <td><button type="button" className="btn sm" onClick={() => app.undoTo(r.applied ? r.index : r.index + 1)}>{r.applied ? tr('ws.bp.back_to') : tr('ws.bp.forward_to')}</button></td>
            </tr>
        ))}</tbody></table>
      <div className="undo">
        <button type="button" className="btn sm" disabled={!info.canUndo} data-testid="bp-undo" onClick={() => app.undo()}>{tr('ws.bp.undo')}{info.label ? ': ' + info.label : ''}</button>
        <button type="button" className="btn sm" disabled={!info.canRedo} data-testid="bp-redo" onClick={() => app.redo()}>{tr('ws.bp.redo')}{info.redoLabel ? ': ' + info.redoLabel : ''}</button>
        <span className="muted">{tr('ws.bp.steps', { n: info.count, u: info.unsaved })}</span>
      </div>
      {book.length ? <div className="ws-bp-h">{tr('ws.bp.logbook')}</div> : null}
      {book.length ? (
        <table className="ws-bp-table" data-testid="bp-logbook"><thead><tr><th>{tr('ws.bp.h_when')}</th><th>{tr('ws.bp.lb_user')}</th><th>{tr('ws.bp.lb_object')}</th><th>{tr('ws.bp.lb_field')}</th><th>{tr('ws.bp.lb_change')}</th></tr></thead>
          <tbody>{book.map((r?: any, i?: any) => <tr key={i}><td>{hhmm(+new Date(r.at))}</td><td>{r.user}</td><td>{r.obj}</td><td>{r.field}</td><td>{String(r.before)} {'\u2192'} {String(r.after)}</td></tr>)}</tbody></table>
      ) : null}
    </Main>
  );
}

// The mock's histSvg, bar for bar: series, limit and date labels come from the plan on screen; the bars outside the marked days are dimmed.
function UsageSvg({ app, series, cap, color, mark, cursor = null, w = 320, h, testid }: any) {
  const L = series.length, mx = Math.max(cap + 1, ...series), bw = (w - 8) / L, cy = h - cap / mx * h + 4, fd = (d?: any) => (app.fmtDate ? app.fmtDate(d) : 'day ' + d);
  return (
    <svg className="ws-hist" width={w} height={h + 16} style={{ font: '10px var(--font-mono)' }} role="img" data-testid={testid} aria-label={tr('ws.insp.hist_aria', { cap })}>
      {series.map((v?: any, d?: any) => { const bh = v / mx * h; return <rect key={d} x={4 + d * bw} y={h - bh + 4} width={Math.max(bw - 0.4, 0.6)} height={bh} fill={v > cap ? '#c4472a' : color} opacity={mark && mark.has(d) ? undefined : 0.55}><title>{'day ' + d + ': ' + v}</title></rect>; })}
      {cursor != null && series[cursor] != null ? <rect x={4 + cursor * bw - 0.5} y={0} width={Math.max(2, bw + 0.6)} height={h + 4} fill="#c4472a" opacity=".22" data-testid="hist-cursor" /> : null}
      <line x1="4" x2={w - 4} y1={cy} y2={cy} stroke="var(--ink)" strokeDasharray="4 3" />
      <text x="4" y={h + 14} fill="var(--dim)">{fd(0)}</text>
      <text x={w - 4} y={h + 14} textAnchor="end" fill="var(--dim)">{fd(L)}</text>
    </svg>
  );
}

function Resources({ app }: any) {
  const dd = app.displayData(), [sel, setSel] = useState<any>(null), P = usePanels(), follow = P.get('bottom').follow, [cursor] = useBus('ganttCursor', null);
  const ids = selectedIds(app), a = ids.length === 1 ? app.project.activities.find((x?: any) => x.id === ids[0]) : null;
  if (!dd) return <Main><div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div></Main>;
  const rows = H.resourceLoad(app.project, dd.usage, dd.makespan, app.startUTC && app.startUTC());
  if (!rows.length) return <Main><div className="ws-bp-empty">{tr('ws.insp.no_resources')}</div></Main>;
  const rid = rows.some((r?: any) => r.id === sel) ? sel : (a && Object.keys(a.req || {}).find((k?: any) => rows.some((r?: any) => r.id === k))) || (rows.find((r?: any) => r.over > 0) || rows[0]).id;
  const cur = rows.find((r?: any) => r.id === rid);
  const cDay = follow.cursor && cursor != null && cursor >= 0 && cursor < (cur as any).series.length ? cursor : null, atDay = cDay != null ? H.usageAtDay(rows, cDay) : [];
  const mark = follow.row && a && (a.req || {})[rid] ? new Set(app.occupied(a, dd.S[a.id] === undefined ? 0 : dd.S[a.id])) : null;
  return (
    <Main cls="ws-bp-res" data-testid="bp-resources" side={(
      <div className="ws-bp-side" data-testid="bp-res-side">
        <h4>{tr('ws.bp.usage_limit', { name: (cur as any).name, cap: (cur as any).cap })}</h4>
        <UsageSvg app={app} series={(cur as any).series} cap={(cur as any).cap} color={(cur as any).color} mark={mark} cursor={cDay} h={120} testid="bp-hist" />
        <div className="cap"><b>{(cur as any).name}</b> {tr('ws.bp.peak_vs_limit', { peak: (cur as any).peak, cap: (cur as any).cap })}{mark ? <span className="muted"> {tr('ws.bp.follows', { id: a.id })}</span> : null}{app.wsFeature('F14') ? <button type="button" className="btn sm ghost" data-testid="bp-res-full" onClick={() => app.wsOpen('F14')}>{tr('ws.bp.res_full')}</button> : null}</div>
        {cDay != null ? (
          <div className="cursor-read" data-testid="bp-cursor-read">
            <span>{tr('ws.bp.cursor_day', { date: app.fmtDate ? app.fmtDate(cDay) : 'day ' + cDay })}</span>
            {atDay.map((r?: any) => <span key={r.id} className={r.over ? 'bad' : ''} data-testid={'bp-cursor-' + r.id}><b>{r.name}</b> {r.use}/{r.cap}</span>)}
          </div>
        ) : null}
      </div>
    )}>
      <table className="ws-bp-table"><thead><tr><th>{tr('ws.bp.res')}</th><th>{tr('ws.bp.limit')}</th><th>{tr('ws.bp.peak')}</th><th>{tr('ws.bp.over_days')}</th></tr></thead>
        <tbody>{rows.map((r?: any) => <tr key={r.id} className={'click' + (r.id === rid ? ' sel' : '')} data-testid={'bp-res-' + r.id} onClick={() => setSel(r.id)} tabIndex={0} onKeyDown={keyActivate(() => setSel(r.id))}><td><span className="ws-bp-dot res" style={{ background: r.color }} />{r.name}</td><td className="m">{r.cap}</td><td className={'m' + (r.peak > r.cap ? ' bad' : '')}>{r.peak}</td><td className={'m' + (r.over ? ' bad' : '')}>{r.over}</td></tr>)}</tbody></table>
    </Main>
  );
}

function Eva({ app }: any) {
  const dd = app.displayData();
  if (!dd) return <Main><div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div></Main>;
  const r = evaCompute({ project: app.project, startDate: app.state.startDate });
  if (!r.ok) return <Main><div className="ws-bp-empty" data-testid="bp-eva">{tr('ws.bp.eva_none')}</div></Main>;
  // MONEY-01: the one on-screen money notation (util/money.ts) - code labelled with a space, true minus first, grouped digits, fixed decimals.
  const m = r.project, has = (m as any).bcwp > 0, money = (x?: any) => moneyText(x, (app.project && app.project.currency) || ''), pc = (x?: any) => (x == null ? '' : ' (' + Math.round(x * 1000) / 10 + '%)');
  const tiles = [['bac', money((m as any).bac)], ['pv', money((m as any).bcws) + pc((m as any).psp)], ['ev', has ? money((m as any).bcwp) + pc((m as any).psc) : tr('ws.bp.none')], ['spi', has && (m as any).spi != null ? (m as any).spi.toFixed(2) : tr('ws.bp.none')], ['cpi', (m as any).noActual || (m as any).cpi == null ? tr('ws.bp.none') : (m as any).cpi.toFixed(2)]];
  return (
    <Main cls="ws-bp-eva" data-testid="bp-eva">
      <div className="tiles">
        {tiles.map(([k, v]: any) => <div key={k} className={'tile' + ((k === 'spi' || k === 'cpi') && v !== tr('ws.bp.none') ? (parseFloat(v) >= 1 ? ' good' : ' bad') : '')} data-testid={'bp-eva-' + k}><span>{tr('ws.bp.eva_' + k)}</span><b className="v">{v}</b></div>)}
      </div>
      <div className="ws-bp-stamp">{has ? tr('ws.bp.eva_basis') : tr('ws.bp.eva_noprogress')}{app.wsFeature('F46') ? <button type="button" className="btn sm ghost" data-testid="bp-eva-full" onClick={() => app.wsOpen('F46')}>{tr('ws.bp.eva_full')}</button> : null}</div>
    </Main>
  );
}

function Console({ app }: any) {
  const [lines, setLines] = useState([{ k: 'out', t: tr('ws.bp.console_hello') }]), [val, setVal] = useState(''), hist = useRef([]), at = useRef(-1), box = useRef<any>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines]);
  const ctx = () => {
    const p = app.project, dd = app.displayData();
    return { project: p, finish: () => { const pf = planFacts(app); return pf ? tr('ws.bp.c_finish', { finish: pf.plan.finish, span: pf.plan.span, unit: pf.plan.unit, label: pf.plan.label }) : '—'; },
      critical: () => [...criticalIds(app)], facts: (id?: any) => activityFacts(app, id), problems: () => PB.counts(problemsOf(app)), over: () => overloadDays(app), canUndo: () => !!app._undo,
      views: ['projects', 'dash', 'gantt', 'data', 'agent', 'models', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'sim', 'how', 'drag', 'valid'], dd };
  };
  const run = () => {
    const line = val.trim(); if (!line) return;
    (hist.current as string[]).unshift(line); at.current = -1; setVal('');
    const r = runCommand(line, ctx());
    if (r.effect && r.effect.do === 'clear') { setLines([]); return; }
    setLines((l?: any) => [...l, { k: 'in', t: line }, ...(r.text ? [{ k: r.ok ? 'out' : 'err', t: r.text }] : [])]);
    const e = r.effect;
    if (e) { if (e.do === 'select') app.wsApi().select(e.ids); else if (e.do === 'goto') app.wsApi().goTab(e.tab); else if (e.do === 'undo') app.undo(); }
  };
  return (
    <Main cls="ws-bp-console" data-testid="bp-console">
      <div className="out" ref={box} role="log" aria-live="polite">{lines.map((l?: any, i?: any) => <div key={i} className={l.k} data-testid={'bp-con-' + l.k}>{l.k === 'in' ? '> ' : ''}{l.t}</div>)}</div>
      <input value={val} onChange={(e?: any) => setVal(e.target.value)} placeholder={tr('ws.bp.console_ph', { cmds: COMMANDS.slice(0, 5).map((c?: any) => c[0]).join(', ') })} aria-label={tr('ws.bp.tab_console')} data-testid="bp-con-input" spellCheck={false}
        onKeyDown={(e?: any) => {
          if (e.key === 'Enter') run();
          else if (e.key === 'ArrowUp') { e.preventDefault(); at.current = Math.min(hist.current.length - 1, at.current + 1); if (hist.current[at.current] != null) setVal(hist.current[at.current]); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); at.current = Math.max(-1, at.current - 1); setVal(at.current < 0 ? '' : hist.current[at.current]); }
        }} />
    </Main>
  );
}

function Notes({ app }: any) {
  const api = app.wsApi(), ext = api.ext('U05'), list = I.notesOf(ext, '_project'), [text, setText] = useState('');
  const add = () => { const next = I.addNote(ext, '_project', text); if (!next) return; api.setExt('U05', next, 'Project note'); setText(''); };
  return (
    <Main cls="ws-bp-notes" data-testid="bp-notes">
      <div className="comp"><textarea value={text} onChange={(e?: any) => setText(e.target.value)} placeholder={tr('ws.bp.note_ph')} aria-label={tr('ws.bp.note_ph')} data-testid="bp-note-input" onKeyDown={(e?: any) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} /><button type="button" className="btn sm primary" disabled={!text.trim()} data-testid="bp-note-add" onClick={add}>{tr('ws.insp.note_add')}</button></div>
      {list.map((n?: any) => <div className="note" key={n.id} data-testid="bp-note"><time>{stamp(n.at)}</time><span className="tx"><Chips text={n.text} project={app.project} onPick={(x?: any) => api.select([x])} /></span><button type="button" className="ib" aria-label={tr('ws.insp.note_del')} title={tr('ws.insp.note_del')} onClick={() => api.setExt('U05', I.removeNote(ext, '_project', n.id), 'Note removed')}><G n="close" s={12} /></button></div>)}
      {!list.length ? <div className="ws-bp-empty">{tr('ws.bp.no_notes')}</div> : null}
    </Main>
  );
}

// Predecessors / Successors / Assignments / General / Status of the one selected activity (the P6 bottom "Activity Details"). A click selects the
// linked activity; a lag is edited in place through the inspector's edit (logic/inspector.js editActivity) and api.commit.
function Selected({ app, children }: any) {
  const ids = selectedIds(app), id = ids.length === 1 && app.project.activities.some((a?: any) => a.id === ids[0]) ? ids[0] : null;
  if (!id) return <Main><div className="ws-bp-empty" data-testid="bp-no-sel">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div></Main>;
  return children(id);
}

// The predecessors that fix the start of `id`: the F53 explanation the inspector's "Driving pred." reads.
const drivers = (app?: any, id?: any) => { try { const m = app.whyModel ? app.whyModel(id, 'start') : null; return new Set(m ? m.links.filter((l?: any) => l.drives).map((l?: any) => l.id) : []); } catch { return new Set<any>(); } };

// the state in words, as the mock: Complete / In progress / Not started
const stateWord = (a?: any, project?: any) => { const k = activityState(a, project).key; return k === 'completed' ? tr('ws.bp.st_complete') : tr('ws.insp.st_' + k.toLowerCase()); };
function StateTag({ a, project }: any) {
  const k = activityState(a, project).key;
  return <span className={'ws-bp-tag' + (k === 'completed' ? ' ok' : '')}>{k === 'inProgress' ? I.pctOf(a) + '%' : k === 'completed' ? tr('ws.bp.st_complete') : tr('ws.insp.st_' + k.toLowerCase())}</span>;
}

// "Logic around <id>": up to four predecessors on the left, four successors on the right; a driving link is red, a box selects its activity.
function Logic({ app, id, links, drives, crit }: any) {
  const P = links.preds.slice(0, 4), Q = links.succs.slice(0, 4), H = Math.max(P.length, Q.length, 1) * 30 + 10, cy = H / 2, api = app.wsApi();
  const y0 = (n?: any, i?: any) => 5 + i * 30 + (H - 10 - n * 30) / 2;
  const box = (x?: any, y?: any, w?: any, text?: any, cls?: any, to?: any) => (
    <g className={cls} {...(to ? { role: 'button', tabIndex: 0, 'data-testid': 'bp-logic-' + to, onClick: () => api.select([to]), onKeyDown: (e?: any) => { if (e.key === 'Enter') api.select([to]); } } : {})}>
      <rect x={x} y={y} width={w} height="22" rx="6" /><text x={x + 6} y={y + 14}>{text}</text>
    </g>
  );
  return (
    <div className="ws-bp-side" data-testid="bp-logic">
      <h4>{tr('ws.bp.logic_around', { id })}</h4>
      <svg width="318" height={H}>
        {P.map((l?: any, i?: any) => { const y = y0(P.length, i); return <React.Fragment key={'p' + l.idx}><path className={drives('preds', l) ? 'drv' : ''} d={`M96 ${y + 11} C118 ${y + 11} 112 ${cy} 130 ${cy}`} />{box(2, y, 94, l.id + ' ' + l.name.slice(0, 9), crit.has(l.id) ? 'bx crit' : 'bx', l.id)}</React.Fragment>; })}
        {box(130, cy - 11, 66, id, 'bx me')}
        {Q.map((l?: any, i?: any) => { const y = y0(Q.length, i); return <React.Fragment key={'s' + l.id + l.idx}><path className={drives('succs', l) ? 'drv' : ''} d={`M196 ${cy} C214 ${cy} 208 ${y + 11} 226 ${y + 11}`} />{box(226, y, 90, l.id + ' ' + l.name.slice(0, 8), crit.has(l.id) ? 'bx crit' : 'bx', l.id)}</React.Fragment>; })}
      </svg>
      <div className="lg"><span className="ws-bp-dot" /> {tr('ws.bp.logic_legend')}</div>
    </div>
  );
}

function Links({ app, kind }: any) {
  const [err, setErr] = useState('');
  return (
    <Selected app={app}>{(id?: any) => {
      const p = app.project, links = I.linkRows(p, id), rows = (links as Record<string, any>)[kind], api = app.wsApi(), unit = I.bpUnit(app, app.unit()), ro = api.role() === 'viewer', byId = new Map(p.activities.map((a?: any) => [a.id, a]));
      const mine = drivers(app, id), drv = { preds: mine, succs: new Set(links.succs.filter((l?: any) => drivers(app, l.id).has(id)).map((l?: any) => l.id)) }, drives = (k?: any, l?: any) => (drv as Record<string, any>)[k].has(l.id);
      const setLag = (l?: any, el?: any) => { // the link lives on its successor: this activity for a predecessor row, the row's activity for a successor row
        const r = I.editActivity(p, kind === 'preds' ? id : l.id, 'lag:' + l.idx, el.value);
        const res = !r.ok ? { error: tr('ws.insp.err_' + r.error) } : r.same ? { ok: true } : api.commit(r.project, r.label);
        if (res.ok) setErr(''); else { setErr(res.error || tr('ws.insp.err_commit')); el.value = l.lag; }
      };
      return (
        <Main side={<Logic app={app} id={id} links={links} drives={drives} crit={criticalIds(app)} />}>
            {!rows.length ? <div className="ws-bp-empty" data-testid={'bp-' + kind + '-none'}>{tr(kind === 'preds' ? 'ws.insp.no_preds' : 'ws.insp.no_succs')}</div> : (
              <table className="ws-bp-table" data-testid={'bp-' + kind}>
                <thead><tr><th /><th>ID</th><th>{tr('ws.bp.h_act')}</th><th>{tr('ws.bp.h_type')}</th><th>{tr('ws.bp.h_lag')}</th><th>{tr('ws.bp.h_start')}</th><th>{tr('ws.bp.h_finish')}</th><th>{tr('ws.bp.h_float')}</th><th>{tr('ws.insp.d_status')}</th></tr></thead>
                <tbody>{rows.map((l?: any) => {
                  const f = activityFacts(app, l.id), d = drives(kind, l);
                  return (
                    <tr className="click" key={kind + l.idx + l.id} data-testid={'bp-' + kind + '-' + l.id} data-driving={d ? '1' : '0'} onClick={() => api.select([l.id])} tabIndex={0} onKeyDown={keyActivate(() => api.select([l.id]))}>
                      <td title={tr(d ? 'ws.bp.driving' : 'ws.bp.not_driving')}>{d ? <span className="ws-bp-dot" /> : null}</td>
                      <td><span className="aid">{l.id}</span></td><td>{l.name}</td><td className="m">{l.type}</td>
                      <td onClick={(e?: any) => e.stopPropagation()}><input className="lag" key={l.id + ':' + l.lag} defaultValue={l.lag} disabled={ro} inputMode="numeric" aria-label={tr('ws.bp.h_lag') + ' ' + l.id} data-testid={'bp-lag-' + kind + '-' + l.id}
                        onBlur={(e?: any) => { if (e.target.value !== String(l.lag)) setLag(l, e.target); }} onKeyDown={(e?: any) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = l.lag; e.currentTarget.blur(); } }} /> {unit}</td>
                      <td className="m">{f ? f.start : '\u2014'}</td><td className="m">{f ? f.finish : '\u2014'}</td><td className={'m' + (f && f.critical ? ' bad' : '')}>{f ? f.tf : '\u2014'}</td>
                      <td>{byId.has(l.id) ? <StateTag a={byId.get(l.id)} project={p} /> : null}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            )}
            {err ? <div className="ws-bp-err" role="alert">{err}</div> : null}
        </Main>
      );
    }}</Selected>
  );
}

function Assignments({ app }: any) {
  return (
    <Selected app={app}>{(id?: any) => {
      const p = app.project, a = p.activities.find((x?: any) => x.id === id), res = p.resources || [], used = Object.keys(a.req || {}), f = activityFacts(app, id);
      if (!used.length) return <Main><div className="ws-bp-empty" data-testid="bp-assign-none">{tr('ws.insp.no_resources')}</div></Main>;
      const dd = app.displayData(), load = dd ? H.resourceLoad(p, dd.usage, dd.makespan, app.startUTC && app.startUTC()) : [], cur = load.find((r?: any) => used.includes(r.id));
      return (
        <Main side={cur ? (
          <div className="ws-bp-side" data-testid="bp-assign-load">
            <h4>{tr('ws.bp.usage_limit', { name: cur.name, cap: cur.cap })}</h4>
            <UsageSvg app={app} series={cur.series} cap={cur.cap} color={cur.color} mark={new Set(app.occupied(a, dd.S[id] === undefined ? 0 : dd.S[id]))} h={110} testid="bp-assign-hist" />
          </div>
        ) : null}>
            <table className="ws-bp-table" data-testid="bp-assign">
              <thead><tr><th>{tr('ws.bp.res')}</th><th>{tr('ws.bp.h_demand')}</th><th>{tr('ws.bp.limit')}</th><th>{tr('ws.bp.peak_project')}</th><th>{tr('ws.bp.over_cap_days')}</th><th>{tr('ws.bp.h_window')}</th></tr></thead>
              <tbody>{used.map((rid?: any) => {
                const r = res.find((x?: any) => x.id === rid), L = load.find((x?: any) => x.id === rid);
                return (
                  <tr className="click" key={rid} data-testid={'bp-assign-' + rid}>
                    <td>{L ? <span className="ws-bp-dot res" style={{ background: L.color }} /> : null}{r ? r.name : rid} <span className="muted">({rid})</span></td><td className={'m' + (r && a.req[rid] > r.cap ? ' bad' : '')}>{a.req[rid]}</td><td className="m">{r ? r.cap : '\u2014'}</td>
                    <td className={'m' + (L && L.peak > L.cap ? ' bad' : '')}>{L ? L.peak : '\u2014'}</td><td className={'m' + (L && L.over ? ' bad' : '')}>{L ? L.over : '\u2014'}</td><td className="m">{f ? f.start + ' - ' + f.finish : '\u2014'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
        </Main>
      );
    }}</Selected>
  );
}

const Kv = ({ rows, testid }: any) => <Main><dl className="ws-bp-kv" data-testid={testid}>{rows.map(([k, v]: any) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl></Main>;

function General({ app }: any) {
  return (
    <Selected app={app}>{(id?: any) => {
      const p = app.project, a = p.activities.find((x?: any) => x.id === id), cal = (p.calendars || {})[a.cal || p.defaultCal];
      return <Kv testid="bp-general" rows={[[tr('ws.bp.h_act'), a.id + ' ' + a.name], [tr('ws.insp.wbs'), a.wbs || '\u2014'], [tr('ws.insp.duration'), a.dur + ' ' + I.bpUnit(app, app.unit())], [tr('ws.bp.h_type'), a.dur === 0 ? tr('ws.insp.milestone') : tr('ws.bp.type_task')],
        [tr('ws.insp.calendar'), (cal && cal.name) || '\u2014'], [tr('ws.insp.constraint'), I.constraintLine(a, (d?: any) => app.fmtDate(d)) || tr('ws.bp.c_none')]]} />;
    }}</Selected>
  );
}

// Status: percent complete and state, the dates and floats the Gantt shows. Early / late dates are the day-grid CPM's, so they show on that source only.
function Status({ app }: any) {
  return (
    <Selected app={app}>{(id?: any) => {
      const f = activityFacts(app, id);
      if (!f) return <Main><div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div></Main>;
      const a = f.a, pct = I.pctOf(a), b = app.baseline, day = (m?: any, fin?: any) => (!m || m[id] === undefined ? '\u2014' : app.fmtDate(fin ? actFinishDay(a, m[id]) : actStartDay(a, m[id])));
      const dates = f.source === 'grid' && b ? [[tr('ws.bp.es'), day(b.ES)], [tr('ws.bp.ef'), day(b.EF, true)], [tr('ws.bp.ls'), day(b.LS)], [tr('ws.bp.lf'), day(b.LF, true)]] : [[tr('ws.insp.start'), f.start], [tr('ws.insp.finish'), f.finish]];
      return <Kv testid="bp-status" rows={[[tr('ws.insp.pct'), <><span className="fbar"><i style={{ width: pct + '%' }} /></span> {pct}%</>], [tr('ws.bp.d_state'), stateWord(a, app.project)], ...dates,
        [tr('ws.insp.tf'), f.tf], [tr('ws.insp.ff'), freeFloatOf(app, id)]]} />;
    }}</Selected>
  );
}

export interface ClassicBodyProps {
  app: any;
  tab?: string;
  runs?: any[];
}

export default function BottomBody({ app, tab, runs }: ClassicBodyProps) {
  const r = runs || [];
  if (tab === 'pred') return <Links app={app} kind="preds" />;
  if (tab === 'succ') return <Links app={app} kind="succs" />;
  if (tab === 'assign') return <Assignments app={app} />;
  if (tab === 'general') return <General app={app} />;
  if (tab === 'status') return <Status app={app} />;
  if (tab === 'problems') return <Problems app={app} />;
  if (tab === 'log') return <Log app={app} />;
  if (tab === 'resources') return <Resources app={app} />;
  if (tab === 'eva') return <Eva app={app} />;
  if (tab === 'console') return <Console app={app} />;
  if (tab === 'notes') return <Notes app={app} />;
  return <Report app={app} runs={r} />;
}
