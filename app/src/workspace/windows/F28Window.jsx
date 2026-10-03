// F28 Command palette, hotkeys sheet and shortcut map. Tabs: Hotkeys (the 52 Spider 17.6 rows, status computed from the live registry), Keyboard settings
// (remap with key capture, conflict check with Replace, reset, JSON export / import), Per-platform conflicts, Command registry (coverage and the conflicts
// the app really has) and the Data structure and API page (the documentation hub, F38). Every number and status is read from workspace/logic/hotkeys.js.
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocale } from '../../i18n/index.js';
import { getHotkeys, formatCombo, detectPlatform, eventCombo } from '../logic/hotkeys.js';
import { SPIDER_ROWS, spiderRows, rowCounts, searchRows, PLATFORM_ROWS } from '../logic/spiderKeys.js';
import { COMMANDS, coverage } from '../logic/commands.js';
import { Btn, Chip, Sec, Tabs } from './c10kit.jsx';

const STATUS = { built: 'good', alt: 'warn', na: 'na' };
const labelOf = (t, d) => (/^ws\./.test(d.label) ? t(d.label, d.labelVals) : d.label);

function useRegistry() { const hk = getHotkeys(); useSyncExternalStore(hk.subscribe, hk.version, hk.version); return hk; }

function Sheet({ api, hk, q, setQ, plat, setPlat }) {
  const t = api.t;
  const [f, setF] = useState('all');
  const rows = spiderRows(hk, { platform: plat }), c = rowCounts(rows);
  const shown = searchRows(rows, q, t).filter(r => f === 'all' || r.status === f);
  const pill = (k, n) => <button key={k} type="button" className="c10-pill" aria-pressed={f === k} data-testid={'f28-f-' + k} onClick={() => setF(k)}>{t('ws.hk.f_' + k)} {n}</button>;
  return (
    <>
      <div className="c4-row" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('ws.hk.search_ph')} aria-label={t('ws.hk.search_ph')} data-testid="f28-search" autoFocus style={{ minWidth: 240, padding: '5px 9px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', font: 'inherit' }} />
        {pill('all', c.all)}{pill('built', c.built)}{pill('alt', c.alt)}{pill('na', c.na)}
        <span className="c4-grow" />
        <span className="c4-muted">{t('ws.hk.shown_for')}</span>
        <button type="button" className="c10-pill" aria-pressed={plat === 'win'} data-testid="f28-plat-win" onClick={() => setPlat('win')}>{t('ws.hk.plat_win')}</button>
        <button type="button" className="c10-pill" aria-pressed={plat === 'mac'} data-testid="f28-plat-mac" onClick={() => setPlat('mac')}>{t('ws.hk.plat_mac')}</button>
      </div>
      <table className="c4-table" data-testid="f28-sheet" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ textAlign: 'start', color: '#8A8264', fontSize: 10.5 }}><th>{t('ws.hk.h_n')}</th><th>{t('ws.hk.h_spider')}</th><th>{t('ws.hk.h_key')}</th><th>{t('ws.hk.h_action')}</th><th>{t('ws.hk.h_status')}</th></tr></thead>
        <tbody>
          {shown.map(r => (
            <tr key={r.n} data-testid={'f28-row-' + r.n} data-status={r.status} style={{ borderTop: '1px solid #EAE0CC' }}>
              <td className="c4-muted">{r.n}</td>
              <td><code>{r.spider}</code></td>
              <td><code>{r.native ? t('ws.hk.native') : r.mine || '-'}</code></td>
              <td>{t(r.actionKey)}{r.reason ? <div className="c4-muted" style={{ fontSize: 11 }}>{t(r.reason)}</div> : null}{r.shadowedBy ? <div className="c4-muted" style={{ fontSize: 11 }}>{t('ws.hk.shadowed', { id: r.shadowedBy })}</div> : null}</td>
              <td><Chip kind={STATUS[r.status]} testid={'f28-st-' + r.n}>{t('ws.hk.st_' + r.status)}</Chip></td>
            </tr>
          ))}
          {!shown.length ? <tr><td colSpan={5} className="c4-muted" data-testid="f28-none">{t('ws.hk.none')}</td></tr> : null}
        </tbody>
      </table>
      <div className="c4-muted" style={{ fontSize: 11 }}>{t('ws.hk.sheet_note')}</div>
    </>
  );
}

function Keyboard({ api, hk, plat }) {
  const t = api.t;
  const [cap, setCap] = useState(null), [conflict, setConflict] = useState(null), [msg, setMsg] = useState(''), [paste, setPaste] = useState('');
  const spiderOf = useMemo(() => { const m = new Map(); for (const r of SPIDER_ROWS) if (r.ref && !m.has(r.ref)) m.set(r.ref, r.spider); return m; }, []);
  const defs = hk.list().filter(d => d.remappable && d.owner !== 'F50' && (d.group !== 'window' || d.run));
  const err = (e, combo) => setMsg(t('ws.hk.err_' + e, { combo }));
  useEffect(() => {
    if (!cap) return undefined;
    window.__kitCapturing = true;
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setCap(null); return; }
      const c = eventCombo(e);
      e.preventDefault(); e.stopPropagation();
      if (!c) return; // a modifier alone: wait for the key
      setCap(null); setMsg('');
      const r = hk.assign(cap, c);
      if (r.ok) setConflict(null);
      else if (r.error === 'conflict') setConflict({ id: cap, combo: c, other: r.conflict });
      else err(r.error === 'fixed-conflict' ? 'fixed' : r.error, formatCombo(c, plat));
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); window.__kitCapturing = false; };
  }, [cap]);
  const parity = (d) => {
    const sp = spiderOf.get(d.id);
    if (!sp) return ['none', t('ws.hk.par_none')];
    const want = sp.split(' / ').map(x => x.trim());
    return want.some(w => d.keys.some(k => k === w || formatCombo(k) === w)) || !d.changed ? ['same', t('ws.hk.par_same')] : ['diff', t('ws.hk.par_diff')];
  };
  const doImport = (text) => {
    const r = hk.importJson(text);
    setMsg(r.ok ? t('ws.hk.imported', { n: r.applied, skipped: r.skipped.length ? ', ' + t('ws.hk.skipped', { n: r.skipped.length }) : '' }) : t('ws.hk.import_bad'));
  };
  const file = (e) => { const f = e.target.files && e.target.files[0]; if (f) f.text().then(doImport); e.target.value = ''; };
  const byGroup = [];
  for (const d of defs) { let g = byGroup.find(x => x.id === d.group); if (!g) { g = { id: d.group, rows: [] }; byGroup.push(g); } g.rows.push(d); }
  return (
    <>
      <table className="c4-table" data-testid="f28-keyboard" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ textAlign: 'start', color: '#8A8264', fontSize: 10.5 }}><th>{t('ws.hk.kb_command')}</th><th>{t('ws.hk.kb_default')}</th><th>{t('ws.hk.kb_yours')}</th><th>{t('ws.hk.kb_parity')}</th></tr></thead>
        <tbody>
          {byGroup.map(g => (
            <React.Fragment key={g.id}>
              {g.rows.map(d => {
                const [pk, pt] = parity(d), shown = d.keys.map(k => formatCombo(k, plat)).join(' / ');
                return (
                  <tr key={d.id} data-testid={'f28-kb-' + d.id} style={{ borderTop: '1px solid #EAE0CC' }}>
                    <td>{labelOf(t, d)}<div className="c4-muted" style={{ fontSize: 10.5 }}>{d.id}</div></td>
                    <td><code>{d.defaults.map(k => formatCombo(k, plat)).join(' / ') || '-'}</code></td>
                    <td>
                      <button type="button" className={'c10-pill' + (d.changed ? ' on' : '')} aria-pressed={cap === d.id} data-testid={'f28-cap-' + d.id} onClick={() => { setMsg(''); setConflict(null); setCap(cap === d.id ? null : d.id); }}>
                        {cap === d.id ? t('ws.hk.capturing') : (shown || t('ws.hk.unbound'))}{cap === d.id ? null : ' ✎'}
                      </button>
                      {d.changed ? <button type="button" className="c4-btn" data-testid={'f28-reset-' + d.id} onClick={() => { hk.reset(d.id); setConflict(null); }}>{t('ws.hk.reset_one')}</button> : null}
                      {d.bound ? <button type="button" className="c4-btn" data-testid={'f28-unbind-' + d.id} onClick={() => hk.unbind(d.id)}>{t('ws.hk.unbind')}</button> : null}
                    </td>
                    <td><Chip kind={pk === 'same' ? 'good' : pk === 'diff' ? 'warn' : 'na'}>{pt}</Chip></td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      {conflict ? (
        <div className="c4-sec warn" role="alert" data-testid="f28-conflict" style={{ padding: 10 }}>
          <b>{t('ws.hk.conflict', { combo: formatCombo(conflict.combo, plat), other: conflict.other.label && /^ws\./.test(conflict.other.label) ? t(conflict.other.label) : conflict.other.label, mine: labelOf(t, hk.get(conflict.id)) })}</b>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <Btn kind="primary" testid="f28-replace" onClick={() => { const r = hk.assign(conflict.id, conflict.combo, { replace: true }); if (!r.ok) err(r.error, conflict.combo); setConflict(null); }}>{t('ws.hk.replace')}</Btn>
            <Btn testid="f28-cancel" onClick={() => setConflict(null)}>{t('ws.hk.cancel')}</Btn>
          </div>
        </div>
      ) : null}
      {msg ? <div className="c4-muted" role="status" data-testid="f28-msg">{msg}</div> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn testid="f28-reset-all" onClick={() => { hk.resetAll(); setConflict(null); setMsg(''); }}>{t('ws.hk.reset_all')}</Btn>
        <Btn testid="f28-export" onClick={() => api.app.downloadText && api.app.downloadText('schedmate-keys.json', hk.exportJson(), 'application/json')}>{t('ws.hk.export_json')}</Btn>
        <label className="c4-btn" style={{ cursor: 'pointer' }}>{t('ws.hk.import_json')}<input type="file" accept="application/json,.json" onChange={file} style={{ display: 'none' }} data-testid="f28-import-file" /></label>
        <span className="c4-grow" />
        <span className="c4-muted" data-testid="f28-changed">{t('ws.hk.changed', { n: hk.changedCount() })}</span>
      </div>
      <details><summary className="c4-muted">{t('ws.hk.paste_h')}</summary>
        <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={4} style={{ width: '100%', font: '11px monospace' }} aria-label={t('ws.hk.paste_h')} data-testid="f28-paste" />
        <Btn testid="f28-paste-apply" onClick={() => doImport(paste)}>{t('ws.hk.import_json')}</Btn></details>
    </>
  );
}

function Platform({ api, hk }) {
  const t = api.t;
  const live = (id) => { const k = hk.keyOf(id); return k ? formatCombo(k, 'win') : ''; };
  return (
    <>
      <table className="c4-table" data-testid="f28-platform" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ textAlign: 'start', color: '#8A8264', fontSize: 10.5 }}><th>{t('ws.hk.h_spider')}</th><th>{t('ws.hk.h_action')}</th><th>{t('ws.hk.ph_win')}</th><th>{t('ws.hk.ph_mac')}</th><th>{t('ws.hk.ph_browser')}</th><th>{t('ws.hk.ph_here')}</th></tr></thead>
        <tbody>
          {PLATFORM_ROWS.map(r => (
            <tr key={r.spider} data-testid={'f28-pf-' + r.spider} style={{ borderTop: '1px solid #EAE0CC' }}>
              <td><code>{r.spider}</code></td><td>{t('ws.hk.s_' + r.action)}</td><td><code>{formatCombo(r.spider, 'win')}</code></td><td><code>{formatCombo(r.spider, 'mac')}</code></td>
              <td>{t('ws.hk.takes_' + r.takes)}</td>
              <td>{r.how === 'intercepted' ? t('ws.hk.how_intercepted') : r.how === 'alt' ? t('ws.hk.how_alt', { key: live(r.ref) }) : t('ws.hk.how_na')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="c4-muted" style={{ fontSize: 11 }}>{t('ws.hk.plat_note')}</div>
    </>
  );
}

function Registry({ api, hk }) {
  const t = api.t, cov = coverage(), all = hk.list(), cons = hk.conflicts();
  const nas = COMMANDS.filter(c => c.na);
  const label = (id) => { const d = hk.get(id); return d ? labelOf(t, d) : id; };
  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} data-testid="f28-coverage">
        <Chip kind="good" testid="f28-cov-total">{t('ws.hk.cov_total', { n: cov.total })}</Chip>
        <Chip kind="good" testid="f28-cov-handler">{t('ws.hk.cov_handler', { n: cov.withHandler })}</Chip>
        <Chip kind="warn" testid="f28-cov-na">{t('ws.hk.cov_na', { n: cov.notAvailable })}</Chip>
        <Chip testid="f28-cov-windows">{t('ws.hk.cov_windows', { n: api.app.wsFeatures().length })}</Chip>
        <Chip testid="f28-cov-keys">{t('ws.hk.cov_keys', { n: all.filter(d => d.bound).length, c: cons.length })}</Chip>
      </div>
      <Sec title={t('ws.hk.na_h')} testid="f28-na">
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>{nas.map(c => <li key={c.id}><b>{t('ws.cmd.' + c.id.replace(/[.-]/g, '_'))}</b>: {t(c.na)}</li>)}</ul>
      </Sec>
      <Sec title={t('ws.hk.conflicts_h')} testid="f28-conflicts">
        {cons.length ? <ul style={{ margin: 0, paddingInlineStart: 18 }}>{cons.map(c => <li key={c.combo} data-testid={'f28-con-' + c.combo}><code>{formatCombo(c.combo)}</code>: {c.ids.map(label).join(' / ')}{(() => { const n = all.find(d => c.ids.includes(d.id) && d.note); return n ? <span className="c4-muted"> ({t(n.note)})</span> : null; })()}</li>)}</ul> : <div className="c4-muted">{t('ws.hk.no_conflicts')}</div>}
      </Sec>
      <div className="c4-muted" style={{ fontSize: 11 }}>{t('ws.hk.cov_test')}</div>
    </>
  );
}

export default function F28Window({ api, props }) {
  useLocale();
  const t = api.t, hk = useRegistry();
  const [tab, setTab] = useState((props && props.tab) || 'sheet'), [q, setQ] = useState((props && props.q) || '');
  const [plat, setPlat] = useState(detectPlatform());
  const tabs = ['sheet', 'keyboard', 'platform', 'registry', 'api'].map(v => ({ v, label: t('ws.hk.tab_' + v) }));
  return (
    <div className="c4" data-testid="f28" data-ctx="F28" style={{ height: '100%' }}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.hk.title')}</span>
        <span className="c4-grow" />
        <Btn kind="primary" testid="f28-open-palette" onClick={() => api.palette.open()}>{t('ws.hk.open_palette')} <span className="c4-key">{formatCombo(hk.keyOf('view.palette') || 'Ctrl+K', plat)}</span></Btn>
      </div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'sheet' ? <Sheet api={api} hk={hk} q={q} setQ={setQ} plat={plat} setPlat={setPlat} /> : null}
        {tab === 'keyboard' ? <Keyboard api={api} hk={hk} plat={plat} /> : null}
        {tab === 'platform' ? <Platform api={api} hk={hk} /> : null}
        {tab === 'registry' ? <Registry api={api} hk={hk} /> : null}
        {tab === 'api' ? (
          <Sec title={t('ws.hk.api_h')} testid="f28-api">
            <p>{t('ws.hk.api_text')}</p>
            <Btn kind="primary" testid="f28-api-open" onClick={() => api.open('F38', { section: 'schema' })}>{t('ws.hk.api_open')}</Btn>
            <div className="c4-muted" style={{ marginTop: 8 }}>{t('ws.hk.help_menu_note')}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
