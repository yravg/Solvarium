import React from 'react';
import { tr } from '../i18n/index.js';

const mono = "'IBM Plex Mono',monospace";

export default function KpiStrip({ v }) {
  const dateRef = React.useRef(null);
  const openPicker = () => { const el = dateRef.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <div className="kpis">
      {v.kpis.map(k => (
        <div key={k.key} className={'kpi' + (k.onClick ? ' click' : '')} data-testid={'kpi-' + k.key} role={k.onClick ? 'button' : undefined} tabIndex={k.onClick ? 0 : undefined}
          onClick={k.onClick} onKeyDown={k.onClick ? (e) => { if (e.key === 'Enter') k.onClick(); } : undefined}>
          <div className="k">{k.label}</div>
          <div className="v" style={{ color: k.color }}>{k.value}<small>{k.unit}</small></div>
          <div className="d" style={k.subColor ? { color: k.subColor, fontWeight: 600 } : undefined}>{k.sub}</div>
          {k.action ? <button className="btn sm primary kpi-act" data-testid="kpi-action" onClick={(e) => { e.stopPropagation(); k.action.onClick(); }}>{k.action.label} ▸</button> : null}
        </div>
      ))}
      <div style={{ flex: 1 }} />
      {v.domainBadge ? (
        <div className="kpi side" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 12, background: v.domainBadge.bg, color: v.domainBadge.color, whiteSpace: 'nowrap' }}>
            {v.domainBadge.icon} {v.domainBadge.label}
          </div>
          <div style={{ fontFamily: mono, fontSize: 9, color: '#8A8264', marginTop: 2 }}>{v.domainBadge.sub}</div>
        </div>
      ) : null}
      <div className="kpi side">
        <div className="k">{tr('kpistrip.project_start')}</div>
        <button type="button" className="kpi-date" onClick={openPicker} title={tr('kpistrip.change_the_project_start_date')}>{v.startLabel} ▾</button>
        <input ref={dateRef} type="date" value={v.startDate} onChange={v.onStartDate} tabIndex={-1} aria-hidden="true" className="kpi-date-input" />
      </div>
      <div className="kpi side" style={{ alignItems: 'flex-end' }}>
        <div className="tag" style={{ background: v.statusBg, color: v.statusColor, borderColor: 'transparent', fontWeight: 600 }}>{v.statusText}</div>
        {v.stages.length ? (
          <div className="stages" data-testid="stages">
            {v.stages.map((g, i) => <React.Fragment key={g.key}>{i ? <span className="arr">→</span> : null}<span className={g.on ? 'on' : g.done ? 'done' : ''}>{g.label}</span></React.Fragment>)}
          </div>
        ) : null}
        <div className="d">{v.refChip}</div>
        {v.calcStamp ? <div className="d" data-testid="calc-stamp" title={v.calcStamp} style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.calcStamp}</div> : null}
      </div>
    </div>
  );
}
