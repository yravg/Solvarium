// S03 Review edits (tab of F84): a draft against the live plan, edit by edit. The same Accept path as everywhere: one api.commit, one undo. Nothing is written before Accept.
// A pending agent proposal is listed first; its status follows the choice made here, so the chat card does not stay open.
import React, { useMemo, useState } from 'react';
import { Btn, Chip, Sec } from './c04kit.tsx';
import * as Agent from '../../agent/agent.ts';
import { runHealth, dcmaSummary } from '../../agent/dcma.js';
import { hunksOf, keptProject, impactOf, guardsOf } from '../logic/boardsReview.ts';
import { saveTag } from '../logic/schedulePage.ts';
import { bestEffort } from '../../util/safe.js';
import { addStrings } from '../../i18n/index.js';
import boards from '../../i18n/ws/boards.json' with { type: 'json' };

addStrings(boards);
const SHOWN = 60; // shortcut: a long draft lists its first 60 edits and rows, paging when a real review needs more

interface FieldDiff {
  field: string;
  before?: unknown;
  after?: unknown;
}

interface ReviewHunk {
  id: string;
  name: string;
  fields: FieldDiff[];
}

interface AgentProposal {
  id: string;
  status: string;
  summary: string;
  edits?: unknown[];
}

interface AgentMessage {
  proposal?: AgentProposal;
}

interface DraftItem {
  key: string;
  label: string;
  msgId?: string;
  project: Record<string, unknown>;
}

interface ImpactSchedule {
  S: Record<string, number>;
  F: Record<string, number>;
  critical: Set<string>;
}

interface ImpactResult {
  ok: boolean;
  finish: [number, number];
  critical: [number, number];
  overDays: [number, number];
  before: ImpactSchedule;
  after: ImpactSchedule;
}

interface GuardsResult {
  loops: number;
  openEnds: number;
  oos: number;
}

export interface F84ReviewProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    commit: (project: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    select: (ids: string[]) => void;
    tip: (text: string) => Record<string, unknown>;
    app: {
      project: Record<string, unknown> & { calendars?: unknown; deadlineWd?: number | null };
      E: { makeOrder: (p: unknown, rule: string) => unknown };
      state: { agent?: { msgs?: AgentMessage[] }; startDate?: string };
      scenarios?: { id: string; name: string; project: Record<string, unknown> }[];
      healthOpts?: () => Record<string, unknown>;
      setState: (fn: (s: { agent: { msgs: AgentMessage[] } }) => Record<string, unknown>) => void;
      cloneProject: (p: unknown) => Record<string, unknown>;
      saveScenarios: () => void;
      levelAsync?: (anim: boolean) => void;
      _custom?: { proj?: { cutoffId?: unknown } } | null;
      projApi?: unknown;
    };
  };
  fmt: (d: number) => string;
}

function fieldText(f: FieldDiff, t: (key: string) => string): string {
  if (f.field === 'dur') return f.before == null ? t('ws.rv.added') : f.after == null ? t('ws.rv.removed') : t('ws.rv.imp_dur') + ' ' + f.before + ' d → ' + f.after + ' d';
  return f.field === 'cal' ? f.field + ' ' + f.before + ' → ' + f.after : f.field;
}

export default function F84Review({ api, fmt }: F84ReviewProps) {
  const t = api.t;
  const app = api.app;
  const live = app.project;
  const E = app.E;
  const msgs = (app.state.agent && app.state.agent.msgs) || [];
  const props = msgs.filter((m) => m.proposal && m.proposal.status === 'pending' && (m.proposal.edits || []).length);
  const drafts: DraftItem[] = [
    ...props.map((m) => ({ key: 'p:' + m.proposal!.id, label: t('ws.rv.proposal') + ': ' + m.proposal!.summary, msgId: m.proposal!.id, project: Agent.applyEdits(live, m.proposal!.edits) as Record<string, unknown> })),
    ...(app.scenarios || []).map((s) => ({ key: 's:' + s.id, label: s.name, project: s.project })),
  ];
  const [key, setKey] = useState('');
  const [undone, setUndone] = useState<Set<string>>(() => new Set());
  const [asScen, setAsScen] = useState(false);
  const [relevel, setRelevel] = useState(false);
  const [msg, setMsg] = useState('');
  const [spot, setSpot] = useState<string | null>(null);
  const d = drafts.find((x) => x.key === key) || drafts[0] || null;
  const hunks = useMemo<ReviewHunk[]>(() => (d ? (hunksOf(live, d.project) as ReviewHunk[]) : []), [d && d.key, live]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="c4-muted" data-testid="f84-rv-none">{t('ws.rv.none')}</div>;
  const kept = keptProject(live, d.project, undone) as Record<string, unknown>;
  const imp = impactOf(E, live, kept) as ImpactResult;
  const g = guardsOf(live, kept) as GuardsResult;
  const n = hunks.length - hunks.filter((h) => undone.has(h.id)).length;
  const late = imp.ok && live.deadlineWd != null ? Math.max(0, imp.finish[1] - live.deadlineWd) : 0;
  let health: { p: number; n: number } | null = null;
  try {
    if (imp.ok) {
      const c = dcmaSummary(runHealth(kept, imp.after, undefined, app.healthOpts ? app.healthOpts() : {})) as { pass: number; warn: number; fail: number };
      health = { p: c.pass, n: c.pass + c.warn + c.fail };
    }
  } catch (e) { bestEffort('an unsolvable draft has no health line')(e); }
  const flip = (id: string) => setUndone((u) => { const x = new Set(u); if (!x.delete(id)) x.add(id); return x; });
  const pick = (next: string) => { setKey(next); setUndone(new Set()); setMsg(''); };
  const setProp = (status: string) => { if (d.msgId) app.setState((s) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((m) => (m.proposal && m.proposal.id === d.msgId ? { ...m, proposal: { ...m.proposal, status } } : m)) } })); };
  const accept = () => {
    if (asScen) {
      (app.scenarios as unknown[]) = [...(app.scenarios || []), { id: 'sc' + Date.now(), name: d.label, project: app.cloneProject(kept), order: E.makeOrder({ ...kept, calendars: live.calendars }, 'LST'), orderRule: 'LST', changeBaseline: null, createdAt: Date.now(), base: null, parent: null, creator: 'user' }];
      app.saveScenarios();
    }
    const r = api.commit({ ...kept, calendars: live.calendars }, t('ws.rv.label', { n }));
    if (!r || !r.ok) return setMsg((r && r.error) || t('ws.rv.imp_fail'));
    setProp('accepted');
    if (relevel && app.levelAsync) app.levelAsync(false);
    setUndone(new Set());
    setMsg(t('ws.rv.done', { n }));
  };
  const tag = () => {
    const name = t('ws.rv.tag_name', { n: new Date().toISOString().slice(0, 16).replace('T', ' ') });
    const c = app._custom && app._custom.proj;
    if (!c || !app.projApi) return setMsg(t('ws.rv.none'));
    (saveTag as unknown as (projApi: unknown, cutoffId: unknown, name: string, data: Record<string, unknown>) => unknown)(app.projApi, c.cutoffId, name, { project: { ...kept, calendars: live.calendars, spiderSource: undefined }, startDate: app.state.startDate });
    setMsg(t('ws.rv.tag_done', { n: name }));
  };
  const rows = hunks.slice(0, SHOWN);
  const span = Math.max(1, imp.ok ? Math.max(...imp.finish) : 1);
  const pct = (x: number) => (100 * x / span).toFixed(2) + '%';
  const delta = (a: [number, number]) => a[1] - a[0];
  const row = (label: string, a: [number, number], id: string) => <div className="c4-row" key={id} data-testid={'f84-rv-' + id}><span>{label}</span><span className="c4-grow" /><span>{a[0]} → <b>{a[1]}</b></span>{delta(a) ? <Chip kind={delta(a) > 0 ? 'bad' : 'good'}>{(delta(a) > 0 ? '+' : '') + delta(a)}</Chip> : null}</div>;
  const guard = (label: string, v: number, id: string) => <div className="c4-row" key={id}><span>{label}</span><span className="c4-grow" /><Chip kind={v > 0 ? 'warn' : 'good'} testid={'f84-rv-g-' + id}>{v}</Chip></div>;

  return (
    <div data-testid="f84-review" style={{ display: 'grid', gap: 10 }}>
      <div className="c4-row">
        <label>{t('ws.rv.draft')} <select value={d.key} onChange={(e) => pick(e.target.value)} data-testid="f84-rv-draft">{drafts.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
        <Chip>{t('ws.rv.status')}</Chip><span className="c4-grow" />
        <Btn onClick={tag} data-testid="f84-rv-tag" {...api.tip(t('ws.rv.tag_tip'))}>{t('ws.rv.tag')}</Btn>
      </div>
      {d.msgId ? <div className="c4-muted" data-testid="f84-rv-merge">{t('ws.asst.merge')}</div> : null}
      {msg ? <div className="c4-note" role="status" data-testid="f84-rv-msg">{msg}</div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10 }}>
        <Sec title={t('ws.rv.edits', { n: hunks.length })} testid="f84-rv-edits">
          <div className="c4-row"><span className="c4-muted" data-testid="f84-rv-split">{t('ws.rv.split', { k: n, u: undone.size })}</span><span className="c4-grow" /><Btn onClick={() => setUndone(new Set())} disabled={!undone.size} data-testid="f84-rv-keepall">{t('ws.rv.keep_all')}</Btn></div>
          <div style={{ maxHeight: 280, overflow: 'auto', display: 'grid', gap: 4 }}>
            {rows.map((h) => { const off = undone.has(h.id); return (
              <div key={h.id} className="c4-row" data-testid={'f84-rv-h-' + h.id} style={{ background: spot === h.id ? 'var(--sel, #EDF6F6)' : undefined, borderRadius: 6, padding: 2 }}>
                <button type="button" className="c4-btn link" onClick={() => { setSpot(h.id); api.select([h.id]); }} style={{ textAlign: 'left', minWidth: 0, flex: 1 }}><b>{h.id}</b> {h.name}<br /><span className="c4-muted">{off ? t('ws.rv.undone') : h.fields.map((f) => fieldText(f, t)).join(' · ')}</span></button>
                <Chip kind={off ? 'na' : 'good'}>{off ? t('ws.rv.undone') : t('ws.rv.kept')}</Chip>
                <Btn onClick={() => flip(h.id)} data-testid={'f84-rv-flip-' + h.id}>{off ? t('ws.rv.keep') : t('ws.rv.undo')}</Btn>
              </div>); })}
          </div>
          <div className="c4-row" style={{ marginTop: 6 }}><Btn onClick={() => { setProp('rejected'); pick(''); }} data-testid="f84-rv-reject">{t('ws.rv.reject')}</Btn><span className="c4-grow" /><Btn kind="primary" onClick={accept} disabled={!n || !imp.ok || !!g.loops} data-testid="f84-rv-accept">{t('ws.rv.accept', { n })}</Btn></div>
        </Sec>
        <Sec title={t('ws.rv.chart')} testid="f84-rv-chart">
          <div className="c4-muted">{t('ws.rv.chart_note')}</div>
          <div style={{ maxHeight: 280, overflow: 'auto' }}>
            {imp.ok ? rows.filter((h) => !undone.has(h.id)).map((h) => { const S0 = imp.before.S[h.id]; const F0 = imp.before.F[h.id]; const S1 = imp.after.S[h.id]; const F1 = imp.after.F[h.id]; return (
              <div key={h.id} style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 6, height: 22, fontSize: 11, background: spot === h.id ? 'var(--sel, #EDF6F6)' : undefined }}>
                <span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{h.id}</span>
                <span style={{ position: 'relative', height: 14 }}>
                  {S0 != null ? <i style={{ position: 'absolute', left: pct(S0), width: pct(F0 - S0), top: 0, bottom: 0, border: '1px dashed var(--muted, #6B6B6B)', borderRadius: 2 }} /> : null}
                  {S1 != null ? <i style={{ position: 'absolute', left: pct(S1), width: pct(F1 - S1), top: 3, bottom: 3, background: imp.after.critical.has(h.id) ? '#C2410C' : '#2F6B4F', borderRadius: 2 }} /> : null}
                </span>
              </div>); }) : <div className="c4-note" data-testid="f84-rv-fail">{t('ws.rv.imp_fail')}</div>}
          </div>
        </Sec>
        <Sec title={t('ws.rv.impact', { n })} testid="f84-rv-impact">
          {imp.ok ? <><div className="c4-row" data-testid="f84-rv-finish"><span>{t('ws.rv.imp_finish')}</span><span className="c4-grow" /><span>{fmt(imp.finish[0])} → <b>{fmt(imp.finish[1])}</b></span></div>
            {row(t('ws.rv.imp_dur'), imp.finish, 'dur')}{row(t('ws.rv.imp_crit'), imp.critical, 'crit')}{row(t('ws.rv.imp_over'), imp.overDays, 'over')}</> : <div className="c4-note">{t('ws.rv.imp_fail')}</div>}
        </Sec>
        <Sec title={t('ws.rv.guards')} testid="f84-rv-guards">
          {guard(t('ws.rv.g_loops'), g.loops, 'loops')}{guard(t('ws.rv.g_open'), g.openEnds, 'open')}{guard(t('ws.rv.g_oos'), Math.max(0, g.oos), 'oos')}{guard(t('ws.rv.g_dead'), late, 'late')}
          {health ? <div className="c4-muted" data-testid="f84-rv-health">{t('ws.rv.health', health)}</div> : null}
        </Sec>
        <Sec title={t('ws.rv.on_accept')} testid="f84-rv-options">
          <label className="c4-check"><input type="checkbox" checked={asScen} onChange={(e) => setAsScen(e.target.checked)} data-testid="f84-rv-asscen" /> {t('ws.rv.as_scen')}</label>
          <label className="c4-check"><input type="checkbox" checked={relevel} onChange={(e) => setRelevel(e.target.checked)} data-testid="f84-rv-relevel" /> {t('ws.rv.relevel')}</label>
          <div className="c4-muted">{t('ws.rv.one_undo')}</div>
        </Sec>
      </div>
    </div>
  );
}
