import React from 'react';
import sx from '../util/sx.js';
import TimelineView from './TimelineView.jsx';
import { critSource, critMarks, critBar, critLegend, CritPanel } from './GanttCrit.jsx';
import { tr, isRtl, useLocale } from '../i18n/index.js';
import { PlayBar, GanttSCurve } from './GanttPlay.jsx';

const mono = "'IBM Plex Mono',monospace";

export default function GanttTab({ v, ctx }) {
  // follow the Time–Cost playback line: keep it in view as it moves
  const scRef = React.useRef(null);
  // T-17-02: in ar/ur the activity table mirrors (dir=rtl) but the chart block stays ltr, so the time axis reads earliest on the left.
  const td = isRtl(useLocale()) ? 'rtl' : undefined;
  const playX = v.gtPlay ? v.gtPlay.x : null;
  React.useEffect(() => {
    const el = scRef.current; if (!el || playX == null) return;
    const x = v.gtTableW + playX, left = el.scrollLeft + v.gtTableW, right = el.scrollLeft + el.clientWidth - 40;
    if (x < left || x > right) el.scrollLeft = Math.max(0, x - v.gtTableW - 80);
  }, [playX]); // eslint-disable-line react-hooks/exhaustive-deps
  // Criticality colour mode (T-49-02/10): same rows and geometry, fill and tooltip from the last Monte Carlo run
  const critOn = !!(ctx && v.gtActMode && (ctx.an.risk || {}).ganttColor === 'crit');
  const csrc = critOn ? critSource(ctx) : null;
  const marks = csrc ? critMarks(ctx, csrc) : null;
  const rows = csrc ? v.gtRows.map(r => (r.isAct ? { ...r, ...critBar(r, csrc, marks) } : r)) : v.gtRows;
  const legend = critOn ? (csrc ? critLegend : []) : v.gtLegend;
  // Planned-progress fill while playback is on (T-44-03): the part of each bar right of the playback line is veiled,
  // and each WBS group shows the duration-weighted planned percent of its visible activities.
  const fills = playX != null ? playFills(rows, playX, v.gtPlay.label.replace(/^\S+ /, ''), v.gtSum.barStyle) : null;
  const body = (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '12px 18px' }}>
      <div style={{ flex: 1, minHeight: 0, background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        <div style={{ padding: '9px 14px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid #EAE0CC', flex: 'none', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' }}>GANTT</span>
          <span style={{ fontSize: 11.5, color: '#8A8264' }}>{v.gtCaption}</span>
          {v.gtFocus && v.gtFocus.back ? (
            <button type="button" onClick={v.gtFocus.back.onClick} data-testid="gantt-back-chip"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 999, border: '1px solid #9FB8A6', background: '#E6EFE7', color: '#2F6B4F', cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <span aria-hidden="true">←</span> {v.gtFocus.back.label}
            </button>
          ) : null}
          {v.gtFocus ? (
            <button type="button" onClick={v.gtFocus.onClear} data-testid="gantt-focus-chip" title={tr('gantttab.clear_the_filter_and_show_every_activity')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 999, border: '1px solid #C88A2D', background: '#FBF1DF', color: '#7A5314', cursor: 'pointer', maxWidth: 420, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tr('gantttab.filter', { v0: v.gtFocus.label || tr('gantttab.selection'), v1: v.gtFocus.n ? (v.gtFocus.n !== v.gtFocus.of ? tr('gantttab.n_of_activities', { n: v.gtFocus.n, of: v.gtFocus.of }) : tr('gantttab.n_activities', { n: v.gtFocus.n })) : tr('gantttab.none_of_ids_are_in_this_project', { of: v.gtFocus.of }) })}{' '}<span aria-hidden="true">✕</span>
            </button>
          ) : null}
          <div style={{ flex: 1 }} />
          {legend.map(l => (
            <span key={l.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#5C6B60' }}><span style={sx(l.swatch)} />{l.label}</span>
          ))}
          <div style={{ width: 1, height: 20, background: '#E0D6C2' }} />
          <div style={{ display: 'flex', gap: 3, background: '#EFE6D4', borderRadius: 7, padding: 3 }}>
            {v.gtModeChips.map(mc => <button key={mc.key} onClick={mc.onClick} style={sx(mc.style)}>{mc.label}</button>)}
          </div>
          {ctx && v.gtActMode ? <button type="button" data-testid="gantt-crit-toggle" aria-pressed={critOn} onClick={() => ctx.setAn('risk', { ganttColor: critOn ? null : 'crit' })} title={tr('gantt.crit_toggle_title')} style={{ fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid ' + (critOn ? '#D9482B' : '#D8CDB8'), background: critOn ? '#D9482B' : 'transparent', color: critOn ? '#FFF3E8' : '#5C6B60', cursor: 'pointer' }}>{tr('gantt.crit_toggle')}</button> : null}
          {v.gtHasWbs ? <button onClick={v.gtWbsToggle} style={sx(v.gtWbsStyle)}>{v.gtWbsLabel}</button> : null}
          {v.gtTlMode ? (
            <div style={{ display: 'flex', gap: 3, background: '#EFE6D4', borderRadius: 7, padding: 3 }} data-testid="tl-style">
              {v.gtTlStyleChips.map(sc => <button key={sc.key} onClick={sc.onClick} style={sx(sc.style)}>{sc.label}</button>)}
            </div>
          ) : null}
          {v.gtTlMode ? (
            <div style={{ display: 'flex', gap: 3, background: '#EFE6D4', borderRadius: 7, padding: 3 }}>
              {v.gtTlLaneChips.map(lc => <button key={lc.key} onClick={lc.onClick} style={sx(lc.style)}>{lc.label}</button>)}
            </div>
          ) : null}
          <button type="button" data-testid="gantt-settings-open" onClick={v.gtPanelOpenFn} style={{ fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>⚙ Settings</button>
          {v.gtActMode || v.gtTlMode ? <button onClick={v.gtLinksToggle} style={sx(v.gtLinksStyle)}>{v.gtLinksLabel}</button> : null}
          {v.gtTlMode ? (
            <button onClick={v.gtTlExportPng} title={tr('gantttab.download_the_timeline_as_a_png_image')}
              style={{ fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>⤓ PNG</button>
          ) : null}
          {v.gtActMode && v.gtSetBaseline ? (
            <button onClick={v.gtSetBaseline} title={tr('gantttab.set_change_baseline_to_current_schedule')}
              style={{ fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>
              {v.gtHasChangeBaseline ? '↻ baseline' : tr('gantttab.set_baseline')}
            </button>
          ) : null}
          <div style={{ display: 'flex', gap: 3, background: '#EFE6D4', borderRadius: 7, padding: 3 }}>
            {v.gtZoomChips.map(z => <button key={z.key} onClick={z.onClick} style={sx(z.style)}>{z.label}</button>)}
          </div>
        </div>
        {ctx && v.gtActMode ? <PlayBar ctx={ctx} /> : null}

        {v.gtTlMode ? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div dir="ltr" style={{ flex: 1, minHeight: 0, overflow: 'auto', background: v.gtTlTheme === 'planlab' ? '#FFFFFF' : undefined }}>
              <TimelineView v={v} />
            </div>
            {v.gtTlTheme === 'planlab' && v.gtTl ? (
              <div data-testid="tl-legend" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14, padding: '6px 14px', borderTop: '1px solid #E3E3E3', background: '#FFFFFF', fontFamily: mono, fontSize: 9.5, color: '#444', overflow: 'auto' }}>
                <span style={{ letterSpacing: '.12em', color: '#888' }}>{tr('gantttab.legend')}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 10, background: '#6D5DE7', borderRadius: 2 }} />{tr('gantttab.activity')}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 12, height: 10, background: '#E8636F', borderRadius: 2 }} />{tr('gantttab.critical')}</span>
                <span style={{ width: 1, height: 12, background: '#E3E3E3' }} />
                {v.gtTl.lanes.map(ln => <span key={ln.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}><span style={{ width: 10, height: 10, background: ln.color, borderRadius: 2 }} />{ln.label} <span style={{ color: '#999' }}>{ln.count}</span></span>)}
              </div>
            ) : null}
          </div>
        ) : (
        <div ref={scRef} dir="ltr" data-testid="gantt-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          <div style={{ position: 'relative', width: v.gtTotalW }}>

            <div style={{ position: 'absolute', left: v.gtTableW, top: 0, bottom: 0, width: v.gtChartW, zIndex: 0, pointerEvents: 'none' }}>
              {v.gtBands.map(b => (
                <div key={b.key} style={{ position: 'absolute', left: b.x, top: 0, bottom: 0, width: b.w, background: '#EDE3D0' }} />
              ))}
              {v.gtVLines.map(vl => (
                <div key={vl.key} style={{ position: 'absolute', left: vl.x, top: 0, bottom: 0, width: 1, background: vl.color }} />
              ))}
            </div>

            <div style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', width: v.gtTotalW, height: 46, background: '#F6F0E2', borderBottom: '1px solid #D8CDB8' }}>
              <div dir={td} data-gt-table="1" style={{ position: 'sticky', left: 0, zIndex: 40, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'stretch', background: '#F6F0E2', borderRight: '2px solid #D8CDB8' }}>
                {v.gtHeadCols.map(c => (
                  <div key={c.key} style={{ width: c.w, flex: 'none', position: 'relative', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: c.just, padding: '0 6px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264', borderRight: '1px solid #EAE0CC' }}>
                    {c.label}
                    {v.gtColDown ? <div onPointerDown={e => v.gtColDown(c.k, c.w, e)} title={tr('gantttab.drag_to_resize_table')} className="hv-split" style={{ position: 'absolute', insetInlineEnd: -4, top: 0, bottom: 0, width: 9, cursor: 'col-resize', zIndex: 5, touchAction: 'none' }} /> : null}
                  </div>
                ))}
              </div>
              <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', overflow: 'hidden' }}>
                {v.gtMonths.map(m => (
                  <div key={m.key} style={{ position: 'absolute', left: m.x, top: 0, width: m.w, height: 24, borderRight: '1px solid #D8CDB8', borderBottom: '1px solid #EAE0CC', display: 'flex', alignItems: 'center', paddingLeft: 7, fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.08em', color: '#5C6B60', overflow: 'hidden', whiteSpace: 'nowrap', boxSizing: 'border-box' }}>{m.label}</div>
                ))}
                {v.gtT2.map(t => (
                  <div key={t.key} style={{ position: 'absolute', left: t.x, top: 24, width: t.w, height: 22, borderRight: '1px solid #EAE0CC', background: t.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: mono, fontSize: 8.5, color: '#9A9078', overflow: 'hidden', boxSizing: 'border-box' }}>{t.label}</div>
                ))}
                {v.gtHasDl ? (
                  <div style={{ position: 'absolute', left: v.gtDlX, top: 26, transform: 'translateX(-100%)', padding: '2px 6px', fontFamily: mono, fontSize: 8.5, color: '#FFF3E8', background: '#B4451F', borderRadius: '3px 0 0 3px', whiteSpace: 'nowrap' }}>{v.gtDlLabel}</div>
                ) : null}
              </div>
            </div>

            {v.gtActMode ? (
              <>
                <div style={{ display: 'flex', width: v.gtTotalW, height: 30 }}>
                  <div dir={td} data-gt-table="1" style={{ position: 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: '#EFE6D4', borderRight: '2px solid #D8CDB8', borderBottom: '1px solid #E0D6C2' }}>
                    <span style={{ width: v.gtSumNameW, flex: 'none', padding: '0 6px 0 10px', fontSize: 11.5, fontWeight: 700, color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>▾ {v.gtSum.name}</span>
                    <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                    <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, color: '#16261F' }}>{v.gtSum.dur}</span>
                    <span style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: '#3E4B41' }}>{v.gtSum.sd}</span>
                    <span style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: '#3E4B41' }}>{v.gtSum.fd}</span>
                    <span style={{ width: v.gtTfW || 40, flex: 'none' }} />
                    <span style={{ width: v.gtChgW || 56, flex: 'none' }} />
                  </div>
                  <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid #E0D6C2' }}>
                    <div style={sx(v.gtSum.barStyle)} />
                    {fills && fills.get('__sum') ? <FillVeil f={fills.get('__sum')} group /> : null}
                    <div style={sx(v.gtSum.lblStyle)}>{v.gtSum.lbl}</div>
                  </div>
                </div>

                {rows.map(r => r.isGroup ? (
                  <div key={r.key} onClick={r.onClick} style={{ display: 'flex', width: v.gtTotalW, height: r.h, cursor: 'pointer' }}>
                    <div dir={td} data-gt-table="1" style={{ position: 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: '#EFE6D4', borderRight: '2px solid #D8CDB8', borderBottom: '1px solid #E0D6C2' }}>
                      <span style={{ width: v.gtGrpNameW, flex: 'none', display: 'flex', alignItems: 'baseline', gap: 7, padding: '0 6px 0 10px', minWidth: 0 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.gName}</span>
                        <span style={{ fontFamily: mono, fontSize: 8.5, color: '#8A8264', whiteSpace: 'nowrap' }}>{r.gCount}</span>
                      </span>
                      <span style={{ width: v.gtCodeW || 48, flex: 'none' }} />
                      <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, fontWeight: 600, color: '#16261F' }}>{r.dur}</span>
                      <span style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: '#3E4B41' }}>{r.sd}</span>
                      <span style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: '#3E4B41' }}>{r.fd}</span>
                      <span style={{ width: v.gtTfW || 40, flex: 'none' }} />
                      <span style={{ width: v.gtChgW || 56, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 9.5, color: r.changeColor || '#B3A88C' }}>{r.change || '—'}</span>
                    </div>
                    <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid #E0D6C2' }}>
                      <div style={sx(r.gBarStyle)} />
                      {fills && fills.get(r.key) ? <FillVeil f={fills.get(r.key)} group /> : null}
                    </div>
                  </div>
                ) : (
                  <div key={r.key} onClick={r.onClick} style={{ display: 'flex', width: v.gtTotalW, height: r.h, cursor: 'pointer' }}>
                    <div className="hv-rowcell" dir={td} data-gt-table="1" style={{ position: 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: r.tblBg, borderRight: '2px solid #D8CDB8', borderBottom: '1px solid #EFE6D4' }}>
                      <span style={{ width: v.gtIdW || 40, flex: 'none', textAlign: 'center', fontFamily: mono, fontSize: r.fs, fontWeight: 600, color: r.idColor }}>{r.id}</span>
                      <span style={{ width: v.gtNameW, flex: 'none', padding: '0 6px', fontSize: r.fs, color: r.nameColor || '#3E4B41', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                      <span title={r.codeTitle || ''} style={{ width: v.gtCodeW || 48, flex: 'none', padding: '0 4px', textAlign: 'center', boxSizing: 'border-box' }}>
                        {r.code ? (
                          <span style={{ display: 'inline-block', fontFamily: mono, fontSize: Math.max(8, (r.fs || 11) - 1.5), fontWeight: 700, letterSpacing: '.04em', padding: '1px 5px', borderRadius: 4, background: '#E8E4DC', color: '#5C6B60' }}>{r.code}</span>
                        ) : <span style={{ color: '#B3A88C' }}>—</span>}
                      </span>
                      <span style={{ width: v.gtDurW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: '#5C6B60', boxSizing: 'border-box' }}>{r.dur}</span>
                      <span style={{ width: v.gtSdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: '#3E4B41', boxSizing: 'border-box' }}>{r.sd}</span>
                      <span style={{ width: v.gtFdW || 82, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: '#3E4B41', boxSizing: 'border-box' }}>{r.fd}</span>
                      <span style={{ width: v.gtTfW || 40, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, color: r.tfColor, boxSizing: 'border-box' }}>{r.tf}</span>
                      <span style={{ width: v.gtChgW || 56, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: r.fs, fontWeight: r.change && r.change !== '—' ? 700 : 400, color: r.changeColor || '#B3A88C', boxSizing: 'border-box' }}>{r.change || '—'}</span>
                    </div>
                    <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid rgba(224,214,194,.45)', background: r.chartBg }}>
                      <div style={sx(r.floatStyle)} />
                      <div style={sx(r.ghostStyle)} />
                      <div title={r.tip} style={sx(r.barStyle)} />
                      {fills && fills.get(r.key) ? <FillVeil f={fills.get(r.key)} tip={r.tip} /> : null}
                      <div title={r.tip} style={sx(r.msStyle)} />
                      {r.pctFillStyle ? <div style={sx(r.pctFillStyle)} data-pct={r.pct} /> : null}
                      <div style={sx(r.lblStyle)}>{r.lbl}</div>
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {ctx && v.gtActMode && (ctx.an.timecost || {}).ganttCurve ? <GanttSCurve ctx={ctx} v={v} /> : null}

            {v.gtResMode ? v.gtResRows.map(rr => (
              <div key={rr.key} style={{ display: 'flex', width: v.gtTotalW, height: rr.h }}>
                <div dir={td} data-gt-table="1" style={{ position: 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: '#FBF7EE', borderRight: '2px solid #D8CDB8', borderBottom: '1px solid #E0D6C2' }}>
                  <span style={{ width: v.gtResNameW, flex: 'none', display: 'flex', alignItems: 'center', gap: 7, padding: '0 6px 0 10px', boxSizing: 'border-box', minWidth: 0 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: rr.color, flex: 'none' }} />
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#3E4B41', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rr.name}</span>
                      <span style={{ display: 'block', fontFamily: mono, fontSize: 8.5, color: '#8A8264' }}>{rr.nAsg}</span>
                    </span>
                  </span>
                  <span style={{ width: v.gtCapW || 46, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: '#3E4B41', boxSizing: 'border-box' }}>{rr.cap}</span>
                  <span style={{ width: v.gtPeakW || 46, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: rr.peakColor, boxSizing: 'border-box' }}>{rr.peak}</span>
                  <span style={{ width: v.gtOverW || 52, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10.5, color: rr.overColor, boxSizing: 'border-box' }}>{rr.over}</span>
                  <span style={{ width: v.gtUtilW || 166, flex: 'none', display: 'flex', alignItems: 'center', gap: 7, padding: '0 12px 0 10px', boxSizing: 'border-box' }}>
                    <span style={{ flex: 1, height: 5, borderRadius: 3, background: '#EAE0CC', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: rr.utilPct + '%', borderRadius: 3, background: rr.utilColor }} /></span>
                    <span style={{ fontFamily: mono, fontSize: 9.5, color: '#5C6B60', width: 32, textAlign: 'end' }}>{rr.util}</span>
                  </span>
                </div>
                <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', borderBottom: '1px solid #E0D6C2' }}>
                  {rr.bars.map(b2 => (
                    <div key={b2.key} onClick={b2.onClick} title={b2.tip} style={sx(b2.style)}>{b2.lbl}</div>
                  ))}
                  <svg width={v.gtChartW} height={rr.histH} style={{ position: 'absolute', left: 0, bottom: 3, display: 'block' }}>
                    {rr.hist.map(hh => (
                      <rect key={hh.key} x={hh.x} y={hh.y} width={hh.w} height={hh.h} fill={hh.f} fillOpacity={hh.o} />
                    ))}
                    <line x1="0" y1={rr.capY} x2={v.gtChartW} y2={rr.capY} stroke="#16261F" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
                  </svg>
                </div>
              </div>
            )) : null}

            {v.gtHasDl ? (
              <div style={{ position: 'absolute', left: v.gtTableW, top: 0, bottom: 0, width: v.gtChartW, zIndex: 14, pointerEvents: 'none' }}>
                <div style={{ position: 'absolute', left: v.gtDlX, top: 24, bottom: 0, width: 0, borderLeft: '1.5px dashed #B4451F' }} />
              </div>
            ) : null}

            {v.gtPlay ? (
              <div style={{ position: 'absolute', left: v.gtTableW, top: 0, bottom: 0, width: v.gtChartW, zIndex: 16, pointerEvents: 'none' }}>
                <div data-testid="gantt-play-line" style={{ position: 'absolute', left: v.gtPlay.x, top: 0, bottom: 0, width: 0, borderLeft: '2px solid #D9482B', transition: 'left .25s linear' }}>
                  <span style={{ position: 'absolute', left: 4, top: 26, padding: '1px 5px', fontFamily: mono, fontSize: 8.5, color: '#FFF3E8', background: '#D9482B', borderRadius: 3, whiteSpace: 'nowrap' }}>{v.gtPlay.label}</span>
                </div>
              </div>
            ) : null}

            {v.gtActMode ? (
              <svg width={v.gtChartW} height={v.gtLinksH} style={{ position: 'absolute', left: v.gtTableW, top: v.gtLinksTop, zIndex: 15, pointerEvents: 'none', overflow: 'visible' }}>
                <defs>
                  <marker id="garrG" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="#9A9078" /></marker>
                  <marker id="garrR" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="#D9482B" /></marker>
                </defs>
                {v.gtLinks.map(l => (
                  <path key={l.key} d={l.d} fill="none" stroke={l.stroke} strokeWidth="1.1" opacity={l.op} markerEnd={l.mk} />
                ))}
              </svg>
            ) : null}
          </div>
        </div>
        )}

        <div style={{ flex: 'none', padding: '7px 14px', borderTop: '1px solid #EAE0CC', display: 'flex', gap: 14, fontFamily: mono, fontSize: 9.5, color: '#8A8264' }}>
          <span>{v.gtFootLeft}</span>
          <div style={{ flex: 1 }} />
          <span>{v.gtFootRight}</span>
        </div>
      </div>
    </div>
  );
  const panel = v.gtPanelOpen ? <SettingsPanel v={v} /> : null;
  return critOn ? (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      <div style={{ flex: 1, minWidth: 0 }}>{body}</div>
      <CritPanel ctx={ctx} src={csrc} />
      {panel}
    </div>
  ) : panel ? <div style={{ display: 'flex', height: '100%', minHeight: 0 }}><div style={{ flex: 1, minWidth: 0 }}>{body}</div>{panel}</div> : body;
}

// Gantt settings slide-over (SPG-10/13/30): Show (progress fill) and Links (arrow style) tabs, layout footer.
function SettingsPanel({ v }) {
  const fileRef = React.useRef(null);
  const chip = (o) => (
    <button key={o.key} type="button" disabled={o.disabled} data-testid={'gantt-opt-' + o.key} aria-pressed={o.on} onClick={o.onClick}
      style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '7px 10px', marginBottom: 5, borderRadius: 6, border: '1px solid ' + (o.on ? '#14332C' : '#D8CDB8'), background: o.on ? '#14332C' : 'transparent', color: o.on ? '#F2EBDD' : o.disabled ? '#B3A88C' : '#3E4B41', cursor: o.disabled ? 'not-allowed' : 'pointer' }}>{o.label}</button>
  );
  const btn = { fontSize: 11, fontWeight: 600, padding: '4px 9px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#5C6B60', cursor: 'pointer' };
  return (
    <aside data-testid="gantt-settings" style={{ width: 300, flex: 'none', borderLeft: '1px solid #E0D6C2', background: '#FBF7EE', display: 'flex', flexDirection: 'column', padding: 14, overflow: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60', flex: 1 }}>GANTT SETTINGS</span>
        <button type="button" onClick={v.gtPanelClose} aria-label="Close" style={btn}>✕</button>
      </div>
      <div style={{ display: 'flex', gap: 3, background: '#EFE6D4', borderRadius: 7, padding: 3, marginBottom: 12 }}>
        {v.gtPanelTabs.map(t => <button key={t.key} type="button" onClick={t.onClick} style={{ flex: 1, fontSize: 11, fontWeight: 600, padding: '4px 8px', borderRadius: 5, border: 'none', cursor: 'pointer', background: t.on ? '#14332C' : 'transparent', color: t.on ? '#F2EBDD' : '#5C6B60' }}>{t.label}</button>)}
      </div>
      <div style={{ flex: 1 }}>
        {v.gtPanelTab === 'links' ? (
          <div><div style={{ fontSize: 11, color: '#8A8264', marginBottom: 6 }}>Link arrow style (saved with the layout)</div>{v.gtLinkStyleOpts.map(chip)}</div>
        ) : (
          <div><div style={{ fontSize: 11, color: '#8A8264', marginBottom: 6 }}>Progress fill by</div>{v.gtProgressOpts.map(chip)}</div>
        )}
      </div>
      <div style={{ borderTop: '1px solid #EAE0CC', paddingTop: 10, marginTop: 10 }}>
        <select data-testid="gantt-layout-select" value={v.gtLayoutId} onChange={e => v.gtLayoutPick(e.target.value)} style={{ width: '100%', fontSize: 12, padding: 5, marginBottom: 8 }}>
          <option value="">Current view (unsaved)</option>
          {v.gtLayoutOpts.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          <button type="button" style={btn} onClick={v.gtLayoutSave}>Save to layout</button>
          <button type="button" style={btn} onClick={v.gtLayoutSaveNew}>Save as new</button>
          <button type="button" style={btn} onClick={v.gtLayoutReset}>Reset to default</button>
          {v.gtLayoutCanDelete ? <button type="button" style={btn} onClick={v.gtLayoutDelete}>Delete</button> : null}
          <button type="button" style={btn} onClick={v.gtLayoutExport}>Export JSON</button>
          <button type="button" style={btn} onClick={() => fileRef.current && fileRef.current.click()}>Import JSON</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { v.gtLayoutImport(e.target.files[0]); e.target.value = ''; }} />
        </div>
      </div>
    </aside>
  );
}
