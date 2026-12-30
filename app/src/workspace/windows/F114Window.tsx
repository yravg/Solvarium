// F114 Excel sync (XLG-1..4, design board 1): the imported vessel workbook as rows of bars. Push a bar by n days (its incoming lag, so the rest of the
// row ripples through CPM; "This bar only" moves the bar alone and its successors stay; api.commit keeps the undo step), read the standard-sequence
// notes (Link after = an FS link, Keep with note = hidden and saved on the project), and save the workbook back: the Gantt sheet rewritten inside the original package, Name Manager entries following their
// bars and the milestone sheets computed by Solvarium (xlsxGantt.js followBars), with the write-back report.
// XLG-232: props.cmd 'push' | 'ripple' (the add-in ribbon); ripple opens with the ripple preview of the picked bar on (logic/xlgBook.js rippleOf).
// The sequence check reads the rules saved by F145; Resolve and Preview write-back open F145 / F146; the save is the one in xlgbookkit.tsx.
import React, { useMemo, useState } from 'react';
import { Btn } from './c08kit.tsx';
import { useLinked, saveLinked, signed, RippleMode } from './xlgbookkit.tsx';
import type { XlgApi } from './xlgbookkit.tsx';
import { vesselRows, pushBar, linkAfter, sequenceOf, breakKey as keyOf } from '../logic/xlgSync.ts';
import { rippleOf } from '../logic/xlgBook.ts';
import { addStrings } from '../../i18n/index.js';
import xlgsync from '../../i18n/ws/xlgsync.json' with { type: 'json' };
addStrings(xlgsync);

const MOVED = '#E07B2A', BAR = '#3F76A6', PICK = '#C9A227';

interface VesselBar {
  id: string;
  label: string;
  start: number;
  end: number;
  moved?: boolean;
}

interface VesselRow {
  id: string;
  name: string;
  bars: VesselBar[];
}

interface SeqViolation {
  platform: string;
  after: { id: string };
  before: { id: string };
  overlap: number;
}

interface WriteBackReport {
  names: { moved: number; kept: number; orphans: { name: string; ref: string }[] };
  ntp: { sheet: string; recomputed: number; changed: unknown[]; kept: number }[];
}

interface RippleResult {
  error?: string;
  count: number;
  moved: { id: string; label: string; vessel: string; delta: number }[];
  vessels: { vessel: string; was: number; finish: number; delta: number }[];
}

export interface F114WindowProps {
  api: XlgApi & {
    ext: (id: string) => Record<string, unknown> | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => unknown;
    commit: (project: unknown, label: string) => { ok?: boolean; error?: string } | undefined;
    engine: () => unknown;
    open: (id: string, props?: Record<string, unknown>) => void;
    app: XlgApi['app'] & { fmtDate: (d: number) => string; undo?: () => void };
  };
  props?: { inHost?: boolean; cmd?: string };
}

export default function F114Window({ api, props }: F114WindowProps) {
  const L = useLinked(api), t = L.t, app = L.app as F114WindowProps['api']['app'], rev = L.rev, inHost = !!(props && props.inHost);
  const [pick, setPick] = useState<string | null>(null), [days, setDays] = useState('5'), [msg, setMsg] = useState(''), [report, setReport] = useState<WriteBackReport | null>(null);
  const [preview, setPreview] = useState(!!(props && props.cmd === 'ripple')), [alone, setAlone] = useState(false);
  const project = L.project as { activities: { id: string; name: string }[]; [k: string]: unknown }, cpm = L.cpm, solved = L.solved;
  const c = (L.book ? L.book.c : null) as { kind?: string; raw?: unknown } | null, meta = L.book ? L.book.meta : null;
  const rules = (api.ext('F145') || {}) as { rules?: unknown; exceptions?: unknown };
  const rows = useMemo<VesselRow[]>(() => (meta && solved ? (vesselRows(project, cpm, meta) as VesselRow[]) : []), [rev, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  const seq = useMemo<{ violations: SeqViolation[] } | null>(() => (meta && solved ? (sequenceOf(project, cpm, meta, rules.rules, rules.exceptions) as { violations: SeqViolation[] }) : null), [rev, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!meta) return <div className="c4" data-testid="f114" data-help="F114" role="status" style={{ padding: 16 }}>{t('ws.xlgsync.no_book')}</div>;
  if (!solved || !seq) return <div className="c4" data-testid="f114" data-help="F114" role="alert" style={{ padding: 16 }}>{t('ws.xlgsync.unsolved')}</div>;

  const kept = ((api.ext('F114') || {}).kept || []) as string[];
  const notes = seq.violations.filter(v => !kept.includes(keyOf(v) as string));
  const end = Math.max(1, ...rows.flatMap(r => r.bars.map(b => b.end)));
  const bar = rows.flatMap(r => r.bars).find(b => b.id === pick) || null;
  const label = (id: string) => (project.activities.find(a => a.id === id) || { name: id }).name || id;
  const fail = (e: string) => setMsg(t('ws.xlgsync.err_' + e));
  const commit = (r: { error?: string; project?: unknown }, text: string) => { if (r.error) { fail(r.error); return; } const out = api.commit(r.project, text); setMsg(out && out.ok === false ? out.error || '' : text); setReport(null); };
  const push = () => { if (!bar) return; const n = Number(days); commit(pushBar(project, pick, Number.isInteger(n) ? n : NaN, alone) as { error?: string; project?: unknown }, t('ws.xlgsync.pushed', { label: bar.label, days: n > 0 ? '+' + n : n })); };
  const keep = (v: SeqViolation) => { api.setExt('F114', { ...(api.ext('F114') || {}), kept: [...kept, keyOf(v)] }, t('ws.xlgsync.keep')); };
  const save = () => { const text = saveLinked(api, L); setMsg(text); const w = L.written as { error?: unknown; report?: WriteBackReport } | null; setReport(w && !w.error && w.report && w.report.names ? w.report : null); };
  const n = Number(days), pushed = preview && bar ? (pushBar(project, pick, Number.isInteger(n) ? n : NaN, alone) as { error?: string; project?: unknown }) : null; // one extra CPM solve per render while the preview is on
  const ripple = (pushed && !pushed.error ? rippleOf(api.engine(), project, cpm, pushed.project, meta) : pushed) as RippleResult | null;
  const movedN = rows.reduce((acc, r) => acc + r.bars.filter(b => b.moved).length, 0);

  return (
    <div className="c4" data-testid="f114" data-help="F114" style={{ display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start', gap: 12, height: '100%', minHeight: 0, overflow: 'auto', padding: inHost ? 6 : 10, boxSizing: 'border-box' }}>
      <div style={{ flex: '3 1 380px', minWidth: 0, display: 'grid', gridTemplateRows: 'auto auto minmax(120px, 1fr) auto', gap: 8, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <b>{t('ws.xlgsync.rows')}</b>
          <span data-testid="f114-picked" style={{ color: 'var(--muted)' }}>{bar ? t('ws.xlgsync.picked', { label: bar.label, start: app.fmtDate(bar.start), end: app.fmtDate(bar.end - 1) }) : t('ws.xlgsync.pick')}</span>
          <label style={{ marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center' }}>{t('ws.xlgsync.days')}
            <input type="number" step="1" value={days} onChange={e => setDays(e.target.value)} data-testid="f114-days" style={{ width: 56 }} />
          </label>
          <RippleMode t={t} alone={alone} setAlone={setAlone} testid="f114-mode" />
          <Btn kind="primary" onClick={push} disabled={!bar} data-testid="f114-push">{t('ws.xlgsync.push')}</Btn>
          <Btn onClick={() => { if (app.undo) app.undo(); setMsg(''); }} data-testid="f114-undo">{t('ws.xlgsync.undo')}</Btn>
        </div>
        <div data-testid="f114-ripple" style={{ fontSize: 12, display: 'grid', gap: 4 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} data-testid="f114-preview" />{t('ws.xlgbook.ripple_preview')}</label>
          {preview && !bar ? <span className="c4-muted">{t('ws.xlgsync.pick')}</span> : null}
          {ripple && ripple.error ? <span role="alert" className="c4-bad">{t('ws.xlgsync.err_' + ripple.error)}</span> : null}
          {ripple && !ripple.error ? (
            <div role="status" data-testid="f114-ripple-list" style={{ display: 'grid', gap: 2 }}>
              <b>{t(ripple.count === 1 ? 'ws.xlgbook.ripple_one' : 'ws.xlgbook.ripple_n', { n: ripple.count })}</b>
              {ripple.moved.map(m => <span key={m.id}>{m.label} ({m.vessel}) <b>{signed(m.delta)} d</b></span>)}
              {ripple.vessels.map(v => <span key={v.vessel} className="c4-muted">{t('ws.xlgbook.ripple_finish', { vessel: v.vessel, was: app.fmtDate(v.was - 1), finish: app.fmtDate(v.finish - 1), delta: signed(v.delta) })}</span>)}
            </div>
          ) : null}
        </div>
        <div style={{ overflow: 'auto', border: '1px solid var(--line-2)', borderRadius: 6, background: '#FFF' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', fontSize: 10, color: 'var(--muted)', borderBottom: '1px solid var(--line-2)', padding: '2px 0' }}>
            <span />
            <span style={{ display: 'flex', justifyContent: 'space-between', paddingRight: 4 }}><span>{app.fmtDate(0)}</span><span>{app.fmtDate(end - 1)}</span></span>
          </div>
          {rows.map(r => (
            <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '140px 1fr', alignItems: 'center', borderBottom: '1px solid var(--line)', minHeight: 30 }}>
              <span style={{ fontSize: 12, padding: '0 8px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name}>{r.name}</span>
              <div style={{ position: 'relative', height: 22 }}>
                {r.bars.map(b => (
                  <button key={b.id} type="button" onClick={() => setPick(b.id)} aria-pressed={pick === b.id} data-testid={'f114-bar-' + b.id} data-moved={b.moved ? '1' : '0'}
                    title={b.label + ': ' + app.fmtDate(b.start) + ' - ' + app.fmtDate(b.end - 1)}
                    style={{ position: 'absolute', left: (b.start / end * 100) + '%', width: Math.max(0.4, (b.end - b.start) / end * 100) + '%', top: 2, bottom: 2, padding: 0, border: pick === b.id ? '2px solid ' + PICK : 0, borderRadius: 3,
                      background: b.moved ? MOVED : BAR, color: '#FFF', fontSize: 10, overflow: 'hidden', whiteSpace: 'nowrap', cursor: 'pointer' }}>{b.label}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--muted)', alignItems: 'center' }}>
          <span data-testid="f114-moved">{t(movedN === 1 ? 'ws.xlgsync.moved_one' : 'ws.xlgsync.moved', { n: movedN })}</span>
          {msg ? <span role="status" data-testid="f114-msg" style={{ color: '#171717' }}>{msg}</span> : null}
        </div>
      </div>
      <div style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gridTemplateRows: 'auto 1fr auto', gap: 8, minHeight: 0 }}>
        <b style={{ fontSize: 12 }}>{t('ws.xlgsync.seq')}</b>
        <div data-testid="f114-seq" style={{ overflow: 'auto', display: 'grid', gap: 6, alignContent: 'start' }}>
          {!notes.length ? <span style={{ fontSize: 12 }}>{t('ws.xlgsync.seq_ok')}</span> : notes.map(v => (
            <div key={keyOf(v) as string} role="alert" data-testid="f114-note" style={{ border: '1px solid var(--warn-line)', background: 'var(--card)', color: '#7A5410', borderRadius: 6, padding: '6px 8px', fontSize: 12 }}>
              {t('ws.xlgsync.seq_row', { platform: v.platform, after: label(v.after.id), before: label(v.before.id), overlap: v.overlap })}
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <Btn onClick={() => commit(linkAfter(project, v.before.id, v.after.id) as { error?: string; project?: unknown }, t('ws.xlgsync.linked', { before: label(v.before.id), after: label(v.after.id) }))} data-testid="f114-link">{t('ws.xlgsync.link_after')}</Btn>
                <Btn onClick={() => keep(v)} data-testid="f114-keep">{t('ws.xlgsync.keep')}</Btn>
                <Btn onClick={() => api.open('F145', { cmd: 'resolve', brk: keyOf(v) })} data-testid="f114-resolve">{t('ws.xlgbook.resolve')}</Btn>
              </div>
            </div>
          ))}
          {kept.length ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{t('ws.xlgsync.kept', { n: kept.length })}</span> : null}
        </div>
        <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
          <Btn kind="primary" onClick={save} data-testid="f114-save">{t('ws.xlgsync.save')}</Btn>
          {c && c.kind === 'XLSX' && c.raw ? <Btn onClick={() => api.open('F146', { cmd: 'preview' })} data-testid="f114-wb">{t('ws.xlgbook.preview_wb')}</Btn> : null}
          {c && c.kind === 'XLSX' && c.raw && !inHost ? <Btn onClick={() => api.open('F115')} data-testid="f114-view">{t('ws.xlgview.open')}</Btn> : null}
          {report ? (
            <div data-testid="f114-report" style={{ border: '1px solid var(--line-2)', borderRadius: 6, padding: 8, display: 'grid', gap: 4 }}>
              <b>{t('ws.xlgsync.report')}</b>
              <span>{t('ws.xlgsync.names', { moved: report.names.moved, kept: report.names.kept })}</span>
              {report.names.orphans.map(o => <span key={o.name} role="alert" style={{ color: '#9B2C1F' }}>{t('ws.xlgsync.orphan', { name: o.name, ref: o.ref })}</span>)}
              {report.ntp.map(s => <span key={s.sheet}>{t('ws.xlgsync.ntp', { sheet: s.sheet, recomputed: s.recomputed, changed: s.changed.length, kept: s.kept })}</span>)}
              <span style={{ color: 'var(--muted)' }}>{t('ws.xlgsync.recalc')}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
