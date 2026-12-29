// F69 Interruptible activities & work interruption stages: the activity's interruption page (Split Y / N, continuous performance not less than,
// continuous work), the project's interruption option (disabled / allowed / restricted to N hours), the work interruption stages (volume and
// lag before the next stage; the duration includes the lags), split bars with their gaps and the working-interval list (from the Spider RSC
// run when the plan is levelled, from the stages otherwise), and the rule that an interruptible activity must not be linked to its interrupter.
import React, { useMemo, useState, Fragment } from 'react';
import { tr } from '../../i18n/index.js';
import { pressable } from '../logic/gridA11y.js';
import * as IN from '../logic/interruptions.js';
import { solve, fmtWhen } from '../logic/c02common.js';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Check, inp, lbl, mono } from './c02ui.tsx';
import type { NoteKind } from './c02ui.tsx';

interface IntrActivity {
  id: string;
  name?: string;
  dur: number;
  [k: string]: unknown;
}

interface IntrProject {
  spiderSource?: unknown;
  activities: IntrActivity[];
  [k: string]: unknown;
}

interface StageDraft {
  pct: number | string;
  lag: number | string;
}

interface GapItem {
  from: number;
  to: number;
  by?: string[];
}

interface SpiderRun {
  net: { tasks: { code: string }[] };
  res: {
    S: (number | null)[];
    F: number[];
    pieces: ([number, number][] | null)[];
    interruptions: (GapItem[] | null)[];
  };
}

interface BarInfo {
  pieces: [number, number][];
  gaps: GapItem[];
  src: string;
}

export interface F69Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  engine: () => unknown;
  project: () => IntrProject | null;
  commit: (proj: unknown, label: string) => { ok?: boolean; error?: string } | void;
  app: {
    startUTC?: () => number;
    spiderOn?: () => boolean;
    state?: { an?: { parity?: { display?: string } } };
    leveled?: { pieces?: Record<string, [number, number][]> };
    spiderRunOf?: (lev: unknown) => SpiderRun | null;
    spiderLevelRun?: (opts: Record<string, unknown>) => void;
    [k: string]: unknown;
  };
}

export interface F69WindowProps {
  api: F69Api;
  props?: { id?: string };
}

const DAY = 86400000;
export default function F69Window({ api, props }: F69WindowProps) {
  const T = (k: string, v?: Record<string, unknown>) => api.t('ws.intr.' + k, v);
  const app = api.app, E = api.engine(), project = api.project();
  const startUTC = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const spiderOn = !!(app.spiderOn && app.spiderOn());
  const display = (((app.state || {}).an || {}).parity || {}).display || 'h:mm';
  const [sel, setSel] = useState<string | null>((props && props.id) || null);
  const [msg, setMsg] = useState<{ kind: NoteKind; text: string } | null>(null);
  const [stages, setStages] = useState<StageDraft[] | null>(null); // draft [{ pct, lag }]
  const solved = useMemo<{ kind: string; rows: Map<string, { S: number; s: number; f: number }> } | null>(() => { try { return project ? solve(project, { E, spider: spiderOn, startUTC } as never) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  if (!project) return <Root testid="f69"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const run = app.spiderRunOf ? app.spiderRunOf(app.leveled) : null;
  const opt = IN.optionsOf(project);
  const interesting = project.activities.filter(a => IN.intrOf(a).split || IN.intrOf(a).stages || IN.intrOf(a).continuous);
  const a = project.activities.find(x => x.id === sel) || interesting[0] || project.activities.find(x => x.dur > 0) || project.activities[0];
  const it = IN.intrOf(a);
  const commit = (r: { error?: string; project?: unknown }, label: string): boolean => {
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { setMsg({ kind: 'bad', text: (c && c.error) || T('commit_failed') }); return false; }
    setMsg({ kind: 'ok', text: T('applied', { label }) }); return true;
  };
  const kind = run ? 'spider' : solved ? solved.kind : 'day';
  // bars: from the Spider RSC run (pieces, interruptions), else the stages on the day grid, else one piece from the CPM
  const barOf = (x: IntrActivity): BarInfo | null => {
    if (run) {
      const i = run.net.tasks.findIndex(t => t.code === x.id);
      if (i >= 0 && run.res.S[i] != null) return { pieces: run.res.pieces[i] ? piecesOf(run.res.pieces[i]!, run.res.interruptions[i]) : [[run.res.S[i]!, run.res.F[i]]], gaps: run.res.interruptions[i] || [], src: 'rsc' };
    }
    const r = solved && solved.rows.get(x.id); if (!r) return null;
    const lp = kind === 'day' && app.leveled && app.leveled.pieces && app.leveled.pieces[x.id]; // P1: split by the day-grid levelling
    if (lp) return { pieces: lp.map(([s, f]) => [startUTC + s * DAY, startUTC + f * DAY] as [number, number]), gaps: [], src: 'airl' };
    if (kind === 'day' && IN.intrOf(x).stages) { const pc = IN.stagePiecesDays(project, x, r.S, E) as { s: number; f: number }[] | null; if (pc) return { pieces: pc.map(p => [startUTC + p.s * DAY, startUTC + p.f * DAY] as [number, number]), gaps: [], src: 'stages' }; }
    return { pieces: [[r.s, kind === 'day' ? r.f + DAY : r.f]], gaps: [], src: 'cpm' };
  };
  const rowsAll = [...new Set([...interesting.map(x => x.id), a.id, ...(run ? interrupterIds(run) : [])])].map(id => project.activities.find(x => x.id === id)).filter((x): x is IntrActivity => Boolean(x));
  const bars = rowsAll.map(x => ({ a: x, bar: barOf(x) })).filter((b): b is { a: IntrActivity; bar: BarInfo } => Boolean(b.bar));
  const t0 = Math.min(...bars.map(b => b.bar.pieces[0][0])), t1 = Math.max(...bars.map(b => b.bar.pieces[b.bar.pieces.length - 1][1]));
  const W = 560, X = (t: number) => 120 + ((t - t0) / Math.max(1, t1 - t0)) * (W - 130);
  const cur = bars.find(b => b.a.id === a.id);
  const rule = (run ? IN.linkedInterrupters(project, run) : []) as { activity: string; by: string }[];
  const draft: StageDraft[] = stages || (it.stages ? (it.stages as StageDraft[]).map(s => ({ ...s })) : []);
  const work = it.stages && it.workDur != null ? it.workDur : a.dur;
  const lagsD = draft.slice(0, -1).reduce((s, x) => s + (Number(x.lag) || 0), 0);
  return (
    <Root testid="f69">
      <Strip title={T('title')} sub={<>{project.spiderSource ? <Tag kind="ink">{T('src_spider')}</Tag> : <Tag>{T('src_grid')}</Tag>} {run ? <Tag kind="ok">{T('levelled')}</Tag> : null}</>}>
        <span style={lbl}>{T('option')}</span>
        <Seg testid="f69-mode" value={opt.mode || 'off'} onChange={(m) => commit(IN.setOptions(project, { ...opt, mode: m }), T('label_option'))}
          options={[{ k: 'off', label: T('m_off') }, { k: 'allow', label: T('m_allow') }, { k: 'restrict', label: T('m_restrict') }]} />
        {opt.mode === 'restrict' ? <><input style={{ ...inp, width: 56, textAlign: 'right' }} data-testid="f69-restrict" key={'r' + opt.restrictH} defaultValue={opt.restrictH || 0} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => { if (+e.target.value !== (opt.restrictH || 0)) commit(IN.setOptions(project, { ...opt, restrictH: +e.target.value }), T('label_option')); }} /><span style={{ fontSize: 11.5 }}>h</span></> : null}
        {project.spiderSource && app.spiderLevelRun ? <Btn kind="ink" testid="f69-level" onClick={() => { app.spiderLevelRun!({}); setMsg({ kind: 'ok', text: T('levelled_msg') }); }}>{T('level')}</Btn> : null}
      </Strip>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 10, padding: 10, overflow: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {!project.spiderSource ? <Note kind="info" testid="f69-daynote">{T('day_note')}</Note> : null}
          <Panel testid="f69-bars" title={T('bars')} sub={run ? T('bars_rsc') : T('bars_cpm')}>
            {bars.length ? (
              <svg width={W} height={bars.length * 26 + 18} style={{ display: 'block' }}>
                {bars.map((b, k) => (
                  <g key={b.a.id} data-testid={'f69-bar-' + b.a.id} data-pieces={b.bar.pieces.length} {...pressable(() => setSel(b.a.id), null, 'button')} style={{ cursor: 'pointer' }}>
                    <text x={4} y={k * 26 + 17} fontSize="11" fontFamily="var(--font-mono)" fill={b.a.id === a.id ? '#C2410C' : '#171717'} fontWeight="600">{b.a.id}</text>
                    <text x={40} y={k * 26 + 17} fontSize="10" fill="var(--dim)">{(b.a.name || '').slice(0, 13)}</text>
                    {b.bar.pieces.length > 1 ? <line x1={X(b.bar.pieces[0][0])} x2={X(b.bar.pieces[b.bar.pieces.length - 1][1])} y1={k * 26 + 13} y2={k * 26 + 13} stroke="var(--bad)" strokeDasharray="3 3" /> : null}
                    {b.bar.pieces.map(([s, f], j) => <rect key={j} x={X(s)} y={k * 26 + 6} width={Math.max(2, X(f) - X(s))} height={14} rx={3} fill={IN.intrOf(b.a).split || IN.intrOf(b.a).stages ? '#C2410C' : '#171717'} />)}
                  </g>
                ))}
                <text x={120} y={bars.length * 26 + 14} fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--dim)">{fmtWhen(t0, kind, display)}</text>
                <text x={W - 6} y={bars.length * 26 + 14} fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--dim)" textAnchor="end">{fmtWhen(t1, kind, display)}</text>
              </svg>
            ) : <span style={{ color: 'var(--muted)', fontSize: 12 }}>{T('no_bars')}</span>}
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 4 }}>{T('bars_legend')}</div>
          </Panel>
          <Panel testid="f69-intervals" title={T('intervals')} sub={a.id + ' · ' + (a.name || '')}>
            {cur ? (
              <div style={{ ...mono, fontSize: 12, lineHeight: 1.7 }}>
                {cur.bar.pieces.map(([s, f], j) => <div key={j} data-testid={'f69-int-' + j}>{T('piece', { n: j + 1, s: fmtWhen(s, kind, display), f: fmtWhen(kind === 'day' && cur.bar.src !== 'rsc' ? f - DAY : f, kind, display) })}</div>)}
                {cur.bar.gaps.map((g, j) => <div key={'g' + j} data-testid={'f69-gap-' + j} style={{ color: 'var(--accent-ink)' }}>{T('gap', { s: fmtWhen(g.from, 'spider', display), f: fmtWhen(g.to, 'spider', display), by: (g.by || []).join(', ') || '—' })}</div>)}
              </div>
            ) : '—'}
          </Panel>
          {rule.length ? <Note kind="bad" testid="f69-rule">{rule.map(r => T('rule', { a: r.activity, b: r.by })).join(' ')}</Note> : <Note kind="info" testid="f69-rule-ok">{T('rule_ok')}</Note>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <Panel testid="f69-act" title={T('activity_page')} right={<select style={{ ...inp, width: 170 }} aria-label={T('activity_page')} data-testid="f69-pick" value={a.id} onChange={e => { setSel(e.target.value); setStages(null); }}>{project.activities.map(x => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}</select>}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                <span style={lbl}>Split</span>
                <Seg testid="f69-split" value={it.split ? 'Y' : 'N'} onChange={v => commit(IN.setInterruptible(project, a.id, { split: v === 'Y' }), T('label_split', { id: a.id }))} options={[{ k: 'Y', label: T('split_y') }, { k: 'N', label: T('split_n') }]} />
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', marginTop: 8 }}>
                <Field label={T('min_chunk')}><input style={{ ...inp, width: 70, textAlign: 'right' }} data-testid="f69-chunk" key={'c' + a.id + (it.minChunk || 0)} defaultValue={it.minChunk || ''} placeholder="0" onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => { if (+e.target.value !== (it.minChunk || 0)) commit(IN.setInterruptible(project, a.id, { minChunk: +e.target.value || 0 }), T('label_chunk', { id: a.id })); }} /></Field>
                <select style={{ ...inp, width: 84 }} aria-label={tr('ws.au.chunk_unit')} data-testid="f69-chunk-unit" value={it.minChunkUnit || 'Hour'} onChange={e => commit(IN.setInterruptible(project, a.id, { minChunkUnit: e.target.value }), T('label_chunk', { id: a.id }))}><option value="Hour">{T('hours')}</option><option value="Day">{T('days')}</option></select>
                <span style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'var(--font-mono)' }}>f_InterruptNotLong</span>
              </div>
              <div style={{ marginTop: 8 }}><Check testid="f69-cont" checked={!!it.continuous} onChange={v => commit(IN.setInterruptible(project, a.id, { continuous: v }), T('label_cont', { id: a.id }))}>{T('continuous')} <span style={{ ...mono, color: 'var(--muted)' }}>f_ContinuousWork</span></Check></div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('limit_note', { mode: T('m_' + (opt.mode || 'off')), h: opt.restrictH || 0 })}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('adjust_note')}</div>
          </Panel>
          <Panel testid="f69-stages" title={T('stages')} sub={T('stages_sub')}>
            <div style={{ display: 'grid', gridTemplateColumns: '40px 1fr 1fr 24px', gap: 6, alignItems: 'center' }}>
              <span style={lbl}>{T('stage')}</span><span style={lbl}>{T('volume_pct')}</span><span style={lbl}>{T('lag_next')}</span><span />
              {draft.map((s, k) => (
                <Fragment key={k}>
                  <b style={mono}>{k + 1}</b>
                  <input style={{ ...inp, textAlign: 'right' }} data-testid={'f69-st-pct-' + k} value={s.pct} onChange={e => setStages(draft.map((x, j) => (j === k ? { ...x, pct: e.target.value } : x)))} />
                  <input style={{ ...inp, textAlign: 'right' }} data-testid={'f69-st-lag-' + k} value={k === draft.length - 1 ? '' : s.lag} disabled={k === draft.length - 1} placeholder="—" onChange={e => setStages(draft.map((x, j) => (j === k ? { ...x, lag: e.target.value } : x)))} />
                  <button type="button" onClick={() => setStages(draft.filter((_, j) => j !== k))} style={{ border: 0, background: 'transparent', color: 'var(--bad-ink)', cursor: 'pointer', fontWeight: 700 }}>×</button>
                </Fragment>
              ))}
            </div>
            <div data-testid="f69-st-total" style={{ ...mono, fontSize: 12, marginTop: 6 }}>{T('st_total', { pct: draft.reduce((s, x) => s + (Number(x.pct) || 0), 0), w: work, l: lagsD, d: work + lagsD })}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <Btn testid="f69-st-add" onClick={() => setStages([...draft, { pct: draft.length ? 0 : 100, lag: 0 }])}>+ {T('stage')}</Btn>
              <Btn testid="f69-st-clear" disabled={!it.stages} onClick={() => { if (commit(IN.setStages(project, a.id, null), T('label_stages', { id: a.id }))) setStages(null); }}>{T('remove_stages')}</Btn>
              <span style={{ flex: 1 }} />
              <Btn kind="primary" testid="f69-st-apply" disabled={!stages} onClick={() => { if (commit(IN.setStages(project, a.id, draft.map(x => ({ pct: Number(x.pct) || 0, lag: Number(x.lag) || 0 }))), T('label_stages', { id: a.id }))) setStages(null); }}>{T('apply')}</Btn>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('stages_note')}</div>
          </Panel>
        </div>
      </div>
      {msg ? <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', background: 'var(--card)' }}><Note kind={msg.kind} testid="f69-msg">{msg.text}</Note></div> : null}
    </Root>
  );
}
// the working segments of a levelled activity joined into bar pieces, cut only where the levelling interrupted it (a recorded pause from the
// end of one segment to the start of the next): lunch, night and weekend breaks are calendar time, not interruptions
function piecesOf(segs: [number, number][], gaps: GapItem[] | null | undefined): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, f] of segs) {
    const last = out[out.length - 1];
    if (last && !(gaps || []).some(g => Math.abs(g.from - last[1]) < 1000 && Math.abs(g.to - s) < 1000)) last[1] = f; else out.push([s, f]);
  }
  return out;
}
function interrupterIds(run: SpiderRun): string[] {
  const out = new Set<string>();
  (run.res.interruptions || []).forEach((l) => { for (const g of l || []) for (const b of g.by || []) out.add(b); });
  return [...out];
}
