// F179 Engine rules (PLG-031..033): the engine rules of the installed extensions on the open project. Compare the priority rules (built-in LST
// and MTS plus every installed one) by finish, peak use and plan hash and level with one; run any other rule point and apply what it proposes
// through api.commit (calendars, durations) or open / download its file (import / export formats). Every run goes through the engine-rule host
// (plugins/engineHost.js) on a copy; nothing here touches engine.js. Without a rule installed it says how to get one.
import React, { useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { useAppRev, Sec, Btn, downloadText } from './c08kit.tsx';
import { engineRules, usedRules, missingRules } from '../../plugins/engineList.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgrule.json' with { type: 'json' };
addStrings(strings);

const glue = () => import('../../plugins/engineRules.ts');

interface EngineRule {
  id: string;
  key?: string;
  name: string;
  point: string;
  extName: string;
  version: string;
  hash: string;
}

interface PointView {
  rows?: { id: string; name?: string; before?: unknown; after?: unknown }[];
  field?: { name?: string; values: Record<string, unknown> };
  calendars?: { id: string; name?: string }[];
  risk?: { p50Wd: number; p80Wd: number; iterations: number; seed: number } | null;
  modelled?: number;
  cost?: { total: number; byWbs: { wbs?: string; total: number }[] };
  ranked?: { id: string; rank: number; name?: string; score: number }[];
  imported?: number | null;
}

interface PointResult {
  busy?: boolean;
  ok?: boolean;
  error?: string;
  view?: PointView;
  project?: unknown;
  imported?: { name: string };
  file?: { name: string; text: string; mime: string };
}

interface CompareRuleRow {
  key: string;
  label: string;
  builtIn?: boolean;
  rule?: EngineRule;
  fallback?: boolean;
  error?: string;
  finish?: number | null;
  peak?: number | null;
  hash?: string;
}

interface F179Api {
  t: (key: string, params?: Record<string, unknown>) => string;
  unit: () => string;
  project: () => unknown;
  commit: (project: unknown, label?: string) => { ok?: boolean } | null | undefined;
  toast: (msg: string) => void;
  app: {
    orderRule?: string;
    setRule: (key: string) => void;
    runLevel: (anim: boolean) => void;
    calcStamp?: () => string;
    finishImport: (kind: string, name: string, proj: unknown, meta: { warnings: unknown[] }, extra: null) => void;
  };
}

const note = (r: EngineRule) => r.extName + ' ' + r.version + ' · #' + r.hash;

function PointRun({ api, rule }: { api: F179Api; rule: EngineRule }) {
  const t = api.t;
  const app = api.app;
  const [st, setSt] = useState<PointResult | null>(null); // null | { busy } | runPoint result
  const go = (extra?: Record<string, unknown>) => {
    setSt({ busy: true });
    glue().then((m) => m.runPoint(app, rule, extra) as Promise<PointResult>).then(setSt, (e: unknown) => setSt({ ok: false, error: String(e instanceof Error ? e.message : e) }));
  };
  const pick = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files && e.target.files[0]; if (f) f.text().then((text) => go({ text, name: f.name })); };
  const unit = api.unit();
  const v = st && st.ok ? st.view : null;
  let body: ReactNode = null;
  if (st && st.busy) body = <div className="c4-note" role="status">{t('ws.plgr.busy')}</div>;
  else if (st && !st.ok) body = <div className="c4-note" role="alert" data-testid="f179-point-error">{t('ws.plgr.failed', { error: st.error })}</div>;
  else if (v && v.rows && rule.point === 'check.pack') body = <div className="c4-note">{t('ws.plgr.checks', { n: v.rows.length })}</div>;
  else if (v && v.field) body = <div className="c4-note">{t('ws.plgr.field', { name: v.field.name || rule.name, n: Object.keys(v.field.values).length })}</div>;
  else if (v && v.calendars) body = <div className="c4-note">{t('ws.plgr.calendars', { n: v.calendars.length, names: v.calendars.map((c) => c.name || c.id).join(', ') })}</div>;
  else if (v && v.rows) body = v.rows.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{v.rows.map((r) => <li key={r.id}>{t('ws.plgr.dur_row', { name: r.name || r.id, before: r.before, after: r.after })}</li>)}</ul> : <div className="c4-note">{t('ws.plgr.no_change')}</div>;
  else if (v && 'risk' in v) body = v.risk ? <div className="c4-note">{t('ws.plgr.risk', { p50: v.risk.p50Wd + ' ' + unit, p80: v.risk.p80Wd + ' ' + unit, n: v.risk.iterations, seed: v.risk.seed, m: v.modelled })}</div> : <div className="c4-note">{t('ws.plgr.no_change')}</div>;
  else if (v && v.cost) body = <div className="c4-note">{t('ws.plgr.cost', { total: v.cost.total })}{v.cost.byWbs.map((w) => <div key={w.wbs}>{(w.wbs || '-') + ': ' + w.total}</div>)}</div>;
  else if (v && v.ranked) body = <ol style={{ margin: 0, paddingLeft: 18 }}>{v.ranked.map((s) => <li key={s.id}>{t('ws.plgr.rank', { rank: s.rank, name: s.name || s.id, score: s.score })}</li>)}</ol>;
  else if (v && v.imported != null) body = <div className="c4-note">{t('ws.plgr.imported', { n: v.imported })}</div>;
  const commit = st && st.ok && st.project ? () => { const r = api.commit(st.project, t('ws.plgr.used_label', { name: rule.name })); if (r && r.ok) setSt(null); } : null;
  return (
    <div className="c4-card" data-testid={'f179-point-' + rule.id} style={{ marginBottom: 8 }}>
      <div className="c4-row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <b>{rule.name}</b><span className="c4-note">{t('ws.plgr.pt_' + rule.point)} · {note(rule)}</span><span className="c4-grow" />
        {rule.point === 'import.format'
          ? <label className="c4-btn">{t('ws.plgr.pick_file')}<input type="file" hidden onChange={pick} data-testid={'f179-file-' + rule.id} /></label>
          : <Btn onClick={() => go()} disabled={!!(st && st.busy)} data-testid={'f179-run-' + rule.id}>{t('ws.plgr.run')}</Btn>}
      </div>
      {body}
      <div className="c4-row" style={{ gap: 8 }}>
        {commit ? <Btn kind="primary" onClick={commit} data-testid={'f179-apply-' + rule.id}>{t('ws.plgr.apply')}</Btn> : null}
        {st && st.ok && st.imported ? <Btn kind="primary" onClick={() => app.finishImport('EXT', st.imported!.name, st.imported, { warnings: [] }, null)} data-testid={'f179-open-' + rule.id}>{t('ws.plgr.open_import')}</Btn> : null}
        {st && st.ok && st.file ? <Btn kind="primary" onClick={() => downloadText(api, st.file!.name, st.file!.text, st.file!.mime)} data-testid={'f179-download-' + rule.id}>{t('ws.plgr.download', { name: st.file.name })}</Btn> : null}
      </div>
    </div>
  );
}

export interface F179WindowProps {
  api: F179Api;
}

export default function F179Window({ api }: F179WindowProps) {
  const t = api.t;
  const app = api.app;
  useAppRev(api);
  const [cmp, setCmp] = useState<null | 'busy' | CompareRuleRow[] | { error: string }>(null); // null | 'busy' | rows | { error }
  const prio = engineRules('priority.rule') as EngineRule[];
  const others = (engineRules() as EngineRule[]).filter((r) => r.point !== 'priority.rule');
  const used = usedRules(api.project()) as EngineRule[];
  const miss = missingRules(api.project()) as EngineRule[];
  const compare = () => {
    setCmp('busy');
    glue().then((m) => m.compareRules(app, prio) as Promise<CompareRuleRow[]>).then(setCmp, (e: unknown) => setCmp({ error: String(e instanceof Error ? e.message : e) }));
  };
  const use = (row: CompareRuleRow) => {
    if (row.builtIn) { app.setRule(row.key); app.runLevel(false); }
    else glue().then((m) => m.usePriorityRule(app, row.rule, t)).catch((e: unknown) => api.toast(t('ws.plgr.failed', { error: String(e instanceof Error ? e.message : e) })));
  };
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f179" data-help="F179"><div className="c4-head"><span className="c4-title">{t('ws.plgr.title')}</span></div><div className="c4-body">{body}</div></div>;
  const stamp = app.calcStamp ? app.calcStamp() : '';
  return wrap(<>
    <p className="c4-note">{t('ws.plgr.lead')}</p>
    {!prio.length && !others.length ? <div className="c4-note" role="status" data-testid="f179-none">{t('ws.plgr.none')}</div> : null}
    {prio.length ? <Sec title={t('ws.plgr.sec_compare')} testid="f179-compare" right={<Btn onClick={compare} disabled={cmp === 'busy'} data-testid="f179-compare-run">{t('ws.plgr.run_compare')}</Btn>}>
      {cmp === 'busy' ? <div className="c4-note" role="status">{t('ws.plgr.busy')}</div> : null}
      {cmp && typeof cmp === 'object' && !Array.isArray(cmp) && cmp.error ? <div className="c4-note" role="alert">{t('ws.plgr.failed', { error: cmp.error })}</div> : null}
      {Array.isArray(cmp) ? <div style={{ overflowX: 'auto' }}><table className="c4-tbl"><thead><tr><th>{t('ws.plgr.col_rule')}</th><th>{t('ws.plgr.col_finish')}</th><th>{t('ws.plgr.col_peak')}</th><th>{t('ws.plgr.col_hash')}</th><th /></tr></thead>
        <tbody>{cmp.map((r) => <tr key={r.key} data-testid="f179-row" data-key={r.key}>
          <td>{r.label}{r.builtIn ? <span className="c4-note"> · {t('ws.plgr.built_in')}</span> : null}{r.fallback ? <div className="c4-note" role="alert">{t('ws.plgr.failed', { error: r.error })}</div> : null}</td>
          <td data-testid="f179-finish">{r.finish == null ? '—' : r.finish + ' ' + api.unit()}</td><td data-testid="f179-peak">{r.peak == null ? '—' : r.peak}</td><td><code data-testid="f179-hash">{r.hash}</code></td>
          <td>{(app.orderRule || 'LST') === r.key ? <span className="c4-note">{t('ws.plgr.in_use')}</span> : <Btn onClick={() => use(r)} data-testid={'f179-use-' + r.key}>{t('ws.plgr.use')}</Btn>}</td>
        </tr>)}</tbody></table></div> : null}
    </Sec> : null}
    {others.length ? <Sec title={t('ws.plgr.sec_points')} testid="f179-points">{others.map((r) => <PointRun key={r.key + '/' + r.id} api={api} rule={r} />)}</Sec> : null}
    {used.length ? <Sec title={t('ws.plgr.sec_used')} testid="f179-used">
      <ul style={{ margin: 0, paddingLeft: 18 }}>{used.map((u) => <li key={u.key + '/' + u.id} data-testid="f179-used-row">{u.name} · {note(u)}{miss.includes(u) ? <b role="alert"> · {t('ws.plgr.not_installed')}</b> : null}</li>)}</ul>
    </Sec> : null}
    {stamp ? <div className="c4-note" data-testid="f179-stamp">{t('ws.plgr.stamp', { stamp })}</div> : null}
  </>);
}
