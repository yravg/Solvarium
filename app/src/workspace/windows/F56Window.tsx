// F56 Themes, accessibility and contrast. Theme (light / dark / follow system, a Gantt preview in each), the scale preview, the critical-bar style, the contrast
// table (text 4.5:1, graphics 3:1, per theme and per schedule colour), reduced motion (MOT-001..004), the keyboard map and an accessible-name sample, and the
// automated check card. Every rule: logic/a11y.js and logic/a11yAudit.js. All of it is a per-user display setting (api.prefs('F56'), and F39's motion pref); no schedule data changes.
import React from 'react';
import * as E from '../../engine/engine.js';
import * as AY from '../logic/a11y.js';
import * as WS from '../logic/wsSettings.js';
import { auditDom, AUDIT_TABS } from '../logic/a11yAudit.ts';
import { applyAppearance } from '../logic/appearance.js';
import { reducedNow, keyCommand } from '../logic/motion.js';
import { matchShellKey } from '../logic/shell.js';
import * as TH from '../logic/themes.js';
import { useAppRev, Chip, Btn, Sec, Radio, usePref, tp } from './c12kit.tsx';
import { ContrastDefault as ContrastDefaultRaw, ThemePicker } from './F56Themes.tsx';
const ContrastDefault = ContrastDefaultRaw as any;
import type { WinApi, WinWindowProps } from './winApi.ts';
const sysMore = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches); } catch { return false; } };

const mono = { fontFamily: 'var(--font-mono, monospace)', fontSize: 11.5 };
const DAY = 86400000;
const SKIP = '.ws-win, [data-ws-harness]';   // floating windows are not screens
const sysDark = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch { return false; } };

/** One Gantt preview drawn in the colours of `theme` (SVG, whole device pixels at `scale`). The page may itself be dark: `counter` undoes that filter so each preview shows its own theme. */
function Preview({ theme, rows, crit, over, palette, w = 280, scale = 100, label, testid, counter }: any) {
  const uid = (React as any).useId().replace(/[^A-Za-z0-9]/g, '');
  const named = TH.byId(theme);   // an IDE theme shows its own tokens (A-01)
  const T = named ? TH.tokenColorsOf(theme) : AY.tokenColors(theme, over), S = AY.schedColors(named ? (named.dark ? 'dark' : 'light') : theme, palette), px = (n: any) => AY.scalePx(n, scale);
  const top = 16, rh = 20, H = top + rows.length * rh + 6, x0 = 34, pw = w - x0 - 8;
  return (
    <svg role="img" aria-label={label} data-testid={testid} data-theme={theme} width={w * scale / 100} height={H * scale / 100} viewBox={'0 0 ' + w + ' ' + H} shapeRendering="crispEdges" style={{ display: 'block', maxWidth: '100%', filter: counter ? AY.FILTER : undefined }}>
      <defs><pattern id={'h' + uid} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill={T.text} fillOpacity="0.6" /></pattern></defs>
      <rect width={w} height={H} fill={T.panel} />
      <rect width={w} height="12" fill={T.ink} /><text x="6" y="9" fontSize="8" fill={T.onInk}>AIRL</text>
      {[0, 1, 2, 3].map((i: any) => <line key={i} x1={px(x0 + i * pw / 3)} x2={px(x0 + i * pw / 3)} y1="12" y2={H} stroke={T.line} />)}
      {rows.map((r: any, i?: any) => {
        const y = px(top + i * rh + 3), bx = px(x0 + r.x0 * pw), bw = Math.max(px(3), px(x0 + r.x1 * pw) - bx), bh = px(12), c = r.crit ? S.critical : S.normal;
        return (
          <g key={r.id}>
            <text x="4" y={top + i * rh + 13} fontSize="10" fill={T.text}>{r.id}</text>
            <rect x={bx} y={y} width={bw} height={bh} rx="2" fill={c} />
            {r.crit && crit === 'hatched' ? <rect x={bx} y={y} width={bw} height={bh} rx="2" fill={'url(#h' + uid + ')'} /> : null}
            {r.crit && crit === 'outline' ? <rect x={bx + 1.5} y={y + 1.5} width={Math.max(0, bw - 3)} height={Math.max(0, bh - 3)} fill="none" stroke={T.text} strokeWidth="3" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

const Ratio = ({ r, need, testid }: any) => <Chip kind={r >= need ? 'good' : 'bad'} testid={testid}>{r.toFixed(2)}:1</Chip>;

export default function F56Window({ api, close }: WinWindowProps) {
  const t = api.t;
  useAppRev(api);
  const project = api.project(), ext = project!.ext || {};
  const [theme, setTheme] = usePref((api as any), 'F56', 'theme', 'light');
  React.useEffect(() => { // the status-bar theme button (ShellChrome) writes the pref and tells this open window
    const sync = () => setTheme((api as any).prefs('F56').get('theme', 'light'));
    window.addEventListener('solvarium:f56-theme', sync);
    return () => window.removeEventListener('solvarium:f56-theme', sync);
  }, [api, setTheme]);
  const [crit, setCrit] = usePref((api as any), 'F56', 'critStyle', 'colour');
  const [aa, setAa] = usePref((api as any), 'F56', 'aa', true);   // A-01: AA is the default; false = the original palette
  const [contrast, setContrast] = usePref((api as any), 'F56', 'contrast', null);   // aa | original | system (null: the older aa switch decides)
  const P56 = React.useMemo(() => api.prefs('F56'), [api]);
  const [notice, setNotice] = React.useState(() => P56.get('aa', null) === null && P56.get('contrast', null) === null && P56.get('aaNotice', false) !== true);
  const [motion, setMotion] = usePref((api as any), 'F39', 'motion', 'auto');
  const [scale, setScale] = React.useState(100);
  const [chk, setChk] = React.useState<any>(null);
  const alive = React.useRef(true);
  React.useEffect(() => () => { alive.current = false; }, []);
  const refresh = () => { applyAppearance(); if (api.app && api.app.forceUpdate) api.app.forceUpdate(); };
  const th = TH.isNamed(theme) ? theme : AY.normTheme(theme), cs = AY.normCrit(crit), mo = AY.normMotion(motion);
  const F40 = React.useMemo(() => api.prefs('F40'), [api]);
  const [, bump] = React.useReducer((n: any) => n + 1, 0);   // a colour fix writes the F40 prefs directly: re-read them
  const layers = WS.colorLayers({ palette: F40.get('palette', {}), lines: F40.get('lines', {}) }, ext), palette = layers.value;
  const cmode: any = ['aa', 'original', 'system'].includes((contrast as any)) ? contrast : (aa === false ? 'original' : 'aa');
  const aaOn = cmode === 'aa' || (cmode === 'system' && sysMore());
  const over = aaOn ? undefined : AY.ORIGINAL_OVER;
  const statusOf = (m: any) => { const on = m === 'aa' || (m === 'system' && sysMore()), tx = AY.contrastRows({ over: on ? undefined : AY.ORIGINAL_OVER }).filter((r: any) => r.kind === 'text'); return t('ws.uia.a1_status_' + (m === 'aa' ? 'aa' : m === 'original' ? 'orig' : 'sys'), { n: tx.filter((r: any) => r.pass.light).length, m: tx.length }); };
  const setMode = (m: any) => { setContrast(m); setAa(m === 'aa'); P56.set('aaNotice', true); setNotice(false); setTimeout(refresh, 0); api.toast('✓ ' + statusOf(m)); };   // the applied state: a toast, and the status line below is a live region
  const onNotice = (useOriginal: any) => { if (useOriginal) setMode('original'); else { P56.set('aaNotice', true); setNotice(false); } };
  const cpm = React.useMemo(() => E.solveCPM(project), [project]);
  const rows = React.useMemo(() => (cpm.ok ? AY.previewRows(project, cpm) : []), [project, cpm]);
  const pageDark = TH.isDarkTheme(th, sysDark());
  const prev = (theme2: any, extra?: any) => <Preview theme={theme2} rows={rows} crit={cs} over={over} palette={palette} counter={pageDark} {...extra} />;
  const pick = (setter: any) => (v: any) => { setter(v); setTimeout(refresh, 0); };
  const changed = AY.changedFrom({ theme, critStyle: crit, aa, motion, scale });
  const resetAll = () => { setTheme(AY.DEFAULTS.theme); setCrit(AY.DEFAULTS.critStyle); setAa(AY.DEFAULTS.aa); setContrast(null); setMotion(AY.DEFAULTS.motion); setScale(AY.DEFAULTS.scale); setTimeout(refresh, 0); };

  const table = AY.contrastRows({ over, palette });
  const fails = (k: any) => table.filter((r: any) => !r.pass[k]).length;
  const textRows = table.filter((r: any) => r.kind === 'text'), textPass = textRows.filter((r: any) => r.pass.light).length;
  const sums = { n: textRows.filter((r: any) => !r.origPass).length, m: textRows.length };
  const status = t('ws.uia.a1_status_' + (cmode === 'aa' ? 'aa' : cmode === 'original' ? 'orig' : 'sys'), { n: textPass, m: textRows.length });
  const sm = AY.textSummary(), custom = AY.colourChecks(table, palette, layers.source);
  const isLine = (k: any) => k === 'dataDate';
  const useFix = (c: any) => {   // the nearest passing colour, written where the colour is set: the user's F40 prefs, or the project (F07 palette / F40 lines)
    if (c.source === 'project') { const patch = WS.projectColorPatch(ext, c.key, c.fix), fid = isLine(c.key) ? 'F40' : 'F07'; if (patch) api.setExt(fid, patch[fid], t('ws.c12.f40_commit', { k: t('ws.c12.f40_col_' + c.key.toLowerCase()) })); }
    else { const pk = isLine(c.key) ? 'lines' : 'palette'; F40.set(pk, { ...F40.get(pk, {}), [c.key]: c.fix }); }
    bump(); setTimeout(refresh, 0);
  };

  const sample = React.useMemo(() => {
    if (!cpm.ok) return '';
    const a = project!.activities.find((x: any) => x.id === 'A4') || project!.activities[0], u0 = api.app.startUTC();
    return AY.accessibleName(a, { startMs: u0 + cpm.S[a.id] * DAY, finishMs: u0 + Math.max(cpm.S[a.id], cpm.F[a.id] - 1) * DAY, float: cpm.TF[a.id], critical: cpm.critical.has(a.id) });
  }, [project, cpm, api]);

  const run = async () => {
    const back = (api as any)!.app.state.tab, out = [];
    setChk({ running: true });
    for (const tab of AUDIT_TABS) {
      api.goTab(tab);
      await new Promise((r: any) => setTimeout(r, 1200));
      out.push({ tab, ...auditDom((document as any).body, { skip: SKIP }) });
    }
    api.goTab(back);
    if (alive.current) setChk({ rows: out });
  };
  const serious = chk && chk.rows ? chk.rows.reduce((n: any, r?: any) => n + r.serious.length, 0) : 0;
  const reduced = reducedNow();
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const gName = (k: any) => t('ws.c12.' + (WS.COLOR_KEYS.includes(k) ? 'f40_col_' : 'f56_col_') + k.toLowerCase());   // the colours F40 names, plus hammock / baseline / actual
  const sw = (hex: any) => <span style={{ display: 'inline-block', width: 12, height: 12, background: hex, border: '1px solid #8886', verticalAlign: -2, marginRight: 4 }} />;

  return (
    <div className="c4" data-testid="f56">
      <div className="c4-head"><span className="c4-title">{t('ws.c12.f56_title')}</span><span className="c4-sub">{t('ws.c12.f56_sub')}</span><span className="c4-grow" />
        {!changed.length ? <span className="c4-note" data-testid="f56-reset-reason">{t('ws.uia.a1_reset_reason')}</span> : null}
        <Btn data-testid="f56-reset" disabled={!changed.length} onClick={resetAll} {...tp(api, 'f56.reset')}>{t('ws.c12.f56_reset')}</Btn>
        {close ? <Btn data-testid="f56-close" onClick={close} {...tp(api, 'f56.close')}>{t('ws.c12.f56_close')}</Btn> : null}</div>
      <div className="c4-body">
        (<ContrastDefault t={t} mode={cmode} setMode={setMode} aaOn={aaOn} sums={sums} status={status} notice={notice} onNotice={onNotice} tipAa={tp(api, 'f56.aa')} /> as any)
        {/* mock A-01: the audit table sits straight under the contrast default */}
        <Sec title={t('ws.c12.f56_con_title')} testid="f56-contrast" right={<><Chip kind={fails('light') ? 'warn' : 'good'} testid="f56-con-light">{t('ws.c12.f56_con_sum', { theme: t('ws.c12.f56_theme_light'), n: table.length - fails('light'), m: table.length })}</Chip><Chip kind={fails('dark') ? 'warn' : 'good'} testid="f56-con-dark">{t('ws.c12.f56_con_sum', { theme: t('ws.c12.f56_theme_dark'), n: table.length - fails('dark'), m: table.length })}</Chip></>}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <Chip kind="warn sym" testid="f56-con-now">{t('ws.uia.a1_sum_now', { a: sm.nowLight, b: sm.nowDark, m: sm.m })}</Chip>
            <Chip kind="good sym" testid="f56-con-prop">{t('ws.uia.a1_sum_prop', { a: sm.proposed, m: sm.m })}</Chip>
          </div>
          <table className="c4-tbl" data-testid="f56-con-table" {...tp(api, 'f56.contrast')}>
            <thead><tr><th>{t('ws.c12.f56_con_item')}</th><th>{t('ws.c12.f56_con_need')}</th><th>{t('ws.c12.f56_theme_light')}</th><th>{t('ws.c12.f56_theme_dark')}</th><th>{t('ws.uia.a1_orig_col')}</th><th>{t('ws.uia.a1_sw_col')}</th><th>{t('ws.uia.a1_res_col')}</th><th>{t('ws.c12.f56_con_fix')}</th></tr></thead>
            <tbody>
              {table.map((r: any) => (
                <tr key={r.id} data-testid={'f56-con-' + r.id}>
                  <td>{r.kind === 'text' ? t('ws.c12.f56_row_' + r.id.toLowerCase()) : gName(r.id.slice(2))} <span className="c4-muted">({t('ws.c12.f56_con_' + r.kind)})</span></td>
                  <td className="c4-mono">{r.need}:1</td>
                  <td><Ratio r={r.light} need={r.need} testid={'f56-con-l-' + r.id} /></td>
                  <td><Ratio r={r.dark} need={r.need} testid={'f56-con-d-' + r.id} /></td>
                  <td>{r.orig != null ? <Ratio r={r.orig} need={r.need} testid={'f56-con-o-' + r.id} /> : '—'}</td>
                  <td className="c4-mono" style={r.sw != null && !r.swPass ? { fontWeight: 800 } : undefined} data-testid={'f56-con-s-' + r.id}>{r.sw != null ? <Ratio r={r.sw} need={r.need} /> : '—'}</td>
                  <td data-testid={'f56-con-res-' + r.id}><Chip kind={(r.orig != null ? r.origPass : r.pass.light) ? 'good sym' : 'bad sym'}>{(r.orig != null ? r.origPass : r.pass.light) ? t('ws.uia.a1_pass') : t('ws.uia.a1_fail')}</Chip> <Chip kind={r.pass.light ? 'good sym' : 'bad sym'}>{r.pass.light ? t('ws.uia.a1_pass') : t('ws.uia.a1_fail')}</Chip></td>
                  <td className="c4-mono" data-testid={'f56-con-fix-' + r.id}>{r.fix ? <>{sw(r.fix)}{r.fix}</> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f56_con_note')}</div>
          <div className="c4-note" style={{ marginTop: 4 }} data-testid="f56-con-foot">{t('ws.uia.a1_con_foot')}</div>
          {custom.map((c: any) => (
            <div key={c.key} className="c4-sec bad" role="alert" style={{ marginTop: 6, padding: '6px 10px' }} data-testid={'f56-val-' + c.key}>
              <div>{'✗ '}{t('ws.uia.a1_val_msg', { name: gName(c.key), hex: c.hex, r: c.ratio.toFixed(2), need: c.need })}</div>
              <Btn data-testid={'f56-val-fix-' + c.key} style={{ marginTop: 4 }} onClick={() => useFix(c)}>{t('ws.uia.a1_val_fix', { hex: c.fix, r: c.fixRatio.toFixed(2) })}</Btn>
            </div>
          ))}
        </Sec>

        <ThemePicker t={t} value={theme} onPick={pick(setTheme)} preview={(id: any) => prev(id, { label: t('ws.c12.f56_prev_aria', { theme: (TH as any)!.byId(id).name }), testid: 'f56-ide-prev' })} />

        <Sec title={t('ws.c12.f56_theme_title')} testid="f56-theme">
          <Radio testid="f56-th" value={th} onChange={pick(setTheme)} options={AY.THEMES.map((v: any) => ({ v, label: t('ws.c12.f56_theme_' + v), title: t('ws.c12.tip_f56_theme_' + v) }))} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 10, marginTop: 8 }}>
            {[['light', 'light'], ['dark', 'dark'], ['system', sysDark() ? 'dark' : 'light']].map(([v, shown]: any) => (
              <figure key={v} style={{ margin: 0, padding: 6, border: '2px solid ' + (v === th ? 'var(--accent)' : 'var(--line)'), borderRadius: 8 }} data-testid={'f56-fig-' + v} aria-current={v === th ? 'true' : undefined} {...tp(api, 'f56.preview')}>
                {prev(shown, { label: t('ws.c12.f56_prev_aria', { theme: t('ws.c12.f56_theme_' + v) }), testid: 'f56-prev-' + v })}
                <figcaption className="c4-note" style={{ marginTop: 4 }}>{t('ws.c12.f56_theme_' + v)}{v === 'system' ? ' (' + t('ws.c12.f56_theme_' + shown) + ')' : ''}</figcaption>
              </figure>
            ))}
          </div>
          <div className="c4-note" style={{ marginTop: 6 }} data-testid="f56-theme-note">{t('ws.c12.f56_theme_note')}</div>
        </Sec>

        <Sec title={t('ws.c12.f56_crit_title')} testid="f56-crit">
          <Radio testid="f56-cs" value={cs} onChange={pick(setCrit)} options={AY.CRIT_STYLES.map((v: any) => ({ v, label: t('ws.c12.f56_crit_' + v), title: t('ws.c12.tip_f56_crit_' + v) }))} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 10, marginTop: 8 }}>
            {AY.CRIT_STYLES.map((v: any) => (
              <figure key={v} style={{ margin: 0, padding: 6, border: '2px solid ' + (v === cs ? 'var(--accent)' : 'var(--line)'), borderRadius: 8 }} data-testid={'f56-critfig-' + v} {...tp(api, 'f56.preview')}>
                {prev('light', { crit: v, counter: pageDark, label: t('ws.c12.f56_crit_aria', { style: t('ws.c12.f56_crit_' + v) }), testid: 'f56-critprev-' + v })}
                <figcaption className="c4-note" style={{ marginTop: 4 }}>{t('ws.c12.f56_crit_' + v)}</figcaption>
              </figure>
            ))}
          </div>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f56_crit_note', { ids: rows.filter((r: any) => r.crit).map((r: any) => r.id).join(', ') })}</div>
        </Sec>

        <Sec title={t('ws.c12.f56_scale_title')} testid="f56-scale">
          <Radio testid="f56-sc" value={scale} onChange={setScale} options={AY.SCALES.map((v: any) => ({ v, label: v + ' %', title: t('ws.c12.tip_f56_scale') }))} />
          <div style={{ overflow: 'auto', marginTop: 8, maxHeight: 280 }} {...tp(api, 'f56.preview')}>
            {prev(pageDark ? 'dark' : 'light', { scale, w: 240, counter: pageDark, label: t('ws.c12.f56_scale_aria', { n: scale }), testid: 'f56-scale-prev' })}
          </div>
          <table className="c4-tbl" style={{ width: 'auto', marginTop: 8 }}>
            <thead><tr><th>{t('ws.c12.f56_scale_col')}</th>{AY.SCALES.map((s: any) => <th key={s}>{s} %</th>)}</tr></thead>
            <tbody>
              <tr><td>{t('ws.c12.f56_scale_bar')}</td>{AY.SCALES.map((s: any) => <td key={s} className="c4-mono" data-testid={'f56-sc-dev-' + s}>{Math.round(12 * s / 100 * 100) / 100} px</td>)}</tr>
              <tr><td>{t('ws.c12.f56_scale_line')}</td>{AY.SCALES.map((s: any) => <td key={s} className="c4-mono">{Math.round(AY.scalePx(1, s) * s) / 100} px</td>)}</tr>
            </tbody>
          </table>
          <div className="c4-note" style={{ marginTop: 6 }} data-testid="f56-scale-note">{t('ws.c12.f56_scale_note', { dpr: dpr })}</div>
        </Sec>

        <Sec title={t('ws.c12.f56_mot_title')} testid="f56-motion" right={<Chip kind={reduced ? 'good' : 'na'} testid="f56-mot-now">{reduced ? t('ws.c12.f56_mot_now_reduced') : t('ws.c12.f56_mot_now_full')}</Chip>}>
          <Radio testid="f56-mo" value={mo} onChange={pick(setMotion)} options={AY.MOTION_MODES.map((v: any) => ({ v, label: t('ws.c12.f56_mot_' + v), title: t('ws.c12.tip_f56_mot_' + v) }))} />
          <table className="c4-tbl" style={{ marginTop: 8 }} data-testid="f56-mot-table">
            <tbody>
              {AY.MOTION.map((m: any) => (
                <tr key={m.id} data-testid={'f56-mot-' + m.id}>
                  <th scope="row" className="c4-mono">{m.id}</th><td>{t('ws.c12.f56_mot_' + m.key)}</td><td className="c4-mono">{m.ms ? m.ms + ' ms' : '—'}</td>
                  <td><Chip kind={reduced ? 'good' : 'na'}>{reduced ? t('ws.c12.f56_mot_stopped') : t('ws.c12.f56_mot_runs')}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f56_mot_note')}</div>
        </Sec>

        <Sec title={t('ws.c12.f56_key_title')} testid="f56-keys">
          <table className="c4-tbl" data-testid="f56-key-table" {...tp(api, 'f56.keys')}>
            <tbody>
              {AY.KEYMAP.map((k: any) => {
                const hit = !k.ev ? null : (k.via === 'shell' ? matchShellKey(k.ev) : keyCommand(k.ev)) === k.action;
                return <tr key={k.id} data-testid={'f56-key-' + k.id}><th scope="row" className="c4-mono">{k.keys}</th><td>{t('ws.c12.f56_key_' + k.id)}</td><td>{hit == null ? null : <Chip kind={hit ? 'good' : 'bad'}>{hit ? t('ws.c12.f56_key_ok') : t('ws.c12.f56_key_bad')}</Chip>}</td></tr>;
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 8 }} {...tp(api, 'f56.name')}>
            <div className="c4-note">{t('ws.c12.f56_name_title')}</div>
            <div className="c4-mono" style={{ ...mono, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 6, background: '#fff' }} data-testid="f56-name-sample">{sample}</div>
            <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.c12.f56_name_note')}</div>
          </div>
        </Sec>

        <Sec title={t('ws.c12.f56_chk_title')} testid="f56-check" right={<Btn data-testid="f56-run" disabled={!!(chk && chk.running)} onClick={run} {...tp(api, 'f56.run')}>{chk && chk.running ? t('ws.c12.f56_chk_running') : t('ws.c12.f56_chk_run')}</Btn>}>
          {chk && chk.rows ? (
            <>
              <Chip kind={serious ? 'bad' : 'good'} testid="f56-chk-total">{serious ? t('ws.c12.f56_chk_some', { n: serious }) : t('ws.c12.f56_chk_zero')}</Chip>
              <table className="c4-tbl" style={{ marginTop: 6 }} data-testid="f56-chk-table">
                <tbody>
                  {chk.rows.map((r: any) => (
                    <tr key={r.tab} data-testid={'f56-chk-' + r.tab}>
                      <td>{t('ws.c12.f56_chk_screen_' + r.tab)}</td><td className="c4-mono">{t('ws.c12.f56_chk_row', { n: r.serious.length, c: r.checked })}</td>
                      <td className="c4-mono" style={{ fontSize: 11 }}>{[...new Set(r.serious.map((s: any) => s.rule + ' ' + s.node))].slice(0, 3).join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : <div className="c4-note">{chk && chk.running ? t('ws.c12.f56_chk_running') : t('ws.c12.f56_chk_idle')}</div>}
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f56_chk_scope')}</div>
          <div className="c4-note" style={{ marginTop: 4 }} data-testid="f56-ci">{t('ws.c12.f56_ci')}</div>
          <div className="c4-note" style={{ marginTop: 4 }} data-testid="f56-width">{t('ws.c12.f56_chk_width', { min: AY.MIN_WIDTH, cur: typeof window === 'undefined' ? 0 : window.innerWidth })}</div>
        </Sec>
      </div>
    </div>
  );
}
