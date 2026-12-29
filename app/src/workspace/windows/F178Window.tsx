// F178 Solver challenge (COM-010): pick a benchmark (PSPLIB j30 / j120, the construction demo), run each installed priority.rule on it in
// the engine-rule host, post the order to the board. The server replays every order through plain airl, so the ranking is the same on
// every read. Logic: community/challenge.js (lazy). Without the server the board says so and runs still work here.
import React, { useCallback, useEffect, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { useAppRev, Sec as RawSec, Btn as RawBtn } from './c08kit.tsx';
import { engineRules } from '../../plugins/engineList.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/challenge.json' with { type: 'json' };
addStrings(strings);

const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

const logic = () => import('../../community/challenge.js');
const errText = (e: unknown): string => String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e);

async function api(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  const r = await fetch('/api/challenge' + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!/json/i.test(r.headers.get('content-type') || '')) throw Object.assign(new Error('offline'), { offline: true });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(String(j.error || 'HTTP ' + r.status));
  return j;
}

interface PriorityRule {
  id: string;
  key: string;
  name: string;
  extName: string;
  version: string;
  hash: string;
}

interface RuleRunState {
  busy?: boolean;
  ok?: boolean;
  error?: string;
  makespan?: number;
  ruleRef?: string;
  order?: unknown;
  posted?: number;
}

interface RuleRowProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  cid: string;
  rule: PriorityRule;
  online: boolean;
  onPosted: () => void;
}

function RuleRow({ t, cid, rule, online, onPosted }: RuleRowProps) {
  const [st, setSt] = useState<RuleRunState | null>(null); // null | { busy } | run result | { posted }
  const run = () => { setSt({ busy: true }); logic().then((m) => m.runChallengeRule(cid, rule)).then((r: RuleRunState) => setSt(r), (e: unknown) => setSt({ ok: false, error: errText(e) })); };
  const post = () => {
    if (!st) return;
    api('POST', '/' + cid + '/entries', { label: rule.name, ruleRef: st.ruleRef, order: st.order, makespan: st.makespan })
      .then((r) => { setSt({ ...st, posted: r.rank as number }); onPosted(); }, (e: unknown) => setSt({ ...st, ok: false, error: errText(e) }));
  };
  return (
    <div className="c4-row" data-testid={'f178-rule-' + rule.id} style={{ flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
      <b>{rule.name}</b><span className="c4-note">{rule.extName} {rule.version} · #{rule.hash}</span><span className="c4-grow" />
      {st && st.busy ? <span className="c4-note" role="status">{t('ws.chal.busy')}</span> : null}
      {st && st.ok ? <span data-testid="f178-result">{t('ws.chal.result', { n: st.makespan })}</span> : null}
      {st && st.ok === false ? <span className="c4-note" role="alert">{t('ws.chal.failed', { error: st.error })}</span> : null}
      {st && st.posted != null ? <span className="c4-note" role="status">{t('ws.chal.posted', { rank: st.posted })}</span> : null}
      <Btn onClick={run} disabled={!!(st && st.busy)} data-testid={'f178-run-' + rule.id}>{t('ws.chal.run')}</Btn>
      {online && st && st.ok && st.posted == null ? <Btn kind="primary" onClick={post} data-testid={'f178-post-' + rule.id}>{t('ws.chal.submit')}</Btn> : null}
    </div>
  );
}

interface ChallengeBoardRow {
  id: string;
  rank: number;
  label: string;
  ruleRef?: string;
  makespan: number;
  author: string;
}

interface ChallengeBoardState {
  rows?: ChallengeBoardRow[];
  hash?: string;
  offline?: boolean;
  error?: string;
}

interface ChallengeModule {
  CHALLENGES: Array<{ id: string; label: string }>;
  challengeInfo: (id: string) => { activities: number; refOptimal?: number; refCPM?: number; baseline: { LST: number; MTS: number } } | null;
}

export interface F178WindowProps {
  api: { t: (key: string, vars?: Record<string, unknown>) => string; [key: string]: unknown };
}

export default function F178Window({ api: wapi }: F178WindowProps) {
  const t = wapi.t;
  useAppRev(wapi);
  const [mod, setMod] = useState<ChallengeModule | null>(null);
  const [cid, setCid] = useState<string>('j30');
  const [board, setBoard] = useState<ChallengeBoardState | null>(null); // null | { rows, hash } | { offline } | { error }
  useEffect(() => { logic().then((m) => setMod(m as unknown as ChallengeModule)); }, []);
  const load = useCallback(() => {
    api('GET', '/' + cid + '/board').then((b) => setBoard(b as unknown as ChallengeBoardState), (e: unknown) => setBoard(e && typeof e === 'object' && 'offline' in e && (e as { offline?: boolean }).offline ? { offline: true } : { error: errText(e) }));
  }, [cid]);
  useEffect(load, [load]);
  const info = mod ? mod.challengeInfo(cid) : null;
  const rules = engineRules('priority.rule') as PriorityRule[];
  const rows = board && board.rows ? board.rows : null;
  const online = !!rows;
  return (
    <div className="c4" data-testid="f178" data-help="F178"><div className="c4-head"><span className="c4-title">{t('ws.chal.title')}</span></div><div className="c4-body">
      <p className="c4-note">{t('ws.chal.lead')}</p>
      <label className="c4-row" style={{ gap: 8 }}>{t('ws.chal.pick')}
        <select value={cid} onChange={(e: ChangeEvent<HTMLSelectElement>) => setCid(e.target.value)} data-testid="f178-pick">{(mod ? mod.CHALLENGES : []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      {info ? <div className="c4-note" data-testid="f178-facts">{t('ws.chal.facts', { n: info.activities, opt: info.refOptimal ?? t('ws.chal.unknown'), cpm: info.refCPM ?? t('ws.chal.unknown'), lst: info.baseline.LST, mts: info.baseline.MTS })}</div> : null}
      <Sec title={t('ws.chal.sec_rules')} testid="f178-rules">
        {rules.length ? rules.map((r) => <RuleRow key={cid + r.key + '/' + r.id} t={t} cid={cid} rule={r} online={online} onPosted={load} />) : <div className="c4-note" role="status" data-testid="f178-none">{t('ws.chal.none')}</div>}
      </Sec>
      <Sec title={t('ws.chal.sec_board')} testid="f178-board" right={<Btn onClick={load} data-testid="f178-refresh">{t('ws.chal.refresh')}</Btn>}>
        {board && board.offline ? <div className="c4-note" role="status" data-testid="f178-offline">{t('ws.chal.offline')}</div> : null}
        {board && board.error ? <div className="c4-note" role="alert">{t('ws.chal.failed', { error: board.error })}</div> : null}
        {rows && !rows.length ? <div className="c4-note">{t('ws.chal.empty')}</div> : null}
        {rows && rows.length ? <><div style={{ overflowX: 'auto' }}><table className="c4-tbl"><thead><tr><th>{t('ws.chal.col_rank')}</th><th>{t('ws.chal.col_entry')}</th><th>{t('ws.chal.col_finish')}</th><th>{t('ws.chal.col_author')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} data-testid="f178-row"><td>{r.rank}</td><td>{r.label}{r.ruleRef ? <div className="c4-note"><code>{r.ruleRef}</code></div> : null}</td><td>{r.makespan}</td><td>{r.author}</td></tr>)}</tbody></table></div>
          <div className="c4-note" data-testid="f178-hash">{t('ws.chal.hash', { hash: board && board.hash })}</div></> : null}
      </Sec>
    </div></div>
  );
}
