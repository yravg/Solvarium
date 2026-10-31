import Rail from './Rail.jsx';
import React from 'react';
import sx from '../util/sx.js';
import { useUncertainty, UncHead, UncCells, UncBar } from './DataUncertainty.jsx';
import { tr } from '../i18n/index.js';
import { canEdit, useRole } from '../projects/role.js';
import WsEmbed from '../workspace/components/WsEmbed.jsx';
import { useBus } from '../workspace/components/useBus.js';
import { sortRows } from '../workspace/logic/rowSort.js';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };
const headCell = { fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' };
const cellInput = { fontSize: 11, padding: '4px 7px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' };

export default function DataTab({ v, ctx, app }) {
  const u = useUncertainty(ctx);
  // Filters / Sort menus (F24) and the selector bar (F20) share their state with the Gantt and the F09 table through the view bus
  const [wsFilter] = useBus('filter', null), [wsSort] = useBus('sort.activities', null), wsIds = wsFilter && wsFilter.ids ? new Set(wsFilter.ids) : null;
  const shown = (a) => (!u || u.show(a.id)) && (!wsIds || wsIds.has(a.id));
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer can look but not save
  return (
    <fieldset disabled={viewOnly} data-testid="data-fieldset" title={viewOnly ? tr('roles.viewer_tip') : undefined} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, height: '100%' }}>
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 12, padding: '12px 18px', minHeight: 0 }}>
      <Rail id="data-left" side="left" label={tr('datatab.project')} width={330}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('datatab.project')}</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {v.dProjFields.map(f => (
              <label key={f.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12, color: 'var(--text-2)' }}>
                {f.label}
                <input key={f.key} defaultValue={f.value} onBlur={f.onBlur} style={{ width: 130, fontSize: 12, padding: '5px 8px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', textAlign: 'right' }} />
              </label>
            ))}
          </div>
        </div>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('datatab.resources')}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 64px 74px', gap: '4px 8px', padding: '8px 12px 4px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
            <span>NAME</span><span style={{ textAlign: 'right' }}>CAP</span><span style={{ textAlign: 'right' }}>RATE/D</span>
          </div>
          <div style={{ padding: '0 12px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {v.dRes.map(r => (
              <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '1fr 64px 74px', gap: 8, alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text)' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: r.color }} />{r.name}</div>
                <input key={r.capKey} aria-label={'CAP ' + r.name} defaultValue={r.cap} onBlur={r.onCap} style={{ fontSize: 11.5, padding: '4px 6px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', textAlign: 'right', color: 'var(--text)' }} />
                <input key={r.rateKey} aria-label={'RATE/D ' + r.name} defaultValue={r.rate} onBlur={r.onRate} style={{ fontSize: 11.5, padding: '4px 6px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', textAlign: 'right', color: 'var(--text)' }} />
              </div>
            ))}
          </div>
        </div>
        <div style={{ ...card, padding: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={v.onApply} data-testid="data-apply" className="btn primary" style={{ flex: 1 }}>{tr('datatab.apply_re_solve')}</button>
            <button onClick={v.onRevert} className="btn ghost">{tr('datatab.revert')}</button>
          </div>
          {v.dHasErrors ? (
            <div style={{ marginTop: 10, borderRadius: 6, background: 'var(--bad-soft)', border: '1px solid var(--bad-line)', padding: '8px 10px' }}>
              {v.dErrors.map(e => (
                <div key={e.key} style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--bad-ink)', padding: '1px 0' }}>{e.msg}</div>
              ))}
            </div>
          ) : null}
          <div style={{ marginTop: 10, fontSize: 11, lineHeight: 1.55, color: 'var(--muted)' }}>{v.dNote}</div>
        </div>
      </div>
      </Rail>

      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden' }}>
        <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--line)' }}>
          <span style={secLbl}>{tr('datatab.activities')}</span>
          <span style={{ fontSize: 11.5, color: 'var(--muted)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.dActsCaption}>{v.dActsCaption}</span>
          <WsEmbed app={app} kind="filters" mode="data" />
          <div style={{ flex: 1 }} />
          <UncBar u={u} />
          {v.dEditable ? (
            <button onClick={v.onAddAct} className="btn sm">{tr('datatab.add_activity')}</button>
          ) : null}
        </div>
        <div style={{ position: 'sticky', left: 0, width: 'min(100%, calc(100vw - 460px))', boxSizing: 'border-box' }}><WsEmbed app={app} kind="selector" tableView="activities" /></div>
        <div data-testid="data-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <div style={{ width: 'max-content', minWidth: '100%' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 1, background: card.background }}>
        <div style={sx(v.dHeadGrid)}>
          <span style={headCell}>ID</span>
          <span style={headCell}>NAME</span>
          <span style={{ ...headCell, textAlign: 'right' }}>DUR</span>
          <UncHead u={u} />
          <span style={headCell}>START DATE</span>
          <span style={headCell}>{tr('datatab.finish_date')}</span>
          <span style={headCell}>CAL</span>
          <span style={headCell} title={v.dContractTip}>{v.dContractHead}</span>
          <span style={{ ...headCell, textAlign: 'right' }} title={v.dCrashTip}>{v.dCrashCutHead}</span>
          <span style={{ ...headCell, textAlign: 'right' }} title={v.dCrashTip}>{v.dCrashCostHead}</span>
          <span style={headCell}>{tr('datatab.predecessors_id_type_lag')}</span>
          {v.dResHead.map(h => (
            <span key={h.key} title={h.title} style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.04em', color: h.color, textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.label}</span>
          ))}
        </div>
        </div>
        <div>
          {u && u.empty ? <div data-testid="unc-empty" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>{tr('data.unc_empty')}</div> : null}
          {v.dEditable ? sortRows(v.dActs.filter(shown), wsSort).map(a => (
            <div key={a.id} style={sx(a.grid)}>
              <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{a.id}</span>
              <input key={a.nameKey} aria-label={'NAME ' + a.id} defaultValue={a.name} onBlur={a.onName} style={{ fontFamily: "var(--font-sans)", fontSize: 12, padding: '4px 7px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }} />
              <input key={a.durKey} aria-label={'DUR ' + a.id} defaultValue={a.dur} onBlur={a.onDur} data-testid={'dur-' + a.id} style={{ ...cellInput, fontSize: 11.5, padding: '4px 6px', textAlign: 'right' }} />
              <UncCells u={u} id={a.id} />
              <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{a.sd}</span>
              <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{a.fd}</span>
              <select key={a.calKey} aria-label={'CAL ' + a.id} defaultValue={a.cal} onChange={a.onCal} style={{ fontSize: 10.5, padding: '4px 3px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }}>
                <option value="wd5">{tr('datatab.5_day')}</option>
                <option value="all7">24/7</option>
                {a.calOpts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }} title={a.contractErr || v.dContractTip}>
                <input type="checkbox" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey + 'f'} defaultChecked={a.contract} onChange={a.onContract} data-testid={'contract-' + a.id} />
                <input type="date" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey} defaultValue={a.contractDate} onBlur={a.onContractDate} disabled={!a.contract} data-bad={a.contractErr ? '1' : undefined} style={{ ...cellInput, width: 108, padding: '3px 4px', fontSize: 10.5, ...(a.contractErr ? { borderColor: 'var(--bad)', boxShadow: '0 0 0 1px #D9482B' } : null) }} />
              </span>
              {['Cut', 'Cost'].map(k => (
                <input key={a.crashKey + k} aria-label={(k === 'Cut' ? v.dCrashCutHead : v.dCrashCostHead) + ' ' + a.id} defaultValue={a['crash' + k]} onBlur={a['onCrash' + k]} inputMode="decimal" title={a.crashErr || v.dCrashTip} data-bad={a.crashErr ? '1' : undefined} data-testid={'crash-' + k.toLowerCase() + '-' + a.id}
                  style={{ ...cellInput, padding: '4px 5px', textAlign: 'right', ...(a.crashErr ? { borderColor: 'var(--bad)', boxShadow: '0 0 0 1px #D9482B' } : null) }} />
              ))}
              <input key={a.predsKey} aria-label={tr('datatab.predecessors_id_type_lag') + ' ' + a.id} defaultValue={a.preds} onBlur={a.onPreds} title={a.predErr || a.predTip} data-bad={a.predErr ? '1' : undefined} data-testid={'pred-' + a.id} style={a.predErr ? { ...cellInput, borderColor: 'var(--bad)', boxShadow: '0 0 0 1px #D9482B' } : cellInput} />
              {a.reqCells.map(c => (
                <input key={c.key} aria-label={c.rid + ' ' + a.id} defaultValue={c.val} onBlur={c.onBlur} data-testid={'req-' + a.id + '-' + c.rid} style={{ ...cellInput, padding: '4px 5px', textAlign: 'right' }} />
              ))}
            </div>
          )) : null}
          {v.dReadonly ? (
            <>
              <div style={{ padding: 14, fontSize: 12, lineHeight: 1.6, color: 'var(--muted)' }}>{v.dReadonlyNote}</div>
              {sortRows(v.dActsRo.filter(shown), wsSort).map(a => (
                <div key={a.id} style={sx(a.grid)}>
                  <span style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: 'var(--muted)' }}>{a.id}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--text)' }}>{a.name}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, textAlign: 'right', color: 'var(--text-2)' }}>{a.dur}</span>
                  <UncCells u={u} id={a.id} />
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text)', whiteSpace: 'nowrap' }}>{a.sd}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text)', whiteSpace: 'nowrap' }}>{a.fd}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--muted)' }}>{a.cal}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text)' }}>{a.contractDate}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, textAlign: 'right', color: 'var(--text-2)' }}>{a.crashCut}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, textAlign: 'right', color: 'var(--text-2)' }}>{a.crashCost}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.preds}</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', gridColumn: 'span ' + v.dResSpan, textAlign: 'right' }}>{a.req}</span>
                </div>
              ))}
            </>
          ) : null}
        </div>
        </div>
        </div>
      </div>
    </div>
    </fieldset>
  );
}
