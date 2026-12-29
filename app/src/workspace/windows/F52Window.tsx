// F52 Signals, markers, type styles and indicator tiles. One definition (a signal) serves table cells, Gantt bars, bands and the dashboard tiles;
// a types table gives the six DPH types a colour and a line form. Everything is saved on the project (ext.F52), so it travels with every version.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { signalsOf, DEFAULT_SIGNALS, validateSignal, signalFromRule, signalFor, markerOf, markersSvg, typesOf, DPH_TYPES, LINE_FORMS, ICON_NAMES, ICONS, VIEW_OTHER, describeSignal } from '../logic/signals.js';
import { indicatorTiles } from '../logic/indicators.ts';
import { ruleFor, presetRule } from '../../analysis/gantt/colors.ts';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import IndicatorTilesRaw from '../../views/IndicatorTiles.tsx';
import F52MarkersRaw from './F52Markers.tsx';
const IndicatorTiles = IndicatorTilesRaw as any;
const F52Markers = F52MarkersRaw as any;
import './f52.css';
import { Seg, Field, NumInput, Badge, Section, WinFrame, C, mono, inputStyle, useAppRev, useViewer, thStyle, tdStyle } from './c03ui.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const FIELDS = ['tf', 'ff', 'dur', 'pct', 'margin', 'costRatio', 'spi', 'cpi', 'sp', 'buffer', 'user'];
const num = (v: any) => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null);

export default function F52Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app;
  const [project] = useAppRev(api);
  const viewer = useViewer(api);
  const [tab, setTab] = React.useState((props && props.tab) || 'signals');
  const ext = (project && (project as any).ext) || {};
  const f52 = ext.F52 || {};
  const sigs = signalsOf(ext);
  const [sel, setSel] = React.useState('SIG_TF');
  const [draft, setDraft] = React.useState<any>(null); // the signal being edited (a copy), null = nothing pending
  const gs = normalizeSettings((app as any)!.state.gantt || {});
  const types = typesOf(ext);
  const cpm = api.cpm();

  const save = (patch: any, label?: any) => { if (viewer) return; api.setExt('F52', { ...f52, ...patch }, label || t('ws.f52.title')); };
  const cur = draft || (sigs as any)[sel] || DEFAULT_SIGNALS[0];
  const errors = validateSignal(cur);
  const isDefault = (code: any) => DEFAULT_SIGNALS.some((s: any) => s.code === code);
  const mine = (code: any) => (f52.signals || []).some((s: any) => s.code === code);
  const edit = (fn: any) => setDraft((d: any) => { const base = JSON.parse(JSON.stringify(d || (sigs as any)[sel] || DEFAULT_SIGNALS[0])); fn(base); return base; });
  const saveSignal = () => {
    if (errors.length || !draft) return;
    const list = (f52.signals || []).filter((s: any) => s.code !== draft.code).concat([draft]);
    save({ signals: list }, t('ws.f52.title') + ': ' + draft.code);
    setSel(draft.code); setDraft(null);
  };
  const resetSignal = () => { save({ signals: (f52.signals || []).filter((s: any) => s.code !== sel) }); setDraft(null); };
  const newSignal = () => {
    let n = 1; while ((sigs as any)['SIG_' + String(n).padStart(2, '0')]) n++;
    const code = 'SIG_' + String(n).padStart(2, '0');
    setSel(code); setDraft({ code, name: '', field: 'tf', intervals: [{ from: null, to: 5, code: 'R', color: 'var(--bad-ink)', icon: 'streetlight' }, { from: 5, to: null, code: 'G', color: 'var(--ok-ink)', icon: 'streetlight' }] });
  };
  const convertRule = () => {
    const rule = ruleFor(gs) && ruleFor(gs).kind === 'range' ? ruleFor(gs) : presetRule('criticality');
    const sig = signalFromRule(rule, { code: 'SIG_GANTT', name: t('ws.f52.converted_name') });
    save({ signals: (f52.signals || []).filter((s: any) => s.code !== sig!.code).concat([sig]) }, t('ws.f52.converted_label'));
    setSel(sig!.code); setDraft(null);
    app.gtSet('colorSignal', sig!.code); app.gtSet('colorPreset', 'none');
  };
  const toggleCol = () => { const k = project && (project as any).spiderSource ? 'spiderCols' : 'reserveCols'; app.gtToggleIn(k, 'sig'); };
  const colOn = gs.spiderCols.includes('sig') || gs.reserveCols.includes('sig');

  // sample rows for the marker preview: the first activities with their float and the chosen signal
  const sample = React.useMemo(() => {
    if (!project || !cpm || !cpm.TF) return [];
    const sg = (sigs as any)[gs.colorSignal || 'SIG_TF'];
    return (project as any).activities.filter((a: any) => a.dur > 0).slice(0, 8).map((a: any) => {
      const v = sg && sg.field === 'dur' ? a.dur : cpm.TF[a.id];
      return { id: a.id, name: a.name, tf: cpm.TF[a.id], v, m: sg ? markerOf(sg, v) : null };
    });
  }, [project, cpm, gs.colorSignal, f52]); // eslint-disable-line react-hooks/exhaustive-deps
  const exportXlsx = () => {
    const rows = [[t('ws.f52.col_id'), t('ws.f52.col_name'), 'TF', t('ws.f52.col_sig')], ...sample.map((r: any) => [r.id, r.name, r.tf, r.m ? r.m.code : ''])];
    const fills = Object.fromEntries(sample.map((r: any, i?: any) => (r.m ? [(i + 1) + ',3', r.m.color] : null)).filter(Boolean));
    download('signals.xlsx', writeXlsx([{ name: 'Signals', rows, fills }]), XLSX_MIME);
  };

  const exportSvg = () => download('signals.svg', markersSvg(sample, { title: t('ws.f52.markers_title') }), 'image/svg+xml');

  const tiles = React.useMemo(() => (project && cpm && cpm.ok !== false ? indicatorTiles({ project, cpm, risk: (app as any)!.state.an && (app as any)!.state.an.risk, fmtDate: (d: any) => app.fmtDate(d), signals: sigs, finishText: app._finishKpi ? app._finishKpi.value : null }) : []), [project, cpm, f52, (app as any)!.state.an && (app as any)!.state.an.risk, app._finishKpi && app._finishKpi.value]); // eslint-disable-line react-hooks/exhaustive-deps

  const openOther = (e: any) => {
    if (!e.built) return;
    const o = e.opens;
    if (o === 'gantt-layouts') { api.goTab('gantt'); app.gtOpenPanel(); }
    else if (o === 'F52:signals') setTab('signals');
    else if (o === 'F52:types') setTab('types');
    else if (o === 'forensics') app.setState((s: any) => ({ tab: 'forensics', sub: { ...s.sub, forensics: 'trend' } }));
    else if (o === 'audit-log') api.goTab('agent');
    else if (o === 'undo') app.undo();
  };
  const setType = (k: any, patch?: any) => save({ types: { ...(f52.types || {}), [k]: { ...((f52.types || {})[k] || {}), ...patch } } }, t('ws.f52.tab_types'));

  const th = { ...thStyle, textAlign: 'left' };
  const td = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  return (
    <WinFrame testid="f52-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
        <Seg testid="f52-tab" value={tab} onChange={setTab} options={[{ value: 'signals', label: t('ws.f52.tab_signals') }, { value: 'markers', label: t('ws.f52.tab_markers') }, { value: 'mtable', label: t('ws.wc.mk_title') }, { value: 'types', label: t('ws.f52.tab_types') }, { value: 'tiles', label: t('ws.f52.tab_tiles') }, { value: 'other', label: t('ws.f52.tab_other') }]} />
        <span style={{ flex: 1 }} />
        {viewer ? <Badge tone="warn" testid="f52-viewer">{t('ws.f52.viewer')}</Badge> : null}
        <button type="button" className="btn ink" data-testid="f52-open-gantt" onClick={() => api.goTab('gantt')}>{t('ws.f52.open_gantt')}</button>
      </div>

      {tab === 'signals' ? (
        <div className="f52-split" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '220px 1fr', overflow: 'hidden' }}>
          <div style={{ borderRight: '1px solid ' + C.line, overflow: 'auto', padding: 8 }} data-testid="f52-siglist">
            {Object.values(sigs).map((sg: any) => (
              <button key={sg.code} type="button" data-testid={'f52-sig-' + sg.code} onClick={() => { setSel(sg.code); setDraft(null); }}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 6, textAlign: 'left', padding: '6px 8px', border: 'none', borderRadius: 6, cursor: 'pointer', background: sel === sg.code ? '#F0F0F0' : 'transparent', color: C.text, font: 'inherit', fontSize: 12 }}>
                <span style={{ display: 'inline-flex', gap: 2 }}>{(sg.intervals || []).slice(0, 4).map((it: any, i?: any) => <i key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: it.color, display: 'inline-block' }} />)}</span>
                <span style={{ flex: 1, fontFamily: mono, fontSize: 11 }}>{sg.code}</span>
                {mine(sg.code) ? <span title={t('ws.f52.edited')} style={{ fontSize: 9, color: C.amber }}>●</span> : null}
              </button>
            ))}
            <button type="button" className="btn" style={{ marginTop: 8, width: '100%' }} data-testid="f52-newsig" onClick={newSignal} disabled={viewer}>+ {t('ws.f52.new_signal')}</button>
            <button type="button" className="btn" style={{ marginTop: 6, width: '100%' }} data-testid="f52-convert" onClick={convertRule} disabled={viewer} title={t('ws.f52.convert_hint')}>{t('ws.f52.convert')}</button>
          </div>
          <div style={{ overflow: 'auto', padding: '10px 14px' }} data-testid="f52-editor">
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <Field label={t('ws.f52.code')}><input data-testid="f52-code" style={{ ...inputStyle, width: 130 }} value={cur.code} readOnly={!draft || (!!(sigs as any)[cur.code] && draft.code === cur.code && (isDefault(cur.code) || mine(cur.code)))} onChange={(e: any) => edit((d: any) => { d.code = e.target.value; })} /></Field>
              <Field label={t('ws.f52.name')} grow><input data-testid="f52-name" style={{ ...inputStyle, width: '100%' }} value={cur.name || ''} onChange={(e: any) => edit((d: any) => { d.name = e.target.value; })} /></Field>
              <Field label={t('ws.f52.applies')}>
                <select data-testid="f52-field" style={inputStyle} value={cur.field || 'tf'} onChange={(e: any) => edit((d: any) => { d.field = e.target.value; })}>{FIELDS.map((f: any) => <option key={f} value={f}>{t('ws.f52.field_' + f.toLowerCase())}</option>)}</select>
              </Field>
            </div>
            <Section title={t('ws.f52.intervals')} hint={t('ws.f52.intervals_hint')}>
              <table data-testid="f52-intervals" style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={th}>#</th><th style={th}>{t('ws.f52.from')}</th><th style={th}>{t('ws.f52.to')}</th><th style={th}>{t('ws.f52.icode')}</th><th style={th}>{t('ws.f52.colour')}</th><th style={th}>{t('ws.f52.icon')}</th><th style={th} aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{(cur.intervals || []).map((it: any, i?: any) => (
                  <tr key={i} data-testid={'f52-int-' + i}>
                    <td style={td}>{i + 1}</td>
                    <td style={td}><input style={{ ...inputStyle, width: 70 }} aria-label={t('ws.f52.from')} data-testid={'f52-from-' + i} defaultValue={it.from == null ? '' : it.from} key={'f' + sel + i + (it.from == null ? '' : it.from)} onBlur={(e: any) => { const v = num(e.target.value); if (v !== it.from) edit((d: any) => { d.intervals[i].from = v; }); }} /></td>
                    <td style={td}><input style={{ ...inputStyle, width: 70 }} aria-label={t('ws.f52.to')} data-testid={'f52-to-' + i} defaultValue={it.to == null ? '' : it.to} key={'t' + sel + i + (it.to == null ? '' : it.to)} onBlur={(e: any) => { const v = num(e.target.value); if (v !== it.to) edit((d: any) => { d.intervals[i].to = v; }); }} /></td>
                    <td style={td}><input style={{ ...inputStyle, width: 54 }} aria-label={t('ws.f52.icode')} data-testid={'f52-icode-' + i} value={it.code || ''} onChange={(e: any) => edit((d: any) => { d.intervals[i].code = e.target.value; })} /></td>
                    <td style={td}><input type="color" aria-label={t('ws.f52.colour')} data-testid={'f52-color-' + i} value={(it.color || '#888888').toLowerCase()} onChange={(e: any) => edit((d: any) => { d.intervals[i].color = e.target.value; })} style={{ width: 48, height: 22, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4 }} /></td>
                    <td style={td}>
                      <select aria-label={t('ws.f52.icon')} data-testid={'f52-icon-' + i} style={inputStyle} value={it.icon || ''} onChange={(e: any) => edit((d: any) => { d.intervals[i].icon = e.target.value || null; })}>
                        <option value="">{t('ws.f52.icon_none')}</option>{ICON_NAMES.map((n: any) => <option key={n} value={n}>{(ICONS as any)[n]} {n}</option>)}
                      </select>
                    </td>
                    <td style={td}><button type="button" className="btn ghost" data-testid={'f52-delint-' + i} onClick={() => edit((d: any) => { d.intervals.splice(i, 1); })} title={t('ws.f52.remove')}>×</button></td>
                  </tr>))}</tbody>
              </table>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn" data-testid="f52-addint" onClick={() => edit((d: any) => { const last = d.intervals[d.intervals.length - 1]; d.intervals.push({ from: last ? last.to : null, to: null, code: '', color: '#3E7CB1', icon: 'streetlight' }); })}>+ {t('ws.f52.add_interval')}</button>
                <button type="button" className="btn primary" data-testid="f52-save" disabled={!draft || errors.length > 0 || viewer} onClick={saveSignal}>{t('ws.f52.save')}</button>
                {mine(sel) && !draft && isDefault(sel) ? <button type="button" className="btn" data-testid="f52-reset" onClick={resetSignal}>{t('ws.f52.reset_default')}</button> : null}
                {draft ? <button type="button" className="btn ghost" data-testid="f52-discard" onClick={() => setDraft(null)}>{t('ws.f52.discard')}</button> : null}
              </div>
              {errors.length ? <ul data-testid="f52-errors" style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--bad-ink)', fontSize: 11.5 }}>{errors.map((e: any, i?: any) => <li key={i}>{e}</li>)}</ul> : <div style={{ marginTop: 8, fontSize: 11.5, color: C.muted }} data-testid="f52-describe">{describeSignal(cur)}</div>}
            </Section>
            <Section title={t('ws.f52.use')} hint={t('ws.f52.use_hint')}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className={'pill' + (gs.colorSignal === cur.code ? ' on' : '')} data-testid="f52-apply-bars" aria-pressed={gs.colorSignal === cur.code} onClick={() => app.gtSet('colorSignal', gs.colorSignal === cur.code ? '' : cur.code)}>{t('ws.f52.apply_bars')}</button>
                <button type="button" className={'pill' + (gs.signalMarkers ? ' on' : '')} data-testid="f52-apply-markers" aria-pressed={gs.signalMarkers} onClick={() => app.gtSet('signalMarkers', !gs.signalMarkers)}>{t('ws.f52.apply_markers')}</button>
                <button type="button" className={'pill' + (colOn ? ' on' : '')} data-testid="f52-apply-col" aria-pressed={colOn} onClick={toggleCol}>{t('ws.f52.apply_col')}</button>
              </div>
            </Section>
          </div>
        </div>
      ) : null}

      {tab === 'mtable' ? (<F52Markers api={api} f52={f52} save={save} viewer={viewer} /> as any) : null}

      {tab === 'markers' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f52-markers">
          <Section title={t('ws.f52.markers_title')} hint={t('ws.f52.markers_hint', { code: gs.colorSignal || 'SIG_TF' })} right={<><button type="button" className="btn" data-testid="f52-export" onClick={exportXlsx}>{t('ws.f52.export_xlsx')}</button> <button type="button" className="btn" data-testid="f52-export-svg" onClick={exportSvg}>{t('ws.f52.export_svg')}</button></>}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>{t('ws.f52.col_id')}</th><th style={th}>{t('ws.f52.col_name')}</th><th style={{ ...th, textAlign: 'right' }}>TF</th><th style={th}>{t('ws.f52.col_sig')}</th><th style={th}>{t('ws.f52.on_bar')}</th></tr></thead>
              <tbody>{sample.map((r: any) => (
                <tr key={r.id} data-testid={'f52-mk-' + r.id}>
                  <td style={{ ...td, fontFamily: mono, fontWeight: 600 }}>{r.id}</td><td style={td}>{r.name}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: mono }}>{r.tf}</td>
                  <td style={td} data-testid={'f52-mkcell-' + r.id}>{r.m ? <span style={{ background: r.m.color + '22', color: r.m.color, borderRadius: 4, padding: '1px 7px', fontWeight: 600 }}>{r.m.glyph} {r.m.code}</span> : '—'}</td>
                  <td style={td}><span style={{ display: 'inline-block', position: 'relative', width: 90, height: 12, background: r.m ? r.m.color : C.dim, borderRadius: 2 }}>{r.m ? <span style={{ position: 'absolute', left: 3, top: -1, fontSize: 12, lineHeight: '12px', color: 'var(--on-ink)', textShadow: '0 0 2px ' + r.m.color }}>{r.m.glyph}</span> : null}</span></td>
                </tr>))}</tbody>
            </table>
            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Badge tone="ok">{t('ws.f52.exp_xlsx')}</Badge><Badge tone="ok">{t('ws.f52.exp_svg')}</Badge><Badge tone="muted">{t('ws.f52.exp_fallback')}</Badge>
            </div>
          </Section>
        </div>
      ) : null}

      {tab === 'types' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f52-types">
          <Section title={t('ws.f52.types_title')} hint={t('ws.f52.types_hint')}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>{t('ws.f52.type')}</th><th style={th}>{t('ws.f52.desc')}</th><th style={th}>{t('ws.f52.colour')}</th><th style={th}>{t('ws.f52.line')}</th><th style={th}>{t('ws.f52.c2d')}</th><th style={th}>{t('ws.f52.show2d')}</th></tr></thead>
              <tbody>{DPH_TYPES.map((k: any) => (
                <tr key={k} data-testid={'f52-type-' + k}>
                  <td style={{ ...td, fontWeight: 700 }}>{k}</td>
                  <td style={td}><input style={{ ...inputStyle, width: '100%', minWidth: 160 }} data-testid={'f52-tdesc-' + k} defaultValue={(types as any)[k].desc} key={(types as any)[k].desc} onBlur={(e: any) => { if (e.target.value !== (types as any)[k].desc) setType(k, { desc: e.target.value }); }} /></td>
                  <td style={td}><input type="color" data-testid={'f52-tcolor-' + k} value={(types as any)[k].color.toLowerCase()} onChange={(e: any) => setType(k, { color: e.target.value })} style={{ width: 48, height: 22, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4 }} disabled={viewer} /></td>
                  <td style={td}><select style={inputStyle} data-testid={'f52-tline-' + k} value={(types as any)[k].line} onChange={(e: any) => setType(k, { line: e.target.value })} disabled={viewer}>{LINE_FORMS.map((l: any) => <option key={l} value={l}>{t('ws.f52.line_' + l)}</option>)}</select></td>
                  <td style={td}><span style={{ display: 'inline-flex', gap: 4 }}>
                    <input type="color" data-testid={'f52-t2d1-' + k} value={(types as any)[k].color2d1.toLowerCase()} onChange={(e: any) => setType(k, { color2d1: e.target.value })} style={{ width: 48, height: 20, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4 }} disabled={viewer} />
                    <input type="color" data-testid={'f52-t2d2-' + k} value={(types as any)[k].color2d2.toLowerCase()} onChange={(e: any) => setType(k, { color2d2: e.target.value })} style={{ width: 48, height: 20, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4 }} disabled={viewer} /></span></td>
                  <td style={td}><input type="checkbox" data-testid={'f52-t2dshow-' + k} checked={(types as any)[k].show2d} onChange={(e: any) => setType(k, { show2d: e.target.checked })} disabled={viewer} /></td>
                </tr>))}</tbody>
            </table>
            <div style={{ marginTop: 8, fontSize: 11.5, color: C.muted }}>{t('ws.f52.types_note')}</div>
          </Section>
        </div>
      ) : null}

      {tab === 'tiles' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f52-tiles">
          <Section title={t('ws.f52.tiles_title')} hint={t('ws.f52.tiles_hint')}>
            (<IndicatorTiles tiles={tiles} testid="f52-tilegrid" columns={3} /> as any)
          </Section>
          <Section title={t('ws.f52.tiles_inputs')} hint={t('ws.f52.tiles_inputs_hint')}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <Field label={t('ws.f52.budget')}><NumInput testid="f52-budget" value={f52.budget || 0} min={0} max={1e12} step={1000} width={110} onCommit={(v: any) => save({ budget: v > 0 ? v : undefined }, t('ws.f52.budget'))} /></Field>
              <Field label={t('ws.f52.buffer_size')}><NumInput testid="f52-buffer-size" value={(f52.buffer && f52.buffer.sizeWd) || 0} min={0} max={5000} step={1} width={80} onCommit={(v: any) => save({ buffer: v > 0 ? { sizeWd: v, baseWd: f52.buffer && f52.buffer.baseWd != null ? f52.buffer.baseWd : (cpm ? cpm.makespanWd : 0) } : undefined }, t('ws.f52.buffer_size'))} /></Field>
              <button type="button" className="btn" data-testid="f52-buffer-base" disabled={!(f52.buffer && f52.buffer.sizeWd > 0) || !cpm} onClick={() => save({ buffer: { ...f52.buffer, baseWd: cpm.makespanWd } }, t('ws.f52.buffer_base'))}>{t('ws.f52.buffer_base')}</button>
            </div>
            <div style={{ marginTop: 8, fontSize: 11.5, color: C.muted }}>{t('ws.f52.tiles_note')}</div>
          </Section>
        </div>
      ) : null}

      {tab === 'other' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f52-other">
          <Section title={t('ws.f52.other_title')} hint={t('ws.f52.other_hint')}>
            <div style={{ maxWidth: 460, border: '1px solid ' + C.line2, borderRadius: 8, background: 'var(--surface)', padding: '6px 0' }}>
              {VIEW_OTHER.map((e: any) => (
                <button key={e.id} type="button" data-testid={'f52-other-' + e.id} data-built={e.built ? '1' : '0'} disabled={!e.built} onClick={() => openOther(e)} title={e.built ? '' : t('ws.f52.not_built', { story: e.story })}
                  style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '7px 14px', border: 'none', background: 'transparent', cursor: e.built ? 'pointer' : 'default', color: e.built ? C.text : C.dim, font: 'inherit', textAlign: 'left' }}>
                  <span style={{ flex: 1 }}>{t('ws.f52.other_' + e.id)}</span>
                  <span style={{ fontFamily: mono, fontSize: 10, color: e.built ? C.green : C.dim }}>{e.built ? t('ws.f52.built') : e.story}</span>
                </button>))}
            </div>
          </Section>
        </div>
      ) : null}
    </WinFrame>
  );
}
