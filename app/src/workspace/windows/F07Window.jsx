// F07 Gantt view: the control window of the Gantt surface. Every control writes one key of st.gantt (analysis/gantt/settings.js, saved with a layout)
// or the project palette (ext.F07.palette); the Gantt itself (views/GanttTab.jsx) does the drawing: split panes, bar encoding, links, assignment rows.
import React from 'react';
import { normalizeSettings, ZOOMS, PANELS, PANE_H } from '../../analysis/gantt/settings.js';
import { PALETTE_KEYS, PALETTE_DEFAULT, paletteOf, dcmaCounts, beamOf } from '../logic/ganttPanes.js';
import { Seg, Field, NumInput, Badge, Section, WinFrame, C, mono, inputStyle, useAppRev, isViewer } from './c03ui.jsx';

const MAX_PANES = 4;

function Check({ label, on, onChange, disabled, testid, hint }) {
  return (
    <label title={hint} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', cursor: disabled ? 'default' : 'pointer', color: disabled ? C.dim : C.text }}>
      <input type="checkbox" data-testid={testid} checked={!!on} disabled={disabled} onChange={e => onChange(e.target.checked)} />{label}
    </label>
  );
}

export default function F07Window({ api }) {
  const t = api.t, app = api.app;
  const [project] = useAppRev(api);
  const gs = normalizeSettings(app.state.gantt || {});
  const set = (k, v) => app.gtSet(k, v);
  const pal = paletteOf(project && project.ext);
  const cpm = api.cpm();
  const sel = api.selection()[0] || null;
  const counts = project && cpm ? dcmaCounts(project, cpm) : null;
  const beam = project && sel ? beamOf(project, sel) : null;
  const canEdit = !isViewer(api);
  const setPal = (k, v) => {
    if (!canEdit) return;
    const ext = api.ext('F07') || {};
    api.setExt('F07', { ...ext, palette: { ...(ext.palette || {}), [k]: v } }, t('ws.f07.title'));
  };
  const resetPal = () => { if (!canEdit) return; const ext = { ...(api.ext('F07') || {}) }; delete ext.palette; api.setExt('F07', Object.keys(ext).length ? ext : null, t('ws.f07.title')); };
  // handlers read the settings fresh: two quick clicks must not both act on the render before them
  const cur = () => normalizeSettings(app.state.gantt || {});
  const togglePane = (k) => {
    const g = cur(), on = g.panels.includes(k);
    if (!on && g.panels.length >= MAX_PANES) return;
    set('panels', on ? g.panels.filter(x => x !== k) : [...g.panels, k]);
  };
  const movePane = (k, d) => {
    const a = cur().panels.slice(), i = a.indexOf(k), j = i + d;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; set('panels', a);
  };
  const setH = (k, h) => set('panelHs', { ...cur().panelHs, [k]: h });
  const names = project ? project.activities.map(a => a.name) : [];
  const depth = project ? Math.max(0, ...project.activities.map(a => (a.wbs ? String(a.wbs).split(' / ').length : 0))) : 0;
  const hasLoe = project && project.activities.some(a => a.kind === 'LOE');
  const gtOn = gs.links == null ? (project ? project.activities.length <= 60 : true) : gs.links;
  const colSum = Object.values(gs.colW || {}).reduce((a, b) => a + b, 0);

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
            {PANELS.map(k => {
              const on = gs.panels.includes(k), idx = gs.panels.indexOf(k);
              return (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}>
                  <Check label={t('ws.f07.pane_' + k)} on={on} testid={'f07-pane-' + k} disabled={!on && gs.panels.length >= MAX_PANES} hint={!on && gs.panels.length >= MAX_PANES ? t('ws.f07.pane_limit', { max: MAX_PANES }) : undefined} onChange={() => togglePane(k)} />
                  <span style={{ flex: 1 }} />
                  {on ? <>
                    <button type="button" className="btn ghost" style={{ padding: '1px 6px' }} disabled={idx === 0} onClick={() => movePane(k, -1)} title={t('ws.f07.pane_up')} data-testid={'f07-pane-up-' + k}>↑</button>
                    <button type="button" className="btn ghost" style={{ padding: '1px 6px' }} disabled={idx === gs.panels.length - 1} onClick={() => movePane(k, 1)} title={t('ws.f07.pane_down')}>↓</button>
                    <NumInput testid={'f07-pane-h-' + k} value={gs.panelHs[k] || PANE_H[k] || gs.panelH} min={20} max={600} step={4} width={62} onCommit={(h) => setH(k, h)} /><span style={{ fontSize: 11, color: C.muted }}>px</span>
                  </> : null}
                </div>
              );
            })}
            <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f07.panes_note')}</div>
          </div>
        </Section>

        <Section title={t('ws.f07.legend')} hint={t('ws.f07.legend_hint')} right={<button type="button" className="btn ghost" data-testid="f07-pal-reset" onClick={resetPal} disabled={!canEdit}>{t('ws.f07.pal_reset')}</button>}>
          <div data-testid="f07-legend" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 14px' }}>
            {PALETTE_KEYS.map(k => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <input type="color" data-testid={'f07-pal-' + k} value={pal[k].toLowerCase()} disabled={!canEdit} onChange={e => setPal(k, e.target.value)} style={{ width: 26, height: 20, padding: 0, border: '1px solid ' + C.line2, borderRadius: 4, background: 'none' }} />
                <span style={{ flex: 1 }}>{t('ws.f07.pal_' + k)}</span>
                <span style={{ fontFamily: mono, fontSize: 10, color: pal[k] === PALETTE_DEFAULT[k] ? C.dim : C.amber }}>{pal[k]}</span>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 8, fontSize: 11, color: C.soft }} data-testid="f07-legend-items">
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.normal, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_normal')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.critical, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_critical')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 6, background: pal.group, borderRadius: 1, marginRight: 4 }} />{t('ws.f07.pal_group')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.root, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_root')}</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 8, background: pal.hammock, borderRadius: 2, marginRight: 4 }} />{t('ws.f07.pal_hammock')}{hasLoe ? '' : ' (' + t('ws.f07.none_in_project') + ')'}</span>
            <span>▲ NET ▼ NLT · ◆ {t('ws.f07.lg_milestone')} · {t('ws.f07.lg_datadate')}</span>
          </div>
        </Section>

        <Section title={t('ws.f07.scale')} hint={t('ws.f07.scale_hint')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Seg testid="f07-zoom" value={gs.ppd == null ? gs.zoom : ''} onChange={(z) => app.gtSetZoom(z)}
              options={[...ZOOMS, 'whole', 'fromDD'].map(z => ({ value: z, label: t('ws.f07.zoom_' + z.toLowerCase()) }))} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <Field label={t('ws.f07.ppd')}><NumInput testid="f07-ppd" value={gs.ppd == null ? '' : gs.ppd} min={0.2} max={200} step={0.5} width={80} placeholder={t('ws.f07.auto')} onCommit={(v) => set('ppd', v)} /></Field>
            <span style={{ fontSize: 11, color: C.muted, alignSelf: 'flex-end', paddingBottom: 6 }}>{t('ws.f07.ppd_range')}</span>
          </div>
          <Check label={t('ws.f07.shade')} on={gs.shadeNonWork} testid="f07-shade" onChange={(v) => set('shadeNonWork', v)} />
          <Check label={t('ws.f07.ddline')} on={gs.dataDateLine} testid="f07-ddline" onChange={(v) => set('dataDateLine', v)} />
          <Check label={t('ws.f07.cursor_on')} on={gs.showCursor} testid="f07-cursor" onChange={(v) => set('showCursor', v)} />
        </Section>

        <Section title={t('ws.f07.links')} hint={t('ws.f07.links_hint')}>
          <Check label={t('ws.f07.links_on')} on={gtOn} testid="f07-links" onChange={(v) => set('links', v)} />
          <div style={{ marginBottom: 6 }}><Seg testid="f07-linkstyle" value={gs.linkStyle} onChange={(v) => set('linkStyle', v)} options={[{ value: 'spider', label: t('ws.f07.ls_spider') }, { value: 'p6', label: t('ws.f07.ls_p6') }]} /></div>
          <Check label={t('ws.f07.driving_bold')} on={gs.drivingBold} testid="f07-drivingbold" onChange={(v) => set('drivingBold', v)} />
          <Check label={t('ws.f07.longest')} on={gs.longestPath} testid="f07-longest" onChange={(v) => set('longestPath', v)} />
          <div style={{ marginTop: 6, fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: C.muted }}>{t('ws.f07.filters')}</div>
          <Check label={t('ws.f07.beam')} on={gs.linkBeam} testid="f07-beam" onChange={(v) => set('linkBeam', v)} hint={t('ws.f07.beam_hint')} />
          <div style={{ fontSize: 11, color: C.muted, margin: '0 0 4px 24px' }} data-testid="f07-beam-note">{gs.linkBeam ? (sel ? t('ws.f07.beam_of', { id: sel, n: beam ? beam.links.size : 0 }) : t('ws.f07.beam_none')) : ''}</div>
          <Check label={t('ws.f07.driving_only')} on={gs.linkDrivingOnly} testid="f07-drivingonly" onChange={(v) => set('linkDrivingOnly', v)} />
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['none', 'noPred', 'noSucc'].map(k => <button key={k} type="button" className={'pill' + (gs.openFilter === k ? ' on' : '')} data-testid={'f07-open-' + k} onClick={() => set('openFilter', k)}>{t('ws.f07.open_' + k.toLowerCase())}</button>)}
          </div>
        </Section>

        <Section title={t('ws.f07.rows')} hint={t('ws.f07.rows_hint')}>
          <Check label={t('ws.f07.asg_all')} on={gs.asgRows} testid="f07-asg" onChange={(v) => set('asgRows', v)} />
          <Check label={t('ws.f07.materials')} on={gs.showMaterials} testid="f07-materials" onChange={(v) => set('showMaterials', v)} hint="Ctrl+M" />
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
