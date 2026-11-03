// F147 Link a workbook (XLG-233, design board 6): props.cmd 'link'. Three steps: 1 File (pick a vessel Gantt .xlsm / .xlsx), 2 Map (which sheet
// is the Gantt and the layout detected on it: date row, first day column, body rows, vessel blocks), 3 Check (bars, names tied to bars, the bars
// with no name, the milestone sheets and their formulas, the VBA project kept byte for byte), then Link imports it (app.importFile, the sheet
// picked). With a workbook linked, the pane opens on its layout and Re-link reads the same file again (edits since the import are dropped).
// shortcut: only the Gantt sheet is mappable (the importer detects the rows and columns itself); add column overrides when a book defeats it
import React from 'react';
import { Btn, Kpi } from './c08kit.jsx';
import { useLinked } from './xlgbookkit.jsx';
import { detectBook } from '../logic/xlgBook.js';

const STEPS = ['file', 'map', 'check'];

export default function F147Window({ api }) {
  const L = useLinked(api), t = L.t;
  const [file, setFile] = React.useState(null), [sheet, setSheet] = React.useState(null), [step, setStep] = React.useState('file'), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState('');
  const linked = L.book && L.book.raw ? { name: L.book.c.name, bytes: L.book.raw, sheet: L.book.meta.sheetName } : null;
  const src = file || linked;
  const det = React.useMemo(() => {
    if (!src) return null;
    try { return detectBook(src.bytes, sheet || src.sheet || undefined); } catch (e) { return { error: e.message || String(e) }; }
  }, [src, sheet]);
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setFile({ name: f.name, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()), file: f }); setSheet(null); setStep('map'); setMsg('');
  };
  const link = async () => {
    setBusy(true);
    try {
      const f = file ? file.file : new File([linked.bytes], linked.name);
      await L.app.importFile(f, { sheet: det.sheet, sheetAsked: true });
      setMsg(t('ws.xlgbook.linked_msg', { name: f.name })); setFile(null); setStep('file');
    } finally { setBusy(false); }
  };
  const row = (n, label, value, sub, id) => (
    <div key={id} data-testid={'f147-' + id} style={{ display: 'grid', gridTemplateColumns: '22px 1fr auto', gap: 8, alignItems: 'baseline', borderBottom: '1px solid var(--line)', padding: '4px 0' }}>
      <b className="c4-muted">{n}</b><span>{label}{sub ? <small className="c4-muted" style={{ display: 'block' }}>{sub}</small> : null}</span><b className="c4-mono">{value}</b>
    </div>
  );
  return (
    <div className="c4" data-testid="f147" data-help="F147">
      <div className="c4-tabs" role="tablist">
        {STEPS.map((s, i) => <button key={s} type="button" role="tab" className="c4-tab" aria-selected={step === s} disabled={s !== 'file' && !(det && !det.error)} onClick={() => setStep(s)} data-testid={'f147-step-' + s}>{(i + 1) + ' ' + t('ws.xlgbook.step_' + s)}</button>)}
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
        {step === 'map' && det && !det.error ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <b>{src.name}{src.size ? ' · ' + Math.round(src.size / 1024) + ' KB' : ''}</b>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{t('ws.xlgbook.gantt_sheet')}
              <select value={det.sheet} onChange={e => setSheet(e.target.value)} data-testid="f147-sheet">{det.sheets.map(s => <option key={s} value={s}>{s}</option>)}</select>
            </label>
            {row(1, t('ws.xlgbook.m_header'), '1-' + Math.max(1, det.bodyStart - 1), null, 'm-header')}
            {row(2, t('ws.xlgbook.m_date'), det.dateRow, t('ws.xlgbook.m_date_sub', { col: det.dayCol, date: det.startDate }), 'm-date')}
            {row(3, t('ws.xlgbook.m_vessels'), det.vessels, null, 'm-vessels')}
            {row(4, t('ws.xlgbook.m_body'), det.bodyStart + '-' + det.lastRow, null, 'm-body')}
            {row(5, t('ws.xlgbook.m_coords'), det.coords, null, 'm-coords')}
            <div><Btn kind="primary" onClick={() => setStep('check')} data-testid="f147-next">{t('ws.xlgbook.next_check')}</Btn></div>
          </div>
        ) : null}
        {step === 'check' && det && !det.error ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="c4-kpis">
              <Kpi label={t('ws.xlgbook.c_bars')} value={det.bars} sub={t('ws.xlgbook.c_bars_sub', { n: det.vessels })} testid="f147-k-bars" />
              <Kpi label={t('ws.xlgbook.c_names')} value={det.names} sub={t('ws.xlgbook.c_names_sub', { n: det.barNames })} testid="f147-k-names" />
              <Kpi label={t('ws.xlgbook.c_ntp')} value={det.ntp.reduce((s, x) => s + x.formulas, 0)} sub={det.ntp.map(x => x.sheet).join(', ') || '-'} testid="f147-k-ntp" />
              <Kpi label="VBA" value={det.vba ? t('ws.xlgbook.vba_kept') : t('ws.xlgbook.vba_none')} testid="f147-k-vba" />
            </div>
            {det.ntp.map(x => <span key={x.sheet}>{t('ws.xlgbook.c_ntp_row', { sheet: x.sheet, n: x.formulas, merge: x.merge })}</span>)}
            {det.unnamed.length ? <span role="alert" className="c4-warn" data-testid="f147-unnamed">{t('ws.xlgbook.unnamed', { n: det.unnamed.length, list: det.unnamed.map(u => u.label + ' (R' + u.row + ')').join(', ') })}</span> : null}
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
