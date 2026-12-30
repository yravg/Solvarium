// F40 Workplace settings and colours. Four tabs: Options (decimals, backups, highlight overloads, calculation report, font, page format, flags; Reset per option),
// Colours (user default and per-project override, Spider classic preset, EVA / trend legend, a live Gantt thumbnail), Density (20 px / 24 px with a live table preview),
// Storages (working / baseline / portfolio over the Projects store). Every rule: logic/wsSettings.js. User values live in api.prefs('F40') and are read by the Gantt,
// the float cells and the scenario store through util/userPrefs.js; the per-project colours are project.ext (F07 palette, F40 lines) with undo.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as WS from '../logic/wsSettings.ts';
import { fmtFloatValue } from '../../analysis/gantt/spiderCols.ts';
import { applyAppearance } from '../logic/appearance.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import StartupRaw from './F40Startup.tsx';
const Startup = StartupRaw as any;
import Spider from './F40Spider.tsx';
import { useAppRev, Chip, Btn, Sec, Check, Radio, Tabs, Num, Sel, usePref, tp } from './c12kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const mono = { fontFamily: 'var(--font-mono, monospace)', fontSize: 11 };

export default function F40Window({ api, props }: WinWindowProps) {
  const t = api.t, ro = api.role() === 'viewer';
  useAppRev(api);
  const [tab, setTab] = React.useState((props && props.tab) || 'options');
  const refresh = () => { applyAppearance(); if (api.app && api.app.forceUpdate) api.app.forceUpdate(); };
  const common = { api, t, ro, refresh };
  return (
    <div className="c4" data-testid="f40">
      <div className="c4-head"><span className="c4-title">{t('ws.c12.f40_title')}</span><span className="c4-sub">{t('ws.c12.f40_sub')}</span></div>
      <Tabs value={tab} onChange={setTab} tabs={['options', 'colours', 'density', 'storages'].map((v: any) => ({ v, label: t('ws.c12.f40_tab_' + v), tip: tp(api, `f40.tab_${v}`) }))} />
      <div className="c4-body">
        {tab === 'options' ? <><Options {...common} />(<Startup api={api} /> as any)<Spider api={api} refresh={refresh} /></> : tab === 'colours' ? <Colours {...common} /> : tab === 'density' ? <Density {...common} /> : <Storages {...common} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- options
function Options({ api, t, refresh }: any) {
  const P = React.useMemo(() => api.prefs('F40'), [api]);
  const [vals, setVals] = React.useState(() => WS.readOptions(P.get));
  const [flags, setFlags] = React.useState(() => WS.readFlags(P.get));
  const set = (k: any, v?: any) => { const n = WS.normOption(k, v); P.set(k, n); setVals((c: any) => ({ ...c, [k]: n })); refresh(); };
  const setFlag = (k: any, v?: any) => setFlags((c: any) => { const n = WS.normFlags({ ...c, [k]: v }); P.set('flags', n); return n; });
  const flagMarks = WS.changedFlags(flags);
  const marks = WS.changedKeys(vals);
  const reset = (k: any) => set(k, (WS as any).OPTIONS[k].def);
  const ctl = (k: any) => {
    const d = { 'data-testid': 'f40-opt-' + k }, lb = t('ws.c12.f40_opt_' + k.toLowerCase());
    switch (k) {
      case 'decimals': return <Num label={lb} value={(vals as any)[k]} min={0} max={4} step={1} width={64} testid={d['data-testid']} onChange={(v: any) => set(k, v)} />;
      case 'backups': return <Num label={lb} value={(vals as any)[k]} min={1} max={50} step={1} width={64} testid={d['data-testid']} onChange={(v: any) => set(k, v)} />;
      case 'font': return <Sel label={lb} value={(vals as any)[k]} testid={d['data-testid']} options={WS.FONTS.map((v: any) => ({ v, label: t('ws.c12.f40_font_' + v) }))} onChange={(v: any) => set(k, v)} />;
      case 'scriptMacros': return <textarea aria-label={lb} value={(vals as any)[k]} rows={3} spellCheck={false} onChange={(e: any) => set(k, e.target.value)} data-testid={d['data-testid']} style={{ width: 260, fontFamily: 'var(--font-mono, monospace)', fontSize: 11 }} placeholder={t('ws.c12.f40_macros_ph')} />;
      case 'pageSize': return <Sel label={lb} value={(vals as any)[k]} testid={d['data-testid']} options={WS.PAGE_SIZES.map((v: any) => ({ v, label: v === 'none' ? t('ws.c12.f40_page_none') : v }))} onChange={(v: any) => set(k, v)} />;
      default: return <Check checked={(vals as any)[k]} testid={d['data-testid']} onChange={(v: any) => set(k, v)} label={t('ws.c12.f40_on')} />;
    }
  };
  const rows = ['decimals', 'backups', 'highlightOver', 'calcReport', 'font', 'pageSize', 'tabularNums', 'scriptMacros'];
  const macroErr = WS.macroCheck((vals as any).scriptMacros).errors;
  return (
    <>
      <Sec title={t('ws.c12.f40_opt_title')} testid="f40-options" right={<Btn data-testid="f40-reset-all" disabled={!marks.length && !flagMarks.length} onClick={() => { WS.OPTION_KEYS.forEach(reset); setFlags(() => { P.set('flags', WS.normFlags(null)); return WS.normFlags(null); }); }} {...tp(api, 'f40.reset_all')}>{t('ws.c12.f40_reset_all')}</Btn>}>
        <table className="c4-tbl">
          <thead><tr><th>{t('ws.c12.f40_opt')}</th><th>{t('ws.c12.f40_value')}</th><th>{t('ws.c12.f40_default')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {rows.map((k: any) => (
              <tr key={k} data-testid={'f40-row-' + k} {...tp(api, `f40.opt_${k.toLowerCase()}`)}>
                <td><b>{t('ws.c12.f40_opt_' + k.toLowerCase())}</b><div className="c4-note">{t('ws.c12.f40_note_' + k.toLowerCase())}</div></td>
                <td>{ctl(k)}</td>
                <td className="c4-mono">{k === 'scriptMacros' ? t('ws.c12.f40_macros_none') : String((WS as any).OPTIONS[k].def)}{marks.includes(k) ? <Chip kind="warn" testid={'f40-changed-' + k}>{t('ws.c12.f40_changed')}</Chip> : null}</td>
                <td><Btn kind="link" data-testid={'f40-reset-' + k} disabled={!marks.includes(k)} onClick={() => reset(k)} {...tp(api, 'f40.reset')}>{t('ws.c12.f40_reset')}</Btn></td>
              </tr>
            ))}
          </tbody>
        </table>
        {macroErr.length ? <div className="c4-note c4-bad" data-testid="f40-macro-err">{t('ws.c12.f40_macro_err', { n: macroErr.length, l: macroErr.map((e: any) => e.line).join(', ') })}</div> : null}
        <div className="c4-note" style={{ marginTop: 8 }} data-testid="f40-dec-preview">{t('ws.c12.f40_dec_preview', { a: fmtFloatValue(1.23456, 'd'), b: fmtFloatValue(-12.3456, 'h') })}</div>
      </Sec>
      <Sec title={t('ws.c12.f40_flags_title')} testid="f40-flags">
        <div className="c4-note">{t('ws.c12.f40_flags_note')}</div>
        {WS.FLAG_KEYS.map((k: any) => (
          <div key={k} className="c4-row" data-testid={'f40-flagrow-' + k} {...tp(api, 'f40.flag')}>
            <Check checked={flags[k]} onChange={(v: any) => setFlag(k, v)} testid={'f40-flag-' + k} label={t('ws.c12.f40_flag_' + k.toLowerCase())} sub={t('ws.c12.f40_flagnote_' + k.toLowerCase())} />
            {flagMarks.includes(k) ? <Chip kind="warn" testid={'f40-flag-changed-' + k}>{t('ws.c12.f40_changed')}</Chip> : null}
            <Btn kind="link" data-testid={'f40-flag-reset-' + k} disabled={!flagMarks.includes(k)} onClick={() => setFlag(k, (WS as any).FLAGS[k])} {...tp(api, 'f40.reset')}>{t('ws.c12.f40_reset')}</Btn>
          </div>
        ))}
      </Sec>
    </>
  );
}

// ---------------------------------------------------------------- colours
const hexOf = (h: any) => String(h || '#000000').toLowerCase();
function Colours({ api, t, ro, refresh }: any) {
  const [palette, setPalette] = usePref(api, 'F40', 'palette', {});
  const [lines, setLines] = usePref(api, 'F40', 'lines', {});
  const [eva, setEva] = usePref(api, 'F40', 'eva', {});
  const [scope, setScope] = React.useState('user');
  useAppRev(api);
  const project = api.project(), ext = project.ext || {};
  const L = WS.colorLayers({ palette, lines }, ext);
  const isLine = (k: any) => k === 'dataDate' || k === 'rootRow' || k === 'phaseText';
  const setUser = (k: any, hex?: any) => { (isLine(k) ? setLines : setPalette)((c: any) => ({ ...(c || {}), [k]: hex })); refresh(); };
  const clearUser = (k: any) => { (isLine(k) ? setLines : setPalette)((c: any) => { const n = { ...(c || {}) }; delete n[k]; return n; }); refresh(); };
  const setProject = (k: any, hex?: any) => {
    const patch = WS.projectColorPatch(ext, k, hex); if (!patch) return;
    const fid = isLine(k) ? 'F40' : 'F07';
    api.setExt(fid, patch[fid], t('ws.c12.f40_commit', { k: t('ws.c12.f40_col_' + k.toLowerCase()) })); refresh();
  };
  const clearProject = (k: any) => {
    const e = WS.projectColorClear(ext, k), fid = isLine(k) ? 'F40' : 'F07';
    api.setExt(fid, e[fid] && Object.keys(e[fid]).length ? e[fid] : null, t('ws.c12.f40_commit', { k: t('ws.c12.f40_col_' + k.toLowerCase()) })); refresh();
  };
  const edit = (k: any, hex?: any) => (scope === 'project' ? setProject(k, hex) : setUser(k, hex));
  const clear = (k: any) => (scope === 'project' ? clearProject(k) : clearUser(k));
  const spider = () => {
    setPalette({ ...WS.SPIDER_CLASSIC.palette }); setLines({ ...WS.SPIDER_CLASSIC.lines }); setEva({ ...WS.SPIDER_CLASSIC.eva }); refresh();
  };
  const reset = () => { setPalette({}); setLines({}); setEva({}); refresh(); };
  const dashSet = (on: any) => (scope === 'project' ? api.setExt('F40', { ...(ext.F40 || {}), lines: { ...((ext.F40 || {}).lines || {}), dash: on } }, t('ws.c12.f40_commit', { k: t('ws.c12.f40_dash') })) : setLines((c: any) => ({ ...(c || {}), dash: on })), refresh());
  const preset = WS.presetOf({ palette, lines });
  const projOverrides = WS.COLOR_KEYS.filter((k: any) => (L as any).source[k] === 'project').length;
  return (
    <>
      <Sec title={t('ws.c12.f40_col_title')} testid="f40-colours" right={<>
        <Btn data-testid="f40-spider" onClick={spider} {...tp(api, 'f40.spider')}>{t('ws.c12.f40_spider')}</Btn>
        <Btn data-testid="f40-col-reset-all" onClick={reset} {...tp(api, 'f40.col_reset_all')}>{t('ws.c12.f40_col_reset_all')}</Btn>
      </>}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }} {...tp(api, 'f40.preset')}>
          <span className="c4-note">{t('ws.c12.f40_preset')}</span>
          <Radio testid="f40-preset" value={preset} onChange={(v: any) => (v === 'spider' ? spider() : v === 'schedmate' ? reset() : null)} options={WS.PRESETS.map((v: any) => ({ v, label: t('ws.c12.f40_preset_' + v), no: v === 'custom' && preset !== 'custom' }))} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
          <span className="c4-note">{t('ws.c12.f40_scope')}</span>
          <Radio testid="f40-scope" value={scope} onChange={setScope} options={[{ v: 'user', label: t('ws.c12.f40_scope_user') }, { v: 'project', label: t('ws.c12.f40_scope_project'), no: ro }]} />
          {projOverrides ? <Chip kind="warn" testid="f40-overrides">{t('ws.c12.f40_overrides', { n: projOverrides })}</Chip> : null}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '4px 16px' }}>
          {WS.COLOR_KEYS.map((k: any) => (
            <div key={k} className="c4-row" data-testid={'f40-colrow-' + k} {...tp(api, `f40.col_${k.toLowerCase()}`)}>
              <input type="color" data-testid={'f40-col-' + k} value={hexOf((L as any).value[k])} onChange={(e: any) => edit(k, e.target.value)} disabled={scope === 'project' && ro} style={{ width: 30, height: 22, padding: 0, border: '1px solid #D4D4D4', borderRadius: 4, background: 'none' }} aria-label={t('ws.c12.f40_col_' + k.toLowerCase())} />
              <span style={{ flex: 1 }}>{t('ws.c12.f40_col_' + k.toLowerCase())}</span>
              <span style={mono} data-testid={'f40-hex-' + k}>{(L as any).value[k]}</span>
              <Chip kind={(L as any).source[k] === 'default' ? 'na' : (L as any).source[k] === 'user' ? 'good' : 'warn'} testid={'f40-src-' + k}>{t('ws.c12.f40_src_' + (L as any).source[k])}</Chip>
              <Btn kind="link" data-testid={'f40-col-clear-' + k} onClick={() => clear(k)} disabled={(L as any).source[k] !== scope} {...tp(api, 'f40.col_clear')}>{t('ws.c12.f40_reset')}</Btn>
            </div>
          ))}
        </div>
        <Check checked={L.dash} onChange={dashSet} label={t('ws.c12.f40_dash')} testid="f40-dash" sub={L.dashSource !== 'default' ? t('ws.c12.f40_src_' + L.dashSource) : undefined} />
        <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f40_col_note')}</div>
      </Sec>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        <Sec title={t('ws.c12.f40_thumb')} testid="f40-thumb-sec"><Thumb project={project} L={L} t={t} /></Sec>
        <Sec title={t('ws.c12.f40_eva')} testid="f40-eva">
          {WS.EVA_LEGEND.map((e: any) => (
            <div key={e.key} className="c4-row" data-testid={'f40-evarow-' + e.key} {...tp(api, `f40.eva_${e.key}`)}>
              <input type="color" data-testid={'f40-eva-' + e.key} value={hexOf((eva && (eva as any)[e.key]) || e.def)} onChange={(ev: any) => { const h = ev.target.value.toUpperCase(); setEva((c: any) => ({ ...(c || {}), [e.key]: h })); refresh(); }} style={{ width: 30, height: 22, padding: 0, border: '1px solid #D4D4D4', borderRadius: 4, background: 'none' }} aria-label={e.series} />
              <span style={{ flex: 1 }}>{e.series}</span>
              <span style={mono}>{((eva && (eva as any)[e.key]) || e.def).toUpperCase()}</span>
              <Chip kind={e.wired ? 'good' : 'na'} testid={'f40-eva-wired-' + e.key}>{e.wired ? t('ws.c12.f40_eva_drawn') : t('ws.c12.f40_eva_stored')}</Chip>
            </div>
          ))}
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f40_eva_note')}</div>
        </Sec>
      </div>
    </>
  );
}

/** The live Gantt thumbnail: a root row, phase bars, the first activities with the critical path in the critical colour and a resource strip. Pure render of L (the effective colours). */
function Thumb({ project, L, t }: any) {
  const th = React.useMemo(() => WS.thumbRows(project, { n: 14 }), [project]);
  if (!th.ok) return <div className="c4-note c4-bad" data-testid="f40-thumb-bad">{t('ws.c12.f40_thumb_bad')}</div>;
  const V = L.value, X0 = 150, W = 560, RH = 17, span = th.span;
  const x = (d: any) => X0 + (d / span) * (W - X0 - 6);
  const lines = [{ kind: 'root', y: 0 }];
  let y = 1, lastW = null;
  const items = [];
  for (const r of th.rows) {
    if (r.wbs !== lastW) { lastW = r.wbs; const g = th.rows.filter((q: any) => q.wbs === r.wbs); items.push({ kind: 'phase', name: r.wbs, S: Math.min(...g.map((q: any) => q.S)), F: Math.max(...g.map((q: any) => q.F)), y: y++ }); }
    items.push({ kind: 'act', r, y: y++ });
  }
  void lines;
  const H = (y + 1) * RH + 22, dd = (project.dataDate | 0) > 0 ? project.dataDate | 0 : Math.round(span * 0.12);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6 }} data-testid="f40-thumb" role="img" aria-label={t('ws.c12.f40_thumb')}>
        <rect x="0" y="0" width={W} height={RH} fill={V.rootRow} data-testid="f40-thumb-root" />
        <text x="6" y={RH - 5} fontSize="10" fontWeight="700" fill="var(--ink)">{project.name}</text>
        <rect x={x(0)} y={5} width={x(span) - x(0)} height={7} rx="2" fill={V.root} data-testid="f40-thumb-project" />
        {items.map((it: any) => it.kind === 'phase' ? (
          <g key={'p' + it.y}>
            <text x="6" y={(it.y + 1) * RH - 5} fontSize="9.5" fontWeight="700" fill="var(--ink)">{it.name}</text>
            <rect x={x(it.S)} y={it.y * RH + 6} width={Math.max(2, x(it.F) - x(it.S))} height={5} rx="1" fill={V.group} data-testid={'f40-thumb-phase-' + it.y} />
          </g>
        ) : (
          <g key={it.r.id}>
            <text x="12" y={(it.y + 1) * RH - 5} fontSize="9" fill="var(--dim)">{it.r.id} {it.r.name.slice(0, 16)}</text>
            <rect x={x(it.r.S)} y={it.y * RH + 3} width={Math.max(it.r.milestone ? 5 : 2, x(it.r.F) - x(it.r.S))} height={8} rx="2" fill={it.r.critical ? V.critical : V.normal} data-testid={'f40-bar-' + it.r.id} data-critical={it.r.critical ? '1' : '0'} />
            {it.r.res.length ? <rect x={x(it.r.S)} y={it.y * RH + 12} width={Math.max(2, x(it.r.F) - x(it.r.S))} height={3} fill={V.resource} data-testid={'f40-res-' + it.r.id} /> : null}
          </g>
        ))}
        <line x1={x(dd)} x2={x(dd)} y1={RH} y2={H - 20} stroke={V.dataDate} strokeWidth="1.5" strokeDasharray={L.dash ? '4 3' : undefined} data-testid="f40-thumb-dd" />
        <g transform={`translate(6 ${H - 8})`} fontSize="9" fill="var(--dim)" data-testid="f40-thumb-legend">
          {[['normal', V.normal], ['critical', V.critical], ['resource', V.resource], ['group', V.group], ['root', V.root]].map(([k, c]: any, i?: any) => (
            <g key={k} transform={`translate(${i * 104} 0)`}><rect y="-7" width="12" height="7" rx="2" fill={c} /><text x="16" y="0">{t('ws.c12.f40_col_' + k.toLowerCase())}</text></g>
          ))}
        </g>
      </svg>
      <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.c12.f40_thumb_note', { n: th.rows.filter((r: any) => r.critical).length })}</div>
    </>
  );
}

// ---------------------------------------------------------------- density
function Density({ api, t, refresh }: any) {
  const [mode, setMode] = usePref(api, 'F40', 'density', 'auto');
  const project = api.project(), n = project.activities.length;
  useAppRev(api);
  const [rowsPc, setRowsPc] = React.useState(() => normalizeSettings(api.app.state.gantt || {}).rowsPerCell);
  const px = WS.rowHeightPx(mode, n, rowsPc);
  const pick = (v: any) => { setMode(WS.normOption('density', v)); refresh(); };
  const rows = project.activities.slice(0, 7);
  return (
    <Sec title={t('ws.c12.f40_dens_title')} testid="f40-density">
      <Radio testid="f40-dens" value={mode} onChange={pick} options={[{ v: 'auto', label: t('ws.c12.f40_dens_auto') }, { v: '20', label: t('ws.c12.f40_dens_20') }, { v: '24', label: t('ws.c12.f40_dens_24') }]} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }} {...tp(api, 'f40.rows')}>
        <span className="c4-note">{t('ws.c12.f40_rows')}</span>
        <Radio testid="f40-rows" value={rowsPc} onChange={(v: any) => { setRowsPc(v); if (api.app.gtSet) api.app.gtSet('rowsPerCell', v); refresh(); }} options={[1, 2, 3].map((v: any) => ({ v, label: String(v) }))} />
        <span className="c4-note">{t('ws.c12.f40_rows_note')}</span>
      </div>
      <div className="c4-note" style={{ margin: '6px 0' }} data-testid="f40-dens-note">{t('ws.c12.f40_dens_note', { px, n })}</div>
      <table className="c4-tbl" data-testid="f40-dens-preview" data-row-h={px} style={{ width: 'auto', minWidth: 380 }}>
        <thead><tr><th>ID</th><th>{t('ws.c12.f40_dens_name')}</th><th className="n">{t('ws.c12.f40_dens_dur')}</th></tr></thead>
        <tbody>{rows.map((a: any) => <tr key={a.id} style={{ height: px }} data-testid="f40-dens-row"><td style={{ padding: '0 6px', verticalAlign: 'middle' }} className="c4-mono">{a.id}</td><td style={{ padding: '0 6px', verticalAlign: 'middle' }}>{a.name}</td><td className="n" style={{ padding: '0 6px', verticalAlign: 'middle' }}>{a.dur}</td></tr>)}</tbody>
      </table>
    </Sec>
  );
}

// ---------------------------------------------------------------- storages
function Storages({ api, t }: any) {
  useAppRev(api);
  const st = WS.storages((api.app.state && api.app.state.projRows) || []);
  return (
    <Sec title={t('ws.c12.f40_stor_title')} testid="f40-storages" right={<Btn data-testid="f40-stor-open" onClick={() => api.goTab('projects')} {...tp(api, 'f40.stor_open')}>{t('ws.c12.f40_stor_open')}</Btn>}>
      <div className="c4-grid">
        {st.map((s: any) => (
          <div key={s.key} className="c4-sec" data-testid={'f40-stor-' + s.key} {...tp(api, `f40.stor_${s.key}`)}>
            <h4>{t('ws.c12.f40_stor_' + s.key)} <Chip testid={'f40-stor-n-' + s.key}>{s.count}</Chip></h4>
            <div className="c4-note">{t('ws.c12.f40_stor_' + s.key + '_hint')}</div>
            {s.items.length ? s.items.slice(0, 8).map((i: any, k?: any) => <div key={k} style={{ fontSize: 12 }}>{i.project} <span className="c4-muted">{i.label}</span></div>) : <div className="c4-note">{t('ws.c12.f40_stor_none')}</div>}
          </div>
        ))}
      </div>
    </Sec>
  );
}
