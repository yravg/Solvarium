// F47 · Parameters: the per-parameter editor of the report (help: Properties of Report parameters, Properties of Report formula parameter).
// One row per parameter: name, measure, version (Current / Baseline / Compared), type, cumulative, summarize at the beginning, column width; a formula
// parameter has a name and a formula over the rows above it. The numbers come from logic/reportParams.js; this file only draws and edits the list.
import React from 'react';
import * as RP from '../logic/reportParams.js';
import { Btn, Chip, Sec } from './c10kit.jsx';

const Sel = ({ value, onChange, options, testid }) => (
  <select className="c10-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid}>{options.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
);
const num = (v) => Math.round(v * 100) / 100;

/** d = the report definition (params inside), setD patches it, run = reportParams.runParams result or null, status = { baseline, compared } -> 'good' | 'warn' for the loaded versions */
export default function F47Params({ t, d, setD, run, status, can }) {
  const list = RP.normalizeParams(d.params);
  const set = (i, patch) => setD({ params: list.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const add = (formula) => setD({ params: [...list, RP.normalizeParam(formula ? { kind: 'formula', formula: list.length ? 'P1' : '' } : { measure: d.measure }, list.length)].slice(0, RP.MAX_PARAMS) });
  const opts = (key, vals) => vals.map(v => ({ v, label: t('ws.e4.pm_' + key + '_' + v) }));
  return (
    <Sec title={t('ws.e4.pm_title')} testid="f47-params" right={
      <span className="c10-filters">
        <Btn onClick={() => add(false)} disabled={!can || list.length >= RP.MAX_PARAMS} testid="f47-pm-add">{t('ws.e4.pm_add')}</Btn>
        <Btn onClick={() => add(true)} disabled={!can || list.length >= RP.MAX_PARAMS} testid="f47-pm-add-formula">{t('ws.e4.pm_add_formula')}</Btn>
      </span>}>
      {!list.length ? <div className="c10-note" data-testid="f47-pm-none">{t('ws.e4.pm_none')}</div> : (
        <>
          {list.map((p, i) => {
            const chk = p.kind === 'formula' ? RP.checkFormula(p.formula, i) : null;
            return (
              <div key={i} className="c10-filters" style={{ marginBottom: 6 }} data-testid={'f47-pm-' + i}>
                <b>{'P' + (i + 1)}</b>
                <input className="c10-input" style={{ width: 130 }} value={d.params[i] && d.params[i].name != null ? d.params[i].name : p.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={t('ws.e4.pm_name')} data-testid={'f47-pm-name-' + i} />
                {p.kind === 'formula' ? (
                  <>
                    <input className="c10-input" style={{ width: 200 }} value={p.formula} onChange={(e) => set(i, { formula: e.target.value })} aria-label={t('ws.e4.pm_formula')} placeholder="P1 - P2" data-testid={'f47-pm-formula-' + i} />
                    <Chip kind={chk.ok ? 'good' : 'bad'} testid={'f47-pm-fchip-' + i}>{chk.ok ? t('ws.e4.pm_f_ok') : t('ws.e4.pm_f_' + chk.error, { n: i })}</Chip>
                  </>
                ) : (
                  <>
                    <Sel value={p.measure} onChange={(v) => set(i, { measure: v })} options={opts('measure', ['cost', 'hours'])} testid={'f47-pm-measure-' + i} />
                    <Sel value={p.version} onChange={(v) => set(i, { version: v })} options={opts('ver', RP.VERSIONS)} testid={'f47-pm-version-' + i} />
                    {p.version !== 'current' ? <Chip kind={status[p.version] ? 'good' : 'warn'} testid={'f47-pm-vchip-' + i}>{t(status[p.version] ? 'ws.e4.ver_loaded' : p.version === 'baseline' ? 'ws.e4.pm_no_baseline' : 'ws.e4.ver_none')}</Chip> : null}
                  </>
                )}
                <Sel value={p.type} onChange={(v) => set(i, { type: v })} options={opts('type', RP.TYPES)} testid={'f47-pm-type-' + i} />
                <label className="c4-muted">{t('ws.e4.pm_cumulative')} <Sel value={p.cumulative} onChange={(v) => set(i, { cumulative: v })} options={opts('tri', RP.TRI)} testid={'f47-pm-cum-' + i} /></label>
                <label className="c4-muted">{t('ws.e4.pm_summarize')} <Sel value={p.summarize} onChange={(v) => set(i, { summarize: v })} options={opts('tri', RP.TRI)} testid={'f47-pm-sum-' + i} /></label>
                <label className="c4-muted">{t('ws.e4.pm_width')} <input type="number" className="c10-input" style={{ width: 64 }} min={RP.MIN_WIDTH} max={RP.MAX_WIDTH} value={d.params[i] && d.params[i].width != null ? d.params[i].width : p.width} onChange={(e) => set(i, { width: e.target.value })} data-testid={'f47-pm-width-' + i} /></label>
                <Btn onClick={() => setD({ params: list.filter((_, k) => k !== i) })} disabled={!can} testid={'f47-pm-del-' + i}>{t('ws.e4.pm_remove')}</Btn>
              </div>
            );
          })}
          {run ? (
            <div className="c10-tbl-wrap">
              <table className="c4-tbl" data-testid="f47-pm-table">
                <thead><tr><th>{t('ws.e4.pm_param')}</th>{run.labels.map((l, i) => <th key={i} style={{ textAlign: 'right' }}>{l}</th>)}<th style={{ textAlign: 'right' }}>{t('ws.f47.total')}</th></tr></thead>
                <tbody>{run.lines.map((l, i) => (
                  <tr key={i} data-testid={'f47-pm-row-' + i}>
                    <td>{l.name}{l.error ? <span className="c4-muted"> ({t('ws.e4.pm_f_' + l.error, { n: i })})</span> : null}</td>
                    {l.cells.map((c, k) => <td key={k} style={{ textAlign: 'right', minWidth: l.width }}>{num(c).toLocaleString('en-US')}</td>)}
                    <td style={{ textAlign: 'right', minWidth: l.width }}>{num(l.total).toLocaleString('en-US')}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="c10-note" style={{ marginTop: 6 }}>{t('ws.e4.pm_note')}</div>
        </>
      )}
    </Sec>
  );
}
