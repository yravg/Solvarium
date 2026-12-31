// F147 Link a workbook (XLG-233, design board 6): props.cmd 'link'. Three steps: 1 File (pick a vessel Gantt .xlsm / .xlsx), 2 Map (which sheet
// is the Gantt and the layout detected on it: date row, first day column, body rows, vessel blocks), 3 Check (bars, names tied to bars, the bars
// with no name, the milestone sheets and their formulas, the VBA project kept byte for byte), then Link imports it (app.importFile, the sheet
// picked). With a workbook linked, the pane opens on its layout and Re-link reads the same file again (edits since the import are dropped).
// shortcut: only the Gantt sheet is mappable (the importer detects the rows and columns itself); add column overrides when a book defeats it
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { Btn, Kpi } from './c08kit.tsx';
import { useLinked } from './xlgbookkit.tsx';
import type { XlgApi } from './xlgbookkit.tsx';
import { detectBook } from '../logic/xlgBook.ts';

const STEPS = ['file', 'map', 'check'] as const;
type StepKey = (typeof STEPS)[number];

interface PickedFile {
  name: string;
  size?: number;
  bytes: Uint8Array;
  file?: File;
  sheet?: string;
}

interface DetectOk {
  error?: undefined;
  sheet: string;
  sheets: string[];
  bodyStart: number;
  dateRow: number;
  dayCol: string;
  startDate: string;
  vessels: number;
  lastRow: number;
  coords: number;
  bars: number;
  names: number;
  barNames: number;
  ntp: { sheet: string; formulas: number; merge: number }[];
  vba: boolean;
  unnamed: { label: string; row: number }[];
}

type DetectResult = DetectOk | { error: string; sheet?: undefined };

export interface F147WindowProps {
  api: XlgApi & {
    app: XlgApi['app'] & {
      importFile: (file: File, opts: { sheet: string; sheetAsked: boolean }) => Promise<void>;
    };
  };
}

export default function F147Window({ api }: F147WindowProps) {
  const L = useLinked(api);
  const t = L.t;
  const [file, setFile] = useState<PickedFile | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [step, setStep] = useState<StepKey>('file');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const meta = L.book && L.book.meta ? (L.book.meta as { sheetName?: string }) : null;
  const linked: PickedFile | null = L.book && L.book.raw ? { name: (L.book.c && L.book.c.name) || 'workbook.xlsm', bytes: L.book.raw, sheet: meta?.sheetName } : null;
  const src = file || linked;
  const det = useMemo<DetectResult | null>(() => {
    if (!src) return null;
    try { return detectBook(src.bytes, sheet || src.sheet || undefined) as DetectOk; }
    catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [src, sheet]);
  const okDet = det && det.error === undefined ? det : null;
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFile({ name: f.name, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()), file: f });
    setSheet(null);
    setStep('map');
    setMsg('');
  };
  const link = async () => {
    if (!okDet) return;
    setBusy(true);
    try {
      const f = file && file.file ? file.file : new File([linked!.bytes as BlobPart], linked!.name);
      await api.app.importFile(f, { sheet: okDet.sheet, sheetAsked: true });
      setMsg(t('ws.xlgbook.linked_msg', { name: f.name }));
      setFile(null);
      setStep('file');
    } finally { setBusy(false); }
  };
  const row = (n: number, label: string, value: ReactNode, sub: string | null, id: string) => (
    <div key={id} data-testid={'f147-' + id} style={{ display: 'grid', gridTemplateColumns: '22px 1fr auto', gap: 8, alignItems: 'baseline', borderBottom: '1px solid var(--line)', padding: '4px 0' }}>
      <b className="c4-muted">{n}</b><span>{label}{sub ? <small className="c4-muted" style={{ display: 'block' }}>{sub}</small> : null}</span><b className="c4-mono">{value}</b>
    </div>
  );
  return (
    <div className="c4" data-testid="f147" data-help="F147">
      <div className="c4-tabs" role="tablist" aria-label={t('ws.xlgbook.to_link')}>
        {STEPS.map((s, i) => <button key={s} type="button" role="tab" className="c4-tab" aria-selected={step === s} disabled={s !== 'file' && !okDet} onClick={() => setStep(s)} data-testid={'f147-step-' + s}>{(i + 1) + ' ' + t('ws.xlgbook.step_' + s)}</button>)}
      </div>
      <div className="c4-body">
        {!linked ? <span role="status" data-testid="f147-empty">{t('ws.xlgbook.no_book_here')}</span> : null}
        {step === 'file' ? (
          <div style={{ display: 'grid', gap: 8 }}>
            {linked ? <span data-testid="f147-linked">{t('ws.xlgbook.linked_now', { name: linked.name, sheet: linked.sheet || '' })}</span> : null}
            <label className="c4-btn" style={{ justifySelf: 'start', cursor: 'pointer', position: 'relative' }}>
              {t(linked ? 'ws.xlgbook.link_other' : 'ws.xlgbook.pick_file')}
              <input type="file" accept=".xlsm,.xlsx" onChange={pick} data-testid="f147-file" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
            </label>
            {linked ? <div style={{ display: 'flex', gap: 8 }}><Btn onClick={() => setStep('map')} data-testid="f147-show">{t('ws.xlgbook.show_map')}</Btn><Btn onClick={link} disabled={busy} data-testid="f147-relink">{t('ws.xlgbook.relink')}</Btn></div> : null}
            {linked ? <span className="c4-muted">{t('ws.xlgbook.relink_sub')}</span> : null}
          </div>
        ) : null}
        {step !== 'file' && det && det.error ? <span role="alert" className="c4-bad" data-testid="f147-error">{t('ws.xlgbook.not_vessel', { error: det.error })}</span> : null}
        {step === 'map' && okDet && src ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <b>{src.name}{src.size ? ' · ' + Math.round(src.size / 1024) + ' KB' : ''}</b>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{t('ws.xlgbook.gantt_sheet')}
              <select value={okDet.sheet} onChange={(e) => setSheet(e.target.value)} data-testid="f147-sheet">{okDet.sheets.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </label>
            {row(1, t('ws.xlgbook.m_header'), '1-' + Math.max(1, okDet.bodyStart - 1), null, 'm-header')}
            {row(2, t('ws.xlgbook.m_date'), okDet.dateRow, t('ws.xlgbook.m_date_sub', { col: okDet.dayCol, date: okDet.startDate }), 'm-date')}
            {row(3, t('ws.xlgbook.m_vessels'), okDet.vessels, null, 'm-vessels')}
            {row(4, t('ws.xlgbook.m_body'), okDet.bodyStart + '-' + okDet.lastRow, null, 'm-body')}
            {row(5, t('ws.xlgbook.m_coords'), okDet.coords, null, 'm-coords')}
            <div><Btn kind="primary" onClick={() => setStep('check')} data-testid="f147-next">{t('ws.xlgbook.next_check')}</Btn></div>
          </div>
        ) : null}
        {step === 'check' && okDet ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="c4-kpis">
              <Kpi label={t('ws.xlgbook.c_bars')} value={okDet.bars} sub={t('ws.xlgbook.c_bars_sub', { n: okDet.vessels })} testid="f147-k-bars" />
              <Kpi label={t('ws.xlgbook.c_names')} value={okDet.names} sub={t('ws.xlgbook.c_names_sub', { n: okDet.barNames })} testid="f147-k-names" />
              <Kpi label={t('ws.xlgbook.c_ntp')} value={okDet.ntp.reduce((s, x) => s + x.formulas, 0)} sub={okDet.ntp.map((x) => x.sheet).join(', ') || '-'} testid="f147-k-ntp" />
              <Kpi label="VBA" value={okDet.vba ? t('ws.xlgbook.vba_kept') : t('ws.xlgbook.vba_none')} testid="f147-k-vba" />
            </div>
            {okDet.ntp.map((x) => <span key={x.sheet}>{t('ws.xlgbook.c_ntp_row', { sheet: x.sheet, n: x.formulas, merge: x.merge })}</span>)}
            {okDet.unnamed.length ? <span role="alert" className="c4-warn" data-testid="f147-unnamed">{t('ws.xlgbook.unnamed', { n: okDet.unnamed.length, list: okDet.unnamed.map((u) => u.label + ' (R' + u.row + ')').join(', ') })}</span> : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Btn onClick={() => setStep('map')}>{t('ws.xlgbook.back')}</Btn>
              <Btn kind="primary" onClick={link} disabled={busy} data-testid="f147-link">{t(file ? 'ws.xlgbook.link' : 'ws.xlgbook.relink')}</Btn>
            </div>
          </div>
        ) : null}
        {msg ? <span role="status" data-testid="f147-msg">{msg}</span> : null}
      </div>
    </div>
  );
}
