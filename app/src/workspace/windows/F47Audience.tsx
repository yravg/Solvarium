// F47 · Audience tab (PlanLab PRD section 23). The report of one audience (PMO, client, board, custom) from the team's template: decision first (what moved,
// what caused it, what decision is needed), every statement with its basis and a Source button that opens it, the visuals of the live views, the template editor
// (sections in the order ticked, rules) and the decision tracker. Templates and decisions are kept on the project (ext.F47A) and saved with every version.
// The numbers come from analysis/reports/audience.js over pack.js facts(): this file only draws them.
import React, { useState, useEffect, useMemo } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import * as A from '../../analysis/reports/audience.ts';
import { facts, simFacts, narrative, traced, stamp } from '../../analysis/reports/pack.js';
import { printHtml } from '../../analysis/forensics/print.ts';
import { download } from '../../analysis/forensics/xlsx.ts';
import strings from '../../i18n/ws/pl2r.json' with { type: 'json' };
import { Chip, Btn, Sec, Check, today } from './c10kit.tsx';
import { showInGantt } from './c04kit.tsx';
import * as N from '../../alerts/notify.ts'; // FEAT-24: 'report shared' through the FEAT-11 senders

addStrings(strings);

interface AudienceRules {
  maxLines: number | string;
  hideNotRun: boolean;
  drivers: number | string;
}

interface AudienceTemplate {
  id: string;
  name: string;
  audience: string;
  builtin?: boolean;
  sections: string[];
  rules: AudienceRules;
}

interface AudienceDraft {
  name: string;
  audience: string;
  sections: string[];
  rules: AudienceRules;
}

interface DecisionItem {
  id: string;
  title: string;
  firstVisible: string;
  informed?: string;
  approved?: string;
  costPerDay?: number | string;
}

interface TrackedDecision {
  id: string;
  title: string;
  firstVisible: string;
  informed?: string;
  approved?: string;
  pending: boolean;
  ageDays: number | null;
  informedAfterDays: number | null;
  waitCost: number | null;
  [k: string]: unknown;
}

interface ReportLine {
  text: string;
  status: string;
  cite: string;
}

interface ReportSection {
  key: string;
  visual?: { html: string; status: string; cite: string };
  lines: ReportLine[];
}

export interface F47AudienceApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  project: () => { name?: string; [k: string]: unknown } | null;
  engine: () => unknown;
  ext: (id: string) => { templates?: unknown; decisions?: unknown } | null;
  setExt: (id: string, val: unknown, label: string) => void;
  open: (id: string) => void;
  app: {
    projActive?: () => { project: { cutoffs?: { id: string; cutoff_date: string; label: string }[] }; cutoff: { cutoff_date: string; label: string } } | null;
    projApi?: { loadVersion: (id: string) => Promise<{ project: unknown }> };
    state?: { an?: { risk?: { mode?: string; resultPost?: unknown; result?: unknown } }; startDate?: string };
    calcStamp?: () => string;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F47AudienceProps {
  api: F47AudienceApi;
}

const EXT = 'F47A';
const readExt = (api: F47AudienceApi): { templates: AudienceTemplate[]; decisions: DecisionItem[] } => { const x = api.ext(EXT) || {}; return { templates: A.normalizeList(x.templates), decisions: A.normalizeDecisions(x.decisions) as unknown as DecisionItem[] }; };
const BLANK: AudienceDraft = { name: '', audience: 'custom', sections: [...(A.DECISION_FIRST as string[])], rules: { maxLines: 0, hideNotRun: false, drivers: 3 } };
const money = (v: number | string | null | undefined): string => (v == null || v === '' ? '—' : Math.round(Number(v)).toLocaleString('en-US'));

export default function F47Audience({ api }: F47AudienceProps) {
  const t = api.t, app = api.app, can = api.role() !== 'viewer', proj = api.project();
  const [store, setStore] = useState(() => readExt(api));
  const [tplId, setTplId] = useState<string>('starter:pmo');
  const [draft, setDraft] = useState<AudienceDraft>(BLANK);
  const [msg, setMsg] = useState<{ kind: 'good' | 'bad'; text: string } | null>(null); // { kind: 'good' | 'bad', text }
  const [dec, setDec] = useState<{ title: string; firstVisible: string; costPerDay: string }>({ title: '', firstVisible: today(), costPerDay: '' });
  const persist = (next: { templates: AudienceTemplate[]; decisions: DecisionItem[] }, label: string) => { setStore(next); api.setExt(EXT, next, label); };

  // the saved version before the open one: movement and cause are measured against it
  const active = app.projActive ? app.projActive() : null;
  const prevCut = active ? (active.project.cutoffs || []).filter(c => c.cutoff_date < active.cutoff.cutoff_date).sort((a, b) => String(b.cutoff_date).localeCompare(String(a.cutoff_date)))[0] : null;
  const [prev, setPrev] = useState<{ project: unknown; label: string } | null>(null);
  useEffect(() => {
    let live = true; setPrev(null);
    if (!prevCut || !app.projApi) return undefined;
    app.projApi.loadVersion(prevCut.id).then(v => { if (live) setPrev({ project: v.project, label: prevCut.label }); }, () => {});
    return () => { live = false; };
  }, [prevCut && prevCut.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const an = app.state && app.state.an, startDate = (app.state && app.state.startDate) || today();
  const x = useMemo<{ error?: string; project?: unknown; meta?: unknown; F?: unknown; sim?: unknown; nar?: unknown; rows?: unknown; st?: { revision: string } }>(() => {
    const meta = { name: (proj && proj.name) || 'Project', rev: active ? active.cutoff.label : 'open plan', dataDate: startDate, startDate };
    const F = facts(api.engine(), proj, startDate, prev);
    if (!F.ok) return { error: F.error };
    const risk = (an && an.risk) || {}, sim = simFacts(risk.mode === 'post' ? risk.resultPost : risk.result, startDate);
    return { project: proj, meta, F, sim, nar: narrative(proj, meta, F, sim, null), rows: traced(proj, F, sim), st: stamp(meta, null, Date.now(), false, '', app.calcStamp ? app.calcStamp() : '') };
  }, [proj, prev, an, startDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = A.listAudiences(store.templates) as AudienceTemplate[], tpl = all.find(o => o.id === tplId) || all[0];
  const rep = useMemo<{ sections: ReportSection[] } | null>(() => (x.error ? null : A.audienceReport(tpl as never, x as never) as unknown as { sections: ReportSection[] }), [tpl, x]);
  const html = (): string => (rep ? A.audienceHtml(rep as never, x.st as never) : '');
  const post = async (url: string, body: unknown) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok && r.status !== 429 && r.status < 500) throw new Error('HTTP ' + r.status); return r; };
  const share = async () => {
    if (!rep) return;
    const res = ((await N.deliver(A.shareNotice(rep as never), N.webhookConfig(), { post, project: (proj && proj.name) || '' } as never)) as { channel: string; sent?: boolean; reason?: string }[]).filter(r => r.channel !== 'in_app');
    const okList = res.filter(r => r.sent).map(r => r.channel), no = res.filter(r => !r.sent).map(r => r.channel + ' (' + r.reason + ')');
    setMsg({ kind: okList.length ? 'good' : 'bad', text: t('ws.f47a.shared', { ok: okList.join(', ') || '—', no: no.join(', ') || '—' }) });
  };
  const source = (l: ReportLine) => { const b = A.basisTarget(l); if (b.feature) api.open(b.feature); else showInGantt(api, b.ids); };

  const saveTpl = () => {
    const r = A.saveAudience(store.templates as never, draft as never, { at: new Date().toISOString() });
    if ('error' in r) { setMsg({ kind: 'bad', text: t('ws.f47a.err_' + r.error) }); return; }
    persist({ ...store, templates: r.list as unknown as AudienceTemplate[] }, t('ws.f47a.saved', { name: r.template.name }));
    setTplId(r.template.id); setMsg({ kind: 'good', text: t('ws.f47a.saved', { name: r.template.name }) });
  };
  const removeTpl = (id: string) => { persist({ ...store, templates: A.removeAudience(store.templates, id) }, t('ws.f47a.removed')); setTplId('starter:pmo'); };
  const tick = (k: string, on: boolean) => setDraft(d => ({ ...d, sections: on ? [...d.sections, k] : d.sections.filter(s => s !== k) }));
  const rule = (k: keyof AudienceRules, v: string | boolean) => setDraft(d => ({ ...d, rules: { ...d.rules, [k]: v } }));

  const putDec = (d: Partial<DecisionItem>): boolean => {
    const r = A.saveDecision(store.decisions as never, d as never);
    if ('error' in r) { setMsg({ kind: 'bad', text: t('ws.f47a.err_' + r.error) }); return false; }
    persist({ ...store, decisions: r.list as unknown as DecisionItem[] }, t('ws.f47a.dec_saved', { id: r.decision.id })); setMsg(null); return true;
  };
  const track = A.decisionTracker(store.decisions, Date.now()) as unknown as { pending: number; totalWaitCost: number | null; rows: TrackedDecision[] };
  const rawOf = (id: string): DecisionItem => store.decisions.find(d => d.id === id) || { id, title: '', firstVisible: '' };

  return (
    <>
      <Sec title={t('ws.f47a.sec_report')} right={<span className="c4-muted">{x.error || !x.st ? '' : x.st.revision}</span>} testid="f47a-report">
        <div className="c10-filters">
          <label className="c4-muted">{t('ws.f47a.template')}{' '}
            <select className="c10-input" value={tpl.id} onChange={(e) => setTplId(e.target.value)} data-testid="f47a-tpl">
              {all.map(o => <option key={o.id} value={o.id}>{t('ws.f47a.aud_' + o.audience)}: {o.name}</option>)}
            </select>
          </label>
          <Btn onClick={() => { if (!printHtml(html())) setMsg({ kind: 'bad', text: t('ws.f47a.err_popup') }); }} disabled={!rep} testid="f47a-print">{t('ws.f47a.print')}</Btn>
          <Btn onClick={() => download('report-' + tpl.audience + '.html', html(), 'text/html')} disabled={!rep} testid="f47a-html">{t('ws.f47a.download')}</Btn>
          <Btn onClick={share} disabled={!rep} title={t('ws.f47a.share_tip')} testid="f47a-share">{t('ws.f47a.share')}</Btn>
          <Btn onClick={() => setDraft({ name: tpl.builtin ? '' : tpl.name, audience: tpl.audience, sections: [...tpl.sections], rules: { ...tpl.rules } })} disabled={!can} testid="f47a-edit">{t('ws.f47a.edit')}</Btn>
          {!tpl.builtin ? <Btn onClick={() => removeTpl(tpl.id)} disabled={!can} testid="f47a-remove">{t('ws.f47a.remove')}</Btn> : null}
        </div>
        {msg ? <div className="c10-note" role="status" data-testid={'f47a-msg-' + msg.kind} style={{ marginTop: 8 }}>{msg.text}</div> : null}
        {x.error ? <div className="c10-note" role="alert" data-testid="f47a-error" style={{ marginTop: 8 }}>{t('ws.f47a.err_unsolved', { e: x.error })}</div> : null}
        {!prevCut && !x.error ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47a-no-prev">{t('ws.f47a.no_prev')}</div> : null}
        {rep ? rep.sections.map(s => (
          <div key={s.key} data-testid={'f47a-sec-' + s.key} style={{ marginTop: 10 }}>
            <h5 style={{ margin: '0 0 4px' }}>{t('ws.f47a.s_' + s.key)}</h5>
            {s.visual ? (<>
              <div className="c10-tbl-wrap" dangerouslySetInnerHTML={{ __html: s.visual.html }} />
              <Chip kind={s.visual.status === 'run' ? 'good' : 'na'}>{s.visual.cite}</Chip>
            </>) : s.lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'baseline', margin: '3px 0' }} data-testid={'f47a-line-' + s.key + '-' + i}>
                <span style={{ flex: 1 }}>{l.text}</span>
                <Chip kind={l.status === 'run' ? 'good' : l.status === 'stale' ? 'warn' : 'na'}>{l.cite}</Chip>
                <Btn onClick={() => source(l)} title={t('ws.f47a.source_tip')} testid={'f47a-src-' + s.key + '-' + i}>{t('ws.f47a.source')}</Btn>
                {s.key === 'decision' && can ? <Btn onClick={() => putDec({ title: l.text, firstVisible: today() })} title={t('ws.f47a.track_tip')} testid={'f47a-track-' + i}>{t('ws.f47a.track')}</Btn> : null}
              </div>))}
          </div>)) : null}
      </Sec>

      <Sec title={t('ws.f47a.sec_template')} right={<span className="c4-muted">{t('ws.f47a.template_sub')}</span>} testid="f47a-editor">
        <div className="c10-filters">
          <input className="c10-input" value={draft.name} onChange={(e) => setDraft(d => ({ ...d, name: e.target.value }))} placeholder={t('ws.f47a.name')} aria-label={t('ws.f47a.name')} disabled={!can} data-testid="f47a-name" />
          <select className="c10-input" value={draft.audience} onChange={(e) => setDraft(d => ({ ...d, audience: e.target.value }))} aria-label={t('ws.f47a.audience')} disabled={!can} data-testid="f47a-aud">
            {(A.AUDIENCES as string[]).map(a => <option key={a} value={a}>{t('ws.f47a.aud_' + a)}</option>)}
          </select>
          <Btn kind="primary" onClick={saveTpl} disabled={!can} testid="f47a-save">{t('ws.f47a.save')}</Btn>
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f47a-sections">
          {A.SECTIONS.map(k => { const at = draft.sections.indexOf(k); return <Check key={k} checked={at >= 0} onChange={(v) => tick(k, v)} label={(at >= 0 ? (at + 1) + '. ' : '') + t('ws.f47a.s_' + k)} off={!can} testid={'f47a-pick-' + k} />; })}
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }}>
          <label className="c4-muted">{t('ws.f47a.rule_max')}{' '}<input className="c10-input" style={{ minWidth: 60, width: 60 }} type="number" min="0" max="20" value={draft.rules.maxLines} onChange={(e) => rule('maxLines', e.target.value)} disabled={!can} data-testid="f47a-rule-max" /></label>
          <label className="c4-muted">{t('ws.f47a.rule_drivers')}{' '}<input className="c10-input" style={{ minWidth: 60, width: 60 }} type="number" min="0" max={A.MAX_DRIVERS} value={draft.rules.drivers} onChange={(e) => rule('drivers', e.target.value)} disabled={!can} data-testid="f47a-rule-drivers" /></label>
          <Check checked={!!draft.rules.hideNotRun} onChange={(v) => rule('hideNotRun', v)} label={t('ws.f47a.rule_hide')} off={!can} testid="f47a-rule-hide" />
        </div>
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47a.template_note')}</div>
      </Sec>

      <Sec title={t('ws.f47a.sec_decisions')} right={<span className="c4-muted" data-testid="f47a-dec-sum">{t('ws.f47a.dec_sum', { n: track.pending, c: money(track.totalWaitCost) })}</span>} testid="f47a-decisions">
        <div className="c10-filters">
          <input className="c10-input" value={dec.title} onChange={(e) => setDec(d => ({ ...d, title: e.target.value }))} placeholder={t('ws.f47a.dec_title')} aria-label={t('ws.f47a.dec_title')} disabled={!can} data-testid="f47a-dec-title" />
          <label className="c4-muted">{t('ws.f47a.th_first')}{' '}<input className="c10-input" style={{ minWidth: 0 }} type="date" value={dec.firstVisible} onChange={(e) => setDec(d => ({ ...d, firstVisible: e.target.value }))} disabled={!can} data-testid="f47a-dec-first" /></label>
          <label className="c4-muted">{t('ws.f47a.th_rate')}{' '}<input className="c10-input" style={{ minWidth: 80, width: 80 }} type="number" min="0" value={dec.costPerDay} onChange={(e) => setDec(d => ({ ...d, costPerDay: e.target.value }))} disabled={!can} data-testid="f47a-dec-rate" /></label>
          <Btn kind="primary" onClick={() => { if (putDec(dec)) setDec({ title: '', firstVisible: today(), costPerDay: '' }); }} disabled={!can} testid="f47a-dec-add">{t('ws.f47a.dec_add')}</Btn>
        </div>
        {!track.rows.length ? <div className="c10-note" style={{ marginTop: 8 }} data-testid="f47a-dec-none">{t('ws.f47a.dec_none')}</div> : (
          <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
            <table className="c4-tbl" data-testid="f47a-dec-table">
              <thead><tr>{['id', 'title', 'first', 'informed', 'approved', 'age', 'after', 'rate', 'cost'].map(k => <th key={k} className={['age', 'after', 'rate', 'cost'].includes(k) ? 'n' : ''}>{t('ws.f47a.th_' + k)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{track.rows.map(r => (
                <tr key={r.id} data-testid={'f47a-dec-' + r.id}>
                  <td>{r.id} <Chip kind={r.pending ? 'warn' : 'good'}>{t(r.pending ? 'ws.f47a.pending' : 'ws.f47a.approved')}</Chip></td><td>{r.title}</td><td>{r.firstVisible}</td>
                  {(['informed', 'approved'] as const).map(k => <td key={k}><input className="c10-input" style={{ minWidth: 0 }} type="date" value={(r[k] as string) || ''} min={r.firstVisible} aria-label={t('ws.f47a.th_' + k) + ' ' + r.id} onChange={(e) => putDec({ ...rawOf(r.id), [k]: e.target.value })} disabled={!can} data-testid={'f47a-dec-' + k + '-' + r.id} /></td>)}
                  <td className="n">{r.ageDays == null ? '—' : r.ageDays + ' d'}</td><td className="n">{r.informedAfterDays == null ? '—' : r.informedAfterDays + ' d'}</td>
                  <td className="n">{money(rawOf(r.id).costPerDay)}</td><td className="n" title={t('ws.f47a.cost_tip')}>{r.waitCost == null ? '—' : '≈ ' + money(r.waitCost)}</td>
                  <td><Btn onClick={() => persist({ ...store, decisions: A.removeDecision(store.decisions, r.id) as unknown as DecisionItem[] }, t('ws.f47a.dec_removed', { id: r.id }))} disabled={!can} testid={'f47a-dec-del-' + r.id}>{t('ws.f47a.remove')}</Btn></td>
                </tr>))}</tbody>
            </table>
          </div>)}
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f47a.dec_note')}</div>
      </Sec>
    </>
  );
}
