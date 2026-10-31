import React, { useEffect, useMemo, useRef, useState } from 'react';
import './quality.css';
import { CLEANSE } from '../../../analysis/quality/demo.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { RULES, LAG_WD, LOCAL_USER, proposeCleanse, applyProposals, scoreProject, gainsOf, gainsBatch, gainKey, resolveAll, contractIdsOf, identityOf, stamp, fmtStamp, revisionLabel, worse, logCsv, sourceKey, cleanseRecords, saveCleanseRecords } from '../../../analysis/quality/cleanse.js';
import { download } from '../../../analysis/quality/xlsx.js';
import { serializeProject, latestCutoff } from '../../../projects/store.js';
import { readAccount } from '../../../projects/account.js';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { forgetRevisions, projectKey } from '../forensics/useRevisions.js';
import { schemeOf } from './Metrics.jsx';
import { thresholdsOf } from './Quality.jsx';
import { tr } from '../../../i18n/index.js';

// Assurance · Cleanse (Cleanse.dc.html, F19): rules → proposals → accept or reject per row → draft revision with a change log.
// Proposal-only: the open project is never modified.
const CHIP = { pass: 'p', warn: 'w', fail: 'f' };
const RANK = { pass: 0, warn: 1, fail: 2 };
const PCOLS = '76px minmax(0, 1fr) 34px 156px';
const DCOLS = '18px minmax(0, 1fr) 62px 12px 62px';
const SHORT_RULE = { open: 'logic', leads: 'lead', lags: 'lag', hard: 'constr.', float: 'float', dur: 'split', redundant: 'redund.', reverse: 'reverse' };
const f1 = v => (v == null ? '—' : v.toFixed(1));
const sg = v => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1));

export default function Cleanse({ ctx }) {
  const bag = ((ctx.an && ctx.an.quality) || {}).cleanse || {};
  const [local, setLocal] = useState(null); // demo decisions stay on screen only
  const [view, setView] = useState('all');
  const [runN, setRunN] = useState(0);
  const [confirm, setConfirm] = useState(false); // Write revision confirmation
  const [who, setWho] = useState(LOCAL_USER); // accepted by: the signed-in account, else the labelled local user
  const [revText, setRevText] = useState(''); // optional label of the new revision, e.g. REV08C
  const [done, setDone] = useState(null); // the revision just written: offers the Export to P6 step
  const [, setGTick] = useState(0);
  const gains = useRef(new Map());
  useEffect(() => { let live = true; if (!ctx.isDemo) readAccount({}).then(a => { if (live) setWho(identityOf(a)); }).catch(() => {}); return () => { live = false; }; }, [ctx.isDemo]);
  const off = new Set(bag.off || []);
  const opts = { lagWd: LAG_WD, hardAll: false, ...(bag.opts || {}) };
  const tweaks = bag.tweaks || {};
  const decisions = ctx.isDemo ? local || CLEANSE.decisions : bag.decisions || {};
  const src = ctx.isDemo || !ctx.project ? null : sourceKey(ctx.project, ctx.meta.rev);
  // decisions keep the fingerprint they were first made on; a fresh set (or Re-run) takes the current one
  const put = patch => (ctx.isDemo ? null : ctx.setAn('quality', { cleanse: { ...bag, src: Object.keys(decisions).length ? bag.src || src : src, ...patch } }));
  const stale = !!(src && bag.src && bag.src !== src && Object.keys(decisions).length);
  const scheme = schemeOf(ctx);
  const T = thresholdsOf(ctx.project);

  const base = useMemo(() => {
    if (ctx.isDemo) return { demo: true, ...CLEANSE };
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const rules = new Set(RULES.map(r => r.key).filter(k => !off.has(k)));
    // contract milestones (the EoT register's rows, Data-tab flags, the contract flag) keep every constraint
    let contractIds; try { contractIds = contractIdsOf(loadRegister(projectKey(ctx), ctx.project, ctx.startDate), ctx.project); } catch { contractIds = contractIdsOf(null, ctx.project); }
    const r = proposeCleanse(ctx.project, ctx.cpm, { rules, startDate: ctx.startDate, floatWd: T.floatWd, durWd: T.durWd, lagWd: opts.lagWd, hardAll: !!opts.hardAll, contractIds });
    const b = scoreProject(ctx.project, scheme, T);
    gains.current = new Map();
    return { ...r, before: b.composite, dcmaB: b.dcma, rev: ctx.meta.rev, draft: tr('quality.cleansed_draft', { rev: ctx.meta.rev }), caption: `Proposal-only · ${ctx.meta.rev} ${ctx.meta.dataDate} → draft · Accept or Reject per row` };
  }, [ctx.isDemo, ctx.project, ctx.cpm, JSON.stringify([...off]), JSON.stringify(scheme), JSON.stringify(T), JSON.stringify(opts), runN]);

  // The planner's picks and split edits resolve into the proposals that are scored, accepted and written.
  const eff = useMemo(() => (base.blocked || base.demo ? [] : resolveAll(base.props, tweaks)), [base, JSON.stringify(tweaks)]);
  // Gains: the first GAIN_CAP are scored now; the rest fill in chunk by chunk so a long list never freezes the page.
  useMemo(() => { if (!base.blocked && !base.demo) gainsOf(ctx.project, eff, scheme, T, base.before, { cache: gains.current }); }, [eff]);
  useEffect(() => {
    if (base.blocked || base.demo) return undefined;
    let dead = false;
    gainsBatch(ctx.project, eff, scheme, T, base.before, { cache: gains.current, onChunk: () => { if (!dead) setGTick(n => n + 1); }, cancelled: () => dead });
    return () => { dead = true; };
  }, [eff]);
  const list = base.blocked ? [] : base.demo ? base.props : eff.map(p => ({ ...p, gain: gains.current.get(gainKey(p)) }));
  const ruleGain = base.demo ? base.ruleGain : Object.fromEntries(RULES.map(x => { const g2 = list.filter(p => p.rule === x.key).map(p => p.gain); return [x.key, !g2.length ? '—' : g2.some(v => v === undefined) ? '…' : g2.every(v => v != null) ? sg(g2.reduce((a, v) => a + v, 0)) : '—']; }));

  const st = id => (decisions[id] && decisions[id].st) || 'pending';
  const scored = useMemo(() => {
    if (base.blocked || base.demo) return null;
    const acc = eff.filter(p => st(p.id) === 'accepted'), pend = eff.filter(p => st(p.id) !== 'rejected');
    const A = acc.length ? scoreProject(applyProposals(ctx.project, acc).project, scheme, T) : { composite: base.before };
    const all = applyProposals(ctx.project, pend);
    const Z = scoreProject(all.project, scheme, T);
    return { acc: A.composite, after: Z.composite, dcmaA: Z.dcma };
  }, [base, eff, JSON.stringify(decisions)]);

  if (base.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="cleanse-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_cleansed_circular_logic')}</b>{' '}{tr('quality.break_the_loop_first_no_rule_runs_on_a', { v0: base.blocked.ids.join(' → '), v1: base.blocked.ids[0] })}</div></div>;
  }

  // every decision keeps who made it and an ISO timestamp (with the year): that is the change log's "accepted by" and "when"
  const decide = (id, s) => {
    const next = { ...decisions };
    if (s) next[id] = { st: s, at: stamp(), by: who }; else delete next[id];
    if (ctx.isDemo) setLocal(next); else put({ decisions: next });
  };
  // Decide every pending proposal at once, or only those of one rule.
  const bulk = (to, rule) => { const next = { ...decisions }; for (const p of list) if (st(p.id) === 'pending' && (!rule || p.rule === rule)) next[p.id] = { st: to, at: stamp(), by: who }; ctx.isDemo ? setLocal(next) : put({ decisions: next }); };
  const rejectAll = () => bulk('rejected');
  const toggleRule = k => { if (ctx.isDemo) return ctx.toast(tr('quality.demo_project_rules_run_on_your_own')); const n = new Set(off); n.has(k) ? n.delete(k) : n.add(k); put({ off: [...n] }); };
  const tweak = (id, patch) => { if (!ctx.isDemo) put({ tweaks: { ...tweaks, [id]: { ...(tweaks[id] || {}), ...patch } } }); };
  const tv = (id, k, d) => (tweaks[id] && tweaks[id][k] != null ? tweaks[id][k] : d);
  const setOpt = patch => { if (ctx.isDemo) return ctx.toast(tr('quality.demo_project_rules_run_on_your_own')); put({ opts: { ...opts, ...patch } }); };

  const before = base.before, acc = base.demo ? base.accepted : scored.acc, after = base.demo ? base.after : scored.after;
  const rejGain = list.filter(p => st(p.id) === 'rejected').reduce((a, p) => a + (p.gain || 0), 0);
  const counts = { accepted: 0, rejected: 0, pending: 0 };
  for (const p of list) counts[st(p.id)]++;
  const shown = list.filter(p => view === 'all' || (view === 'pending' ? st(p.id) === 'pending' : st(p.id) !== 'pending'));
  const accepted = list.filter(p => st(p.id) === 'accepted');
  const nCstr = accepted.filter(p => p.rule === 'hard').length;
  const ruleName = k => (RULES.find(r => r.key === k) || {}).name || k;
  // the change log: before and after kept apart, accepted by, when (ISO) — shown and exported from the same rows
  const log = base.demo ? (local ? accepted.map(p => ({ rule: SHORT_RULE[p.rule], id: p.title.split(' ')[0], before: '', after: p.detail, by: 'SM', at: decisions[p.id].at })) : base.log)
    : applyProposals(ctx.project, accepted).log.map(x => ({ rule: SHORT_RULE[x.rule] || x.rule, ruleName: ruleName(x.rule), id: x.id, before: x.before, after: x.after, by: (decisions[x.pid] || {}).by || LOCAL_USER, at: (decisions[x.pid] || {}).at || '' }));
  const dB = base.demo ? base.dcmaBefore : base.dcmaB.rows, dA = base.demo ? base.dcmaAfter : scored.dcmaA.rows;
  const worseRows = base.demo ? null : worse(base.dcmaB, scored.dcmaA);
  const W = v => Math.max(0, Math.min(100, v || 0));
  const label = revisionLabel(revText);
  const draftName = label || base.draft;

  // A saved project gets the draft as a new version in the Projects store; an unsaved file downloads it.
  const writeDraft = async () => {
    if (ctx.isDemo) return ctx.toast(tr('quality.demo_project_drafts_write_on_your_own'));
    if (stale) return ctx.toast(tr('quality.cleanse_stale_title'));
    if (!accepted.length) return ctx.toast(tr('quality.nothing_accepted_no_revision_is_written'));
    const { project, log: applied, skipped } = applyProposals(ctx.project, accepted);
    const row = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store.openId), c = row && latestCutoff(row);
    const skipTxt = skipped.length ? ' · ' + tr('quality.cl_skipped', { n: skipped.length }) : '';
    if (c) {
      try {
        const nv = await ctx.store.api.saveVersion(c.id, { project, startDate: ctx.startDate, ...(label ? { label } : {}), notes: 'cleanse draft · ' + applied.length + ' change' + (applied.length === 1 ? '' : 's') + ' · accepted by ' + who + ' · source ' + (ctx.meta.rev || '') + ' unchanged' });
        saveCleanseRecords(ctx.store.api, nv.id, cleanseRecords(list, decisions, applied, { rev: ctx.meta.rev || '', key: src, version: c.id }));
        forgetRevisions(ctx.project); await ctx.store.reload();
        setDone({ cid: nv.id, pid: row.id, label: nv.label });
        return ctx.toast(tr('quality.draft_saved_as_version', { label: nv.label, length: applied.length, v1: applied.length === 1 ? '' : 's' }) + skipTxt);
      } catch (err) { return ctx.toast(err.message); }
    }
    const name = (ctx.meta.name || 'project').replace(/\W+/g, '-') + (label ? '-' + label.replace(/\W+/g, '-') : '');
    download(name + '-cleansed-draft.json', serializeProject({ ...project, name: (project.name || 'Project') + ' · ' + (label || tr('quality.cl_cleansed_draft_name')) }), 'application/json');
    ctx.toast(tr('quality.draft_downloaded_change_source_left', { length: applied.length, v1: applied.length === 1 ? '' : 's' }) + skipTxt);
  };
  const logDl = () => download((ctx.meta.name || 'project').replace(/\W+/g, '-') + '-cleanse-log.csv', logCsv(log), 'text/csv');
  // after the write: P6 export of the new version (the Projects store's Export to P6 dialog), else the Projects tab
  const exportP6 = () => { if (!done) return; if (ctx.store && ctx.store.exportXer) ctx.store.exportXer(done.cid, done.pid); else ctx.go('projects'); };

  return (
    <div className="anq" data-testid="cleanse-screen" style={{ display: 'grid', gridTemplateColumns: '392px minmax(0, 1fr) 372px', gap: 10, minHeight: 0 }}>
      {stale ? (
        <div className="panel" style={{ gridColumn: '1 / -1', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--muted)', borderColor: 'var(--warn)' }} data-testid="cleanse-stale">
          <b style={{ color: '#9A5B12' }}>{tr('quality.cleanse_stale_title')}</b><span>{tr('quality.cleanse_stale_body', { n: Object.keys(decisions).length })}</span><div style={{ flexGrow: 1 }} />
          <button className="btn ink sm" type="button" onClick={() => { put({ decisions: {}, src }); setRunN(n => n + 1); }}>{tr('quality.cleanse_stale_rerun')}</button>
        </div>
      ) : null}
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('quality.cleanse_rules')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.on_rules', { v0: base.demo ? base.src : base.rev, length: RULES.length })}</span><div style={{ flexGrow: 1 }} />
          <button className="btn ink sm" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(ctx.isDemo ? tr('quality.demo_project_cleanse_runs_on_your_own') : tr('quality.cleanse_re_run_proposals', { length: list.length })); }}>{tr('quality.run_cleanse')}</button></div>
        <div style={{ padding: '10px 14px 12px', display: 'flex', flexDirection: 'column', gap: 7, borderBottom: '1px solid var(--line)' }}>
          <span className="lbl">{tr('quality.projected_score_scheme_composite')}</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }} data-testid="cleanse-projected">
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: -0.5, color: 'var(--muted)' }}>{f1(before)}</span><span className="mono" style={{ fontSize: 14, color: 'var(--dim)' }}>→</span>
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: -0.5, color: 'var(--ok-ink)' }}>{f1(after)}</span>
            <span className="mono" style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.35 }}>{tr('quality.before_after')}<br />{tr('quality.if_every_pending_one_is_accepted')}</span></div>
          <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--card-2)' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: W(before) + '%', borderRadius: '4px 0 0 4px', background: 'var(--line-2)' }} />
            <div style={{ position: 'absolute', left: W(before) + '%', top: 0, bottom: 0, width: W(acc - before) + '%', background: 'var(--ok)' }} />
            <div style={{ position: 'absolute', left: W(Math.max(acc, before)) + '%', top: 0, bottom: 0, width: W(after - Math.max(acc, before)) + '%', background: 'repeating-linear-gradient(135deg, #9CC0AA 0px, #9CC0AA 3px, #D5E4D9 3px, #D5E4D9 6px)' }} /></div>
          <div className="mono" style={{ display: 'flex', gap: 12, fontSize: 10, color: 'var(--muted)' }}><span><b style={{ color: 'var(--ok-ink)' }}>■</b>{' '}{tr('quality.accepted', { v0: f1(acc) })}</span><span><b style={{ color: '#9CC0AA' }}>■</b>{' '}{tr('quality.pending_2', { v0: sg(after - acc) })}</span><span style={{ color: 'var(--muted)' }}>{tr('quality.rejected', { v0: f1(rejGain) })}</span></div>
        </div>
        <div style={{ padding: '7px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }} data-testid="cleanse-opts">
          <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--muted)' }}>{tr('quality.cl_opt_lag')}
            <input className="inp" type="number" min={0} max={99} value={opts.lagWd} data-testid="cleanse-opt-lag" style={{ width: 52, height: 22 }} onChange={e => { const n = Math.round(+e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 99) setOpt({ lagWd: n }); }} /></label>
          <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--muted)', cursor: 'pointer' }}>
            <input type="checkbox" checked={!!opts.hardAll} data-testid="cleanse-opt-hard" onChange={e => setOpt({ hardAll: e.target.checked })} />{tr('quality.cl_opt_hard_all')}</label>
        </div>
        <div className="tr" style={{ gridTemplateColumns: '12px minmax(0, 1fr) 40px 44px', height: 22, padding: '0 14px' }}><span /><span className="th">{tr('quality.rule_proposes')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.found')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.gain')}</span></div>
        {RULES.map(r => {
          const n = base.found[r.key] || 0, g = r.report ? null : ruleGain[r.key] || '—';
          const pendN = list.filter(p => p.rule === r.key && st(p.id) === 'pending').length;
          return (
            <div key={r.key} className="tr" style={{ gridTemplateColumns: '12px minmax(0, 1fr) 40px 44px', padding: '6px 14px', height: 'auto', minHeight: 44, boxSizing: 'border-box' }} data-testid={'cleanse-rule-' + r.key}>
              <span className={'cb' + (off.has(r.key) ? '' : ' on')} onClick={() => toggleRule(r.key)} style={{ cursor: 'pointer' }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, whiteSpace: 'normal', overflow: 'visible' }}><b style={{ fontSize: 12, fontWeight: 600 }}>{r.name}</b><span className="code" style={{ fontSize: 10, lineHeight: 1.35 }}>{(base.ruleDesc && base.ruleDesc[r.key]) || r.desc}</span>
                {pendN && !r.report ? <span style={{ display: 'flex', gap: 10 }} data-testid={'cleanse-bulk-' + r.key}>
                  <button type="button" className="lnk m" style={{ fontSize: 10, color: 'var(--ok-ink)' }} onClick={() => bulk('accepted', r.key)}>{tr('quality.accept_all_n', { n: pendN })}</button>
                  <button type="button" className="lnk m" style={{ fontSize: 10, color: 'var(--muted)' }} onClick={() => bulk('rejected', r.key)}>{tr('quality.reject_all_n', { n: pendN })}</button>
                </span> : null}</span>
              <span className="mono" style={{ fontSize: 13, fontWeight: 600, textAlign: 'right', ...(n ? {} : { color: 'var(--dim)' }) }}>{n}</span>
              {r.report ? <span className="mono" style={{ fontSize: 9.5, color: 'var(--bad-ink)', textAlign: 'right', lineHeight: 1.2 }}>{tr('quality.report')}<br />{tr('quality.only')}</span>
                : <span className="mono" style={{ fontSize: 11.5, textAlign: 'right', ...(!n || g === '—' ? { color: '#A3A3A3' } : /^\+/.test(g) ? { fontWeight: 600, color: '#2F6B4F' } : { fontWeight: 600, color: '#6B6B6B' }) }}>{n ? g : '—'}</span>}
            </div>
          );
        })}
        <div style={{ flexGrow: 1 }} />
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--line)', fontSize: 10.5, lineHeight: 1.45, color: 'var(--muted)' }}>{base.demo ? base.note : tr('quality.gains_move_only_when_a_check_changes')}</div>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('quality.proposals')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.accepted_rejected_pending', { length: list.length, accepted: counts.accepted, rejected: counts.rejected, pending: counts.pending })}</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{[['all', tr('quality.all')], ['pending', tr('quality.pending')], ['decided', tr('quality.decided')]].map(([k, t]) => <button key={k} type="button" className={'pill' + (view === k ? ' on' : '')} onClick={() => setView(k)}>{t}</button>)}</div></div>
        <div style={{ overflow: 'auto', minHeight: 0 }}>
          {shown.map(p => {
            const s = st(p.id);
            return (
              <div key={p.id} className="tr" style={{ gridTemplateColumns: PCOLS, padding: '6px 14px', height: 'auto', minHeight: 46, boxSizing: 'border-box', ...(s === 'rejected' ? { background: '#F7F2E6' } : s === 'accepted' ? { background: '#F1F4EC' } : {}) }} data-testid="cleanse-prop">
                <span className="tag" style={{ height: 19, padding: '0 7px', fontSize: 9, justifyContent: 'center' }}>{p.tag}</span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, whiteSpace: 'normal', overflow: 'visible' }}><b style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</b><span className="code" style={{ fontSize: 10.5, color: 'var(--text-2)' }}>{p.detail}</span>
                  {p.candidates && p.candidates.length > 1 ? (
                    <select className="inp" aria-label={tr('quality.cl_choose_one')} data-testid="cleanse-pick" disabled={s !== 'pending'} value={p.pick || p.candidates[0].id} onChange={e => tweak(p.id, { pick: e.target.value })} style={{ height: 22, fontSize: 10.5, maxWidth: '100%', marginTop: 2 }}>
                      {p.candidates.map(c => <option key={c.id} value={c.id}>{c.id} {c.name}{c.why ? ' · ' + c.why : ''}</option>)}
                    </select>) : null}
                  {p.change && p.change.op === 'split' ? (
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 2 }} data-testid="cleanse-split">
                      <input className="inp" type="number" min={1} max={p.change.dur - 1} aria-label={tr('quality.cl_split_first')} title={tr('quality.cl_split_first')} disabled={s !== 'pending'} value={tv(p.id, 'first', p.change.first)} onChange={e => tweak(p.id, { first: e.target.value })} style={{ width: 52, height: 22, fontSize: 10.5 }} />
                      <input className="inp" aria-label={tr('quality.cl_split_name_a')} title={tr('quality.cl_split_name_a')} disabled={s !== 'pending'} value={tv(p.id, 'nameA', p.change.nameA)} onChange={e => tweak(p.id, { nameA: e.target.value })} style={{ width: 130, height: 22, fontSize: 10.5 }} />
                      <input className="inp" aria-label={tr('quality.cl_split_name_b')} title={tr('quality.cl_split_name_b')} disabled={s !== 'pending'} value={tv(p.id, 'nameB', p.change.nameB)} onChange={e => tweak(p.id, { nameB: e.target.value })} style={{ width: 130, height: 22, fontSize: 10.5 }} />
                    </span>) : null}</span>
                <span className="mono" style={{ fontSize: 11, fontWeight: 600, textAlign: 'right', color: s === 'rejected' || !(p.gain > 0) ? '#6B6B6B' : '#2F6B4F' }}>{p.gain === undefined && !base.demo ? '…' : p.gain == null ? '—' : f1(p.gain) === '0.0' ? '0.0' : sg(p.gain)}</span>
                <span style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', alignItems: 'center' }}>
                  {s === 'pending' ? <><button className="btn primary sm" type="button" onClick={() => decide(p.id, 'accepted')}>{tr('quality.accept')}</button><button className="btn ghost sm" type="button" onClick={() => decide(p.id, 'rejected')}>{tr('quality.reject')}</button></>
                    : <><span className={'tag ' + (s === 'accepted' ? 'ok' : 'bad')} style={{ height: 20 }}><span className="dot" />{s}</span><button className="btn ghost sm" type="button" onClick={() => decide(p.id, null)}>{tr('quality.undo')}</button></>}
                </span>
              </div>
            );
          })}
          {view !== 'pending' ? base.excluded.map(x => (
            <div key={'x' + x.id} className="tr" style={{ gridTemplateColumns: PCOLS, padding: '0 14px', height: 28, background: 'var(--card)', color: 'var(--muted)' }}>
              <span className="tag" style={{ height: 19, padding: '0 7px', fontSize: 9, justifyContent: 'center', borderStyle: 'dashed' }}>{tr('quality.excluded')}</span>
              <span style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.id} {x.name} · <span className="code" style={{ color: 'var(--muted)' }}>{x.text}</span></span><span />
              <span className="mono" style={{ fontSize: 10, textAlign: 'right' }}>{x.why}</span></div>
          )) : null}
          {base.neg ? (
            <div style={{ display: 'grid', gridTemplateColumns: '76px minmax(0, 1fr)', columnGap: 10, alignItems: 'center', padding: '7px 14px', background: '#FBEDE7', borderBottom: '1px solid var(--line)' }} data-testid="cleanse-neg">
              <span className="tag bad" style={{ height: 19, padding: '0 7px', fontSize: 9, justifyContent: 'center' }}>{tr('quality.neg_float')}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><b style={{ fontSize: 12, fontWeight: 600 }}>{base.neg.title}</b><span className="code" style={{ fontSize: 10.5, color: 'var(--text-2)' }}>{base.neg.detail}</span></span></div>
          ) : null}
          {!list.length && !base.neg ? <div style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_rule_finds_anything_to_propose_on')}</div> : null}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--muted)' }}><span>{tr('quality.every_change_is_proposed_nothing_is')}</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" onClick={rejectAll} disabled={!counts.pending}>{tr('quality.reject_all_pending')}</button></div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }} data-testid="cleanse-dcma">
          <div className="ph"><span className="lbl">{tr('quality.dcma_before_after')}</span><span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('quality.all_pending_accepted', { v0: base.demo ? base.src : base.rev, draft: base.draft })}</span></div>
          <div className="tr" style={{ gridTemplateColumns: DCOLS, height: 22, padding: '0 14px' }}><span className="th">#</span><span className="th">{tr('quality.check')}</span><span className="th">{tr('quality.before')}</span><span /><span className="th">{tr('quality.after')}</span></div>
          {dB.map((b, i) => {
            const a = dA[i];
            const worseRow = base.demo ? i === 6 : worseRows.some(w => w.no === a.no);
            const better = !worseRow && (b.fmt !== a.fmt) && RANK[a.result] <= RANK[b.result];
            const ring = worseRow ? { boxShadow: '0 0 0 1.5px #B63A20' } : better ? { boxShadow: '0 0 0 1.5px #2F6B4F' } : {};
            const chip = (x, extra) => <span className={'chip ' + (CHIP[x.result] || 'n')} style={{ width: '100%', boxSizing: 'border-box', ...extra }}>{x.result === 'n/c' ? 'n/c' : x.fmt}</span>;
            return (
              <div key={i} className="tr" style={{ gridTemplateColumns: DCOLS, height: 21, padding: '0 14px' }}>
                <span className="code" style={{ color: 'var(--dim)' }}>{i + 1}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{base.demo ? base.dcmaNames[i] : b.name.split(' · ')[0]}</span>
                {chip(b)}<span className="mono" style={{ fontSize: 10, color: 'var(--dim)', textAlign: 'center' }}>→</span>{chip(a, ring)}
              </div>
            );
          })}
          <div style={{ padding: '7px 14px 9px', fontSize: 10.5, lineHeight: 1.45, color: 'var(--muted)' }}>
            {base.demo ? <><b style={{ color: 'var(--bad-ink)' }}>{base.worseNote[0]}</b> {base.worseNote[1]}</>
              : worseRows.length ? <><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.check_get_worse', { v0: worseRows.length > 1 ? 's' : '', v1: worseRows.map(w => w.no).join(', '), v2: worseRows.length > 1 ? '' : 's' })}</b>{' '}{tr('quality.reported_for_review_before_you_write')}</>
                : tr('quality.no_check_gets_worse_with_every_pending')}
          </div>
        </div>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('quality.write_revision')}</span><span style={{ fontSize: 11.5, color: '#6B6B6B' }}>{tr('quality.accepted_change', { length: accepted.length, v1: accepted.length === 1 ? '' : 's' })}</span></div>
          <div style={{ margin: '9px 14px 0', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--card)', fontSize: 11, lineHeight: 1.45, color: 'var(--text-2)' }}>{tr('quality.accepted_changes_write_a_new_revision')}{' '}<b>{draftName}</b>{' '}{tr('quality.with_a_change_log_its_data_date_stays', { v0: base.demo ? base.dataDate : ctx.meta.dataDate, v1: base.demo ? base.src : base.rev })}</div>
          {!base.demo ? <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px 0', fontSize: 10.5, color: 'var(--muted)' }}>{tr('quality.cl_rev_label')}
            <input className="inp" value={revText} maxLength={40} placeholder={tr('quality.cl_rev_placeholder')} data-testid="cleanse-rev-label" onChange={e => setRevText(e.target.value)} style={{ height: 22, fontSize: 11, width: 130 }} /></label> : null}
          {done ? <div style={{ margin: '8px 14px 0', padding: '7px 10px', borderRadius: 8, border: '1px solid #B9D3C2', background: '#EEF5F0', fontSize: 11, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ok-ink)' }} data-testid="cleanse-written"><b>{tr('quality.cl_written', { label: done.label })}</b><div style={{ flexGrow: 1 }} />
            <button className="btn primary sm" type="button" data-testid="cleanse-export-p6" onClick={exportP6}>{tr('quality.cl_export_p6')}</button></div> : null}
          <div style={{ padding: '8px 14px 0', display: 'flex', flexDirection: 'column' }} data-testid="cleanse-log">
            <div className="tr" style={{ gridTemplateColumns: '50px minmax(0, 1fr) 96px', height: 20, columnGap: 8 }}><span className="th">{tr('quality.rule')}</span><span className="th">{tr('quality.activity_before_after')}</span><span className="th">{tr('quality.by_when')}</span></div>
            {log.map((l, i) => (
              <div key={i} className="tr" style={{ gridTemplateColumns: '50px minmax(0, 1fr) 96px', minHeight: 30, columnGap: 8, fontSize: 10.5 }}>
                <span className="code">{l.rule}</span><span className="mono" style={{ fontSize: 10, lineHeight: 1.35 }}>{l.id}<br />{l.before ? l.before + ' → ' : ''}{l.after}</span><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)', textAlign: 'right', lineHeight: 1.35 }}>{l.by}<br />{fmtStamp(l.at)}</span></div>
            ))}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', borderTop: '1px solid var(--line)' }}>
            <button className="btn ghost sm" type="button" onClick={logDl}>{tr('quality.change_log')}</button><div style={{ flexGrow: 1 }} />
            <button className="btn primary sm" type="button" onClick={() => setConfirm(true)} disabled={!accepted.length} data-testid="cleanse-write">{tr('quality.write_change', { draft: draftName, length: accepted.length, v2: accepted.length === 1 ? '' : 's' })}</button></div>
        </div>
      </div>
      {confirm ? <WriteConfirm draft={draftName} n={accepted.length} nCstr={nCstr} who={who} rev={base.demo ? base.src : base.rev} toStore={!ctx.isDemo && !!ctx.store && (ctx.store.rows || []).some(r => r.id === ctx.store.openId)}
        onCancel={() => setConfirm(false)} onWrite={() => { setConfirm(false); writeDraft(); }} /> : null}
    </div>
  );
}
Cleanse.caption = ctx => <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{ctx.isDemo ? CLEANSE.caption : tr('quality.proposal_only_cleansed_draft_accept_or', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}</span>;

/** Write revision confirmation: how many accepted changes, the draft name, where it goes; the source stays as it is. */
export function WriteConfirm({ draft, n, rev, toStore, nCstr = 0, who = '', onCancel, onWrite }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(31,42,36,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} onClick={onCancel}>
      <div className="panel" role="dialog" aria-modal="true" aria-labelledby="cleanse-confirm-title" data-testid="cleanse-confirm" style={{ width: 420, maxWidth: 'calc(100vw - 32px)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--muted)' }} onClick={e => e.stopPropagation()}>
        <b id="cleanse-confirm-title" style={{ fontSize: 13, color: '#171717' }}>{tr('quality.write_confirm_title', { draft })}</b>
        <span>{tr('quality.write_confirm_body', { n, rev })}</span>
        {nCstr ? <span data-testid="cleanse-confirm-cstr" style={{ color: '#9A5B12' }}>{tr('quality.cl_confirm_cstr', { n: nCstr })}</span> : null}
        {who ? <span className="mono" style={{ fontSize: 10.5 }}>{tr('quality.cl_confirm_by', { who })}</span> : null}
        <span className="mono" style={{ fontSize: 10.5 }}>{toStore ? tr('quality.write_confirm_to_version') : tr('quality.write_confirm_to_file')}</span>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button className="btn ghost sm" type="button" onClick={onCancel}>{tr('quality.write_confirm_cancel')}</button>
          <button className="btn primary sm" type="button" data-testid="cleanse-confirm-write" onClick={onWrite} autoFocus>{tr('quality.write_confirm_ok', { n })}</button>
        </div>
      </div>
    </div>
  );
}
