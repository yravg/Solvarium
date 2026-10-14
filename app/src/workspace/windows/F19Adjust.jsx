// F19 durations block (board L-04): Adjust activity durations / Cancel adjustment, the engine that does it (Spider minute CPM or the Solvarium day grid, owner decision: both stay,
// Spider is the default while the project has a Spider file), the option to shorten, and the table of stored vs adjusted durations so a changed duration is never silent.
// Reads and writes the draft record `d` of the F19 window; the computation is logic/dayAdjust.js.
import React from 'react';
import { adjustEligible, adjustEngineOf, adjustSkip, adjustSourceOf, alignAdjust, dayAdjust, setAdjustable } from '../logic/dayAdjust.js';
import { normalizeCalcOptions } from '../logic/calcOptions.js';
import { Chip, Check, Radio } from './c04kit.jsx';

export default function F19Adjust({ api, d, set, hasSpider }) {
  const t = api.t, project = api.project(), locked = api.role() === 'viewer';
  const engine = adjustEngineOf(d, hasSpider), active = d.adjustDurations && !d.cancelAdjust, overridden = d.adjustDurations && d.cancelAdjust;
  const source = adjustSourceOf(d), skip = adjustSkip(project, d);
  const eligible = React.useMemo(() => adjustEligible(project), [project]);
  const result = React.useMemo(() => (active && engine === 'airl' ? dayAdjust(project, normalizeCalcOptions(d)) : null), [project, active, engine, d.adjustShrink, d.adjustExclude, d.adjustSource]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(((result && result.rows) || []).map(r => [r.id, r]));
  // 'flag' source: the box is the Adjustable flag of the activity (L-04), saved at once like an F01 edit; 'list' source (default): the draft exclude list of this window
  const toggle = (id, on) => {
    if (source !== 'flag') return set({ adjustExclude: on ? (d.adjustExclude || []).filter(x => x !== id) : [...(d.adjustExclude || []), id] });
    const r = api.commit(setAdjustable(project, id, on, { list: false }), t('ws.opts.adjust'));
    if (r && r.error) api.toast(r.error);
  };
  // switching the source never loses the other store: list -> flag writes the draft list into the flags first, flag -> list takes the flagged ids as the list
  const pickSource = (v) => {
    if (v === source) return;
    if (v === 'flag') { const al = alignAdjust(project, normalizeCalcOptions(d)); if (al.project !== project) { const r = api.commit(al.project, t('ws.opts.adjust')); if (r && r.error) return api.toast(r.error); } return set({ adjustSource: v }); }
    set({ adjustSource: v, adjustExclude: project.activities.filter(a => a.adjustable === false).map(a => a.id) });
  };
  return (
    <>
      <Check off={locked} checked={d.adjustDurations} onChange={(v) => set({ adjustDurations: v })} label={t('ws.opts.adjust')} sub={locked ? t('ws.opts.adj_ro') : overridden ? t('ws.opts.adj_over') : t('ws.opts.adjust_sub')} testid="f19-adjust" />
      <Check off={locked} checked={d.cancelAdjust} onChange={(v) => set({ cancelAdjust: v })} label={t('ws.opts.cancel_adjust')} sub={t('ws.opts.cancel_adjust_sub')} testid="f19-cancel-adjust" />
      {overridden ? <div className="c4-note c4-warn" role="status" data-testid="f19-adj-over">{t('ws.opts.adj_over_note')}</div> : null}
      {d.adjustDurations ? (
        <div style={{ marginLeft: 22 }} data-testid="f19-adj">
          <Radio value={engine} onChange={(v) => set({ adjustEngine: v })} testid="f19-adj-engine"
            options={[{ v: 'spider', label: t('ws.opts.adj_spider'), no: locked || !hasSpider, title: hasSpider ? '' : t('ws.opts.adj_need_spider') }, { v: 'airl', label: t('ws.opts.adj_airl'), no: locked }]} />
          {!hasSpider ? <div className="c4-note" role="status" data-testid="f19-adj-need"><Chip kind="na">{t('ws.opts.adj_need_chip')}</Chip> {t('ws.opts.adj_need_spider')}</div> : null}
          {engine === 'spider' ? <div className="c4-note" data-testid="f19-adj-spider-note">{t('ws.opts.adj_spider_note')}</div> : (<>
            <Check off={locked} checked={d.adjustShrink} onChange={(v) => set({ adjustShrink: v })} label={t('ws.opts.adj_shrink')} sub={t('ws.opts.adj_shrink_sub')} testid="f19-adj-shrink" />
            <Radio value={source} onChange={pickSource} testid="f19-adj-source"
              options={['list', 'flag'].map(v => ({ v, label: t('ws.opts.adj_source_' + v), no: locked }))} />
            <div className="c4-note" data-testid="f19-adj-source-note">{t('ws.opts.adj_source')}: {t('ws.opts.adj_source_sub')}</div>
            {!eligible.length ? <div className="c4-note" role="status" data-testid="f19-adj-none">{t('ws.opts.adj_none')}</div> : (
              <table className="c4-tbl" data-testid="f19-adj-table"><thead><tr><th>{t('ws.opts.adj_col_in')}</th><th>{t('ws.opts.adj_col_act')}</th><th>{t('ws.opts.adj_col_stored')}</th><th>{t('ws.opts.adj_col_adj')}</th><th>{t('ws.opts.adj_col_win')}</th></tr></thead>
                <tbody>{eligible.map(e => { const r = byId.get(e.id), off = skip.has(e.id); return (
                  <tr key={e.id} data-testid={'f19-adj-row-' + e.id} className={r && r.state === 'kept' ? 'c4-warn' : undefined}>
                    <td><input type="checkbox" checked={!off} disabled={locked} aria-label={t('ws.opts.adj_col_in') + ' ' + e.name} onChange={(ev) => toggle(e.id, ev.target.checked)} data-testid={'f19-adj-in-' + e.id} /></td>
                    <td>{e.name}</td><td className="c4-mono">{e.dur} d</td>
                    <td className="c4-mono" data-testid={'f19-adj-new-' + e.id}>{r ? r.adjusted + ' d' : '—'}{r && r.state === 'kept' ? ' · ' + t('ws.opts.adj_kept') : ''}</td>
                    <td className="c4-mono">{r ? r.window + ' d' : '—'}</td></tr>); })}</tbody></table>)}
            {result && !result.converged ? <div className="c4-note c4-bad" role="alert" data-testid="f19-adj-conv">{t('ws.opts.adj_conv')}</div> : null}
          </>)}
        </div>
      ) : null}
    </>
  );
}
