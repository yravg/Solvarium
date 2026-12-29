import type { CSSProperties } from 'react';
import { tr } from '../i18n/index.js';
import { Select } from '../design/ui/index.jsx';
import RoundTripCheck from './RoundTripCheck.tsx';

export interface ExportVersionOption {
  id: number;
  label: string;
  dataDate: string;
}

export interface ExportFinding {
  code: string;
  ids: string[];
  text?: string;
}

export interface ExportReportCheck {
  carries: { activities: number; links: number; calendars: number; resources: number };
  warnings: ExportFinding[];
  errors: ExportFinding[];
}

export interface ExportReport {
  name: string;
  text?: string;
  check: ExportReportCheck;
}

export interface ExportDcmaRow {
  no: number | string;
  name: string;
  status?: string;
  why?: string;
}

export interface ExportDcmaSummary {
  scored: ExportDcmaRow[];
  na: ExportDcmaRow[];
}

export interface ExportP6DialogProps {
  versions: ExportVersionOption[];
  selected?: number | string | null;
  format?: string;
  report?: ExportReport | null;
  check?: any;
  dcma?: ExportDcmaSummary | null;
  onSelect?: (id: number) => void;
  onFormat?: (fmt: string) => void;
  onCancel: () => void;
  onExport: () => void;
  onCheck?: () => void;
}

export const MOCK_EXPORT = {
  versions: [{ id: 1, label: 'Update 6', dataDate: '2024-10-07' }, { id: 2, label: 'Update 7', dataDate: '2024-10-14' }],
  selected: 2,
  format: 'xer',
  report: {
    name: 'RVD_Update-7_2024-10-14.xer',
    check: {
      carries: { activities: 30, links: 41, calendars: 2, resources: 6 },
      warnings: [
        { code: 'link-type', ids: ['A12'], text: 'Unsupported link types, written as FS (1): A12' },
        { code: 'sub-hour', ids: ['A14', 'A17'], text: 'Sub-hour durations, rounded (2): A14, A17' },
      ],
      errors: [],
    },
  },
};

const mono: CSSProperties = { fontFamily: 'var(--font-mono)' };
const chk = (r: ExportDcmaRow): string => '#' + r.no + ' ' + r.name;

// AUD2-DCMA: dcma = preExportDcma (analysis/quality/preExport.ts) on the version written; an N/A check is listed with its reason, never counted as a pass
export default function ExportP6Dialog({ versions, selected, format = 'xer', report, check: rt, dcma, onSelect, onFormat, onCancel, onExport, onCheck }: ExportP6DialogProps) {
  const check = report && report.check;
  const blocked = Boolean(check && check.errors.length > 0);
  const Finding = ({ f, tone }: { f: ExportFinding; tone: 'error' | 'warning' }) => (
    <li data-testid={'xer-' + tone + '-' + f.code} style={{ margin: '2px 0' }}>
      <b style={{ color: tone === 'error' ? '#B4451F' : '#8A5A12' }}>{tr('export.finding_' + f.code.replace(/-/g, '_'))}</b>
      {f.ids.length ? <span style={{ ...mono, fontSize: 10.5 }}> · {f.ids.slice(0, 12).join(', ')}{f.ids.length > 12 ? ' …' : ''}</span> : null}
    </li>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(31,42,36,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 600 }} onClick={onCancel}>
      <div className="panel" role="dialog" aria-modal="true" aria-labelledby="xer-export-title" data-testid="xer-export-dialog" onClick={(e) => e.stopPropagation()}
        style={{ width: 480, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 64px)', overflowY: 'auto', padding: '14px 16px', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: '0 12px 32px rgba(0,0,0,.18)', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12, color: 'var(--muted)' }}>
        <b id="xer-export-title" style={{ fontSize: 14, color: '#171717' }}>{tr('export.p6_title')}</b>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase' }}>{tr('export.version')}</span>
          <Select data-testid="xer-export-version" value={selected ?? ''} onChange={(e: any) => onSelect && onSelect(+e.target.value)}>
            {versions.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.dataDate}</option>)}
          </Select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase' }}>{tr('export.format')}</span>
          <Select data-testid="xer-export-format" value={format} onChange={(e: any) => onFormat && onFormat(e.target.value)}>
            <option value="xer">{tr('export.format_xer')}</option>
            <option value="xml">{tr('export.format_xml')}</option>
            <option value="msp">{tr('export.format_msp')}</option>
          </Select>
        </label>
        {!report || !check ? <span data-testid="xer-export-loading">{tr('export.checking')}</span> : (
          <>
            <span style={{ ...mono, fontSize: 11, color: '#171717' }} data-testid="xer-export-name">{report.name}</span>
            <div data-testid="xer-export-carries">
              <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase' }}>{tr('export.carries')}</span>
              <div>{tr('export.carries_line', check.carries)}</div>
            </div>
            {check.errors.length ? (
              <div data-testid="xer-export-errors">
                <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em', color: 'var(--bad-ink)' }}>{tr('export.errors', { n: check.errors.length })}</span>
                <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>{check.errors.map((f) => <Finding key={f.code} f={f} tone="error" />)}</ul>
              </div>
            ) : null}
            {check.warnings.length ? (
              <div data-testid="xer-export-warnings">
                <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em', color: '#8A5A12' }}>{tr('export.warnings', { n: check.warnings.length })}</span>
                <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>{check.warnings.map((f) => <Finding key={f.code} f={f} tone="warning" />)}</ul>
              </div>
            ) : <span data-testid="xer-export-clean">{tr('export.no_warnings')}</span>}
            {dcma ? (
              <div data-testid="xer-export-dcma">
                <span style={{ ...mono, fontSize: 9.5, letterSpacing: '.1em' }}>{tr('export.dcma', { pass: dcma.scored.filter((r) => r.status === 'pass').length, n: dcma.scored.filter((r) => r.status !== 'info').length })}</span>
                {dcma.scored.some((r) => r.status === 'fail') ? <div data-testid="xer-export-dcma-fail">{tr('export.dcma_fail', { list: dcma.scored.filter((r) => r.status === 'fail').map(chk).join(' · ') })}</div> : null}
                {dcma.na.length ? <div data-testid="xer-export-dcma-na">{tr('export.dcma_na', { list: dcma.na.map((r) => chk(r) + (r.why ? ' (' + r.why + ')' : '')).join(' · ') })}</div> : null}
              </div>
            ) : null}
          </>
        )}
        <RoundTripCheck result={rt} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          {onCheck && report && report.text ? <button className="btn ghost sm" type="button" data-testid="xer-roundtrip-run" onClick={onCheck}>{tr('export.rt_run')}</button> : null}
          <button className="btn ghost sm" type="button" data-testid="xer-export-cancel" onClick={onCancel}>{tr('export.cancel')}</button>
          <button className="btn primary sm" type="button" data-testid="xer-export-go" disabled={!report || blocked} onClick={onExport} autoFocus>
            {blocked ? tr('export.blocked') : check && check.warnings.length ? tr('export.continue') : tr('export.download', { ext: format === 'xml' || format === 'msp' ? '.xml' : '.xer' })}
          </button>
        </div>
      </div>
    </div>
  );
}
