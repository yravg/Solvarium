// F61 Switch & trigger activities: switch properties (Yes / No state, manual or formula with live evaluation, outgoing links Yes / No / Always),
// trigger properties (probability, Monte Carlo flag, description), the CPM option "Select most likely schedule" with its rule and a seeded Monte
// Carlo over the triggers, the branch list with cancelled activities, the flip-the-switch preview, and the scope decision. Every edit is one
// api.commit; the branch decision is the one the Spider minute CPM and the import take (analysis/parity/branches.js).
import React, { useMemo, useState, Fragment } from 'react';
import { tr } from '../../i18n/index.js';
import * as SW from '../logic/switches.ts';
import { dphOf } from '../logic/activityTypes.ts';
import { solve, fmtWhen } from '../logic/c02common.ts';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Table, Check, inp, lbl, mono } from './c02ui.tsx';
import type { NoteKind } from './c02ui.tsx';

interface PredLink {
  id: string;
  type: string;
  lag: number;
  cond?: string;
  cx?: boolean;
}

interface SwitchActivity {
  id: string;
  name: string;
  dur: number;
  preds: PredLink[];
  predsOff?: PredLink[];
  req?: Record<string, number>;
  cal?: string;
  crash?: unknown;
  wbs?: string;
  dph?: string;
  cancelled?: boolean;
  cx?: { dur?: number };
  sw?: { state: string; mode: string; formula?: string };
  trig?: { prob?: number; mc?: boolean; desc?: string };
}

interface SwitchProject {
  activities: SwitchActivity[];
  calendars: Record<string, { idxBefore: number[]; horizon: number }>;
  defaultCal: string;
  horizon?: number;
  spiderSource?: unknown;
}

interface SolvedRow {
  s: number;
  f: number;
}

interface SolvedSchedule {
  kind: string;
  rows: Map<string, SolvedRow>;
}

interface OutLink {
  succ: string;
  name: string;
  type: string;
  cond?: string;
  taken: boolean;
  cancelled: boolean;
}

interface PreviewSide {
  state: string;
  makespan: number | null;
  scheduled: number;
  cancelled: string[];
  project: SwitchProject;
}

interface PreviewFlip {
  error?: string;
  current: PreviewSide;
  other: PreviewSide;
}

interface McResult {
  triggers: number;
  ids: string[];
  fired: Record<string, number>;
  iterations: number;
  picked: number;
  mostLikely: { key: string; prob: number; makespan: number | null };
}

interface F61Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  engine: () => unknown;
  project: () => SwitchProject | null;
  commit: (project: unknown, label: string) => { ok?: boolean; error?: string } | null | undefined;
  app: {
    startUTC?: () => number;
    spiderOn?: () => boolean;
    state?: { an?: { parity?: { display?: string } } };
  };
}

export default function F61Window({ api, props }: { api: F61Api; props?: { id?: string } }) {
  const T = (k: string, v?: Record<string, unknown>) => api.t('ws.switch.' + k, v);
  const app = api.app, E = api.engine(), project = api.project();
  const startUTC = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const spiderOn = !!(app.spiderOn && app.spiderOn());
  const display = (((app.state || {}).an || {}).parity || {}).display || 'h:mm';
  const [sel, setSel] = useState<string | null>((props && props.id) || null);
  const [msg, setMsg] = useState<{ kind: NoteKind; text: string } | null>(null);
  const [formula, setFormula] = useState<{ id: string; text: string } | null>(null);
  const [conv, setConv] = useState('');
  const [mc, setMc] = useState<McResult | null>(null);
  const [iters, setIters] = useState('1000');
  const solved = useMemo<SolvedSchedule | null>(() => { try { return project ? solve(project, { E, spider: spiderOn, startUTC } as never) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  if (!project) return <Root testid="f61"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const decisions = project.activities.filter(a => ['Switch', 'Trigger'].includes(dphOf(a)));
  const cur = project.activities.find(a => a.id === sel && ['Switch', 'Trigger'].includes(dphOf(a))) || decisions[0] || null;
  const kind = solved ? solved.kind : 'day';
  const cancelled = project.activities.filter(a => a.cancelled);
  const commit = (r: { error?: string; project?: unknown }, label: string) => {
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { setMsg({ kind: 'bad', text: (c && c.error) || T('commit_failed') }); return false; }
    setMsg({ kind: 'ok', text: T('applied', { label }) }); setMc(null); return true;
  };
  const ml = (SW.mostLikelyOf(project) || { on: false, rule: 'most_likely', threshold: 50 }) as { on: boolean; rule: string; threshold: number };
  const isRiverside = !project.spiderSource && ['A4', 'A7', 'A9'].every(id => project.activities.some(a => a.id === id)) && !project.activities.some(a => a.id === 'SW1');
  const addExample = () => {
    const a7 = project.activities.find(a => a.id === 'A7');
    if (!a7) return;
    const acts = project.activities.map(a => (a.id === 'A7' ? { ...a, preds: [{ id: 'SW1', type: 'FS', lag: 0, cond: 'Yes' }] } : a.id === 'A9' ? { ...a, preds: [...a.preds.filter(p => p.id !== 'A7X'), { id: 'A7X', type: 'FS', lag: 0 }] } : a));
    const i = acts.findIndex(a => a.id === 'A7');
    acts.splice(i, 0,
      { id: 'SW1', name: T('ex_switch'), dur: 0, preds: [{ id: 'A4', type: 'FS', lag: 0 }], req: {}, cal: a7.cal, crash: null, wbs: a7.wbs, dph: 'Switch', sw: { state: 'Yes', mode: 'manual', formula: '' } },
      { id: 'A7X', name: T('ex_alt'), dur: 12, preds: [{ id: 'SW1', type: 'FS', lag: 0, cond: 'No' }], req: { ...(a7.req || {}) }, cal: a7.cal, crash: null, wbs: a7.wbs });
    const p = SW.applyBranches({ ...project, activities: acts, horizon: Math.max(project.horizon || 0, 260) });
    if (commit({ project: p.project }, T('ex_label'))) setSel('SW1');
  };
  const isSwitch = !!(cur && dphOf(cur) === 'Switch');
  const out: OutLink[] = cur ? SW.outgoing(project, cur.id) : [];
  const fText = formula != null && cur && formula.id === cur.id ? formula.text : ((cur && cur.sw && cur.sw.formula) || '');
  const live = (isSwitch && fText ? SW.evalFormula(fText, project) : null) as { error?: string; value?: unknown } | null;
  const pv = (isSwitch && cur ? SW.previewFlip(project, cur.id, E) : null) as PreviewFlip | null;
  const dayOf = (m: number | null | undefined) => (m == null ? '—' : fmtWhen(startUTC + m * 86400000, 'day'));
  const wd = (m: number | null | undefined) => (m == null ? '—' : project.calendars[project.defaultCal].idxBefore[Math.min(m, project.calendars[project.defaultCal].horizon + 1)]);
  const rows = project.activities.filter(a => decisions.length && (a.cancelled || ['Switch', 'Trigger'].includes(dphOf(a)) || (a.preds || []).some(p => p.cond || decisions.some(d => d.id === p.id)) || (a.predsOff || []).some(p => p.cx))).map(a => {
    const r = solved && solved.rows.get(a.id);
    return { id: a.id, name: a.name, dur: a.cancelled ? (a.cx ? a.cx.dur ?? 0 : 0) : a.dur, type: dphOf(a) as string, cancelled: !!a.cancelled, s: r && r.s, f: r && r.f };
  });
  return (
    <Root testid="f61">
      <Strip title={T('title')} sub={<>{project.spiderSource ? <Tag kind="ink">{T('src_spider')}</Tag> : <Tag>{T('src_grid')}</Tag>} <span data-testid="f61-counts" style={{ fontSize: 11.5 }}>{T('counts', { s: project.activities.length - cancelled.length, c: cancelled.length })}</span></>}>
        <select style={{ ...inp, width: 200 }} aria-label={tr('ws.au.conv_act')} data-testid="f61-conv-act" value={conv} onChange={e => setConv(e.target.value)}>
          <option value="">{T('pick_activity')}</option>{project.activities.filter(a => !['Switch', 'Trigger'].includes(dphOf(a))).map(a => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}
        </select>
        <Btn testid="f61-make-switch" disabled={!conv} onClick={() => { if (commit(SW.makeSwitch(project, conv), T('label_make', { id: conv, type: 'Switch' }))) { setSel(conv); setConv(''); } }}>{T('make_switch')}</Btn>
        <Btn testid="f61-make-trigger" disabled={!conv} onClick={() => { if (commit(SW.makeTrigger(project, conv), T('label_make', { id: conv, type: 'Trigger' }))) { setSel(conv); setConv(''); } }}>{T('make_trigger')}</Btn>
        {isRiverside ? <Btn kind="ink" testid="f61-example" onClick={addExample}>{T('example')}</Btn> : null}
      </Strip>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10, padding: 10, overflow: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {decisions.length > 1 ? <Seg testid="f61-pick" value={cur ? cur.id : ''} onChange={setSel} options={decisions.map(d => ({ k: d.id, label: d.id + ' · ' + dphOf(d) }))} /> : null}
          {!cur ? <Note>{T('none_yet')}</Note> : null}
          {isSwitch && cur ? (
            <Panel testid="f61-switch" title={T('switch_props') + ' · ' + cur.id} sub={cur.name}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={lbl}>{T('state')}</span>
                <Seg testid="f61-state" value={cur.sw ? cur.sw.state : 'Yes'} disabled={!!(cur.sw && cur.sw.mode === 'formula')} onChange={(st: string) => commit(SW.setSwitch(project, cur.id, { state: st, mode: 'manual' }), T('label_state', { id: cur.id, st }))} options={[{ k: 'Yes', label: T('yes') }, { k: 'No', label: T('no') }]} />
                <Seg testid="f61-mode" value={(cur.sw && cur.sw.mode) || 'manual'} onChange={(m: string) => (m === 'manual' ? commit(SW.setSwitch(project, cur.id, { mode: 'manual' }), T('label_mode', { id: cur.id })) : fText ? commit(SW.setSwitch(project, cur.id, { mode: 'formula', formula: fText }), T('label_mode', { id: cur.id })) : setMsg({ kind: 'warn', text: T('enter_formula') }))}
                  options={[{ k: 'manual', label: T('manual') }, { k: 'formula', label: T('formula') }]} />
                <Tag kind={cur.cancelled ? 'bad' : 'ok'}>{cur.cancelled ? T('st_cancelled') : T('st_notstarted')}</Tag>
              </div>
              <Field label={T('condition')} style={{ marginTop: 8 }}>
                <input style={{ ...inp, height: 30, fontSize: 13 }} data-testid="f61-formula" value={fText} placeholder="DurSum[Code,A7] > 8" onChange={e => setFormula({ id: cur.id, text: e.target.value })} />
              </Field>
              {fText && live ? (
                <div data-testid="f61-eval" style={{ ...mono, fontSize: 12, marginTop: 6, padding: '6px 8px', borderRadius: 6, background: live.error ? 'var(--bad-soft)' : 'var(--ok-soft)' }}>
                  {live.error ? T('f_error', { e: live.error }) : T('f_value', { v: String(live.value), st: live.value ? T('yes') : T('no') })}
                  {cur.sw && cur.sw.mode === 'formula' && !live.error && (live.value ? 'Yes' : 'No') !== cur.sw.state ? <b> · {T('f_stale')}</b> : null}
                </div>
              ) : null}
              {fText && (!cur.sw || fText !== cur.sw.formula || cur.sw.mode !== 'formula') ? <Btn kind="primary" testid="f61-formula-apply" style={{ marginTop: 6 }} disabled={!live || !!live.error} onClick={() => commit(SW.setSwitch(project, cur.id, { mode: 'formula', formula: fText }), T('label_formula', { id: cur.id }))}>{T('use_formula')}</Btn> : null}
              <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 4 }}>{T('f_help')}</div>
              <div style={{ ...lbl, marginTop: 10 }}>{T('outgoing')}</div>
              <Table testid="f61-out" cols={[
                { k: 'succ', label: T('successor'), w: '1fr', render: (r: OutLink) => <span><b style={mono}>{r.succ}</b> {r.name}</span> },
                { k: 'type', label: T('type'), w: '40px', mono: true },
                { k: 'cond', label: T('link_cond'), w: '96px', render: (r: OutLink) => <select style={{ ...inp, height: 22 }} data-testid={'f61-cond-' + r.succ} value={r.cond || 'Always'} onChange={e => commit(SW.setLinkCond(project, cur.id, r.succ, r.type, e.target.value), T('label_cond', { id: cur.id, succ: r.succ }))}>{['Yes', 'No', 'Always'].map(c => <option key={c} value={c}>{T('c_' + c.toLowerCase())}</option>)}</select> },
                { k: 'now', label: T('active_now'), w: '110px', render: (r: OutLink) => (r.taken && !r.cancelled ? <Tag kind="ok">● {T('active')}</Tag> : <Tag kind="bad">○ {T('inactive')}</Tag>) },
              ]} rows={out.map(r => ({ ...r, id: r.succ + r.type }))} empty={T('no_out')} />
            </Panel>
          ) : null}
          {cur && dphOf(cur) === 'Trigger' ? (
            <Panel testid="f61-trigger" title={T('trigger_props') + ' · ' + cur.id} sub={cur.name}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'end' }}>
                <Field label="f_TriggerProb (%)"><input style={{ ...inp, width: 90, textAlign: 'right' }} data-testid="f61-prob" key={'p' + cur.id + (cur.trig || {}).prob} defaultValue={(cur.trig || {}).prob ?? 0} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => { if (+e.target.value !== (cur.trig || {}).prob) commit(SW.setTrigger(project, cur.id, { prob: +e.target.value }), T('label_prob', { id: cur.id })); }} /></Field>
                <Check testid="f61-mc" checked={!cur.trig || cur.trig.mc !== false} onChange={(v: boolean) => commit(SW.setTrigger(project, cur.id, { mc: v }), T('label_mc', { id: cur.id }))}>{T('take_mc')} <span style={{ ...mono, color: 'var(--muted)' }}>f_DoMC</span></Check>
              </div>
              <Field label={T('description')} style={{ marginTop: 8 }}><input style={inp} data-testid="f61-desc" key={'d' + cur.id + (cur.trig || {}).desc} defaultValue={(cur.trig || {}).desc || ''} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => { if (e.target.value !== ((cur.trig || {}).desc || '')) commit(SW.setTrigger(project, cur.id, { desc: e.target.value }), T('label_desc', { id: cur.id })); }} /></Field>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{T('trig_note')}</div>
              <Table testid="f61-trig-out" cols={[{ k: 'succ', label: T('successor'), w: '1fr', render: (r: OutLink) => <span><b style={mono}>{r.succ}</b> {r.name}</span> }, { k: 'now', label: T('active_now'), w: '110px', render: (r: OutLink) => (r.taken && !r.cancelled ? <Tag kind="ok">● {T('active')}</Tag> : <Tag kind="bad">○ {T('inactive')}</Tag>) }]} rows={out.map(r => ({ ...r, id: r.succ }))} empty={T('no_out')} />
            </Panel>
          ) : null}
          <Panel testid="f61-ml" title={T('ml_title')} sub={T('ml_sub')}>
            <Check testid="f61-ml-on" checked={ml.on} onChange={(v: boolean) => commit(SW.setMostLikely(project, { ...ml, on: v }), T('label_ml'))}>{T('ml_on')}</Check>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
              <Seg testid="f61-ml-rule" value={ml.rule} disabled={!ml.on} onChange={(r: string) => commit(SW.setMostLikely(project, { ...ml, rule: r }), T('label_ml'))} options={[{ k: 'threshold', label: T('rule_threshold') }, { k: 'most_likely', label: T('rule_most') }]} />
              {ml.rule === 'threshold' ? <input style={{ ...inp, width: 60, textAlign: 'right' }} data-testid="f61-ml-th" key={'th' + ml.threshold} defaultValue={ml.threshold} disabled={!ml.on} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => { if (+e.target.value !== ml.threshold) commit(SW.setMostLikely(project, { ...ml, threshold: +e.target.value }), T('label_ml')); }} /> : null}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{ml.rule === 'threshold' ? T('rule_threshold_t', { t: ml.threshold }) : T('rule_most_t')}</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
              <span style={lbl}>{T('mc')}</span><input style={{ ...inp, width: 70, textAlign: 'right' }} aria-label={T('mc')} value={iters} onChange={e => setIters(e.target.value)} />
              <Btn testid="f61-mc-run" disabled={!decisions.some(d => dphOf(d) === 'Trigger')} onClick={() => setMc(SW.triggerMonteCarlo(project, { E, iterations: Math.max(10, Math.min(20000, +iters || 1000)), seed: 7 } as never) as McResult)}>{T('mc_run')}</Btn>
            </div>
            {mc && mc.triggers ? (
              <div data-testid="f61-mc-result" style={{ ...mono, fontSize: 12, marginTop: 6, lineHeight: 1.6 }}>
                {mc.ids.map(id => <div key={id}>{T('mc_fired', { id, n: mc.fired[id], of: mc.iterations, pct: Math.round(mc.fired[id] / mc.iterations * 100) })}</div>)}
                <div>{T('mc_picked', { it: mc.picked + 1, of: mc.iterations, combo: mc.ids.map((id, k) => id + (mc.mostLikely.key[k] === '1' ? ' ' + T('fired') : ' ' + T('not_fired'))).join(', '), p: Math.round(mc.mostLikely.prob * 100), fin: dayOf(mc.mostLikely.makespan) })}</div>
              </div>
            ) : null}
          </Panel>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <Panel testid="f61-branches" title={T('branches')} sub={T('branches_sub')} bodyStyle={{ padding: 0 }}>
            <Table cols={[
              { k: 'id', label: 'ID', w: '50px', mono: true, render: (r: (typeof rows)[number]) => <b style={r.cancelled ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}>{r.id}</b> },
              { k: 'name', label: T('activity'), w: 'minmax(110px,1fr)', render: (r: (typeof rows)[number]) => <span style={r.cancelled ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}>{r.name}</span> },
              { k: 'dur', label: T('dur'), w: '38px', align: 'right', mono: true, render: (r: (typeof rows)[number]) => r.dur + 'd' },
              { k: 'b', label: T('branch'), w: '86px', render: (r: (typeof rows)[number]) => (r.cancelled ? <Tag kind="bad">{T('st_cancelled')}</Tag> : r.type === 'Switch' ? <Tag kind="ink">◆ {T('decision')}</Tag> : r.type === 'Trigger' ? <Tag kind="warn">{T('risk_event')}</Tag> : '') },
              { k: 's', label: T('start'), w: kind === 'spider' ? '104px' : '78px', mono: true, render: (r: (typeof rows)[number]) => (r.cancelled ? '—' : fmtWhen(r.s, kind, display)) },
              { k: 'f', label: T('finish'), w: kind === 'spider' ? '104px' : '78px', mono: true, render: (r: (typeof rows)[number]) => (r.cancelled ? '—' : fmtWhen(r.f, kind, display)) },
            ]} rows={rows} rowTestid={(r: (typeof rows)[number]) => 'f61-row-' + r.id} empty={T('no_branches')} rowStyle={(r: (typeof rows)[number]) => (r.cancelled ? { background: 'repeating-linear-gradient(135deg, transparent 0 6px, rgba(180,69,31,.06) 6px 12px)' } : {})} />
          </Panel>
          {pv && !pv.error && cur ? (
            <Panel testid="f61-preview" title={T('preview')} sub={T('preview_sub')}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center' }}>
                {[pv.current, pv.other].map((x, k) => (
                  <Fragment key={x.state}>
                    {k === 1 ? <span style={{ fontSize: 18, color: 'var(--muted)' }}>⇄</span> : null}
                    <div data-testid={k === 0 ? 'f61-pv-current' : 'f61-pv-other'} style={{ border: '1px solid ' + (k === 0 ? 'var(--line)' : 'var(--accent)'), borderRadius: 8, padding: 8, background: k === 0 ? 'var(--panel)' : '#FDF3EE' }}>
                      <div style={lbl}>{T('state')} {x.state === 'Yes' ? T('yes') : T('no')} · {k === 0 ? T('current') : T('preview_l')}</div>
                      <div style={{ ...mono, fontSize: 17, fontWeight: 700 }}>{dayOf(x.makespan)}</div>
                      <div style={{ ...mono, fontSize: 11.5 }}>{wd(x.makespan)} {T('wd')} · {T('scheduled_n', { n: x.scheduled })}</div>
                      <div style={{ fontSize: 11.5 }}>{T('cancelled_l')}: {x.cancelled.join(', ') || '—'}</div>
                    </div>
                  </Fragment>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
                <Btn kind="primary" testid="f61-flip" onClick={() => commit({ project: pv.other.project }, T('label_state', { id: cur.id, st: pv.other.state }))}>{T('flip_to', { st: pv.other.state === 'Yes' ? T('yes') : T('no') })}</Btn>
                <Btn onClick={() => setMsg({ kind: 'info', text: T('kept', { st: pv.current.state }) })}>{T('keep', { st: pv.current.state === 'Yes' ? T('yes') : T('no') })}</Btn>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{T('preview_note')}</span>
              </div>
            </Panel>
          ) : null}
          <Panel testid="f61-scope" title={T('scope')} sub={T('scope_sub')}>
            <Table cols={[{ k: 'type', label: T('type'), w: '80px', render: (r: { type: string }) => <b>{r.type}</b> }, { k: 'before', label: T('scope_before'), w: '1fr', wrap: true }, { k: 'now', label: T('scope_now'), w: '1.3fr', wrap: true, render: (r: { now: string }) => <span style={{ whiteSpace: 'normal', color: 'var(--ok-ink)', fontWeight: 600 }}>{r.now}</span> }]}
              rows={[{ id: 's', type: 'Switch', before: T('sc_skipped'), now: T('sc_switch') }, { id: 't', type: 'Trigger', before: T('sc_skipped'), now: T('sc_trigger') }, { id: 'h', type: 'Hammock', before: T('sc_skipped'), now: T('sc_hammock') }]} />
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('scope_note')}</div>
          </Panel>
        </div>
      </div>
      {msg ? <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', background: 'var(--card)' }}><Note kind={msg.kind} testid="f61-msg">{msg.text}</Note></div> : null}
    </Root>
  );
}
