import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import './quality.css';
import { CLEANSE } from '../../../analysis/quality/demo.ts';
import { runGuards } from '../../../analysis/quality/integrity.ts';
import { RULES, LAG_WD, LOCAL_USER, proposeCleanse, applyProposals, scoreProject, gainsOf, gainsBatch, gainKey, resolveAll, contractIdsOf, identityOf, stamp, fmtStamp, revisionLabel, worse, logCsv, sourceKey, cleanseRecords, saveCleanseRecords } from '../../../analysis/quality/cleanse.js';
import { download } from '../../../analysis/quality/xlsx.ts';
import { serializeProject, latestCutoff } from '../../../projects/store.ts';
import { readAccount } from '../../../projects/account.ts';
import { loadRegister } from '../../../analysis/forensics/eot.ts';
import { forgetRevisions, projectKey } from '../forensics/useRevisions.ts';
import { schemeOf } from './Metrics.tsx';
import { thresholdsOf, assureReadError, assureDemoBand } from './Quality.tsx';
import { tr } from '../../../i18n/index.js';
import { Input, Select } from '../../../design/ui';
import { fileStem } from '../../../util/fileStem.ts';
import { bestEffort } from '../../../util/safe.ts';

type DecisionState = 'pending' | 'accepted' | 'rejected';

interface CleanseDecision {
  st: Exclude<DecisionState, 'pending'>;
  at?: string;
  by?: string;
}

interface CleanseCandidate {
  id: string;
  name: string;
  why?: string;
}

interface CleanseProposal {
  id: string;
  rule: string;
  tag: string;
  title: string;
  detail: string;
  gain?: number | null;
  pick?: string;
  candidates?: CleanseCandidate[];
  change?: {
    op: string;
    dur: number;
    first: number;
    nameA: string;
    nameB: string;
  };
}

interface CleanseExcluded {
  id: string;
  name: string;
  text: string;
  why: string;
}

interface CleanseRuleDef {
  key: string;
  name: string;
  desc: string;
  report?: boolean;
}

interface CleanseDcmaRow {
  no: number;
  name: string;
  result: string;
  fmt: string;
}

interface CleanseLogRow {
  rule: string;
  ruleName?: string;
  id: string;
  before: string;
  after: string;
  by: string;
  at: string;
}

interface CleanseBag {
  off?: string[];
  opts?: { lagWd?: number; hardAll?: boolean };
  tweaks?: Record<string, Record<string, unknown>>;
  decisions?: Record<string, CleanseDecision>;
  src?: string | null;
}

interface CleanseCtx {
  isDemo?: boolean;
  project?: Record<string, unknown> | null;
  cpm?: Record<string, unknown> | null;
  startDate: string;
  meta: { rev: string; name: string; dataDate: string };
  an?: { quality?: { cleanse?: CleanseBag; [key: string]: unknown } };
  setAn: (area: string, patch: Record<string, unknown>) => void;
  store?: {
    rows?: Array<{ id: string; [key: string]: unknown }>;
    openId?: string;
    api: { saveVersion: (cid: string, payload: Record<string, unknown>) => Promise<{ id: string; label: string }> };
    reload: () => Promise<void>;
    exportXer?: (cid: string, pid: string) => void;
  };
  go: (tab: string, sub?: string) => void;
  toast: (msg: string) => void;
  [key: string]: unknown;
}

export interface WriteConfirmProps {
  draft: string;
  n: number;
  rev: string;
  toStore: boolean;
  nCstr?: number;
  who?: string;
  onCancel: () => void;
  onWrite: () => void;
}

// Assurance · Cleanse (Cleanse.dc.html, F19): rules → proposals → accept or reject per row → draft revision with a change log.
// Proposal-only: the open project is never modified.
const CHIP: Record<string, string> = { pass: 'p', warn: 'w', fail: 'f' };
const RANK: Record<string, number> = { pass: 0, warn: 1, fail: 2 };
const PCOLS = '76px minmax(0, 1fr) 34px 156px';
const DCOLS = '18px minmax(0, 1fr) 62px 12px 62px';
const SHORT_RULE: Record<string, string> = { open: 'logic', leads: 'lead', lags: 'lag', hard: 'constr.', float: 'float', dur: 'split', redundant: 'redund.', reverse: 'reverse' };
const f1 = (v: number | null | undefined): string => (v == null ? '—' : v.toFixed(1));
const sg = (v: number | null | undefined): string => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1));
const RULE_LIST = RULES as CleanseRuleDef[];

export default function Cleanse({ ctx }: { ctx: CleanseCtx }): ReactElement {
  const bag: CleanseBag = ((ctx.an && ctx.an.quality) || {}).cleanse || {};
  const [local, setLocal] = useState<Record<string, CleanseDecision> | null>(null); // demo decisions stay on screen only
  const [view, setView] = useState<'all' | 'pending' | 'decided'>('all');
  const [runN, setRunN] = useState(0);
  const [confirm, setConfirm] = useState(false); // Write revision confirmation
  const [who, setWho] = useState<string>(LOCAL_USER); // accepted by: the signed-in account, else the labelled local user
  const [revText, setRevText] = useState(''); // optional label of the new revision, e.g. REV08C
  const [done, setDone] = useState<{ cid: string; pid: string; label: string } | null>(null); // the revision just written: offers the Export to P6 step
  const [, setGTick] = useState(0);
  const gains = useRef<Map<string, number | null>>(new Map());
  useEffect(() => { let live = true; if (!ctx.isDemo) readAccount({}).then((a: unknown) => { if (live) setWho(identityOf(a)); }).catch(bestEffort('read account identity')); return () => { live = false; }; }, [ctx.isDemo]);
  const off = new Set(bag.off || []);
  const opts = { lagWd: LAG_WD as number, hardAll: false, ...(bag.opts || {}) };
  const tweaks = bag.tweaks || {};
  const decisions: Record<string, CleanseDecision> = ctx.isDemo ? local || (CLEANSE.decisions as unknown as Record<string, CleanseDecision>) : bag.decisions || {};
  const src: string | null = ctx.isDemo || !ctx.project ? null : sourceKey(ctx.project, ctx.meta.rev);
  // decisions keep the fingerprint they were first made on; a fresh set (or Re-run) takes the current one
  const put = (patch: Partial<CleanseBag>): void => { if (!ctx.isDemo) ctx.setAn('quality', { cleanse: { ...bag, src: Object.keys(decisions).length ? bag.src || src : src, ...patch } }); };
  const stale = !!(src && bag.src && bag.src !== src && Object.keys(decisions).length);
  const scheme = schemeOf(ctx);
  const T = thresholdsOf(ctx.project);

  const base = useMemo<Record<string, any>>(() => {
    if (ctx.isDemo) return { demo: true, ...CLEANSE };
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const rules = new Set(RULE_LIST.map(r => r.key).filter(k => !off.has(k)));
    // contract milestones (the EoT register's rows, Data-tab flags, the contract flag) keep every constraint
    let contractIds: unknown; try { contractIds = contractIdsOf(loadRegister(projectKey(ctx), ctx.project, ctx.startDate), ctx.project); } catch { contractIds = contractIdsOf(null, ctx.project); }
    const r = proposeCleanse(ctx.project, ctx.cpm, { rules, startDate: ctx.startDate, floatWd: T.floatWd, durWd: T.durWd, lagWd: opts.lagWd, hardAll: !!opts.hardAll, contractIds } as any);
    const b = scoreProject(ctx.project, scheme, T);
    gains.current = new Map();
    return { ...r, before: b.composite, dcmaB: b.dcma, rev: ctx.meta.rev, draft: tr('quality.cleansed_draft', { rev: ctx.meta.rev }), caption: `Proposal-only · ${ctx.meta.rev} ${ctx.meta.dataDate} → draft · Accept or Reject per row` };
  }, [ctx.isDemo, ctx.project, ctx.cpm, JSON.stringify([...off]), JSON.stringify(scheme), JSON.stringify(T), JSON.stringify(opts), runN]);

  // The planner's picks and split edits resolve into the proposals that are scored, accepted and written.
  const eff = useMemo<CleanseProposal[]>(() => (base.blocked || base.demo ? [] : resolveAll(base.props, tweaks)), [base, JSON.stringify(tweaks)]);
  // Gains: the first GAIN_CAP are scored now; the rest fill in chunk by chunk so a long list never freezes the page.
  useMemo(() => { if (!base.blocked && !base.demo) gainsOf(ctx.project, eff, scheme, T, base.before, { cache: gains.current }); }, [eff]);
  useEffect(() => {
    if (base.blocked || base.demo) return undefined;
    let dead = false;
    gainsBatch(ctx.project, eff, scheme, T, base.before, { cache: gains.current, onChunk: () => { if (!dead) setGTick(n => n + 1); }, cancelled: () => dead } as any);
    return () => { dead = true; };
  }, [eff]);
  const list: CleanseProposal[] = base.blocked ? [] : base.demo ? base.props : eff.map(p => ({ ...p, gain: gains.current.get(gainKey(p)) }));
  const ruleGain: Record<string, string> = base.demo ? base.ruleGain : Object.fromEntries(RULE_LIST.map(x => { const g2 = list.filter(p => p.rule === x.key).map(p => p.gain); return [x.key, !g2.length ? '—' : g2.some(v => v === undefined) ? '…' : g2.every((v): v is number => v != null) ? sg(g2.reduce((a, v) => a + v, 0)) : '—']; }));

  const st = (id: string): DecisionState => (decisions[id] && decisions[id].st) || 'pending';
  const scored = useMemo(() => {
    if (base.blocked || base.demo) return null;
    const acc = eff.filter(p => st(p.id) === 'accepted'), pend = eff.filter(p => st(p.id) !== 'rejected');
    const A = acc.length ? scoreProject(applyProposals(ctx.project, acc).project, scheme, T) : { composite: base.before };
    const all = applyProposals(ctx.project, pend);
    const Z = scoreProject(all.project, scheme, T);
    return { acc: A.composite as number | null, after: Z.composite as number | null, dcmaA: Z.dcma as { rows: CleanseDcmaRow[] } };
  }, [base, eff, JSON.stringify(decisions)]);

  if (base.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="cleanse-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_cleansed_circular_logic')}</b>{' '}{tr('quality.break_the_loop_first_no_rule_runs_on_a', { v0: base.blocked.ids.join(' → '), v1: base.blocked.ids[0] })}</div></div>;
  }

  // every decision keeps who made it and an ISO timestamp (with the year): that is the change log's "accepted by" and "when"
  const decide = (id: string, s: Exclude<DecisionState, 'pending'> | null): void => {
    const next = { ...decisions };
    if (s) next[id] = { st: s, at: stamp(), by: who }; else delete next[id];
    if (ctx.isDemo) setLocal(next); else put({ decisions: next });
  };
  // Decide every pending proposal at once, or only those of one rule.
  const bulk = (to: Exclude<DecisionState, 'pending'>, rule?: string): void => { const next = { ...decisions }; for (const p of list) if (st(p.id) === 'pending' && (!rule || p.rule === rule)) next[p.id] = { st: to, at: stamp(), by: who }; ctx.isDemo ? setLocal(next) : put({ decisions: next }); };
  const rejectAll = (): void => bulk('rejected');
  const toggleRule = (k: string): void => { if (ctx.isDemo) { ctx.toast(tr('quality.demo_project_rules_run_on_your_own')); return; } const n = new Set(off); n.has(k) ? n.delete(k) : n.add(k); put({ off: [...n] }); };
  const tweak = (id: string, patch: Record<string, unknown>): void => { if (!ctx.isDemo) put({ tweaks: { ...tweaks, [id]: { ...(tweaks[id] || {}), ...patch } } }); };
  const tv = <V,>(id: string, k: string, d: V): V => (tweaks[id] && tweaks[id][k] != null ? (tweaks[id][k] as V) : d);
  const setOpt = (patch: Partial<{ lagWd: number; hardAll: boolean }>): void => { if (ctx.isDemo) { ctx.toast(tr('quality.demo_project_rules_run_on_your_own')); return; } put({ opts: { ...opts, ...patch } }); };

  const before: number | null = base.before, acc: number | null = base.demo ? base.accepted : scored!.acc, after: number | null = base.demo ? base.after : scored!.after;
  const rejGain = list.filter(p => st(p.id) === 'rejected').reduce((a, p) => a + (p.gain || 0), 0);
  const counts: Record<DecisionState, number> = { accepted: 0, rejected: 0, pending: 0 };
  for (const p of list) counts[st(p.id)]++;
  const shown = list.filter(p => view === 'all' || (view === 'pending' ? st(p.id) === 'pending' : st(p.id) !== 'pending'));
  const accepted = list.filter(p => st(p.id) === 'accepted');
  const nCstr = accepted.filter(p => p.rule === 'hard').length;
  const ruleName = (k: string): string => (RULE_LIST.find(r => r.key === k) || { name: k }).name;
  // the change log: before and after kept apart, accepted by, when (ISO) — shown and exported from the same rows
  const log: CleanseLogRow[] = base.demo ? (local ? accepted.map(p => ({ rule: SHORT_RULE[p.rule], id: p.title.split(' ')[0], before: '', after: p.detail, by: 'SM', at: decisions[p.id].at })) : base.log)
    : (applyProposals(ctx.project, accepted).log as Array<{ rule: string; id: string; pid: string; before: string; after: string }>).map(x => ({ rule: SHORT_RULE[x.rule] || x.rule, ruleName: ruleName(x.rule), id: x.id, before: x.before, after: x.after, by: (decisions[x.pid] || {}).by || LOCAL_USER, at: (decisions[x.pid] || {}).at || '' }));
  const dB: CleanseDcmaRow[] = base.demo ? base.dcmaBefore : base.dcmaB.rows;
  const dA: CleanseDcmaRow[] = base.demo ? base.dcmaAfter : scored!.dcmaA.rows;
  const worseRows: Array<{ no: number }> | null = base.demo ? null : worse(base.dcmaB, scored!.dcmaA);
  const W = (v: number | null | undefined): number => Math.max(0, Math.min(100, v || 0));
  const label: string = revisionLabel(revText) || '';
  const draftName: string = label || base.draft;

  // A saved project gets the draft as a new version in the Projects store; an unsaved file downloads it.
  const writeDraft = async (): Promise<void> => {
    if (ctx.isDemo) { ctx.toast(tr('quality.demo_project_drafts_write_on_your_own')); return; }
    if (stale) { ctx.toast(tr('quality.cleanse_stale_title')); return; }
    if (!accepted.length) { ctx.toast(tr('quality.nothing_accepted_no_revision_is_written')); return; }
    const { project, log: applied, skipped } = applyProposals(ctx.project, accepted);
    const row = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store!.openId), c = row && latestCutoff(row);
    const skipTxt = skipped.length ? ' · ' + tr('quality.cl_skipped', { n: skipped.length }) : '';
    if (c && ctx.store) {
      try {
        const nv = await ctx.store.api.saveVersion(c.id, { project, startDate: ctx.startDate, ...(label ? { label } : {}), notes: 'cleanse draft · ' + applied.length + ' change' + (applied.length === 1 ? '' : 's') + ' · accepted by ' + who + ' · source ' + (ctx.meta.rev || '') + ' unchanged' });
        saveCleanseRecords(ctx.store.api, nv.id, cleanseRecords(list, decisions, applied, { rev: ctx.meta.rev || '', key: src, version: c.id }));
        forgetRevisions(ctx.project); await ctx.store.reload();
        setDone({ cid: nv.id, pid: row!.id, label: nv.label });
        ctx.toast(tr('quality.draft_saved_as_version', { label: nv.label, length: applied.length, v1: applied.length === 1 ? '' : 's' }) + skipTxt);
        return;
      } catch (err) { ctx.toast((err as Error).message); return; }
    }
    const name = fileStem(ctx.meta.name) + (label ? '-' + label.replace(/\W+/g, '-') : '');
    download(name + '-cleansed-draft.json', serializeProject({ ...project, name: (project.name || 'Project') + ' · ' + (label || tr('quality.cl_cleansed_draft_name')) }), 'application/json');
    ctx.toast(tr('quality.draft_downloaded_change_source_left', { length: applied.length, v1: applied.length === 1 ? '' : 's' }) + skipTxt);
  };
  const logDl = (): void => download(fileStem(ctx.meta.name) + '-cleanse-log.csv', logCsv(log), 'text/csv');
  // after the write: P6 export of the new version (the Projects store's Export to P6 dialog), else the Projects tab
  const exportP6 = (): void => { if (!done) return; if (ctx.store && ctx.store.exportXer) ctx.store.exportXer(done.cid, done.pid); else ctx.go('projects'); };

  const readErr = assureReadError(ctx, 'cleanse-read-error');
  if (readErr) return readErr;
  const viewTabs: Array<['all' | 'pending' | 'decided', string]> = [['all', tr('quality.all')], ['pending', tr('quality.pending')], ['decided', tr('quality.decided')]];
  return (
    <div className="anq" data-testid="cleanse-screen">
      {assureDemoBand(ctx)}
      {stale ? (
        <div className="anq-band warn anq-row" data-testid="cleanse-stale">
          <b style={{ color: 'var(--warn-ink)' }}>{tr('quality.cleanse_stale_title')}</b><span>{tr('quality.cleanse_stale_body', { n: Object.keys(decisions).length })}</span><div style={{ flexGrow: 1 }} />
          <button className="btn ink sm" type="button" onClick={() => { put({ decisions: {}, src }); setRunN(n => n + 1); }}>{tr('quality.cleanse_stale_rerun')}</button>
        </div>
      ) : null}
      <div className="anq-top">
        <div>
          <span className="cap">{tr('quality.projected_score_scheme_composite')}</span>
          <div className="anq-row" data-testid="cleanse-projected" style={{ alignItems: 'baseline' }}>
            <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--muted)' }}>{f1(before)}</span><span className="cap">→</span>
            <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--ok-ink)' }}>{f1(after)}</span>
            <span className="cap">{tr('quality.before_after')} · {tr('quality.if_every_pending_one_is_accepted')}</span></div>
        </div>
        <div className="anq-top-bar">
          <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--track)' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: W(before) + '%', borderRadius: '4px 0 0 4px', background: 'var(--line-2)' }} />
            <div style={{ position: 'absolute', left: W(before) + '%', top: 0, bottom: 0, width: W((acc ?? 0) - (before ?? 0)) + '%', background: 'var(--ok)' }} />
            <div className="anq-hatch" style={{ position: 'absolute', left: W(Math.max(acc ?? 0, before ?? 0)) + '%', top: 0, bottom: 0, width: W((after ?? 0) - Math.max(acc ?? 0, before ?? 0)) + '%' }} /></div>
          <div className="cap anq-row"><span><b style={{ color: 'var(--ok-ink)' }}>■</b>{' '}{tr('quality.accepted', { v0: f1(acc) })}</span><span><b style={{ color: 'var(--ok)' }}>■</b>{' '}{tr('quality.pending_2', { v0: sg((after ?? 0) - (acc ?? 0)) })}</span><span>{tr('quality.rejected', { v0: f1(rejGain) })}</span></div>
        </div>
        <div className="anq-row" data-testid="cleanse-opts">
          <label className="cap anq-row">{tr('quality.cl_opt_lag')}
            <Input type="number" min={0} max={99} value={opts.lagWd} data-testid="cleanse-opt-lag" style={{ width: 52 }} onChange={(e: ChangeEvent<HTMLInputElement>) => { const n = Math.round(+e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 99) setOpt({ lagWd: n }); }} /></label>
          <label className="cap anq-row" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={!!opts.hardAll} data-testid="cleanse-opt-hard" onChange={e => setOpt({ hardAll: e.target.checked })} />{tr('quality.cl_opt_hard_all')}</label>
        </div>
        <div style={{ flexGrow: 1 }} />
        <button className="btn ink sm" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(ctx.isDemo ? tr('quality.demo_project_cleanse_runs_on_your_own') : tr('quality.cleanse_re_run_proposals', { length: list.length })); }}>{tr('quality.run_cleanse')}</button>
      </div>
      <div className="anq-three">
      <div className="panel anq-c1">
        <div className="ph"><span className="lbl">{tr('quality.cleanse_rules')}</span><span className="cap">{tr('quality.on_rules', { v0: base.demo ? base.src : base.rev, length: RULE_LIST.length })}</span></div>
        <div className="tr" style={{ gridTemplateColumns: '12px minmax(0, 1fr) 40px 44px', height: 22, padding: '0 14px' }}><span /><span className="th">{tr('quality.rule_proposes')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.found')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.gain')}</span></div>
        {RULE_LIST.map(r => {
          const n: number = base.found[r.key] || 0, g = r.report ? null : ruleGain[r.key] || '—';
          const pendN = list.filter(p => p.rule === r.key && st(p.id) === 'pending').length;
          return (
            <div key={r.key} className="tr" style={{ gridTemplateColumns: '12px minmax(0, 1fr) 40px 44px', padding: '6px 14px', height: 'auto', minHeight: 44, boxSizing: 'border-box' }} data-testid={'cleanse-rule-' + r.key}>
              <button type="button" className={'cb' + (off.has(r.key) ? '' : ' on')} aria-pressed={!off.has(r.key)} aria-label={r.name} onClick={() => toggleRule(r.key)} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, whiteSpace: 'normal', overflow: 'visible' }}><b style={{ fontSize: 12, fontWeight: 600 }}>{r.name}</b><span className="code" style={{ fontSize: 11, lineHeight: 1.35 }}>{(base.ruleDesc && base.ruleDesc[r.key]) || r.desc}</span>
                {pendN && !r.report ? <span style={{ display: 'flex', gap: 10 }} data-testid={'cleanse-bulk-' + r.key}>
                  <button type="button" className="lnk m" style={{ fontSize: 11, color: 'var(--ok-ink)' }} onClick={() => bulk('accepted', r.key)}>{tr('quality.accept_all_n', { n: pendN })}</button>
                  <button type="button" className="lnk m" style={{ fontSize: 11, color: 'var(--muted)' }} onClick={() => bulk('rejected', r.key)}>{tr('quality.reject_all_n', { n: pendN })}</button>
                </span> : null}</span>
              <span className="mono" style={{ fontSize: 13, fontWeight: 600, textAlign: 'right', ...(n ? {} : { color: 'var(--dim)' }) }}>{n}</span>
              {r.report ? <span className="mono" style={{ fontSize: 11, color: 'var(--bad-ink)', textAlign: 'right', lineHeight: 1.2 }}>{tr('quality.report')}<br />{tr('quality.only')}</span>
                : <span className="mono" style={{ fontSize: 12, textAlign: 'right', ...(!n || g === '—' ? { color: 'var(--muted)' } : g && /^\+/.test(g) ? { fontWeight: 600, color: 'var(--ok-ink)' } : { fontWeight: 600, color: 'var(--muted)' }) }}>{n ? g : '—'}</span>}
            </div>
          );
        })}
        <div style={{ flexGrow: 1 }} />
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--line)', fontSize: 11, lineHeight: 1.45, color: 'var(--muted)' }}>{base.demo ? base.note : tr('quality.gains_move_only_when_a_check_changes')}</div>
      </div>

      <div className="panel anq-c2">
        <div className="ph"><span className="lbl">{tr('quality.proposals')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.accepted_rejected_pending', { length: list.length, accepted: counts.accepted, rejected: counts.rejected, pending: counts.pending })}</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{viewTabs.map(([k, t]) => <button key={k} type="button" className={'pill' + (view === k ? ' on' : '')} onClick={() => setView(k)}>{t}</button>)}</div></div>
        <div style={{ overflow: 'auto', minHeight: 0 }}>
          {shown.map(p => {
            const s = st(p.id);
            return (
              <div key={p.id} className="tr" style={{ gridTemplateColumns: PCOLS, padding: '6px 14px', height: 'auto', minHeight: 46, boxSizing: 'border-box', ...(s === 'rejected' ? { background: 'var(--warn-soft)' } : s === 'accepted' ? { background: 'var(--ok-soft)' } : {}) }} data-testid="cleanse-prop">
                <span className="tag" style={{ height: 19, padding: '0 7px', fontSize: 11, justifyContent: 'center' }}>{p.tag}</span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, whiteSpace: 'normal', overflow: 'visible' }}><b style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</b><span className="code" style={{ fontSize: 11, color: 'var(--text-2)' }}>{p.detail}</span>
                  {p.candidates && p.candidates.length > 1 ? (
                    <Select aria-label={tr('quality.cl_choose_one')} data-testid="cleanse-pick" disabled={s !== 'pending'} value={p.pick || p.candidates[0].id} onChange={(e: ChangeEvent<HTMLSelectElement>) => tweak(p.id, { pick: e.target.value })}>
                      {p.candidates.map(c => <option key={c.id} value={c.id}>{c.id} {c.name}{c.why ? ' · ' + c.why : ''}</option>)}
                    </Select>) : null}
                  {p.change && p.change.op === 'split' ? (
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 2 }} data-testid="cleanse-split">
                      <Input type="number" min={1} max={p.change.dur - 1} aria-label={tr('quality.cl_split_first')} title={tr('quality.cl_split_first')} disabled={s !== 'pending'} value={tv(p.id, 'first', p.change.first)} onChange={(e: ChangeEvent<HTMLInputElement>) => tweak(p.id, { first: e.target.value })} style={{ width: 52 }} />
                      <Input aria-label={tr('quality.cl_split_name_a')} title={tr('quality.cl_split_name_a')} disabled={s !== 'pending'} value={tv(p.id, 'nameA', p.change.nameA)} onChange={(e: ChangeEvent<HTMLInputElement>) => tweak(p.id, { nameA: e.target.value })} style={{ width: 130 }} />
                      <Input aria-label={tr('quality.cl_split_name_b')} title={tr('quality.cl_split_name_b')} disabled={s !== 'pending'} value={tv(p.id, 'nameB', p.change.nameB)} onChange={(e: ChangeEvent<HTMLInputElement>) => tweak(p.id, { nameB: e.target.value })} style={{ width: 130 }} />
                    </span>) : null}</span>
                <span className="mono" style={{ fontSize: 11, fontWeight: 600, textAlign: 'right', color: s === 'rejected' || !((p.gain ?? 0) > 0) ? 'var(--muted)' : 'var(--ok-ink)' }}>{p.gain === undefined && !base.demo ? '…' : p.gain == null ? '—' : f1(p.gain) === '0.0' ? '0.0' : sg(p.gain)}</span>
                <span style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', alignItems: 'center' }}>
                  {s === 'pending' ? <><button className="btn primary sm" type="button" onClick={() => decide(p.id, 'accepted')}>{tr('quality.accept')}</button><button className="btn ghost sm" type="button" onClick={() => decide(p.id, 'rejected')}>{tr('quality.reject')}</button></>
                    : <><span className={'tag ' + (s === 'accepted' ? 'ok' : 'bad')} style={{ height: 20 }}><span className="dot" />{s}</span><button className="btn ghost sm" type="button" onClick={() => decide(p.id, null)}>{tr('quality.undo')}</button></>}
                </span>
              </div>
            );
          })}
          {view !== 'pending' ? (base.excluded as CleanseExcluded[]).map(x => (
            <div key={'x' + x.id} className="tr" style={{ gridTemplateColumns: PCOLS, padding: '0 14px', height: 28, background: 'var(--card)', color: 'var(--muted)' }}>
              <span className="tag" style={{ height: 19, padding: '0 7px', fontSize: 11, justifyContent: 'center', borderStyle: 'dashed' }}>{tr('quality.excluded')}</span>
              <span style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.id} {x.name} · <span className="code" style={{ color: 'var(--muted)' }}>{x.text}</span></span><span />
              <span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{x.why}</span></div>
          )) : null}
          {base.neg ? (
            <div style={{ display: 'grid', gridTemplateColumns: '76px minmax(0, 1fr)', columnGap: 10, alignItems: 'center', padding: '7px 14px', background: 'var(--bad-soft)', borderBottom: '1px solid var(--line)' }} data-testid="cleanse-neg">
              <span className="tag bad" style={{ height: 19, padding: '0 7px', fontSize: 11, justifyContent: 'center' }}>{tr('quality.neg_float')}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><b style={{ fontSize: 12, fontWeight: 600 }}>{base.neg.title}</b><span className="code" style={{ fontSize: 11, color: 'var(--text-2)' }}>{base.neg.detail}</span></span></div>
          ) : null}
          {!list.length && !base.neg ? <div style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_rule_finds_anything_to_propose_on')}</div> : null}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--muted)' }}><span>{tr('quality.every_change_is_proposed_nothing_is')}</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" onClick={rejectAll} disabled={!counts.pending}>{tr('quality.reject_all_pending')}</button></div>
      </div>

      <div className="anq-c3">
        <div className="panel" data-testid="cleanse-dcma">
          <div className="ph"><span className="lbl">{tr('quality.dcma_before_after')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.all_pending_accepted', { v0: base.demo ? base.src : base.rev, draft: base.draft })}</span></div>
          <div className="tr" style={{ gridTemplateColumns: DCOLS, height: 22, padding: '0 14px' }}><span className="th">#</span><span className="th">{tr('quality.check')}</span><span className="th">{tr('quality.before')}</span><span /><span className="th">{tr('quality.after')}</span></div>
          {dB.map((b, i) => {
            const a = dA[i];
            const worseRow = base.demo ? i === 6 : !!worseRows && worseRows.some(w => w.no === a.no);
            const better = !worseRow && (b.fmt !== a.fmt) && RANK[a.result] <= RANK[b.result];
            const ring: CSSProperties = worseRow ? { '--ring': 'var(--bad)' } : better ? { '--ring': 'var(--ok-ink)' } : {};
            const chip = (x: CleanseDcmaRow, extra?: CSSProperties): ReactElement => <span className={'chip ' + (CHIP[x.result] || 'n')} style={{ width: '100%', boxSizing: 'border-box', ...extra }}>{x.result === 'n/c' ? 'n/c' : x.fmt}</span>;
            return (
              <div key={i} className="tr" style={{ gridTemplateColumns: DCOLS, height: 21, padding: '0 14px' }}>
                <span className="code" style={{ color: 'var(--dim)' }}>{i + 1}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{base.demo ? base.dcmaNames[i] : b.name.split(' · ')[0]}</span>
                {chip(b)}<span className="mono" style={{ fontSize: 11, color: 'var(--dim)', textAlign: 'center' }}>→</span>{chip(a, ring)}
              </div>
            );
          })}
          <div style={{ padding: '7px 14px 9px', fontSize: 11, lineHeight: 1.45, color: 'var(--muted)' }}>
            {base.demo ? <><b style={{ color: 'var(--bad-ink)' }}>{base.worseNote[0]}</b> {base.worseNote[1]}</>
              : worseRows && worseRows.length ? <><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.check_get_worse', { v0: worseRows.length > 1 ? 's' : '', v1: worseRows.map(w => w.no).join(', '), v2: worseRows.length > 1 ? '' : 's' })}</b>{' '}{tr('quality.reported_for_review_before_you_write')}</>
                : tr('quality.no_check_gets_worse_with_every_pending')}
          </div>
        </div>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('quality.write_revision')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.accepted_change', { length: accepted.length, v1: accepted.length === 1 ? '' : 's' })}</span></div>
          <div className="cap anq-pad">{tr('quality.accepted_changes_write_a_new_revision')}{' '}<b>{draftName}</b>{' '}{tr('quality.with_a_change_log_its_data_date_stays', { v0: base.demo ? base.dataDate : ctx.meta.dataDate, v1: base.demo ? base.src : base.rev })}</div>
          {!base.demo ? <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px 0', fontSize: 11, color: 'var(--muted)' }}>{tr('quality.cl_rev_label')}
            <Input value={revText} maxLength={40} placeholder={tr('quality.cl_rev_placeholder')} data-testid="cleanse-rev-label" onChange={(e: ChangeEvent<HTMLInputElement>) => setRevText(e.target.value)} style={{ width: 130 }} /></label> : null}
          {done ? <div style={{ margin: '8px 14px 0', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line-2)', background: 'var(--ok-soft)', fontSize: 11, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ok-ink)' }} data-testid="cleanse-written"><b>{tr('quality.cl_written', { label: done.label })}</b><div style={{ flexGrow: 1 }} />
            <button className="btn primary sm" type="button" data-testid="cleanse-export-p6" onClick={exportP6}>{tr('quality.cl_export_p6')}</button></div> : null}
          <div style={{ padding: '8px 14px 0', display: 'flex', flexDirection: 'column' }} data-testid="cleanse-log">
            <div className="tr" style={{ gridTemplateColumns: '50px minmax(0, 1fr) 96px', height: 20, columnGap: 8 }}><span className="th">{tr('quality.rule')}</span><span className="th">{tr('quality.activity_before_after')}</span><span className="th">{tr('quality.by_when')}</span></div>
            {log.map((l, i) => (
              <div key={i} className="tr" style={{ gridTemplateColumns: '50px minmax(0, 1fr) 96px', minHeight: 30, columnGap: 8, fontSize: 11 }}>
                <span className="code">{l.rule}</span><span className="mono" style={{ fontSize: 11, lineHeight: 1.35 }}>{l.id}<br />{l.before ? l.before + ' → ' : ''}{l.after}</span><span className="mono" style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'right', lineHeight: 1.35 }}>{l.by}<br />{fmtStamp(l.at)}</span></div>
            ))}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', borderTop: '1px solid var(--line)' }}>
            <button className="btn ghost sm" type="button" onClick={logDl}>{tr('quality.change_log')}</button><div style={{ flexGrow: 1 }} />
            <button className="btn primary sm" type="button" onClick={() => setConfirm(true)} disabled={!accepted.length} data-testid="cleanse-write">{tr('quality.write_change', { draft: draftName, length: accepted.length, v2: accepted.length === 1 ? '' : 's' })}</button></div>
        </div>
      </div>
      </div>
      {confirm ? <WriteConfirm draft={draftName} n={accepted.length} nCstr={nCstr} who={who} rev={base.demo ? base.src : base.rev} toStore={!ctx.isDemo && !!ctx.store && (ctx.store.rows || []).some(r => r.id === ctx.store!.openId)}
        onCancel={() => setConfirm(false)} onWrite={() => { setConfirm(false); writeDraft(); }} /> : null}
    </div>
  );
}
Cleanse.caption = (ctx: CleanseCtx): ReactElement => <span style={{ fontSize: 12, color: 'var(--muted)' }}>{ctx.isDemo ? CLEANSE.caption : tr('quality.proposal_only_cleansed_draft_accept_or', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}</span>;

/** Write revision confirmation: how many accepted changes, the draft name, where it goes; the source stays as it is. */
export function WriteConfirm({ draft, n, rev, toStore, nCstr = 0, who = '', onCancel, onWrite }: WriteConfirmProps): ReactElement {
  return (
    <button type="button" aria-label={tr('quality.write_confirm_cancel')} onClick={onCancel} style={{ position: 'fixed', inset: 0, background: 'color-mix(in srgb, var(--ink) 35%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, border: 0, padding: 0, cursor: 'pointer' }}>
      {/* taste-ignore U02 dialog click only stops the backdrop dismiss */}
      <div className="panel anq-pop" role="dialog" aria-modal="true" aria-labelledby="cleanse-confirm-title" data-testid="cleanse-confirm" style={{ width: 420, maxWidth: 'calc(100vw - 32px)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--muted)' }} onClick={e => e.stopPropagation()}>
        <b id="cleanse-confirm-title" style={{ fontSize: 13, color: 'var(--text-2)' }}>{tr('quality.write_confirm_title', { draft })}</b>
        <span>{tr('quality.write_confirm_body', { n, rev })}</span>
        {nCstr ? <span data-testid="cleanse-confirm-cstr" style={{ color: 'var(--warn-ink)' }}>{tr('quality.cl_confirm_cstr', { n: nCstr })}</span> : null}
        {who ? <span className="mono" style={{ fontSize: 11 }}>{tr('quality.cl_confirm_by', { who })}</span> : null}
        <span className="mono" style={{ fontSize: 11 }}>{toStore ? tr('quality.write_confirm_to_version') : tr('quality.write_confirm_to_file')}</span>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button className="btn ghost sm" type="button" onClick={onCancel}>{tr('quality.write_confirm_cancel')}</button>
          <button className="btn primary sm" type="button" data-testid="cleanse-confirm-write" onClick={onWrite} autoFocus>{tr('quality.write_confirm_ok', { n })}</button>
        </div>
      </div>
    </button>
  );
}
