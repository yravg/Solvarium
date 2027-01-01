// F86 Skills (PlanLab parity: SKL-001..006, SKL-010..012, AST-008, AGT-005, AGT-020, AGT-021). Skills are wiki pages (logic/skills.js, wiki.js); their code runs
// only in the sandbox worker (logic/skillSandbox.js). The skill returns a change set; this window shows it and applies only the priority order, on the
// user's click, through app.order + runLevel. Routines (logic/routines.js) stop at their approval boundary; the research loop (logic/researchLoop.js)
// returns a proposal and never applies it.
import React from 'react';
import { Btn, Chip, Sec, Tabs } from './c04kit.tsx';
import { loadWiki, saveWiki, getPage } from '../logic/wiki.ts';
import * as K from '../logic/skills.ts';
import { approvalError } from '../logic/approve.ts';
import * as R from '../logic/routines.ts';
import { runSkill, DEFAULT_BUDGET_MS } from '../logic/skillSandbox.ts';
import { runResearch, planExperiments } from '../logic/researchLoop.ts';
import { runHealth, dcmaSummary, dcmaCounts } from '../../agent/dcma.js';
import { auditOrg } from '../../projects/auditLog.ts';
import { orgRequest, collabClient } from '../logic/collab.ts';
import F86Lab from './F86Lab.tsx';
import { summaryOf } from '../logic/boardsSkills.ts';
import { openCount, emptyState } from '../../alerts/store.ts';
import { RISK_KIND } from '../../analysis/risk/register.ts';
import { bestEffort } from '../../util/safe.js';
import { finishDayOf } from '../../util/finishDay.js';
import { addStrings } from '../../i18n/index.js';
import boards from '../../i18n/ws/boards.json' with { type: 'json' };
import type { WinApi, WinWindowProps } from './winApi.ts';

addStrings(boards);

const me = { type: 'human', name: 'user' };
const nowIso = () => new Date().toISOString();

export default function F86Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app;
  const [w] = React.useState(() => loadWiki());
  const [, bump] = React.useReducer((n: any) => n + 1, 0);
  const touch = () => { saveWiki(w); bump(); };
  const [tab, setTab] = React.useState((props && props.tab) || 'lib');
  const [selId, setSelId] = React.useState<any>(null);
  const [msg, setMsg] = React.useState('');
  const list = K.skills(w), sel = selId ? getPage(w, selId) : null;
  const project = api.project();

  // ---- library
  const [code, setCode] = React.useState(''), [cfg, setCfg] = React.useState('');
  const pick = (p: any) => { setSelId(p.id); setCode(p.skill.code); setCfg(JSON.stringify(p.skill.config, null, 1)); setMsg(''); };
  const seed = () => { K.seedExampleSkill(w, nowIso()); touch(); };
  const saveVersion = () => {
    let config; try { config = JSON.parse(cfg || '{}'); } catch { setMsg(t('ws.skl.bad_json')); return; }
    try { const p = K.saveSkillVersion(w, sel.id, { code, config }, me, nowIso()); touch(); setMsg(t('ws.skl.saved', { v: p.skill.version })); } catch (e) { setMsg(t('ws.kb.err', { error: (e as any).message })); }
  };
  const lint = sel ? K.lintHardCoded(code, project) : [];

  // ---- run in the sandbox
  const [budget, setBudget] = React.useState(DEFAULT_BUDGET_MS / 1000);
  const [live, setLive] = React.useState<any>(null), [out, setOut] = React.useState<any>(null), runRef = React.useRef<any>(null);
  const exec = async (page: any, onBest?: any) => {
    const run = runSkill({ code: page.skill.code, project, config: page.skill.config, budgetMs: budget * 1000 }, { onBest });
    runRef.current = run; const r = await run.promise; runRef.current = null; return r;
  };
  const go = async () => {
    if (!sel) return; setOut(null); setLive('...');
    const r = await exec(sel, (b: any) => setLive(b && b.changeSet ? b.changeSet.makespanWd + ' wd' : '...'));
    setLive(null); setOut({ r, skill: sel.title });
    K.logRun(w, sel.id, { status: r.status, ms: r.elapsedMs, budgetMs: budget * 1000, total: r.result && r.result.breakdown ? r.result.breakdown.total : null, engine: r.result && r.result.engine, project: (app.state && app.state.projectName) || null, proposals: r.proposals.length }, nowIso());
    touch();
  };
  const applyOrder = (order: any) => { app.order = order.slice(); app.runLevel(false); setMsg(t('ws.skl.applied')); bump(); };

  // ---- routines
  const [rt, setRt] = React.useState({ name: '', trigger: 'cadence', cadence: 'weekly', steps: 'health_check, run_skill', tier: 'T1' });
  const [rtOut, setRtOut] = React.useState<any>(null);
  const routineExec = async (tool: any) => {
    if (tool === 'health_check') { const s = dcmaSummary(runHealth(project, api.cpm())); return s; }
    if (tool === 'cpm') return { finish: api.cpm() && api.cpm().makespanWd };
    if (tool === 'run_skill') { const p = list[0]; if (!p) throw new Error(t('ws.skl.none')); const r = await exec(p); return { status: r.status }; }
    throw new Error('no executor for ' + tool);
  };
  const addRoutine = () => {
    try { const r = R.makeRoutine({ id: 'rt' + (++w.seq), name: rt.name, trigger: rt.trigger, cadence: rt.trigger === 'cadence' ? rt.cadence : null, maxTier: rt.tier, steps: rt.steps.split(',').map((s: any) => s.trim()).filter(Boolean).map((tool: any) => ({ tool })) }); w.routines.push(r); touch(); setRt({ ...rt, name: '' }); setMsg(''); }
    catch (e) { setMsg(t('ws.skl.rt_bad', { error: (e as any).message })); }
  };
  // ENG-004: trigger events of the organisation's server (cron, a saved version, an inbound mail) start the routines whose trigger matches; each routine still
  // stops at its approval tier (runRoutine), so a trigger can never apply more than its routine may.
  const client = React.useMemo(() => (props && props.client) || (auditOrg() != null ? collabClient(orgRequest(), auditOrg()) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const runWaiting = async () => {
    const r = await client.triggers();
    if (!r.ok) return setMsg(t('ws.skl.trig_fail', { error: r.error }));
    const { run, ids } = R.routinesForEvents(w.routines, r.events, Object.fromEntries(w.routines.map((x: any) => [x.id, lastRun(x)])), Date.now());
    for (const x of run) await runRt(x);
    if (app._xHooks && app._xHooks.size) await (await import('../../plugins/hooks.ts')).cadenceHooks(api, r.events); // PLG-042 routine.cadence of extensions
    if (ids.length) await client.takeTriggers(ids);
    setMsg(t('ws.skl.trig_done', { events: ids.length, routines: run.length }));
  };
  const lastRun = (r: any) => (w.routineRuns.filter((x: any) => x.id === r.id).slice(-1)[0] || {}).at ?? null;
  const runRt = async (r: any, force?: any) => {
    const res = await R.runRoutine(force ? { ...r, maxTier: 'T3' } : r, routineExec);
    w.routineRuns.push({ id: r.id, at: Date.now(), status: res.status }); touch(); setRtOut({ r, res });
  };

  // ---- research
  const [rs, setRs] = React.useState({ hours: 8, minutes: 10, metric: 'cost' });
  const [rsOut, setRsOut] = React.useState<any>(null), [busy, setBusy] = React.useState(false);
  const planned = planExperiments(rs.hours * 3600e3, rs.minutes * 60e3);
  const goResearch = async () => {
    const page = sel || list[0]; if (!page) { setMsg(t('ws.skl.rs_no_skill')); return; }
    setBusy(true); await new Promise((r: any) => setTimeout(r, 20));
    try { setRsOut(await runResearch({ project, config: page.skill.config, metric: rs.metric, totalMs: rs.hours * 3600e3, experimentMs: rs.minutes * 60e3, experimentEvals: 40, seed: 7 })); } catch (e) { setMsg(t('ws.kb.err', { error: (e as any).message })); }
    setBusy(false);
  };

  // S08: the numbers of the open schedule, read fresh on every render, so an accepted edit cannot leave them stale
  const summary = React.useMemo(() => {
    const c = api.cpm(); if (!project || !c) return '';
    // UX-003 tally family: every bucket travels to the summary (pass, warn, fail, N/A, informational),
    // so the quoted clause can never hide a bucket behind a smaller denominator.
    let h = { pass: 0, warn: 0, fail: 0, na: 0, info: 0 }, risks = 0;
    try { h = dcmaCounts(runHealth(project, c)) as typeof h; } catch (e) { bestEffort('an unsolvable plan has no health line')(e); }
    const cut = app._custom && app._custom.proj;
    try { risks = cut && app.projApi ? app.projApi.loadRecords(cut.cutoffId, RISK_KIND).length : 0; } catch { risks = 0; }
    return summaryOf({ name: project.name, activities: project.activities.length, resources: (project.resources || []).length, finish: app.fmtDate ? app.fmtDate(finishDayOf(c.makespan)) : finishDayOf(c.makespan), critical: c.critical ? c.critical.size : 0, health: h, alerts: openCount((project.ext && project.ext.F76) || emptyState()), risks });
  }, [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const copySummary = async () => { try { await navigator.clipboard.writeText(summary); setMsg(t('ws.lab.copied')); } catch (e) { setMsg(t('ws.kb.err', { error: (e as any).message })); } };
  const exportLedger = () => app.downloadText('research-ledger.csv', ['n,lever,from,to,score,kept', ...rsOut.ledger.map((e: any) => [e.n, e.lever, e.change ? e.change.from : '', e.change ? e.change.to : '', e.score, e.kept ? 'yes' : 'no'].join(','))].join('\n'), 'text/csv;charset=utf-8');
  const audit = K.capabilityAudit(w), yn = (v: any) => (v ? t('ws.skl.yes') : t('ws.skl.no'));
  const cs = out && out.r.result && out.r.result.changeSet;

  return (
    <div className="c4" data-testid="f86" data-help="F86">
      <div className="c4-head"><span className="c4-title">{t('ws.skl.title')}</span><span className="c4-sub">{t('ws.skl.sub')}</span></div>
      <Tabs value={tab} onChange={setTab} tabs={[...['lib', 'run', 'audit', 'routines', 'research'].map((v: any) => ({ v, label: t('ws.skl.tab_' + v) })), { v: 'lab', label: t('ws.lab.title') }]} />
      <div className="c4-body">
        {msg ? <div className="c4-note" role="status" data-testid="f86-msg">{msg}</div> : null}
        {tab === 'lab' ? <F86Lab api={api} wiki={w} touch={touch} setMsg={setMsg} project={project} /> : null}
        {tab === 'lib' ? (
          <>
            {summary ? (
              <Sec title={t('ws.lab.summary')} right={<Btn onClick={copySummary} data-testid="f86-summary-copy" {...api.tip(t('ws.lab.copy_tip'))}>{t('ws.lab.copy')}</Btn>} testid="f86-summary">
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', font: 'inherit' }} data-testid="f86-summary-text">{summary}</pre>
              </Sec>
            ) : null}
            {w.pending.length ? (
              <Sec title={t('ws.skl.pending_title', { n: w.pending.length })} kind="warn">
                {w.pending.map((p: any) => (
                  <div className="c4-row" key={p.id} data-testid={'f86-pend-' + p.id}>
                    <b>{p.draft.title}</b><span className="c4-muted">{t('ws.skl.pending_by', { who: p.proposedBy })}</span>
                    <Btn kind="primary" onClick={() => { const no = approvalError(api, ['*']); if (no) return setMsg(no); K.approveSkill(w, p.id, me, nowIso()); touch(); }} {...api.tip(t('ws.skl.approve_tip'))}>{t('ws.skl.approve')}</Btn>
                    <Btn onClick={() => { K.rejectSkill(w, p.id); touch(); }}>{t('ws.skl.reject')}</Btn>
                  </div>
                ))}
              </Sec>
            ) : null}
            <Sec title={t('ws.skl.lib_title', { n: list.length })} right={<Btn onClick={seed} data-testid="f86-seed" {...api.tip(t('ws.skl.seed_tip'))}>{t('ws.skl.seed')}</Btn>}>
              {list.length ? (
                <table className="c4-tbl" data-testid="f86-list">
                  <thead><tr><th>{t('ws.skl.col_name')}</th><th>{t('ws.skl.col_scope')}</th><th>{t('ws.skl.col_version')}</th><th>{t('ws.skl.col_trigger')}</th><th>{t('ws.skl.col_runs')}</th></tr></thead>
                  <tbody>{list.map((p: any) => (
                    <tr key={p.id} aria-selected={p.id === selId}>
                      <td><button type="button" className="c4-btn" onClick={() => pick(p)} data-testid={'f86-skill-' + p.id}>{p.title}</button></td>
                      <td>{p.space === 'personal' ? t('ws.kb.space_personal') : t('ws.kb.space_workspace')}</td><td>{p.skill.version}</td><td>{p.skill.trigger.kind}</td><td>{p.skill.runs.length}</td>
                    </tr>))}
                  </tbody>
                </table>
              ) : <div className="c4-muted" data-testid="f86-none">{t('ws.skl.none')}</div>}
            </Sec>
            {sel ? (
              <Sec title={t('ws.skl.page', { name: sel.title })}>
                <pre className="c4-mono" style={{ whiteSpace: 'pre-wrap' }} data-testid="f86-page">{sel.body}</pre>
                <label>{t('ws.skl.code')}<textarea rows={7} className="c4-mono" value={code} onChange={(e: any) => setCode(e.target.value)} data-testid="f86-code" spellCheck={false} style={{ width: '100%' }} /></label>
                {lint.map((f: any) => <div className="c4-note" key={f.id} role="status">{t('ws.skl.lint', { what: f.what, id: f.id, hint: f.hint })}</div>)}
                <label>{t('ws.skl.config')}<textarea rows={5} className="c4-mono" value={cfg} onChange={(e: any) => setCfg(e.target.value)} data-testid="f86-config" spellCheck={false} style={{ width: '100%' }} /></label>
                <div className="c4-row">
                  <Btn kind="primary" onClick={saveVersion} data-testid="f86-save" {...api.tip(t('ws.skl.save_tip'))}>{t('ws.skl.save')}</Btn>
                  <label className="c4-check"><input type="checkbox" checked={sel.skill.shared.includes('workspace')} disabled={sel.space === 'personal'} onChange={(e: any) => { K.shareSkill(w, sel.id, e.target.checked ? ['workspace'] : []); touch(); }} {...api.tip(t('ws.skl.share_tip'))} />{t('ws.skl.share')}</label>
                </div>
                <div className="c4-muted">{t('ws.skl.versions')}: {sel.skill.versions.map((v: any) => 'v' + v.v + (v.by ? ' ' + v.by : '')).join(', ')}</div>
                <div className="c4-muted" data-testid="f86-runlog">{t('ws.skl.runs')}: {sel.skill.runs.map((r: any) => '#' + r.id + ' v' + r.version + ' ' + r.status + ' ' + r.ms + ' ms' + (r.total != null ? ' ' + r.total : '')).join('; ')}</div>
              </Sec>
            ) : null}
          </>
        ) : null}
        {tab === 'run' ? (
          <Sec title={t('ws.skl.run_pick')}>
            <div className="c4-row">
              <select value={selId || ''} onChange={(e: any) => { const p = getPage(w, e.target.value); if (p) pick(p); }} aria-label={t('ws.skl.run_pick')} data-testid="f86-pick">
                <option value="">-</option>{list.map((p: any) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
              <label>{t('ws.skl.budget')} <input type="number" min={1} max={600} value={budget} onChange={(e: any) => setBudget(+e.target.value || 1)} style={{ width: 70 }} data-testid="f86-budget" {...api.tip(t('ws.skl.budget_tip'))} /></label>
              <Btn kind="primary" disabled={!sel || live != null} onClick={go} data-testid="f86-run">{t('ws.skl.run_btn')}</Btn>
              <Btn disabled={live == null} onClick={() => runRef.current && runRef.current.cancel()} data-testid="f86-cancel" {...api.tip(t('ws.skl.cancel_tip'))}>{t('ws.skl.cancel')}</Btn>
            </div>
            {live != null ? <div className="c4-note" role="status" data-testid="f86-live">{t('ws.skl.running', { best: live })}</div> : null}
            {out ? (
              <div data-testid="f86-out">
                <Chip kind={out.r.ok ? 'good' : 'bad'}>{t('ws.skl.status', { status: out.r.status, ms: out.r.elapsedMs })}</Chip>
                {out.r.error ? <div className="c4-note" role="alert">{t('ws.skl.err', { error: out.r.error })}</div> : null}
                {out.r.result && out.r.result.changeSet ? (
                  <>
                    <div>{t('ws.skl.finish', { wd: cs.makespanWd })}</div>
                    {out.r.result.breakdown ? (
                      <table className="c4-tbl" data-testid="f86-breakdown"><caption>{t('ws.skl.cost')}</caption><tbody>
                        {(out.r.result.breakdown.items || []).map((l: any, i?: any) => <tr key={i}><td>{l.label}</td><td className="c4-mono">{l.amount}</td></tr>)}
                        <tr><th>{t('ws.skl.cost_total', { total: out.r.result.breakdown.total })}</th><td /></tr>
                      </tbody></table>
                    ) : null}
                    <div>{t('ws.skl.changes', { n: (cs.edits || []).length })}</div>
                    {(out.r.result.caveats || []).length ? <ul data-testid="f86-caveats" aria-label={t('ws.skl.caveats')}>{out.r.result.caveats.map((c: any, i?: any) => <li key={i}>{c}</li>)}</ul> : null}
                    {out.r.commitRequests.length ? <div className="c4-note">{t('ws.skl.commit_requests', { n: out.r.commitRequests.length })}</div> : null}
                    {out.r.result.order ? <Btn kind="primary" onClick={() => applyOrder(out.r.result.order)} data-testid="f86-apply" {...api.tip(t('ws.skl.apply_tip'))}>{t('ws.skl.apply')}</Btn> : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </Sec>
        ) : null}
        {tab === 'audit' ? (
          <Sec title={t('ws.skl.audit_title')}>
            <div className="c4-muted">{t('ws.skl.audit_note')}</div>
            <table className="c4-tbl" data-testid="f86-audit">
              <thead><tr><th>{t('ws.skl.col_name')}</th><th>{t('ws.skl.col_scope')}</th><th>{t('ws.skl.col_trigger')}</th><th>{t('ws.skl.au_reads')}</th><th>{t('ws.skl.au_proposes')}</th><th>{t('ws.skl.au_commit')}</th><th>{t('ws.skl.au_network')}</th><th>{t('ws.skl.au_engines')}</th></tr></thead>
              <tbody>{audit.map((a: any) => <tr key={a.id}><td>{a.title}</td><td>{a.scope}</td><td>{a.trigger}</td><td>{yn(a.reads)}</td><td>{yn(a.proposes)}</td><td>{yn(a.commitRequests)}</td><td>{yn(a.network)}</td><td>{a.engines.join(', ')}</td></tr>)}</tbody>
            </table>
          </Sec>
        ) : null}
        {tab === 'routines' ? (
          <>
            <Sec title={t('ws.skl.rt_title', { n: w.routines.length })} right={client ? <Btn onClick={runWaiting} data-testid="f86-rt-triggers" {...api.tip(t('ws.skl.trig_tip'))}>{t('ws.skl.trig_run')}</Btn> : null}>
              <div className="c4-row">
                <input type="text" value={rt.name} placeholder={t('ws.skl.rt_name')} aria-label={t('ws.skl.rt_name')} onChange={(e: any) => setRt({ ...rt, name: e.target.value })} data-testid="f86-rt-name" />
                <select value={rt.trigger} onChange={(e: any) => setRt({ ...rt, trigger: e.target.value })} aria-label={t('ws.skl.rt_trigger')} data-testid="f86-rt-trigger">{R.TRIGGERS.map((c: any) => <option key={c}>{c}</option>)}</select>
                {rt.trigger === 'cadence' ? <select value={rt.cadence} onChange={(e: any) => setRt({ ...rt, cadence: e.target.value })} aria-label={t('ws.skl.rt_cadence')}>{R.CADENCES.map((c: any) => <option key={c}>{c}</option>)}</select> : null}
                <input type="text" value={rt.steps} aria-label={t('ws.skl.rt_steps')} placeholder={t('ws.skl.rt_steps')} onChange={(e: any) => setRt({ ...rt, steps: e.target.value })} data-testid="f86-rt-steps" style={{ minWidth: 220 }} />
                <select value={rt.tier} onChange={(e: any) => setRt({ ...rt, tier: e.target.value })} aria-label={t('ws.skl.rt_tier')} {...api.tip(t('ws.skl.rt_tier_tip'))}>{R.TIERS.map((x: any) => <option key={x} value={x}>{x} {(R as any).TIER_LABEL[x]}</option>)}</select>
                <Btn kind="primary" onClick={addRoutine} data-testid="f86-rt-add">{t('ws.skl.rt_add')}</Btn>
              </div>
              {w.routines.length ? w.routines.map((r: any) => (
                <div className="c4-row" key={r.id} data-testid={'f86-rt-' + r.id}>
                  <b>{r.name}</b><span className="c4-muted">{r.cadence || r.trigger} · {r.maxTier} · {r.steps.map((s: any) => s.tool).join(' > ')}</span>
                  {R.dueNow(r, lastRun(r), Date.now()) ? <Chip kind="warn">{t('ws.skl.rt_due')}</Chip> : null}
                  <Btn onClick={() => runRt(r)} data-testid={'f86-rt-run-' + r.id}>{t('ws.skl.rt_run')}</Btn>
                  <Btn onClick={() => { w.routines = w.routines.filter((x: any) => x.id !== r.id); touch(); }}>{t('ws.skl.rt_del')}</Btn>
                </div>
              )) : <div className="c4-muted">{t('ws.skl.rt_none')}</div>}
            </Sec>
            {rtOut ? (
              <Sec title={t('ws.skl.rt_status', { name: rtOut.r.name, status: rtOut.res.status })} testid="f86-rt-out">
                {rtOut.res.steps.map((s: any, i?: any) => (
                  <div key={i} className="c4-row">
                    <Chip kind={s.status === 'ran' ? 'good' : s.status === 'blocked' ? 'warn' : 'bad'}>{s.tool} {s.tier}</Chip>
                    {s.status === 'failed' ? <span role="alert">{t('ws.skl.rt_step_err', { tool: s.tool, error: s.error })}</span> : null}
                    {s.status === 'blocked' ? (
                      <div data-testid="f86-rt-card">
                        <div>{s.card.question}</div>
                        <Btn onClick={() => runRt(rtOut.r, true)} data-testid="f86-rt-confirm">{t('ws.skl.rt_confirm')}</Btn>
                        <Btn kind="primary" onClick={() => setRtOut(null)}>{t('ws.skl.rt_skip')}</Btn>
                      </div>
                    ) : null}
                  </div>
                ))}
              </Sec>
            ) : null}
          </>
        ) : null}
        {tab === 'research' ? (
          <Sec title={t('ws.skl.rs_title')}>
            <div className="c4-muted">{t('ws.skl.rs_note')}</div>
            <div className="c4-row">
              <label>{t('ws.skl.rs_hours')} <input type="number" min={1} max={72} value={rs.hours} onChange={(e: any) => setRs({ ...rs, hours: +e.target.value || 1 })} style={{ width: 70 }} data-testid="f86-rs-hours" /></label>
              <label>{t('ws.skl.rs_minutes')} <input type="number" min={1} max={120} value={rs.minutes} onChange={(e: any) => setRs({ ...rs, minutes: +e.target.value || 1 })} style={{ width: 70 }} data-testid="f86-rs-min" /></label>
              <label>{t('ws.skl.rs_metric')} <select value={rs.metric} onChange={(e: any) => setRs({ ...rs, metric: e.target.value })}><option value="cost">{t('ws.skl.rs_cost')}</option><option value="makespan">{t('ws.skl.rs_makespan')}</option></select></label>
              <Chip>{t('ws.skl.rs_planned', { n: planned })}</Chip>
              <Btn kind="primary" disabled={busy} onClick={goResearch} data-testid="f86-rs-go">{busy ? t('ws.skl.rs_running') : t('ws.skl.rs_go')}</Btn>
            </div>
            {rsOut ? (
              <div data-testid="f86-rs-out">
                <div className="c4-note" role="status" aria-label={t('ws.skl.rs_report')}>{rsOut.report.map((l: any, i?: any) => <div key={i}>{l}</div>)}</div>
                <div className="c4-row" style={{ flexWrap: 'wrap' }} data-testid="f86-rs-kpi"><Chip>{t('ws.lab.rs_base', { n: rsOut.baselineScore })}</Chip><Chip kind="good">{t('ws.lab.rs_best', { n: rsOut.bestScore })}</Chip><Chip>{t('ws.lab.rs_kept', { k: rsOut.ledger.filter((e: any) => e.kept).length, n: rsOut.ledger.length })}</Chip><span className="c4-grow" /><Btn onClick={exportLedger} data-testid="f86-rs-export">{t('ws.lab.rs_export')}</Btn></div>
                <table className="c4-tbl" data-testid="f86-ledger"><caption>{t('ws.skl.rs_ledger')}</caption>
                  <thead><tr><th>{t('ws.skl.rs_col_n')}</th><th>{t('ws.skl.rs_col_lever')}</th><th>{t('ws.skl.rs_col_change')}</th><th>{t('ws.skl.rs_col_score')}</th><th>{t('ws.skl.rs_col_result')}</th></tr></thead>
                  <tbody>{rsOut.ledger.map((e: any) => <tr key={e.n}><td>{e.n}</td><td>{e.lever}</td><td className="c4-mono">{e.change ? e.change.from + ' > ' + e.change.to : ''}</td><td>{e.score}</td><td>{e.kept ? t('ws.skl.rs_kept') : t('ws.skl.rs_discarded')}: {e.reason}</td></tr>)}</tbody>
                </table>
                <Btn kind="primary" disabled={!rsOut.proposal.order || rsOut.proposal.projectEdits.length > 0} onClick={() => applyOrder(rsOut.proposal.order)} data-testid="f86-rs-apply" {...api.tip(t('ws.skl.apply_tip'))}>{t('ws.skl.rs_apply')}</Btn>
              </div>
            ) : null}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
