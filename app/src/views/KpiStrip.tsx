import React from 'react';
import type { ChangeEvent } from 'react';
import { tr } from '../i18n/index.js';
import { usePanels } from '../workspace/shell/adapter.js';

export interface KpiP6Note {
  text: string;
  differs?: boolean;
}

export interface KpiItem {
  key: string;
  label: string;
  value: string | number;
  unit?: string;
  color?: string;
  sub?: string;
  subColor?: string;
  tip?: string;
  p6?: KpiP6Note | null;
  onClick?: () => void;
  action?: { label: string; onClick: () => void } | null;
}

export interface KpiStage {
  key: string;
  label: string;
  on?: boolean;
  done?: boolean;
}

export interface KpiDomainBadge {
  bg: string;
  color: string;
  icon?: string;
  label: string;
  sub?: string;
}

export interface KpiStripView {
  kpis: KpiItem[];
  startLabel: string;
  startDate: string;
  onStartDate: (e: ChangeEvent<HTMLInputElement>) => void;
  domainBadge?: KpiDomainBadge | null;
  statusBg?: string;
  statusColor?: string;
  statusText?: string;
  stages: KpiStage[];
  refChip?: string;
  calcStamp?: string;
  calcHelp?: string;
}

const mono = 'var(--font-mono)';

export function StartDate({ v }: { v: Pick<KpiStripView, 'startLabel' | 'startDate' | 'onStartDate'> }) {
  const dateRef = React.useRef<HTMLInputElement | null>(null);
  const openPicker = () => { const el = dateRef.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <span className="start-date" style={{ position: 'relative' }}>
      <span className="k">{tr('kpistrip.project_start')}</span>
      <button type="button" className="kpi-date" onClick={openPicker} title={tr('kpistrip.change_the_project_start_date')}>{v.startLabel}</button>
      <input ref={dateRef} type="date" value={v.startDate} onChange={v.onStartDate} tabIndex={-1} aria-hidden="true" aria-label={tr('kpistrip.change_the_project_start_date')} className="kpi-date-input" />
    </span>
  );
}

export default function KpiStrip({ v }: { v: KpiStripView }) {
  const P = usePanels(), line = P.get('header').kpi === 'line';
  const dateRef = React.useRef<HTMLInputElement | null>(null);
  const openPicker = () => { const el = dateRef.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  if (P.get('header').nav === 'groups') return null;
  if (line) {
    return (
      <div className="kpis kpis-line" data-testid="kpi-line">
        {v.kpis.map((k) => <button type="button" key={k.key} className="kl" data-testid={'kpi-line-' + k.key} title={(k.sub || '') + (k.p6 ? ' · ' + k.p6.text : '')} onClick={() => P.patch('header', { kpi: 'open' })}><span className="k">{k.label}</span><b style={{ color: k.color }}>{k.value}{k.unit}</b></button>)}
        <span style={{ flex: 1 }} />
        <button type="button" className="kl chev" data-testid="kpi-expand" aria-label={tr('ws.hdr.kpi_expand')} title={tr('ws.hdr.kpi_expand')} onClick={() => P.patch('header', { kpi: 'open' })}>{'\u25BE'}</button>
      </div>
    );
  }
  return (
    <div className="kpis" style={{ position: 'relative' }}>
      <button type="button" className="kpi-collapse" data-testid="kpi-collapse" aria-label={tr('ws.hdr.kpi_collapse')} title={tr('ws.hdr.kpi_collapse')} onClick={() => P.patch('header', { kpi: 'line' })}>{'\u25B4'}</button>
      {v.kpis.map((k) => (
        <div key={k.key} className={'kpi' + (k.onClick ? ' click' : '')} data-testid={'kpi-' + k.key} title={k.tip} role={k.onClick ? 'button' : undefined} tabIndex={k.onClick ? 0 : undefined}
          onClick={k.onClick} onKeyDown={k.onClick ? (e) => { if (e.key === 'Enter') k.onClick?.(); } : undefined}>
          <div className="k">{k.label}</div>
          <div className="v" style={{ color: k.color }}>{k.value}<small>{k.unit}</small></div>
          <div className="d" style={k.subColor ? { color: k.subColor, fontWeight: 600 } : undefined}>{k.sub}</div>
          {k.p6 ? <div className="d" data-testid={'kpi-' + k.key + '-p6'} data-differs={k.p6.differs ? '1' : '0'} style={k.p6.differs ? { color: 'var(--bad-ink)', fontWeight: 600 } : undefined}>{k.p6.text}</div> : null}
          {k.action ? <button className="btn sm primary kpi-act" data-testid="kpi-action" onClick={(e) => { e.stopPropagation(); k.action?.onClick(); }}>{k.action.label} ▸</button> : null}
        </div>
      ))}
      <div style={{ flex: 1 }} />
      {v.domainBadge ? (
        <div className="kpi side" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 12, background: v.domainBadge.bg, color: v.domainBadge.color, whiteSpace: 'nowrap' }}>
            {v.domainBadge.icon} {v.domainBadge.label}
          </div>
          <div style={{ fontFamily: mono, fontSize: 9, color: 'var(--muted)', marginTop: 2 }}>{v.domainBadge.sub}</div>
        </div>
      ) : null}
      <div className="kpi side">
        <div className="k">{tr('kpistrip.project_start')}</div>
        <button type="button" className="kpi-date" onClick={openPicker} title={tr('kpistrip.change_the_project_start_date')}>{v.startLabel} ▾</button>
        <input ref={dateRef} type="date" value={v.startDate} onChange={v.onStartDate} tabIndex={-1} aria-hidden="true" aria-label={tr('kpistrip.change_the_project_start_date')} className="kpi-date-input" />
      </div>
      <div className="kpi side" style={{ alignItems: 'flex-end' }}>
        <div className="tag" data-testid="hdr-status" style={{ background: v.statusBg, color: v.statusColor, borderColor: 'transparent', fontWeight: 600 }}>{v.statusText}</div>
        {v.stages.length ? (
          <div className="stages" data-testid="stages">
            {v.stages.map((g, i) => <React.Fragment key={g.key}>{i ? <span className="arr">→</span> : null}<span className={g.on ? 'on' : g.done ? 'done' : ''}>{g.label}</span></React.Fragment>)}
          </div>
        ) : null}
        <div className="d">{v.refChip}</div>
        {v.calcStamp ? <div className="d" data-testid="calc-stamp" title={v.calcStamp + (v.calcHelp ? '\n' + v.calcHelp : '')} style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.calcStamp}</div> : null}
      </div>
    </div>
  );
}
