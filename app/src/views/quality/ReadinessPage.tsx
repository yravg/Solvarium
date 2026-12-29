// Settings › Quality › Readiness (board CH24, rows CHS-440..452): one ready score, five feature tiles, every check with what it tests,
// why it failed, when it was last checked and a button, the fix steps of the open check, the providers table and, when all pass, a next
// step. `focus` (a check id) opens that check: the header model readout passes firstFailing(checks).id (CHS-452). Logic: pages.js.
import React, { useEffect, useMemo, useState } from 'react';
import { Page, Card, Row, Pill, Btn, Table, Empty, fmtTime, lsStore } from '../skilllab/kit.tsx';
import type { LabApi, LabModelPreset, OnOpenPage } from '../skilllab/state.ts';
import { useT, openPage } from '../skilllab/state.ts';
import type { ReadinessCheck } from '../../analysis/quality/pages.ts';
import { buildChecks, readyScore, featureTiles, firstFailing, providerRows, CHECK_GROUPS, READY_KEY, stampChecks } from '../../analysis/quality/pages.ts';
import type { SkillsCheckResult } from './checks.ts';
import { skillsCheck, solverCheck, readSolverCheck, writeSolverCheck } from './checks.ts';
import { providerFor, providerReady, readModelConfig, PROVIDER_PRESETS } from '../../agent/models.js';
import { bestEffort } from '../../util/safe.ts';
import './quality.css';

export interface ReadinessProvider {
  id: string;
  name: string;
  kind: string;
  model?: string;
  needsKey?: boolean;
  keySet?: boolean;
  keyHint?: string;
  ready: boolean;
  test?: { ok?: boolean; [k: string]: unknown };
}

export interface ReadinessInput {
  modelMode?: string;
  aiUsage: { used: number; limit: number; resetsAt?: string | number | null } | null;
  providers: ReadinessProvider[];
  chatOn: boolean;
  activeId: string | null | undefined;
  integrations: Array<{ id: string; ok: boolean }>;
}

type CheckStatus = 'ok' | 'warn' | 'fail' | 'na' | 'pending';

/** What the checks read from the app; every part falls back to "not known" offline or in a stub. */
export function readinessInput(api?: LabApi | null): ReadinessInput {
  const app = api && api.app, ag = (app && app.state && app.state.agent) || {};
  let providers: ReadinessProvider[] = [];
  try {
    const cfg = (ag.model || readModelConfig({ getItem: () => null })) as { on?: boolean; providerId?: string | null };
    const presets: LabModelPreset[] = app && app.modelPresets ? app.modelPresets() : (PROVIDER_PRESETS as LabModelPreset[]);
    providers = presets.map(x => {
      const p = providerFor(cfg, x.id) as LabModelPreset;
      return {
        id: p.id,
        name: p.name,
        kind: p.kind || '',
        model: p.model,
        needsKey: p.needsKey,
        keySet: p.keySet,
        keyHint: p.keyHint,
        ready: Boolean(providerReady(p)),
        test: (ag.modelTests || {})[p.id],
      };
    });
    return { modelMode: ag.modelMode ?? undefined, aiUsage: (ag.aiUsage as ReadinessInput['aiUsage']) || null, providers, chatOn: !!cfg.on, activeId: cfg.providerId, integrations: [] };
  } catch { return { modelMode: undefined, aiUsage: null, providers, chatOn: false, activeId: null, integrations: [] }; }
}

const MARK: Record<CheckStatus, readonly [string, string]> = { ok: ['', '✓'], warn: ['w', '!'], fail: ['x', '✕'], na: ['n', '–'], pending: ['n', '…'] };
const PILL: Record<CheckStatus, string> = { ok: 'ok', warn: 'warn', fail: 'bad', na: 'acc', pending: '' };
const FIX_STEPS: Record<string, number> = { usage: 3, models: 2, compare: 2, default: 2, skills: 2, solvers: 2, integrations: 2 };

/** The string key and values of a check's reason line. */
const whyOf = (k: ReadinessCheck): [string, Record<string, unknown>] => {
  const valsIn = (k.vals || {}) as Record<string, unknown>;
  const key = k.id === 'keys' ? 'why_keys_' + valsIn.mode : k.id === 'default' && k.status === 'ok' && valsIn.rules ? 'why_default_rules' : 'why_' + k.id + '_' + k.status;
  const vals = k.id === 'usage' && valsIn.resetsAt
    ? { ...valsIn, reset: new Date(String(valsIn.resetsAt)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    : valsIn;
  return [key, vals];
};
const ACTION: Record<string, string> = { models: 'accounts', compare: 'accounts', default: 'accounts', jev: 'accounts', usage: 'billing', integrations: 'integ', solvers: 'solvers', skills: 'lab' };

function Ring({ pct, warn, label, word }: { pct: number; warn: boolean; label: string; word: string }) {
  return <div className={'q-ring' + (warn ? ' warn' : '')} role="img" aria-label={label}><svg width="76" height="76" viewBox="0 0 76 76"><circle className="tk" cx="38" cy="38" r="31" /><circle className="pg" cx="38" cy="38" r="31" strokeDasharray={(194.8 * pct / 100).toFixed(1) + ' 194.8'} transform="rotate(-90 38 38)" /></svg><div className="v">{pct}%<small>{word}</small></div></div>;
}

export interface ReadinessPageProps {
  api?: LabApi | null;
  onOpen?: OnOpenPage;
  focus?: string | null;
}

export function ReadinessPage({ api, onOpen, focus = null }: ReadinessPageProps) {
  const t = useT(api, 'quality');
  const [skills, setSkills] = useState<SkillsCheckResult | null>(null);
  const [solvers, setSolvers] = useState<{ j30: number; replay: number | null } | null>(() => { const c = readSolverCheck(lsStore()); return c ? { j30: c.j30, replay: c.replay } : null; });
  const [times, setTimes] = useState<Record<string, number>>(() => { try { return JSON.parse(lsStore()?.getItem(READY_KEY) || '{}') || {}; } catch { return {}; } });
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);
  const [open, setOpen] = useState<string | null>(focus);
  const [copied, setCopied] = useState(false);
  const input = useMemo(() => readinessInput(api), [api, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const checks = buildChecks({ ...input, modelMode: input.modelMode ?? undefined, skills, solvers: solvers as { j30: number; replay: number } | null });
  const score = readyScore(checks);
  const stamp = (cs: ReadinessCheck[], ids: string[]) => {
    const n = stampChecks(times, cs, ids, Date.now()) as Record<string, number>;
    setTimes(n);
    try { lsStore()?.setItem(READY_KEY, JSON.stringify(n)); } catch (e) { bestEffort('blocked storage')(e); }
  };
  const recheck = async (ids: string[]) => {
    setBusy(true); setRev(r => r + 1);
    let sk = skills, so = solvers;
    if (ids.includes('skills')) { sk = skillsCheck(); setSkills(sk); }
    if (ids.includes('solvers')) { const c = await solverCheck(); writeSolverCheck(lsStore(), c); so = { j30: c.j30, replay: c.replay }; setSolvers(so); }
    const fresh = readinessInput(api);
    stamp(buildChecks({ ...fresh, modelMode: fresh.modelMode ?? undefined, skills: sk, solvers: so as { j30: number; replay: number } | null }), ids);
    setBusy(false);
  };
  const ALL = CHECK_GROUPS.flatMap(g => g[1]);
  useEffect(() => { recheck(solvers ? ALL.filter(x => x !== 'solvers') : ALL); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const fail = firstFailing(checks);
  const sel = checks.find(k => k.id === (open || (fail && fail.id))) || null;
  const report = () => {
    const lines = [t('report_head', { pass: score.pass, n: score.applicable, pct: score.pct }), ...checks.map(k => '- ' + t('c_' + k.id) + ': ' + t('s_' + k.status) + ' · ' + t(...whyOf(k)))];
    try { navigator.clipboard.writeText(lines.join('\n')); setCopied(true); } catch { setCopied(false); }
  };
  const tiles = featureTiles(checks);
  const head = score.pending ? t('score_pending', { n: score.pending }) : score.pass === score.applicable ? t('score_all', { n: score.applicable }) : t('score_some', { pass: score.pass, n: score.applicable });
  return (
    <Page title={t('ready_title')} desc={t('ready_desc')} wide testid="quality-ready">
      <div className="q-score" data-testid="ready-score">
        <Ring pct={score.pct} warn={score.pct < 100} label={t('ring_aria', { pct: score.pct })} word={t('ready_word')} />
        <div className="tx"><b>{head}</b>{fail ? t('needs_you', { name: t('c_' + fail.id) }) : t('nothing_blocks')}<br /><span className="lq-mu">{t('score_rule')}</span></div>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Btn k="pri" onClick={() => recheck(ALL)} disabled={busy} testid="ready-recheck-all">{t(busy ? 'checking' : 'recheck_all')}</Btn><Btn k="sm" onClick={report}>{t(copied ? 'copied' : 'copy_report')}</Btn></span>
      </div>
      <div className="q-feat" style={{ margin: '0 0 12px' }} data-testid="ready-tiles">{tiles.map(x => (
        <div key={x.id} className={x.state === 'ready' ? 'ok' : x.state === 'failed' ? 'bad' : x.state === 'not-set-up' || x.state === 'checking' ? '' : 'warn'}>
          <b>{t('f_' + x.id)}</b><Pill k={x.state === 'ready' ? 'ok' : x.state === 'failed' ? 'bad' : x.state === 'not-set-up' || x.state === 'checking' ? '' : 'warn'}>{t('fs_' + x.state)}</Pill><span className="lq-mu">{t('fd_' + x.id + '_' + x.state, x.vals)}</span></div>))}</div>
      {CHECK_GROUPS.map(([g, ids]) => {
        const cs = checks.filter(k => ids.includes(k.id)), sc = readyScore(cs);
        return (
          <div className="q-ck" key={g} data-testid={'ready-group-' + g}><div className="gh">{t('g_' + g)}<span className="lq-sp" /><span className="lq-mu">{g === 'optional' ? t('g_optional_n', { n: cs.length }) : t('g_n', { pass: sc.pass, n: sc.applicable })}</span></div>
            {cs.map(k => (
              <div key={k.id} className={'q-tk' + (sel && sel.id === k.id ? ' sel' : '')} data-testid={'ready-check-' + k.id}>
                <span className={'m ' + MARK[k.status as CheckStatus][0]} aria-hidden="true">{MARK[k.status as CheckStatus][1]}</span><span><b>{t('c_' + k.id)}</b></span>
                <span className="rt"><Pill k={PILL[k.status as CheckStatus]}>{t('s_' + k.status)}</Pill>
                  {k.status === 'warn' || k.status === 'fail' ? <Btn k="sm" onClick={() => setOpen(k.id)} label={t('open_check', { name: t('c_' + k.id) })}>{t('how_fix')}</Btn> : null}
                  {['skills', 'solvers', 'usage', 'models', 'compare', 'default'].includes(k.id) ? <Btn k="sm" onClick={() => recheck([k.id])} disabled={busy} label={t('recheck_named', { name: t('c_' + k.id) })}>{t('recheck')}</Btn> : null}</span>
                <span className="w1">{t('what_' + k.id)}</span>
                <span className="w2">{t(...whyOf(k))}{times[k.id] ? <> · <b>{t('checked', { at: fmtTime(times[k.id]) })}</b></> : null}</span>
              </div>))}
          </div>);
      })}
      {sel && (sel.status === 'warn' || sel.status === 'fail') ? (
        <Card title={t('fix_title', { name: t('c_' + sel.id) })} desc={t('fix_d')} testid="ready-fix">
          <div className="q-fix"><b>{t('why_failed')}</b> {t(...whyOf(sel))}
            <ol>{Array.from({ length: FIX_STEPS[sel.id] || 0 }, (_, i) => <li key={i}>{t('fix_' + sel.id + '_' + (i + 1), whyOf(sel)[1])}</li>)}</ol></div>
          <div style={{ display: 'flex', gap: 8, padding: '0 16px 14px' }}>
            {sel.id === 'usage' && api && api.app && api.app.agentModelSet ? <Btn k="pri" onClick={() => { api.app?.agentModelSet?.({ on: false }); setRev(r => r + 1); }}>{t('to_rules')}</Btn> : null}
            {ACTION[sel.id] ? <Btn onClick={() => openPage(onOpen, ACTION[sel.id])}>{t('go_' + ACTION[sel.id])}</Btn> : null}
            <Btn onClick={() => recheck([sel.id])} disabled={busy}>{t('recheck')}</Btn>
          </div>
        </Card>) : null}
      <Card title={t('providers')} desc={t('providers_d')} testid="ready-providers">
        {input.providers.length ? <Table label={t('providers')} heads={[t('h_provider'), t('h_key'), t('h_model'), t('h_test'), t('h_status')]} widths={[190, 150, 170, 140, 130]}
          rows={providerRows(input.providers).map(p => ({ key: p.id, cells: [<b key="n">{p.name}</b>, t('key_' + p.key, { hint: p.hint }), p.model || '-', p.test ? t(p.test.ok ? 'test_ok' : 'test_bad') : '-',
            <Pill key="s" k={p.status === 'ready' ? 'ok' : p.status === 'failed' ? 'bad' : 'acc'}>{t('ps_' + p.status)}</Pill>] }))} /> : <Empty>{t('no_providers')}</Empty>}
      </Card>
      {!fail && !score.pending ? (
        <Card title={t('next')} desc={t('next_d')} testid="ready-next">
          <Row title={t('next_bench')} desc={t('next_bench_d')}><Btn k="sm" onClick={() => openPage(onOpen, 'bench')}>{t('go_bench')}</Btn></Row>
          <Row title={t('next_integ')} desc={t('next_integ_d')}><Btn k="sm" onClick={() => openPage(onOpen, 'integ')}>{t('go_integ')}</Btn></Row>
        </Card>) : null}
    </Page>
  );
}
