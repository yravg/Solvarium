import Rail from './Rail.jsx';
import React from 'react';
import { useUncertainty, UncHead, UncCols, UncCells, UncBar } from './DataUncertainty.jsx';
import { tr } from '../i18n/index.js';
import { canEdit, useRole } from '../projects/role.js';
import WsEmbed from '../workspace/components/WsEmbed.jsx';
import { useBus } from '../workspace/components/useBus.js';
import { sortRows } from '../workspace/logic/rowSort.js';
import { useWsStrings } from '../workspace/strings.js';
import { Select, Table, Th } from '../design/ui';
import './datatab.css';

const sent = (s = '') => s.charAt(0) + s.slice(1).toLowerCase(); // the older heads are stored in capitals, in every language
const DUR_W = 40, DATE_W = 78, CAL_W = 64, CONTRACT_W = 118, CUT_W = 46, COST_W = 56, RES_W = 58, ID_W = 40, UNC_W = 216;
const NAME_MIN = 200, PRED_W = 128; // T-UI-AUDIT F12: 200 px keeps the distinguishing end of a name ("... zone A" / "... zone B") in view

// The project fields and the resources stay beside the sheet, as the owner keeps them; the rail folds for full width.
function ProjectPanel({ v }) {
  return (
    <Rail id="data-left" side="left" label={sent(tr('datatab.project'))} width={330}>
      <div className="dta-form">
        <section aria-label={sent(tr('datatab.project'))}>
          <h3>{sent(tr('datatab.project'))}</h3>
          <div className="dta-fields">
            {v.dProjFields.map(f => <label key={f.key}><span>{f.label}</span><input key={f.key} className="dta-ci r" defaultValue={f.value} onBlur={f.onBlur} /></label>)}
          </div>
          {v.dNote ? <p className="m">{v.dNote}</p> : null}
        </section>
        <section aria-label={sent(tr('datatab.resources'))}>
          <h3>{sent(tr('datatab.resources'))}</h3>
          <Table label={sent(tr('datatab.resources'))} sheet>
            <colgroup><col /><col style={{ width: 64 }} /><col style={{ width: 74 }} /></colgroup>
            <thead><tr><Th>{tr('ws.data.col_name')}</Th><Th num>{tr('ws.data.col_cap')}</Th><Th num>{tr('ws.data.col_rate')}</Th></tr></thead>
            <tbody>
              {v.dRes.map(r => (
                <tr key={r.key}>
                  <td className="dta-tx" title={r.name}><i className="dta-sq" style={{ background: r.color }} />{r.name}</td>
                  <td><input key={r.capKey} className="dta-ci r" aria-label={tr('ws.data.col_cap') + ' ' + r.name} defaultValue={r.cap} onBlur={r.onCap} /></td>
                  <td><input key={r.rateKey} className="dta-ci r" aria-label={tr('ws.data.col_rate') + ' ' + r.name} defaultValue={r.rate} onBlur={r.onRate} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      </div>
    </Rail>
  );
}

export default function DataTab({ v, ctx, app }) {
  useWsStrings(); // the column heads are ws.data.* strings
  const u = useUncertainty(ctx);
  // Filters / Sort menus (F24) and the selector bar (F20) share their state with the Gantt and the F09 table through the view bus
  const [wsFilter] = useBus('filter', null), [wsSort] = useBus('sort.activities', null), wsIds = wsFilter && wsFilter.ids ? new Set(wsFilter.ids) : null;
  const shown = (a) => (!u || u.show(a.id)) && (!wsIds || wsIds.has(a.id));
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer can look but not save
  const nActs = v.dEditable ? v.dActs.length : v.dActsRo.length;
  const minW = ID_W + NAME_MIN + DUR_W + (u ? UNC_W : 0) + 2 * DATE_W + CAL_W + CONTRACT_W + CUT_W + COST_W + PRED_W + v.dResHead.length * RES_W;
  return (
    <div className="dta">
      <div className="dta-bar">
        <h2>{sent(tr('datatab.activities'))}<small>{nActs}</small></h2>
        <span className="sp" />
        <button type="button" onClick={v.onRevert} className="btn" disabled={viewOnly}>{tr('datatab.revert')}</button>
        <button type="button" onClick={v.onApply} data-testid="data-apply" className="btn primary" disabled={viewOnly}>{tr('datatab.apply_re_solve')}</button>
      </div>
      {v.dHasErrors ? <div className="dta-errors" role="alert">{v.dErrors.map(e => <div key={e.key}>{e.msg}</div>)}</div> : null}
      <fieldset disabled={viewOnly} data-testid="data-fieldset" title={viewOnly ? tr('roles.viewer_tip') : undefined} className="dta-body">
        <ProjectPanel v={v} />
        <div className="dta-main">
          <div className="dta-tools">
            <WsEmbed app={app} kind="selector" tableView="activities" />
            <WsEmbed app={app} kind="filters" mode="data" />
            <span className="sp" />
            <UncBar u={u} />
            {v.dEditable ? <button type="button" onClick={v.onAddAct} className="btn">{tr('datatab.add_activity')}</button> : null}
          </div>
          {u && u.empty ? <div data-testid="unc-empty" className="dta-note">{tr('data.unc_empty')}</div> : null}
          {v.dReadonly ? <div className="dta-note">{v.dReadonlyNote}</div> : null}
          <Table label={sent(tr('datatab.activities'))} sheet testid="data-scroll" className="dta-sheet" style={{ minWidth: minW }}>
            <colgroup>
              <col style={{ width: ID_W }} /><col /><col style={{ width: DUR_W }} /><UncCols u={u} /><col style={{ width: DATE_W }} /><col style={{ width: DATE_W }} /><col style={{ width: CAL_W }} />
              <col style={{ width: CONTRACT_W }} /><col style={{ width: CUT_W }} /><col style={{ width: COST_W }} /><col style={{ width: PRED_W }} />
              {v.dResHead.map(h => <col key={h.key} style={{ width: RES_W }} />)}
            </colgroup>
            <thead><tr>
              <Th>{tr('ws.data.col_id')}</Th>
              <Th>{tr('ws.data.col_name')}</Th>
              <Th num>{tr('ws.data.col_dur')}</Th>
              <UncHead u={u} />
              <Th>{tr('ws.data.col_start')}</Th>
              <Th>{sent(tr('datatab.finish_date'))}</Th>
              <Th>{tr('ws.data.col_cal')}</Th>
              <Th title={v.dContractHead + ' · ' + v.dContractTip}>{sent(v.dContractHead)}</Th>
              <Th num title={v.dCrashCutHead + ' · ' + v.dCrashTip}>{sent(v.dCrashCutHead)}</Th>
              <Th num title={v.dCrashCostHead + ' · ' + v.dCrashTip}>{sent(v.dCrashCostHead)}</Th>
              <Th>{sent(tr('datatab.predecessors_id_type_lag'))}</Th>
              {v.dResHead.map(h => <Th key={h.key} num title={h.title}>{h.label}</Th>)}
            </tr></thead>
            <tbody>
              {v.dEditable ? sortRows(v.dActs.filter(shown), wsSort).map(a => (
                <tr key={a.id}>
                  <td className="dta-id">{a.id}</td>
                  <td><input key={a.nameKey} className="dta-ci" aria-label={tr('ws.data.col_name') + ' ' + a.id} title={a.name} defaultValue={a.name} onBlur={a.onName} /></td>
                  <td><input key={a.durKey} className="dta-ci r" aria-label={tr('ws.data.col_dur') + ' ' + a.id} defaultValue={a.dur} onBlur={a.onDur} data-testid={'dur-' + a.id} /></td>
                  <UncCells u={u} id={a.id} />
                  <td className="dta-ro">{a.sd}</td>
                  <td className="dta-ro">{a.fd}</td>
                  <td>
                    <Select quiet key={a.calKey} aria-label={tr('ws.data.col_cal') + ' ' + a.id} defaultValue={a.cal} onChange={a.onCal}>
                      <option value="wd5">{tr('datatab.5_day')}</option>
                      <option value="all7">24/7</option>
                      {a.calOpts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </td>
                  <td>
                    <span className="dta-cm" title={a.contractErr || v.dContractTip}>
                      <input type="checkbox" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey + 'f'} defaultChecked={a.contract} onChange={a.onContract} data-testid={'contract-' + a.id} />
                      {a.contract ? <input type="date" className="dta-ci" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey} defaultValue={a.contractDate} onBlur={a.onContractDate} data-bad={a.contractErr ? '1' : undefined} /> : <span className="m">—</span>}
                    </span>
                  </td>
                  {['Cut', 'Cost'].map(k => (
                    <td key={k}><input key={a.crashKey + k} className="dta-ci r" aria-label={(k === 'Cut' ? v.dCrashCutHead : v.dCrashCostHead) + ' ' + a.id} defaultValue={a['crash' + k]} onBlur={a['onCrash' + k]} inputMode="decimal" title={a.crashErr || v.dCrashTip} data-bad={a.crashErr ? '1' : undefined} data-testid={'crash-' + k.toLowerCase() + '-' + a.id} /></td>
                  ))}
                  <td><input key={a.predsKey} className="dta-ci" aria-label={tr('datatab.predecessors_id_type_lag') + ' ' + a.id} defaultValue={a.preds} onBlur={a.onPreds} title={a.predErr || a.predTip} data-bad={a.predErr ? '1' : undefined} data-testid={'pred-' + a.id} /></td>
                  {a.reqCells.map(c => (
                    <td key={c.key}><input key={c.key} className="dta-ci r" aria-label={sent(tr('datatab.resources')) + ' ' + c.rid + ' ' + a.id} defaultValue={c.val} onBlur={c.onBlur} data-testid={'req-' + a.id + '-' + c.rid} /></td>
                  ))}
                </tr>
              )) : null}
              {v.dReadonly ? sortRows(v.dActsRo.filter(shown), wsSort).map(a => (
                <tr key={a.id}>
                  <td className="dta-id" title={a.id}>{a.id}</td>
                  <td className="dta-tx" title={a.name}>{a.name}</td>
                  <td className="dta-ro num">{a.dur}</td>
                  <UncCells u={u} id={a.id} />
                  <td className="dta-ro">{a.sd}</td>
                  <td className="dta-ro">{a.fd}</td>
                  <td className="dta-ro">{a.cal}</td>
                  <td className="dta-ro">{a.contractDate}</td>
                  <td className="dta-ro num">{a.crashCut}</td>
                  <td className="dta-ro num">{a.crashCost}</td>
                  <td className="dta-ro" title={a.preds}>{a.preds}</td>
                  <td className="dta-ro num" colSpan={v.dResSpan}>{a.req}</td>
                </tr>
              )) : null}
            </tbody>
          </Table>
          <div className="dta-foot" title={v.dActsCaption}>{v.dActsCaption}</div>
        </div>
      </fieldset>
    </div>
  );
}
