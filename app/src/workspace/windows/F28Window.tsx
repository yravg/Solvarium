// F28 Hotkeys and keyboard (the command palette itself is the Ctrl+K overlay, workspace/quick/Palette.jsx): the Spider 17.6 hotkey sheet
// (52 rows with the live status), Settings > Keyboard (remap with conflict warnings, reset to Spider defaults, JSON export / import),
// the per-platform conflict table, and the command registry coverage with the data structure and API description (Help).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { buildCommands, sheetRows, coverage, platformConflicts, closeBinding, CLOSE_KEY } from '../logic/commands.js';
import * as K from '../logic/keys.js';
import { TABLES, ENDPOINTS } from '../logic/dataDoc.ts';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('w3win', css);

const detect = K.detectPlatform();

export default function F28Window({ api, props }: WinWindowProps) {
  const app = api.app, km = K.getKeymap();
  useSyncExternalStore(km.subscribe, km.version, km.version);
  const prefs = api.prefs('F28');
  const wantTab = props && props.tab;
  const [tab, setTab] = useState(wantTab || 'keys');
  useEffect(() => { if (wantTab) setTab(wantTab); }, [props]); // Help > Hotkeys while the sheet is already open
  const [platform, setPlatformState] = useState(prefs.get('platform', detect));
  const setPlatform = (p: any) => { prefs.set('platform', p); setPlatformState(p); };
  const cmds = useMemo(() => buildCommands({ app, features: app.wsFeatures(), views: [], role: api.role() }), [km.version(), platform]);
  const tabs = [['palette', 'ws.pal.title'], ['keys', 'ws.kb.tab_keys'], ['map', 'ws.uia.a4_tab_map'], ['keyboard', 'ws.kb.tab_keyboard'], ['platforms', 'ws.kb.tab_platforms'], ['registry', 'ws.kb.tab_registry']];
  return (
    <div className="w3" data-testid="f28">
      <div className="w3-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
        {tabs.map(([k, label]: any) => <button type="button" key={k} role="tab" className="w3-tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'f28-tab-' + k} onClick={() => setTab(k)}>{tr(label)}</button>)}
      </div>
      <div className="w3-body">
        {tab === 'palette' ? <Launch id="palette" cmds={cmds} km={km} platform={platform} app={app} /> : null}
        {tab === 'map' ? <Launch id="shortcut-overlay" cmds={cmds} km={km} platform={platform} app={app} /> : null}
        {tab === 'keys' ? <Sheet cmds={cmds} km={km} platform={platform} api={api} /> : null}
        {tab === 'keyboard' ? <Keyboard cmds={cmds} km={km} platform={platform} app={app} /> : null}
        {tab === 'platforms' ? <Platforms platform={platform} setPlatform={setPlatform} /> : null}
        {tab === 'registry' ? <Registry cmds={cmds} /> : null}
      </div>
    </div>
  );
}

// A-04: the two overlays of the board's window title (command palette, shortcut map) are opened from here; the keys shown are the live ones
function Launch({ id, cmds, km, platform, app }: any) {
  const c = cmds.find((x: any) => x.id === id), keys = c ? K.effectiveKeys(c, km) : [], k = id === 'palette' ? 'pal' : 'map';
  return (
    <div className="card" data-testid={'f28-launch-' + k}>
      <p style={{ margin: '0 0 8px' }}>{tr('ws.uia.a4_' + k + '_note')}</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {c && c.run ? <button type="button" className="btn sm" data-testid={k === 'pal' ? 'f28-open-palette' : 'f28-open-map'} onClick={() => c.run(app)}>{tr('ws.uia.a4_' + k + '_open')}</button> : null}
        {keys.map((x: any) => <kbd key={x}>{K.formatCombo(x, platform)}</kbd>)}
      </div>
    </div>
  );
}

const DETAIL_ROWS = [5, 23, 38, 48]; // A-04: the rows of the board: F4 and F10 (built), Shift+Alt+1 and Alt+X (not applicable)

function Sheet({ cmds, km, platform, api }: any) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(48); // the row whose detail is shown; the board opens on Alt+X
  const [f, setF] = useState('all');
  const rows = useMemo(() => sheetRows(cmds, km, platform), [cmds, km.version(), platform]);
  const t = q.trim().toLowerCase();
  const shown = rows.filter((r: any) => (f === 'all' || r.status === f) && (!t || [r.keys, r.action, r.ours, r.alt, r.reason].join(' ').toLowerCase().includes(t)));
  const n = (s: any) => rows.filter((r: any) => r.status === s).length;
  return (
    <>
      <div className="w3-bar">
        <input type="search" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={tr('ws.uia.a4_search_ph')} aria-label={tr('ws.kb.search')} data-testid="f28-search" />
        <label className="note">{tr('ws.kb.col_status')}{' '}
          <select value={f} onChange={(e: any) => setF(e.target.value)} data-testid="f28-status">
            {[['all', rows.length], ['built', n('built')], ['alt', n('alt')], ['na', n('na')]].map(([k, c]: any) => <option key={k} value={k}>{tr('ws.kb.f_' + k)} ({c})</option>)}
          </select>
        </label>
        <span className="sp" />
        <span className="note" data-testid="f28-shown">{tr('ws.kb.shown', { n: shown.length })}</span>
      </div>
      <p className="note" style={{ margin: '0 0 8px' }}>{tr('ws.kb.sheet_note')}</p>
      <div className={open ? 'w3-split' : undefined}>
      <table data-testid="f28-sheet">
        <thead><tr><th>#</th><th>{tr('ws.kb.col_key')}</th><th>{tr('ws.kb.col_action')}</th><th>{tr('ws.kb.col_status')}</th><th>{tr('ws.kb.col_ours')}</th></tr></thead>
        <tbody>
          {shown.map((r: any) => (
            <tr key={r.n} data-testid={'f28-row-' + r.n} data-status={r.status}>
              <td className="n">{r.n}</td>
              <td>{r.keys.split(' / ').map((k: any) => <React.Fragment key={k}><kbd>{k}</kbd>{' '}</React.Fragment>)}</td>
              <td>{r.action}{r.n === 5 ? <> <span className="tag">{tr('ws.uia.a4_proposal')}</span></> : null}{r.reason ? <span className="why">{r.reason}</span> : null}{DETAIL_ROWS.includes(r.n) ? <> <button type="button" className="btn sm" aria-pressed={open === r.n ? 'true' : 'false'} data-testid={'f28-detail-btn-' + r.n} onClick={() => setOpen(r.n)}>{tr('ws.uia.a4_details')}</button></> : null}</td>
              <td><span className={'st ' + r.status}><i />{tr('ws.kb.st_' + r.status)}</span></td>
              <td>{r.status === 'na' ? <span className="note">-</span> : (r.alt || r.ours || '').split(' / ').filter(Boolean).slice(0, 4).map((k: any) => <React.Fragment key={k}><kbd>{k}</kbd>{' '}</React.Fragment>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open ? <Detail row={rows.find((r: any) => r.n === open)} cmds={cmds} km={km} platform={platform} api={api} /> : null}
      </div>
    </>
  );
}

// A-04: what the three rows mean and what the user can do about them. Alt+X is an owner option: a keymap binding to Close project, off until chosen.
function Detail({ row, cmds, km, platform, api }: any) {
  const f50 = api.prefs('F50').get('hotkeys', {}) || {}, cb = closeBinding(cmds, km, f50), key = K.formatCombo(CLOSE_KEY, platform);
  const cf = cb.conflict, cfText = !cf ? '' : tr('ws.uia.a4_cf_' + cf.kind, { key, name: cf.label, what: cf.label, cmd: cf.label });
  const x = row.n === 48, f4 = row.n === 5, f10 = row.n === 23;
  const why = x ? tr('ws.uia.a4_exit_why') : f4 ? tr('ws.uia.a4_f4_why') : f10 ? tr('ws.s5.a4_f10_why') : km.scheme() === 'spider' ? tr('ws.uia.a4_sel_why') : tr('ws.uia.a4_lvl_why');
  const here = x ? (cb.on ? tr('ws.uia.a4_x_bound') : cf ? cfText : tr('ws.uia.a4_x_free')) : f4 || f10 || row.status === 'built' ? row.ours : '-';
  return (
    <section className="card" style={{ marginTop: 10 }} aria-labelledby="f28-detail-h" data-testid="f28-detail">
      <h4 id="f28-detail-h" style={{ margin: '0 0 6px' }}>{tr('ws.uia.a4_sel', { key: row.keys.split(' / ')[0] })}</h4>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px' }}>
        <dt className="note">{tr('ws.uia.a4_d_action')}</dt><dd style={{ margin: 0 }} data-testid="f28-detail-action">{row.action}</dd>
        <dt className="note">{tr('ws.uia.a4_d_status')}</dt><dd style={{ margin: 0 }} data-testid="f28-detail-status">{tr('ws.kb.st_' + row.status)}</dd>
        <dt className="note">{tr('ws.uia.a4_d_why')}</dt><dd style={{ margin: 0 }} data-testid="f28-detail-why">{why}</dd>
        <dt className="note">{tr('ws.uia.a4_d_here')}</dt><dd style={{ margin: 0 }} data-testid="f28-detail-here">{here}</dd>
      </dl>
      {row.n === 38 && row.status === 'na' ? <div style={{ marginTop: 8 }}><button type="button" className="btn sm dashed" disabled data-testid="f28-level-btn">{tr('ws.uia.a4_lvl_btn')}</button></div> : null}
      {f4 ? <div style={{ marginTop: 8 }}><button type="button" className="btn sm" data-testid="f28-open-f4" onClick={() => api.app.wsOpen('F16', { textOpen: true })}>{tr('ws.uia.a4_open_dlg')}</button></div> : null}
      {x ? (
        <div style={{ marginTop: 8 }}>
          <div className="note"><span className="tag">{tr('ws.f42.chip_assumed')}</span> {tr('ws.uia.a4_opt')}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
            {cb.on
              ? <button type="button" className="btn sm" data-testid="f28-unbind-x" onClick={() => (km.scheme() === 'spider' ? km.set('close-project', []) : km.reset('close-project'))}>{tr('ws.uia.a4_unbind')}</button>
              : <button type="button" className="btn sm" disabled={!!cf} aria-describedby={cf ? 'f28-x-why' : undefined} data-testid="f28-bind-x" onClick={() => km.set('close-project', [CLOSE_KEY])}>{tr('ws.uia.a4_bind')}</button>}
            <span className="note" data-testid="f28-x-state">{cb.on ? tr('ws.uia.a4_opt_on') : tr('ws.uia.a4_opt_off')}</span>
          </div>
          {cf && !cb.on ? <div className="warn" role="alert" id="f28-x-why" data-testid="f28-x-conflict" style={{ marginTop: 6 }}><span aria-hidden="true">&#10005;</span><span>{cfText}</span></div> : null}
        </div>
      ) : null}
    </section>
  );
}

function Keyboard({ cmds, km, platform, app }: any) {
  const [edit, setEdit] = useState<any>(null); // { id, combo, why, block, other }
  const [msg, setMsg] = useState('');
  const fileRef = useRef<any>(null);
  const list = cmds.filter((c: any) => c.kind === 'cmd' && c.run && !c.owner);
  const eff = (c: any) => K.effectiveKeys(c, km);
  const spider = km.scheme() === 'spider';
  const onCap = (e: any, c?: any) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { setEdit(null); return; }
    const combo = K.fromEvent(e, platform === 'mac' ? 'mac' : 'win');
    if (!combo) return;
    const cf = K.conflictsFor(combo, c.id, cmds, km);
    if (cf.invalid) { setEdit({ id: c.id, combo, why: tr('ws.kb.cf_invalid'), block: true }); return; }
    if (cf.shell) { setEdit({ id: c.id, combo, why: tr('ws.kb.cf_shell', { combo: K.formatCombo(combo, platform), what: cf.shell.label }), block: true }); return; }
    if (cf.browser) { setEdit({ id: c.id, combo, why: tr('ws.kb.cf_browser', { combo: K.formatCombo(combo, platform) }), block: true }); return; }
    if (cf.commands.length) { setEdit({ id: c.id, combo, why: tr('ws.kb.cf_cmd', { combo: K.formatCombo(combo, platform), cmd: cf.commands[0].label, def: c.label }), block: false, other: cf.commands[0] }); return; }
    km.set(c.id, [combo]); setEdit(null); setMsg('');
  };
  const replace = () => {
    if (!edit) return;
    const o = edit.other;
    if (o) km.set(o.id, eff(o).filter((k: any) => k !== K.canon(edit.combo)));
    km.set(edit.id, [edit.combo]); setEdit(null);
  };
  const exportJson = () => {
    const blob = new Blob([km.exportJson()], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'schedmate-keymap.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importFile = (file: any) => {
    if (!file) return;
    file.text().then((t: any) => { const r = km.importJson(t); setMsg(r.ok ? tr('ws.kb.imported', { n: r.count }) : tr('ws.kb.import_bad')); });
  };
  return (
    <>
      <div className="w3-bar">
        <span className="pill" data-testid="f28-changed">{tr('ws.kb.changed', { n: km.count() })}</span>
        <span className="sp" />
        <button type="button" className="btn sm" data-testid="f28-reset-all" disabled={!km.count()} onClick={() => { km.reset(); setEdit(null); }}>{tr('ws.kb.reset_all')}</button>
        <button type="button" className="btn sm" data-testid="f28-export" onClick={exportJson}>{tr('ws.kb.export')}</button>
        <button type="button" className="btn sm" data-testid="f28-import" onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.kb.import')}</button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} data-testid="f28-import-file" onChange={(e: any) => { importFile(e.target.files[0]); e.target.value = ''; }} />
      </div>
      <div role="group" aria-labelledby="f28-scheme-h" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }} data-testid="f28-scheme">
        <strong id="f28-scheme-h">{tr('ws.uia.a4_scheme')}</strong>
        {K.HOTKEY_SCHEMES.map((k: any) => <button type="button" key={k} className="chip" aria-pressed={km.scheme() === k ? 'true' : 'false'} data-testid={'f28-scheme-' + k} onClick={() => km.setScheme(k)}>{tr('ws.uia.a4_scheme_' + k)}</button>)}
      </div>
      <p className="note" style={{ margin: '0 0 10px' }} data-testid="f28-scheme-note">{tr(spider ? 'ws.uia.a4_scheme_note_spider' : 'ws.uia.a4_scheme_note_solvarium')}</p>
      {msg ? <div className="ok" role="status" data-testid="f28-msg" style={{ marginBottom: 10 }}>{msg}</div> : null}
      <table data-testid="f28-keyboard">
        <thead><tr><th>{tr('ws.kb.col_cmd')}</th><th>{tr('ws.kb.col_default')}</th><th>{tr('ws.kb.col_yours')}</th><th>{tr('ws.kb.col_parity')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>
          {list.map((c: any) => {
            const custom = km.has(c.id), mine = eff(c), dk = K.defaultKeys(c, km), cap = edit && edit.id === c.id;
            return (
              <React.Fragment key={c.id}>
                <tr data-testid={'f28-kb-' + c.id}>
                  <td>{c.label}<span className="why">{c.groupLabel}</span></td>
                  <td>{dk.length ? dk.map((k: any) => <React.Fragment key={k}><kbd>{K.formatCombo(k, platform)}</kbd>{' '}</React.Fragment>) : <span className="note">-</span>}</td>
                  <td>
                    {cap ? (
                      <input className="capture" data-wq-capture="1" readOnly autoFocus value={edit.combo ? K.formatCombo(edit.combo, platform) : ''} placeholder={tr('ws.kb.press')} aria-label={tr('ws.kb.press')} data-testid="f28-capture"
                        onKeyDown={(e: any) => onCap(e, c)} onBlur={() => { if (!edit.other) setEdit(null); }} />
                    ) : mine.length ? mine.map((k: any) => <React.Fragment key={k}><kbd data-testid={'f28-yours-' + c.id}>{K.formatCombo(k, platform)}</kbd>{' '}</React.Fragment>) : <span className="note">-</span>}
                  </td>
                  <td><span className="st" data-testid={'f28-parity-' + c.id}>{custom ? tr('ws.kb.parity_diff') : dk.length ? tr('ws.kb.parity_same') : tr('ws.kb.parity_none')}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn sm" data-testid={'f28-change-' + c.id} onClick={() => setEdit({ id: c.id, combo: '' })}>{tr('ws.kb.change')}</button>{' '}
                    {custom ? <button type="button" className="btn sm" data-testid={'f28-reset-' + c.id} onClick={() => km.reset(c.id)}>{tr('ws.kb.reset')}</button> : null}
                  </td>
                </tr>
                {cap && edit.why ? (
                  <tr><td colSpan={5}>
                    <div className="warn" role="alert" data-testid="f28-conflict"><span>{edit.why}</span>
                      {edit.other ? <button type="button" className="btn sm" data-testid="f28-replace" onClick={replace}>{tr('ws.kb.replace')}</button> : null}
                      <button type="button" className="btn sm" data-testid="f28-cancel" onClick={() => setEdit(null)}>{tr('ws.kb.cancel')}</button>
                    </div>
                  </td></tr>
                ) : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function Platforms({ platform, setPlatform }: any) {
  const rows = platformConflicts();
  return (
    <>
      <div className="w3-bar">
        <span className="chips" role="group">
          {['win', 'mac'].map((p: any) => <button type="button" key={p} className="chip" aria-pressed={platform === p ? 'true' : 'false'} data-testid={'f28-plat-' + p} onClick={() => setPlatform(p)}>{tr('ws.kb.plat_' + p)}</button>)}
        </span>
      </div>
      <p className="note" data-testid="f28-mac-note">{tr('ws.kb.mac_note')}</p>
      <table data-testid="f28-platforms">
        <thead><tr><th>{tr('ws.kb.pc_key')}</th><th>{tr('ws.kb.pc_browser')}</th><th>{tr('ws.kb.pc_ours')}</th><th>{tr('ws.kb.col_status')}</th></tr></thead>
        <tbody>
          {rows.map((r: any) => (
            <tr key={r.key} data-testid={'f28-pc-' + r.key}>
              <td><kbd>{K.formatCombo(r.key, platform)}</kbd></td><td>{r.browser}</td><td>{r.ours}</td>
              <td><span className={'st ' + r.status}><i />{tr('ws.kb.st_' + r.status)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Registry({ cmds }: any) {
  const cov = useMemo(() => coverage(cmds), [cmds]);
  return (
    <>
      <div className="grid g3">
        <div className="card"><div className="big" data-testid="f28-cov-total">{cov.total}</div><div className="note">{tr('ws.kb.cov_total')}</div></div>
        <div className="card"><div className="big" data-testid="f28-cov-handled">{cov.handled}</div><div className="note">{tr('ws.kb.cov_handled')}</div></div>
        <div className="card"><div className="big" data-testid="f28-cov-na">{cov.unavailable}</div><div className="note">{tr('ws.kb.cov_na')}</div></div>
      </div>
      <h4>{tr('ws.kb.cov_reasons')}</h4>
      <table data-testid="f28-cov-list"><tbody>{cov.reasons.map((r: any) => <tr key={r.id}><td>{(cmds.find((c: any) => c.id === r.id) || {}).label}</td><td className="note">{r.reason}</td></tr>)}</tbody></table>
      <h3 style={{ marginTop: 22 }}>{tr('ws.kb.doc_title')}</h3>
      <p className="note">{tr('ws.kb.doc_note')}</p>
      <h4>{tr('ws.kb.doc_tables')}</h4>
      <div className="grid g2" data-testid="f28-doc-tables">
        {TABLES.map((t: any) => (
          <div className="card" key={t.id}><b>{t.id}</b> <span className="note">{t.what}</span>
            <table><tbody>{t.fields.map((f: any) => <tr key={f[0]}><td><code>{f[0]}</code></td><td className="note">{f[1]}</td><td>{f[2]}</td></tr>)}</tbody></table>
          </div>
        ))}
      </div>
      <h4>{tr('ws.kb.doc_api')}</h4>
      <table data-testid="f28-doc-api"><tbody>{ENDPOINTS.map((e: any) => <tr key={e[0] + e[1]}><td><code>{e[0]}</code></td><td><code>{e[1]}</code></td><td>{e[3]}</td></tr>)}</tbody></table>
    </>
  );
}
