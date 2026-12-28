// F18 Portfolio page (board L-07): portfolio levelling next to the other levelling options. It edits the record of the Portfolio window (ext.F75.prog), so there is one source of
// truth; the plan it produces is the one F75 shows. "Update baseline comparison after calculation" (L-07) is the F19 option `updateBaseline`: the stored calculation (logic/calcBaseline.js) is compared to the plan on screen below.
import React, { useMemo } from 'react';
import { readMember, setPriority } from '../logic/portfolio.js';
import { portfolioPage, toggleMember, memberLoader, pageMembers } from '../logic/portfolioPage.js';
import { baselineOf, compareBaseline, updateBaselineOn, BASE_KEY } from '../logic/calcBaseline.js';
import { planOnScreen } from '../logic/calcCommands.js';
import { Btn, Check, Chip, Radio, Sec } from './c04kit.tsx';

interface PortfolioMember {
  id: string;
  src?: string;
}

interface PortfolioRow {
  id: string;
  name: string;
  out?: boolean;
  own?: boolean;
  priority: number | null;
  offset: number | null;
  pools: string[];
}

interface PortfolioTie {
  priority: number;
  names: string[];
}

interface PortfolioView {
  inPortfolio: boolean;
  scope: 'own' | 'members';
  mode: 'member' | 'activity';
  rows: PortfolioRow[];
  share: { materials: boolean; financing: boolean };
  single?: boolean;
  ties: PortfolioTie[];
  over?: number;
  activityError?: string;
}

interface CalcBaseline {
  cmd: string;
  at: string;
  makespan: number;
}

interface BaselineCompare {
  moved: number;
  added: number;
  removed: number;
  finishDelta: number;
  rows: { id: string; name: string; dStart: number; dFinish: number }[];
}

export interface F18PortfolioProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    app: {
      project: { name?: string; [key: string]: unknown };
      state: { startDate?: string };
      [key: string]: unknown;
    };
    engine: () => unknown;
    ext: (id: string) => Record<string, unknown> | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => void;
    role: () => string;
    open: (id: string, props?: Record<string, unknown>) => void;
  };
}

const BASE_ROWS = 10; // ponytail: the ten biggest moves (rows come sorted); the summary line counts them all
const signed = (n: number): string => (n > 0 ? '+' : '') + n + ' d';

export default function F18Portfolio({ api }: F18PortfolioProps) {
  const t = api.t;
  const app = api.app;
  const E = api.engine();
  const ext = (api.ext('F75') || {}) as { prog?: Record<string, unknown> | null; [key: string]: unknown };
  const prog = ext.prog || null;
  const locked = api.role() === 'viewer';
  const loader = useMemo(() => memberLoader(E, app), [E, app.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = pageMembers(prog) as PortfolioMember[];
  const sig = JSON.stringify(all);
  const facts = useMemo(() => Object.fromEntries(all.map((m) => [m.id, readMember(E, m, loader)])), [sig, E, loader]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = portfolioPage(prog, facts, { project: app.project }) as PortfolioView;
  const save = (p: unknown) => api.setExt('F75', { ...ext, prog: p }, t('ws.rcs.pf_hd'));
  const canTogether = !!prog && v.inPortfolio;
  const together = canTogether && v.scope === 'members';
  const openIn = all.some((m) => m.src === 'open'); // not in a portfolio: "This project only" is the active choice, whatever the record says
  const names = (x: PortfolioTie) => x.names.join(t('ws.rcs.pf_and'));
  const base = baselineOf(app.project) as CalcBaseline | null;
  const cmp = (base ? compareBaseline(app.project, (planOnScreen(app) as { plan: unknown }).plan, app.state.startDate) : null) as BaselineCompare | null; // L-07: the stored calculation against the plan on screen
  return (
    <>
      <Sec title={t('ws.rcs.pf_hd')} testid="f18-pf">
        <Radio value={canTogether ? v.scope : 'own'} onChange={(x) => prog && save({ ...prog, sharedLevelling: x === 'members' })} testid="f18-pf-scope" stack
          options={[{ v: 'own', label: t('ws.rcs.pf_own'), no: locked }, { v: 'members', label: <>{t('ws.rcs.pf_together')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></>, no: locked || !canTogether, title: canTogether ? '' : t('ws.rcs.pf_not_in') }]} />
        {!v.inPortfolio ? <div className="c4-note" role="status" data-testid="f18-pf-notin"><i data-testid="f18-pf-notin-why">{t('ws.rcs.pf_not_in')}</i> {!prog ? t('ws.rcs.pf_no_prog') : null} <div className="c4-muted" data-testid="f18-pf-f10">{t('ws.rcs.pf_f10', { rule: t('ws.calc.rule_portfolionoportfolio') })}</div>
          <Btn kind="link" onClick={() => api.open('F23', { page: 'portfolio' })} data-testid="f18-pf-f23">{t('ws.rcs.pf_open_f23')}</Btn>
          <Btn kind="link" onClick={() => api.open('F75')} data-testid="f18-pf-f75">{t('ws.rcs.pf_open_f75')}</Btn></div> : null}
        {locked ? <div className="c4-note" role="status" data-testid="f18-pf-locked"><Chip kind="dash">{t('ws.rcs.pf_locked_badge')}</Chip> {t('ws.rcs.pf_locked')}</div> : null}
        {together && prog ? (<>
          <div style={{ marginLeft: 22 }}>
            <Radio value={v.mode} onChange={(x) => save({ ...prog, levelMode: x === 'activity' ? 'activity' : undefined })} testid="f18-pf-mode" stack
              options={[{ v: 'member', label: t('ws.rcs.pf_whole'), no: locked }, { v: 'activity', label: t('ws.rcs.pf_activity'), no: locked }]} />
            <table className="c4-tbl plain" data-testid="f18-pf-table"><thead><tr><th>{t('ws.rcs.pf_in')}</th><th>{t('ws.rcs.pf_project')}</th><th>{t('ws.rcs.pf_prio')}</th><th>{t('ws.rcs.pf_offset')}</th><th>{t('ws.rcs.pf_pools')}</th></tr></thead>
              <tbody>{v.rows.map((r) => (
                <tr key={r.id} className={r.out ? 'c4-muted' : ''} data-testid={'f18-pf-row-' + r.id}>
                  <td><input type="checkbox" checked={!r.out} disabled={locked} title={r.out ? t('ws.rcs.pf_in_out') : r.own ? t('ws.rcs.pf_in_open') : t('ws.rcs.pf_in_member')} aria-label={t('ws.rcs.pf_in') + ' ' + r.name} onChange={() => save(toggleMember(prog, r.id, !!r.out))} data-testid={'f18-pf-in-' + r.id} /></td>
                  <td><b>{r.name}</b> {r.own ? <span className="c4-muted">{t('ws.rcs.pf_this')}</span> : null}</td>
                  <td><select value={r.priority == null ? '' : r.priority} disabled={locked} aria-label={t('ws.rcs.pf_prio') + ' ' + r.name} onChange={(e) => e.target.value && save(setPriority(prog, r.id, +e.target.value))} data-testid={'f18-pf-prio-' + r.id}>
                    {r.priority == null ? <option value="">—</option> : null}
                    {Array.from({ length: Math.max(v.rows.length, r.priority || 0) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></td>
                  <td className="c4-mono" data-testid={'f18-pf-off-' + r.id}>{r.offset == null ? '—' : (r.offset > 0 ? '+' : '') + r.offset + ' d'}</td>
                  <td>{r.pools.join(', ') || '—'}</td></tr>))}
                {!openIn ? (<tr className="c4-muted" data-testid="f18-pf-cand">
                  <td><input type="checkbox" checked={false} disabled={locked} title={t('ws.rcs.pf_in_open')} aria-label={t('ws.rcs.pf_in') + ' ' + (app.project.name || '')} onChange={() => save(toggleMember(prog, 'open', true, { name: app.project.name, start: app.state.startDate }))} data-testid="f18-pf-in-open" /></td>
                  <td><b>{app.project.name || '—'}</b> <span className="c4-muted">{t('ws.rcs.pf_this')}</span></td><td>—</td><td className="c4-mono">—</td><td>—</td></tr>) : null}</tbody></table>
            <Check checked={v.share.materials} off={locked || v.mode !== 'activity'} onChange={(x) => save({ ...prog, sharedMaterials: x })} label={t('ws.rcs.pf_mat')} sub={t('ws.rcs.pf_mat_sub')} testid="f18-pf-mat" />
            <Check checked={v.share.financing} off={locked || v.mode !== 'activity'} onChange={(x) => save({ ...prog, sharedFinancing: x })} label={t('ws.rcs.pf_fin')} sub={t('ws.rcs.pf_fin_sub')} testid="f18-pf-fin" />
            <div className="c4-note" data-testid="f18-pf-same">{t('ws.rcs.pf_same')}</div>
          </div>
          {v.single ? <Sec kind="warn" testid="f18-pf-one"><div role="status"><Chip kind="warn sym">{t('ws.rcs.pf_one_badge')}</Chip> {t('ws.rcs.pf_one')}</div></Sec> : null}
          {v.ties.map((x) => <div key={x.priority} className="c4-errstrip" role="alert" data-testid={'f18-pf-tie-' + x.priority}>{t(x.names.length > 2 ? 'ws.rcs.pf_tie_all' : 'ws.rcs.pf_tie', { names: names(x), n: x.priority })}</div>)}
          {v.over ? <div className="c4-note c4-bad" role="alert" data-testid="f18-pf-over">{t('ws.rcs.pf_over', { n: v.over })}</div> : null}
          {v.activityError ? <div className="c4-note c4-bad" role="alert" data-testid="f18-pf-acterr">{t('ws.rcs.pf_act_err', { e: v.activityError })}</div> : null}
        </>) : null}
      </Sec>
      <Sec title={t('ws.rcs.pf_base_hd')} testid="f18-pf-base">
        <Check off={locked} checked={updateBaselineOn(app.project)} onChange={(x) => api.setExt('F19', { ...(api.ext('F19') || {}), updateBaseline: x }, t('ws.rcs.pf_base'))} label={<>{t('ws.rcs.pf_base')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></>} sub={t('ws.rcs.pf_base_sub')} testid="f18-pf-base-opt" />
        {base && cmp ? (<>
          <div className="c4-note" role="status" data-testid="f18-pf-base-from">{t('ws.rcs.pf_base_from', { cmd: base.cmd.toUpperCase(), at: base.at.slice(0, 16).replace('T', ' '), finish: base.makespan })}</div>
          {cmp.moved || cmp.finishDelta ? (<>
            <div className="c4-note" data-testid="f18-pf-base-summary">{t('ws.rcs.pf_base_summary', { moved: cmp.moved, added: cmp.added, removed: cmp.removed })} {t('ws.rcs.pf_base_finish', { n: (cmp.finishDelta > 0 ? '+' : '') + cmp.finishDelta })}</div>
            <table className="c4-tbl plain" data-testid="f18-pf-base-table"><caption className="c4-muted">{t('ws.rcs.pf_base_cmp_hd')}</caption><thead><tr><th>{t('ws.rcs.pf_base_col_act')}</th><th>{t('ws.rcs.pf_base_col_ds')}</th><th>{t('ws.rcs.pf_base_col_df')}</th></tr></thead>
              <tbody>{cmp.rows.slice(0, BASE_ROWS).map((r) => (
                <tr key={r.id} data-testid={'f18-pf-base-row-' + r.id}><td>{r.name}</td><td className="c4-mono">{signed(r.dStart)}</td><td className="c4-mono">{signed(r.dFinish)}</td></tr>))}</tbody></table>
          </>) : <div className="c4-note" role="status" data-testid="f18-pf-base-nomove">{t('ws.rcs.pf_base_nomove')}</div>}
          <Btn onClick={() => api.setExt(BASE_KEY, null, t('ws.rcs.pf_base_clear'))} disabled={locked} data-testid="f18-pf-base-clear">{t('ws.rcs.pf_base_clear')}</Btn>
        </>) : <div className="c4-note" role="status" data-testid="f18-pf-base-none">{t('ws.rcs.pf_base_none')}</div>}
      </Sec>
    </>
  );
}
