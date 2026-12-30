// F19 durations block (board L-04): Adjust activity durations / Cancel adjustment, the engine that does it (Spider minute CPM or the Solvarium day grid, owner decision: both stay,
// Spider is the default while the project has a Spider file), the option to shorten, and the table of stored vs adjusted durations so a changed duration is never silent.
// Reads and writes the draft record `d` of the F19 window; the computation is logic/dayAdjust.js.
import React, { useMemo } from 'react';
import { adjustEligible, adjustEngineOf, adjustSkip, adjustSourceOf, alignAdjust, dayAdjust, setAdjustable } from '../logic/dayAdjust.ts';
import { normalizeCalcOptions } from '../logic/calcOptions.ts';
import { spiderAdjustInfo } from '../logic/adjustFloor.ts';
import { Chip, Check, Radio } from './c04kit.tsx';

interface AdjustDraft {
  adjustDurations?: boolean;
  cancelAdjust?: boolean;
  adjustEngine?: 'spider' | 'airl';
  adjustShrink?: boolean;
  adjustExclude?: string[];
  adjustSource?: 'list' | 'flag';
}

interface AdjustProject {
  name?: string;
  activities: { id: string; adjustable?: boolean }[];
}

interface EligibleActivity {
  id: string;
  name: string;
  dur: number;
}

interface DayAdjustRow {
  id: string;
  name: string;
  stored: number;
  adjusted: number;
  window: number;
  state: string;
}

interface DayAdjustResult {
  rows: DayAdjustRow[];
  converged: boolean;
}

interface SpiderAdjustRow {
  id: string;
  name: string;
  storedH: number;
  adjustedH: number;
  hit?: boolean;
  workloadH?: number;
  units: number;
  floorH: number;
}

interface SpiderAdjustResult {
  eligible: number;
  rows: SpiderAdjustRow[];
}

export interface F19AdjustProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    project: () => AdjustProject;
    role: () => string;
    commit: (project: unknown, label?: string) => { error?: string } | null | undefined;
    toast: (msg: string) => void;
  };
  d: AdjustDraft;
  set: (patch: Partial<AdjustDraft>) => void;
  hasSpider?: boolean;
  onProfile?: () => void;
}

const hrs = (h: number): string => String(Math.round(h * 100) / 100);

export default function F19Adjust({ api, d, set, hasSpider, onProfile }: F19AdjustProps) {
  const t = api.t;
  const project = api.project();
  const locked = api.role() === 'viewer';
  const engine = adjustEngineOf(d, hasSpider) as 'spider' | 'airl';
  const active = Boolean(d.adjustDurations && !d.cancelAdjust);
  const overridden = Boolean(d.adjustDurations && d.cancelAdjust);
  const source = adjustSourceOf(d) as 'list' | 'flag';
  const skip = adjustSkip(project, d) as Set<string>;
  const eligible = useMemo<EligibleActivity[]>(() => adjustEligible(project) as EligibleActivity[], [project]);
  const result = useMemo<DayAdjustResult | null>(() => (active && engine === 'airl' ? (dayAdjust(project, normalizeCalcOptions(d)) as DayAdjustResult) : null), [project, active, engine, d.adjustShrink, d.adjustExclude, d.adjustSource]); // eslint-disable-line react-hooks/exhaustive-deps
  const sp = useMemo<SpiderAdjustResult | null>(() => (active && engine === 'spider' ? (spiderAdjustInfo(project, normalizeCalcOptions(d)) as SpiderAdjustResult) : null), [project, active, engine, d.adjustEngine]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(((result && result.rows) || []).map((r) => [r.id, r]));
  // 'flag' source: the box is the Adjustable flag of the activity (L-04), saved at once like an F01 edit; 'list' source (default): the draft exclude list of this window
  const toggle = (id: string, on: boolean) => {
    if (source !== 'flag') return set({ adjustExclude: on ? (d.adjustExclude || []).filter((x) => x !== id) : [...(d.adjustExclude || []), id] });
    const r = api.commit(setAdjustable(project, id, on, { list: false }), t('ws.opts.adjust'));
    if (r && r.error) api.toast(r.error);
  };
  // switching the source never loses the other store: list -> flag writes the draft list into the flags first, flag -> list takes the flagged ids as the list
  const pickSource = (v: 'list' | 'flag') => {
    if (v === source) return;
    if (v === 'flag') {
      const al = alignAdjust(project, normalizeCalcOptions(d)) as { project: AdjustProject };
      if (al.project !== project) {
        const r = api.commit(al.project, t('ws.opts.adjust'));
        if (r && r.error) return api.toast(r.error);
      }
      return set({ adjustSource: v });
    }
    set({ adjustSource: v, adjustExclude: project.activities.filter((a) => a.adjustable === false).map((a) => a.id) });
  };
  return (
    <>
      <div className={overridden ? 'c4-conflict' : undefined} data-testid={overridden ? 'f19-adj-conflict' : undefined}>
        {overridden ? <Chip kind="warn sym" testid="f19-adj-conflict-chip">{t('ws.opts.adj_conflict')}</Chip> : null}
        <Check off={locked} checked={d.adjustDurations} onChange={(v) => set({ adjustDurations: v })} label={t('ws.opts.adjust')} sub={locked ? t('ws.opts.adj_ro') : overridden ? t('ws.opts.adj_over') : t('ws.opts.adjust_sub')} testid="f19-adjust" />
        <Check off={locked} checked={d.cancelAdjust} onChange={(v) => set({ cancelAdjust: v })} label={t('ws.opts.cancel_adjust')} sub={t('ws.opts.cancel_adjust_sub')} testid="f19-cancel-adjust" />
        {overridden ? <div className="c4-note c4-warn" role="status" data-testid="f19-adj-over">{t('ws.opts.adj_over_note')}</div> : null}
      </div>
      {!hasSpider ? (
        <div className="c4-note c4-infobox" role="status" data-testid="f19-adj-need">
          <span aria-hidden="true" className="c4-info-i">i</span>
          <div><b>{t('ws.opts.adj_need_lead')}</b> {t('ws.opts.adj_need_spider')} {onProfile ? <a href="#profile" onClick={(e) => { e.preventDefault(); onProfile(); }} data-testid="f19-adj-profile-link">{t('ws.opts.adj_profile')}</a> : null} <Chip kind="na">{t('ws.opts.adj_need_chip')}</Chip>
            <div>{t('ws.opts.adj_need_line', { name: project.name || '—' })}</div></div>
        </div>) : null}
      {d.adjustDurations ? (
        <div style={{ marginLeft: 22 }} data-testid="f19-adj">
          <Radio value={engine} onChange={(v) => set({ adjustEngine: v })} testid="f19-adj-engine"
            options={[{ v: 'spider', label: t('ws.opts.adj_spider'), no: locked || !hasSpider, title: hasSpider ? '' : t('ws.opts.adj_need_spider') }, { v: 'airl', label: t('ws.opts.adj_airl'), no: locked }]} />
          {engine === 'spider' ? (<>
            <div className="c4-note" data-testid="f19-adj-spider-note">{t('ws.opts.adj_spider_note')}</div>
            {sp && !sp.eligible ? <div className="c4-note" role="status" data-testid="f19-adj-sp-none">{t('ws.opts.adj_none_marked')}</div> : null}
            {sp && sp.eligible ? (
              <table className="c4-tbl" data-testid="f19-adj-sp-table" aria-label={t('ws.opts.adj_sp_moved')}><thead><tr><th>{t('ws.opts.adj_col_act')}</th><th>{t('ws.opts.adj_col_stored')}</th><th>{t('ws.opts.adj_col_adj')}</th></tr></thead>
                <tbody>{sp.rows.map((r) => (
                  <tr key={r.id} data-testid={'f19-adj-sp-row-' + r.id} className={r.hit ? 'c4-warn' : undefined}><td>{r.name}</td><td className="c4-mono">{hrs(r.storedH)} h</td><td className="c4-mono" data-testid={'f19-adj-sp-new-' + r.id}>{hrs(r.adjustedH)} h</td></tr>))}</tbody></table>) : null}
            {sp ? sp.rows.filter((r) => r.hit).map((r) => <div key={r.id} className="c4-errstrip" role="alert" data-testid={'f19-adj-floor-' + r.id}>{r.workloadH ? t(r.units === 1 ? 'ws.opts.adj_floor_wl1' : 'ws.opts.adj_floor_wl', { name: r.name, floor: hrs(r.floorH), wl: hrs(r.workloadH), units: hrs(r.units) }) : t('ws.opts.adj_floor', { name: r.name, floor: hrs(r.floorH) })}</div>) : null}
          </>) : (<>
            <Check off={locked} checked={d.adjustShrink} onChange={(v) => set({ adjustShrink: v })} label={t('ws.opts.adj_shrink')} sub={t('ws.opts.adj_shrink_sub')} testid="f19-adj-shrink" />
            <Radio value={source} onChange={pickSource} testid="f19-adj-source"
              options={(['list', 'flag'] as const).map((v) => ({ v, label: t('ws.opts.adj_source_' + v), no: locked }))} />
            <div className="c4-note" data-testid="f19-adj-source-note">{t('ws.opts.adj_source')}: {t('ws.opts.adj_source_sub')}</div>
            {!eligible.length ? <div className="c4-note" role="status" data-testid="f19-adj-none">{t('ws.opts.adj_none')}</div> : (
              <table className="c4-tbl" data-testid="f19-adj-table"><thead><tr><th>{t('ws.opts.adj_col_in')}</th><th>{t('ws.opts.adj_col_act')}</th><th>{t('ws.opts.adj_col_stored')}</th><th>{t('ws.opts.adj_col_adj')}</th><th>{t('ws.opts.adj_col_win')}</th></tr></thead>
                <tbody>{eligible.map((e) => { const r = byId.get(e.id); const off = skip.has(e.id); return (
                  <tr key={e.id} data-testid={'f19-adj-row-' + e.id} className={r && r.state === 'kept' ? 'c4-warn' : undefined}>
                    <td><input type="checkbox" checked={!off} disabled={locked} aria-label={t('ws.opts.adj_col_in') + ' ' + e.name} onChange={(ev) => toggle(e.id, ev.target.checked)} data-testid={'f19-adj-in-' + e.id} /></td>
                    <td>{e.name}</td><td className="c4-mono">{e.dur} d</td>
                    <td className="c4-mono" data-testid={'f19-adj-new-' + e.id}>{r ? r.adjusted + ' d' : '—'}{r && r.state === 'kept' ? ' · ' + t('ws.opts.adj_kept') : ''}</td>
                    <td className="c4-mono">{r ? r.window + ' d' : '—'}</td></tr>); })}</tbody></table>)}
            {eligible.length && !eligible.some((e) => !skip.has(e.id)) ? <div className="c4-note" role="status" data-testid="f19-adj-none-marked">{t('ws.opts.adj_none_marked')}</div> : null}
            {result ? result.rows.filter((r) => r.state === 'kept').map((r) => <div key={r.id} className="c4-errstrip" role="alert" data-testid={'f19-adj-floor-' + r.id}>{t('ws.opts.adj_floor_dg', { name: r.name, floor: r.stored })}</div>) : null}
            {result && !result.converged ? <div className="c4-note c4-bad" role="alert" data-testid="f19-adj-conv">{t('ws.opts.adj_conv')}</div> : null}
          </>)}
        </div>
      ) : null}
    </>
  );
}
