// F07 Gantt view: the control window of the Gantt surface. Every control writes one key of st.gantt (analysis/gantt/settings.js, saved with a layout)
// or the project palette (ext.F07.palette); the Gantt itself (views/GanttTab.jsx) does the drawing: split panes, bar encoding, links, assignment rows.
import React from 'react';
import { normalizeSettings, ZOOMS, PANELS, PANE_H } from '../../analysis/gantt/settings.js';
import { withPanes, paneEdit } from '../../analysis/gantt/diagrams.js';
import { PALETTE_KEYS, paletteOf, dcmaCounts, beamOf, spiderPresetOf, legendSchemeOf, compareHex, paletteLayers, paperContrast, LOW_CONTRAST, CHART_PAPER, spiderKnown, canApplySpider, applySpider, lowContrastKeys, rgbToHex, lineColorsOf } from '../logic/ganttPanes.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/ugw.json' with { type: 'json' };
import { Seg, Field, NumInput, Badge, Section, WinFrame, C, mono, inputStyle, thStyle, tdStyle, useAppRev, isViewer } from './c03ui.tsx';
import css from './f07.css?inline';
import { injectCss } from './injectCss.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('f07', css);

addStrings(strings);
const MAX_PANES = 4;
const capStyle = { fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: C.soft };

// G-03: a sample of the bar encoding in the colours on screen, on chart paper (light in both themes; ASSUMED: the mock's drawing, not a Spider copy)
function PalettePreview({ pal, t }: any) {
  const lab = (k: any) => t('ws.f07.pal_' + k).toLowerCase(), txt = { fontFamily: mono, fontSize: 5.6, fill: C.soft };
  return (
    <svg data-testid="f07-preview" viewBox="0 0 330 150" role="img" aria-label={t('ws.f07.preview')} style={{ width: '100%', background: CHART_PAPER, border: '1px solid ' + C.line2, borderRadius: 8, display: 'block' }}>
      <rect x="40" y="8" width="250" height="5" fill={pal.root} /><text x="44" y="24" style={txt}>{lab('root')}</text>
      <path d="M40 30 H290 M40 28 V36 M290 28 V36" stroke={pal.group} strokeWidth="2" fill="none" /><text x="44" y="46" style={txt}>{lab('group')}</text>
      <rect x="40" y="52" width="110" height="7" fill={pal.normal} /><text x="120" y="70" style={txt}>{lab('normal')}</text>
      <rect x="70" y="76" width="100" height="7" fill={pal.critical} stroke={C.ink} strokeWidth="0.8" /><text x="140" y="94" style={txt}>{lab('critical')}</text>
      <rect x="110" y="100" width="90" height="7" fill={pal.hammock} /><text x="170" y="118" style={txt}>{lab('hammock')}</text>
      <rect x="80" y="124" width="70" height="5" fill={pal.baseline} /><rect x="80" y="124" width="36" height="5" fill={pal.actual} /><text x="156" y="130" style={txt}>{lab('actual') + ' + ' + lab('baseline')}</text>
      <rect x="130" y="136" width="90" height="5" fill={pal.resource} /><text x="226" y="142" style={txt}>{lab('resource')}</text>
      <path d="M230 4 V146" stroke={C.red} strokeWidth="0.8" strokeDasharray="3 2" fill="none" />
    </svg>
  );
}


function Check({ label, on, onChange, disabled, testid, hint }: any) {
  return (
    <label title={hint} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', cursor: disabled ? 'default' : 'pointer', color: disabled ? C.dim : C.text }}>
      <input type="checkbox" data-testid={testid} checked={!!on} disabled={disabled} onChange={(e: any) => onChange(e.target.checked)} />{label}
    </label>
  );
}

// G-03: a hex typed in the table (Solvarium or Spider column); committed on blur or Enter, a bad value keeps the old one and says why. allowEmpty: empty = not captured (Spider)
function HexField({ id, value, disabled, allowEmpty, placeholder, label, onCommit, t }: any) {
  const [txt, setTxt] = React.useState(value), [bad, setBad] = React.useState(false);
  React.useEffect(() => { setTxt(value); setBad(false); }, [value]);
  const commit = () => {
    const v = txt.trim();
    if (v === (value || '')) { setBad(false); return; }
    if ((allowEmpty && v === '') || /^#[0-9a-fA-F]{6}$/.test(v)) { setBad(false); onCommit(v.toUpperCase()); } else setBad(true);
  };
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
      <input data-testid={id} value={txt} placeholder={placeholder} disabled={disabled} aria-label={label} aria-invalid={bad || undefined}
        onChange={(e: any) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e: any) => { if (e.key === 'Enter') commit(); }}
        style={{ ...inputStyle, width: 86, fontFamily: mono, fontSize: 11, padding: '3px 6px', borderColor: bad ? C.red : C.line2, outlineColor: bad ? C.red : undefined }} />
      {bad ? <span data-testid={id + '-err'} role="alert" style={{ fontSize: 10.5, color: 'var(--bad-ink)', maxWidth: 190, whiteSpace: 'normal' }}>{'⚠ ' + t('ws.f07.hex_bad')}</span> : null}
    </span>
  );
}

// G-03: "Copy Spider values from a legend image": a picture the owner supplies (a Spider legend screenshot); click a colour in it to fill the chosen element's Spider hex
function LegendImage({ disabled, onPick, t }: any) {
  const [url, setUrl] = React.useState<any>(null), [target, setTarget] = React.useState(PALETTE_KEYS[0]), [last, setLast] = React.useState<any>(null);
  const file = React.useRef<any>(null), cv = React.useRef<any>(null);
  React.useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const load = (e: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) setUrl(URL.createObjectURL(f)); };
  const draw = (e: any) => { const im = e.target, c = cv.current, w = Math.min(520, im.naturalWidth); c.width = w; c.height = Math.round(im.naturalHeight * w / im.naturalWidth); c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height); };
  const pick = (e: any) => {
    const c = cv.current, r = c.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) * c.width / r.width), y = Math.floor((e.clientY - r.top) * c.height / r.height);
    const d = c.getContext('2d').getImageData(Math.max(0, Math.min(c.width - 1, x)), Math.max(0, Math.min(c.height - 1, y)), 1, 1).data;
    const hex = rgbToHex(d[0], d[1], d[2]); setLast(hex); onPick(target, hex);
  };
  return (
    <>
      <button type="button" className="btn ghost" data-testid="f07-spider-image" disabled={disabled} onClick={() => file.current && file.current.click()}>{t('ws.f07.spider_image')}</button>
      <input ref={file} type="file" accept="image/*" data-testid="f07-spider-image-file" onChange={load} style={{ display: 'none' }} />
      {url ? (
        <div data-testid="f07-spider-image-pane" style={{ flexBasis: '100%', border: '1px solid ' + C.line2, borderRadius: 8, padding: 8, background: C.panel }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6, fontSize: 11.5, color: C.soft }}>
            <label>{t('ws.f07.spider_image_for')} <select data-testid="f07-spider-image-target" value={target} onChange={(e: any) => setTarget(e.target.value)} style={{ ...inputStyle, padding: '2px 6px' }}>{PALETTE_KEYS.map((k: any) => <option key={k} value={k}>{t('ws.f07.pal_' + k)}</option>)}</select></label>
            <span>{t('ws.f07.spider_image_hint')}</span>
            {last ? <span data-testid="f07-spider-image-last" style={{ fontFamily: mono }}><i style={{ display: 'inline-block', width: 12, height: 12, background: last, border: '1px solid ' + C.line2, verticalAlign: 'middle', marginRight: 4 }} />{last}</span> : null}
            <button type="button" className="btn ghost" onClick={() => setUrl(null)}>{t('ws.f07.spider_image_close')}</button>
          </div>
          <img src={url} alt="" onLoad={draw} style={{ display: 'none' }} />
          <canvas ref={cv} data-testid="f07-spider-image-canvas" onClick={pick} style={{ maxWidth: '100%', cursor: 'crosshair', display: 'block' }} />
        </div>
      ) : null}
    </>
  );
}

export default function F07Window({ api }: WinWindowProps) {
  const t = api.t, app = api.app;
  const [project] = useAppRev(api);
  const isSp = !!(project && (project as any).spiderSource), gs = withPanes(normalizeSettings((app as any)!.state.gantt || {}), isSp); // a Spider project shows its three diagrams by default
  const set = (k: any, v?: any) => app.gtSet(k, v);
  const editPanes = (action: any, arg?: any) => { const e = paneEdit(normalizeSettings((app as any)!.state.gantt || {}), isSp, action, arg); if (e) { set('panels', e.panels); set('diagrams', e.diagrams); } };
  const pal = paletteOf(project && (project as any).ext);
  const cpm = api.cpm();
  const hasCostPlan = React.useMemo(() => !!(project && cpm && app.gtCostPlan(project, cpm)), [project, cpm]); // the EVA panes (and ACWP) need a cost on the activities
  const sel = api.selection()[0] || null;
  const counts = project && cpm ? dcmaCounts(project, cpm) : null;
  const beam = project && sel ? beamOf(project, sel) : null;
  const canEdit = !isViewer(api);
  const setPal = (k: any, v?: any) => {
    if (!canEdit) return;
    const ext = api.ext('F07') || {};
    api.setExt('F07', { ...ext, palette: { ...(ext.palette || {}), [k]: v } }, t('ws.f07.title'));
  };
  const resetPal = () => { if (!canEdit) return; const ext = { ...(api.ext('F07') || {}) }; delete ext.palette; api.setExt('F07', Object.keys(ext).length ? ext : null, t('ws.f07.title')); };
  const spider = spiderPresetOf(project && (project as any).ext), layers = paletteLayers(project && (project as any).ext);
  const [applied, setApplied] = React.useState(false);
  const setSpider = (k: any, v?: any) => {
    if (!canEdit) return;
    const ext = api.ext('F07') || {}, sp = { ...(ext.spiderPreset || {}) };
    if (v) sp[k] = v; else delete sp[k];
    const next = { ...ext, spiderPreset: sp }; if (!Object.keys(sp).length) delete next.spiderPreset;
    api.setExt('F07', Object.keys(next).length ? next : null, t('ws.f07.title'));
  };
  const applySp = () => { const next = canEdit && applySpider(api.ext('F07'), spider); if (!next) return; api.setExt('F07', next, t('ws.f07.spider_apply')); setApplied(true); };
  const undoSp = () => { app.undo(); setApplied(false); };
  const scheme = legendSchemeOf(project && (project as any).ext), lines = lineColorsOf(project && (project as any).ext), lowKeys = lowContrastKeys(pal), capKeys = PALETTE_KEYS.filter((k: any) => (spider as any)[k]);
  const setScheme = (v: any) => {
    if (!canEdit) return;
    const ext = { ...(api.ext('F07') || {}) };
    if (v === 'spider') ext.legendScheme = 'spider'; else delete ext.legendScheme; // the default leaves the record untouched
    api.setExt('F07', Object.keys(ext).length ? ext : null, t('ws.f07.scheme'));
  };
  const resetSpider = () => { if (!canEdit) return; const ext = { ...(api.ext('F07') || {}) }; delete ext.spiderPreset; api.setExt('F07', Object.keys(ext).length ? ext : null, t('ws.f07.spider_reset')); };
  // handlers read the settings fresh: two quick clicks must not both act on the render before them
  const cur = () => normalizeSettings((app as any)!.state.gantt || {});
  const togglePane = (k: any) => editPanes('toggle', k);
  const movePane = (k: any, d?: any) => editPanes('move', { key: k, d });
  const builtN = gs.panels.filter((x: any) => typeof x === 'string').length; // the cap counts built-in panes only; description panes have none (DSH-014)
  const setH = (k: any, h?: any) => set('panelHs', { ...cur().panelHs, [k]: h });
  const names = project ? (project as any).activities.map((a: any) => a.name) : [];
  const depth = project ? Math.max(0, ...(project as any).activities.map((a: any) => (a.wbs ? String(a.wbs).split(' / ').length : 0))) : 0;
  const hasLoe = project && (project as any).activities.some((a: any) => a.kind === 'LOE');
  const gtOn = gs.links == null ? (project ? (project as any).activities.length <= 60 : true) : gs.links;
  const colSum = Object.values(gs.colW || {}).reduce((a: any, b?: any) => a + b, 0);

  return (
    <WinFrame testid="f07-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: C.card, borderBottom: '1px solid ' + C.line }}>
        <button type="button" className="btn ink" data-testid="f07-open-gantt" onClick={() => api.goTab('gantt')}>{t('ws.f07.open_gantt')}</button>
        <span style={{ color: C.muted, fontSize: 11.5 }}>{t('ws.f07.intro')}</span>
        <span style={{ flex: 1 }} />
        {counts ? <Badge tone="muted" testid="f07-openends" title={t('ws.f07.openends_title')}>{t('ws.f07.openends', { a: counts.noPred, b: counts.noSucc })}</Badge> : null}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', gap: '6px 22px', alignContent: 'start' }}>

        <Section title={t('ws.f07.panes')} hint={t('ws.f07.panes_hint', { max: MAX_PANES })}>
          <div data-testid="f07-panes">
            {PANELS.map((k: any) => {
              const on = gs.panels.includes(k), idx = gs.panels.indexOf(k);
              return (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}>
                  <Check label={t('ws.f07.pane_' + k)} on={on} testid={'f07-pane-' + k} disabled={!on && (builtN >= MAX_PANES || (k === 'acwp' && !hasCostPlan))} hint={!on && builtN >= MAX_PANES ? t('ws.f07.pane_limit', { max: MAX_PANES }) : !on && k === 'acwp' && !hasCostPlan ? t('ws.f07.pane_nocost') : undefined} onChange={() => togglePane(k)} />
                  <span style={{ flex: 1 }} />
                  {on ? <>
                    <button type="button" className="btn ghost" style={{ padding: '1px 6px' }} disabled={idx === 0} onClick={() => movePane(k, -1)} title={t('ws.f07.pane_up')} data-testid={'f07-pane-up-' + k}>↑</button>
                    <button type="button" className="btn ghost" style={{ padding: '1px 6px' }} disabled={idx === gs.panels.length - 1} onClick={() => movePane(k, 1)} title={t('ws.f07.pane_down')}>↓</button>
                    <NumInput testid={'f07-pane-h-' + k} value={gs.panelHs[k] || (PANE_H as any)[k] || gs.panelH} min={20} max={600} step={4} width={62} onCommit={(h: any) => setH(k, h)} /><span style={{ fontSize: 11, color: C.muted }}>px</span>
                  </> : null}
                </div>
              );
            })}
            {!hasCostPlan && !gs.panels.includes('acwp') ? <div data-testid="f07-pane-nocost" style={{ fontSize: 11, color: C.muted, marginTop: 4 }}><span aria-hidden="true">{'⊘ '}</span>{t('ws.f07.pane_nocost')}</div> : null}
            {builtN >= MAX_PANES ? <div data-testid="f07-pane-limit" style={{ fontSize: 11, color: C.muted, marginTop: 4 }}><span aria-hidden="true">{'ⓘ '}</span>{t('ws.f07.pane_limit', { max: MAX_PANES })}</div> : null}
            <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f07.panes_note')}</div>
          </div>
        </Section>

        <div style={{ gridColumn: '1 / -1' }}>
        <Section title={t('ws.f07.legend')} hint={t('ws.f07.legend_hint')} right={<button type="button" className="btn ghost" data-testid="f07-pal-reset" onClick={resetPal} disabled={!canEdit}>{t('ws.f07.pal_reset')}</button>}>
          <div role="group" aria-label={t('ws.f07.scheme')} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
            <span style={{ fontSize: 12, color: C.text }}>{t('ws.f07.scheme')}</span>
            <Seg testid="f07-scheme" value={scheme} onChange={setScheme} options={[{ value: 'solvarium', label: t('ws.f07.scheme_solvarium'), disabled: !canEdit }, { value: 'spider', label: t('ws.f07.scheme_spider'), disabled: !canEdit }]} />
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }} data-testid="f07-scheme-note">{t('ws.f07.scheme_note')}</div>
          <div style={{ fontSize: 11.5, color: C.soft, marginBottom: 8, padding: '8px 12px', border: '1px solid ' + C.line2, borderRadius: 8, background: C.panel }} data-testid="f07-pal-layers"><span aria-hidden="true">{'ⓘ '}</span>{t('ws.f07.pal_layers')}</div>
          {!canEdit ? <div role="status" data-testid="f07-viewer-banner" style={{ fontSize: 11.5, color: 'var(--warn-ink)', marginBottom: 8, padding: '8px 12px', border: '1px solid ' + C.amber, borderRadius: 8, background: 'var(--warn-soft)' }}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style={{ verticalAlign: '-1px', marginRight: 6 }}><rect x="2" y="5.5" width="8" height="5.5" rx="1" fill="currentColor" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg><b>{t('ws.f07.viewer_banner_title')}</b> {t('ws.f07.viewer_banner')}</div> : null}
          <div style={{ overflowX: 'auto' }}>
            <table data-testid="f07-legend" style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['pick', 'element', 'hex', 'spider_hex', 'compare', 'paper'].map((h: any) => <th key={h} style={{ ...thStyle, textAlign: h === 'paper' ? 'right' : 'left', textTransform: 'uppercase' }}>{t('ws.f07.col_' + h)}</th>)}</tr></thead>
              <tbody>
                {PALETTE_KEYS.map((k: any) => {
                  const cmp = compareHex((pal as any)[k], (spider as any)[k]), cr = paperContrast((pal as any)[k]), low = cr < LOW_CONTRAST;
                  return (
                    <tr key={k}>
                      <td style={{ ...tdStyle, textAlign: 'left' }}><input type="color" className="f07-pick" data-testid={'f07-pal-' + k} aria-label={t('ws.f07.pal_' + k)} value={(pal as any)[k].toLowerCase()} disabled={!canEdit} onChange={(e: any) => setPal(k, e.target.value)} style={{ width: 26, height: 20, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4, background: 'none' }} /></td>
                      <td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600 }}>{t('ws.f07.pal_' + k)}{k === 'hammock' && !hasLoe ? <span style={{ color: C.muted }}> ({t('ws.f07.none_in_project')})</span> : null}</td>
                      <td style={{ ...tdStyle, textAlign: 'left' }}>
                        <HexField id={'f07-hexin-' + k} value={(pal as any)[k]} disabled={!canEdit} label={t('ws.f07.col_hex') + ' ' + t('ws.f07.pal_' + k)} onCommit={(v: any) => setPal(k, v)} t={t} />
                        {' '}<span data-testid={'f07-layer-' + k} style={{ fontSize: 10.5, color: C.soft, background: C.card2, border: '1px solid ' + C.line2, borderRadius: 999, padding: '1px 7px' }}>{t('ws.f07.layer_' + (layers as any)[k])}{(layers as any)[k] === 'project' ? <> <b>{t('ws.f07.edited')}</b></> : null}</span>
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'left' }}><HexField id={'f07-spider-' + k} value={(spider as any)[k]} allowEmpty placeholder={t('ws.f07.cmp_none').toLowerCase()} disabled={!canEdit} label={t('ws.f07.col_spider_hex') + ' ' + t('ws.f07.pal_' + k)} onCommit={(v: any) => setSpider(k, v)} t={t} /></td>
                      <td style={{ ...tdStyle, textAlign: 'left' }}><Badge tone={cmp === 'match' ? 'ok' : cmp === 'differs' ? 'warn' : 'muted'} testid={'f07-cmp-' + k} title={cmp === 'none' ? t('ws.f07.none_hint') : undefined}>{cmp === 'match' ? '✓ ' : cmp === 'none' ? 'ⓘ ' : ''}{t('ws.f07.cmp_' + cmp)}</Badge></td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}><span data-testid={'f07-contrast-' + k}>{cr.toFixed(1)}:1</span>{low ? <> <Badge tone="warn" testid={'f07-low-' + k} title={t('ws.f07.low_hint')}>{t('ws.f07.low')}</Badge></> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {lowKeys.length ? <div data-testid="f07-low-note" style={{ fontSize: 11, color: 'var(--warn-ink)', marginTop: 8 }}>{'⚠ ' + t('ws.f07.low_note', { list: lowKeys.map((k: any) => t('ws.f07.pal_' + k)).join(', ') })}</div> : null}
          <div style={{ fontSize: 11, color: C.soft, marginTop: 8 }} data-testid="f07-fixed-shapes">{t('ws.f07.fixed_shapes', { c: lines.dataDate })}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="btn" data-testid="f07-spider-apply" disabled={!canEdit || !canApplySpider(spider)} onClick={applySp}>{t('ws.f07.spider_apply')}</button>
            <LegendImage disabled={!canEdit} onPick={setSpider} t={t} />
            <button type="button" className="btn ghost" data-testid="f07-spider-undo" disabled={!applied} onClick={undoSp}>{'↶ ' + t('ws.f07.undo')}</button>
            <button type="button" className="btn ghost" data-testid="f07-spider-reset" disabled={!canEdit || !((api.ext('F07') || {}).spiderPreset)} onClick={resetSpider}>{t('ws.f07.spider_reset')}</button>
          </div>
          {applied ? (
            <div role="status" data-testid="f07-spider-note" style={{ marginTop: 8, padding: '8px 12px', border: '1px solid #9FB8A6', borderRadius: 8, background: '#E6EFE7', color: C.green, fontSize: 11.5 }}>
              <b>{'✓ ' + t('ws.f07.spider_applied', { n: PALETTE_KEYS.length })}</b>
              <div style={{ color: C.soft, marginTop: 3 }}>{t('ws.f07.spider_applied_note')}</div>
            </div>
          ) : (
            <div role="status" data-testid="f07-spider-note" style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
              {canApplySpider(spider) ? t('ws.f07.spider_ready') : 'ⓘ ' + t('ws.f07.spider_need', { n: spiderKnown(spider), m: PALETTE_KEYS.length, names: capKeys.map((k: any) => t('ws.f07.pal_' + k)).join(', ') || '-', r: PALETTE_KEYS.length - spiderKnown(spider) })}
            </div>
          )}
          <div style={{ ...capStyle, marginTop: 12 }}>{t('ws.f07.preview')} <span style={{ textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', color: C.muted }}>{t('ws.f07.preview_note')}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1.3fr) minmax(220px, 1fr)', gap: 14, marginTop: 6, alignItems: 'start' }}>
            <PalettePreview pal={pal} t={t} />
            <div>
          <div data-testid="f07-legend-items" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '6px 10px', alignContent: 'flex-start', background: CHART_PAPER, border: '1px solid ' + C.line, borderRadius: 6, fontSize: 11, color: 'var(--text-2)' }}>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.normal, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_normal')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.critical, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_critical')} ({t('ws.f07.lg_outline')})</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 6, background: pal.group, borderRadius: 1, marginRight: 4 }} />{t('ws.f07.pal_group')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.root, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_root')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.hammock, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_hammock')}{hasLoe ? '' : ' (' + t('ws.f07.none_in_project') + ')'}</span>
            <span>▲ NET ▼ NLT · ◆ {t('ws.f07.lg_milestone')} · {t('ws.f07.lg_datadate')}</span>
          </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }} data-testid="f07-preview-meaning">{t('ws.f07.preview_meaning')}</div>
            </div>
          </div>
        </Section>
        </div>

        <Section title={t('ws.f07.scale')} hint={t('ws.f07.scale_hint')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Seg testid="f07-zoom" value={gs.ppd == null ? gs.zoom : ''} onChange={(z: any) => app.gtSetZoom(z)}
              options={[...ZOOMS, 'whole', 'fromDD'].map((z: any) => ({ value: z, label: t('ws.f07.zoom_' + z.toLowerCase()) }))} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <Field label={t('ws.f07.ppd')}><NumInput testid="f07-ppd" value={gs.ppd == null ? '' : gs.ppd} min={0.2} max={200} step={0.5} width={80} placeholder={t('ws.f07.auto')} onCommit={(v: any) => set('ppd', v)} /></Field>
            <span style={{ fontSize: 11, color: C.muted, alignSelf: 'flex-end', paddingBottom: 6 }}>{t('ws.f07.ppd_range')}</span>
          </div>
          <Check label={t('ws.f07.shade')} on={gs.shadeNonWork} testid="f07-shade" onChange={(v: any) => set('shadeNonWork', v)} />
          <Check label={t('ws.f07.ddline')} on={gs.dataDateLine} testid="f07-ddline" onChange={(v: any) => set('dataDateLine', v)} />
          <Check label={t('ws.f07.cursor_on')} on={gs.showCursor} testid="f07-cursor" onChange={(v: any) => set('showCursor', v)} />
        </Section>

        <Section title={t('ws.f07.links')} hint={t('ws.f07.links_hint')}>
          <Check label={t('ws.f07.links_on')} on={gtOn} testid="f07-links" onChange={(v: any) => set('links', v)} />
          <div style={{ marginBottom: 6 }}><Seg testid="f07-linkstyle" value={gs.linkStyle} onChange={(v: any) => set('linkStyle', v)} options={[{ value: 'spider', label: t('ws.f07.ls_spider') }, { value: 'p6', label: t('ws.f07.ls_p6') }]} /></div>
          <Check label={t('ws.f07.driving_bold')} on={gs.drivingBold} testid="f07-drivingbold" onChange={(v: any) => set('drivingBold', v)} />
          <Check label={t('ws.f07.longest')} on={gs.longestPath} testid="f07-longest" onChange={(v: any) => set('longestPath', v)} />
          <div style={{ marginTop: 6, fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: C.muted }}>{t('ws.f07.filters')}</div>
          <Check label={t('ws.f07.beam')} on={gs.linkBeam} testid="f07-beam" onChange={(v: any) => set('linkBeam', v)} hint={t('ws.f07.beam_hint')} />
          <div style={{ fontSize: 11, color: C.muted, margin: '0 0 4px 24px' }} data-testid="f07-beam-note">{gs.linkBeam ? (sel ? t('ws.f07.beam_of', { id: sel, n: beam ? beam.links.size : 0 }) : t('ws.f07.beam_none')) : ''}</div>
          <Check label={t('ws.f07.driving_only')} on={gs.linkDrivingOnly} testid="f07-drivingonly" onChange={(v: any) => set('linkDrivingOnly', v)} />
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['none', 'noPred', 'noSucc'].map((k: any) => <button key={k} type="button" className={'pill' + (gs.openFilter === k ? ' on' : '')} data-testid={'f07-open-' + k} onClick={() => set('openFilter', k)}>{t('ws.f07.open_' + k.toLowerCase())}</button>)}
          </div>
        </Section>

        <Section title={t('ws.f07.rows')} hint={t('ws.f07.rows_hint')}>
          <div>{t('ws.f07.asg_show')}</div>
          <Seg testid="f07-asgshow" value={gs.asgShow ? 'detailed' : 'compact'}
            onChange={style => set('asgShow', style === 'detailed')}
            options={[{ value: 'compact', label: t('ws.gt.asg_compact') }, { value: 'detailed', label: t('ws.gt.asg_detailed') }]} />
          <div style={{ fontSize: 11, color: C.muted, margin: '2px 0 8px' }}>{t('ws.f07.asg_show_note')}</div>
          <Check label={t('ws.f07.asg_all')} on={gs.asgRows} testid="f07-asg" onChange={(v: boolean) => app.gtSetAssignmentsExpanded(v)} />
          <Check label={t('ws.f07.phase_comments')} on={gs.phaseComments} testid="f07-phase-comments" onChange={(v: any) => set('phaseComments', v)} hint={t('ws.f07.phase_comments_hint')} />
          <Check label={t('ws.f07.materials')} on={gs.showMaterials} testid="f07-materials" onChange={(v: any) => set('showMaterials', v)} hint="Ctrl+M" />
          <div style={{ fontSize: 11, color: C.muted, margin: '2px 0 8px 24px' }}>{t('ws.f07.materials_note')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn" data-testid="f07-fit" onClick={() => app.gtFitName(names, depth)}>{t('ws.f07.fit')}</button>
            <span style={{ fontSize: 11, color: C.muted }}>{t('ws.f07.fit_hint')}</span>
          </div>
        </Section>
      </div>
    </WinFrame>
  );
}
