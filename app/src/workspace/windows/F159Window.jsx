// F159 Export center (XLG-235, board 24): every writer of the add-in in one list (logic/exportCenter.js WRITERS), what it writes, when it last ran, and
// the recent files of this schedule (the audit log's 'export' rows, kept 90 days in this view). A writer is run through the app's own export
// (exportMenuItems), the F116 report writers (saveReport on the same model), or by opening the window that writes it; nothing is re-implemented.
import React from 'react';
import { useAppRev, Btn } from './c08kit.jsx';
import { createAuditLog } from '../../projects/auditLog.js';
import { WRITERS, GROUPS, KEEP_DAYS, exportRuns, lastRuns, writerOf, sizeText, whenText } from '../logic/exportCenter.js';
import { TYPES, offReason, reportModelFor, reportBase } from '../logic/xlgReport.js';
import { saveReport } from './F116Window.jsx';
import { addStrings } from '../../i18n/index.js';
import xlgrep from '../../i18n/ws/xlgrep.json' with { type: 'json' };
addStrings(xlgrep);

const LINE = '1px solid #D4D4D4', MUTED = { fontSize: 11, color: 'var(--muted)' };
const ROW = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '6px 0', borderBottom: LINE };
const badge = { fontSize: 10, fontWeight: 700, padding: '1px 5px', border: LINE, borderRadius: 3, background: 'var(--card)', minWidth: 34, textAlign: 'center' };

export default function F159Window({ api, props: given }) {
  const props = given || {}, t = api.t, app = api.app, rev = useAppRev(api);
  const [tick, setTick] = React.useState(0), [repType, setRepType] = React.useState('health'), [msg, setMsg] = React.useState(null);
  const project = app.histProjectKey ? app.histProjectKey() : null;
  const runs = React.useMemo(() => exportRuns(createAuditLog().list(), Date.now(), { project }), [rev, tick, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = lastRuns(runs), menu = app.exportMenuItems ? app.exportMenuItems() : [];

  const run = (w) => {
    try {
      if (w.feature) { api.open(w.feature, w.cmd ? { cmd: w.cmd } : undefined); return; }
      if (w.report) {
        const model = reportModelFor(app, api.cpm(), repType, t('ws.xlgrep.open'));
        if (!model) { setMsg({ err: true, text: t(offReason(app, repType) || 'ws.xlgrep.unsolved') }); return; }
        setMsg({ text: t('ws.xlgrep.saved', { name: saveReport(api, model, w.report, reportBase(app, repType)) }) });
      } else {
        const item = menu.find(i => i.key === w.menu);
        if (item) { item.onClick(); setMsg({ text: t('ws.xlgrep.w_' + w.key) }); }
      }
    } catch (e) { setMsg({ err: true, text: String((e && e.message) || e) }); }
    setTick(n => n + 1);
  };
  const action = (w, testid) => (w.feature
    ? <Btn onClick={() => run(w)} data-testid={testid}>{t('ws.xlgrep.open_win')}</Btn>
    : <Btn kind="primary" onClick={() => run(w)} disabled={!!w.menu && !menu.some(i => i.key === w.menu)} data-testid={testid}>{t('ws.xlgrep.download')}</Btn>);

  return (
    <div className="c4" data-testid="f159" data-help="F159" style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', overflow: 'auto', ...(props.inHost ? { padding: 0 } : null) }}>
      <p style={{ ...MUTED, margin: 0 }}>{t('ws.xlgrep.ex_note')}</p>
      {msg ? <div role={msg.err ? 'alert' : 'status'} data-testid="f159-msg" style={{ fontSize: 12, color: msg.err ? '#9B2C1F' : undefined }}>{msg.text}</div> : null}
      <section aria-labelledby="f159-recent">
        <h3 id="f159-recent" style={{ fontSize: 12, margin: '0 0 4px' }}>{t('ws.xlgrep.recent', { d: KEEP_DAYS })}</h3>
        {!runs.length ? <p style={MUTED} data-testid="f159-no-recent">{t('ws.xlgrep.no_recent', { d: KEEP_DAYS })}</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflow: 'auto' }} data-testid="f159-recent">
            {runs.slice(0, 50).map((r, i) => { const w = writerOf(r.name); return (
              <li key={r.at + r.name + i} style={ROW}>
                <span style={badge}>{r.format || '—'}</span>
                <span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere', fontSize: 12 }}><b>{r.name}</b><br /><span style={MUTED}>{t('ws.xlgrep.by', { size: sizeText(r.bytes) || '—', user: r.user, when: whenText(r.at) })}</span></span>
                {w ? action(w, 'f159-again-' + i) : null}
              </li>); })}
          </ul>)}
      </section>
      <section aria-labelledby="f159-writers" style={{ display: 'grid', gap: 8 }}>
        <h3 id="f159-writers" style={{ fontSize: 12, margin: 0 }}>{t('ws.xlgrep.writers')}</h3>
        {GROUPS.map(g => (
          <fieldset key={g} style={{ border: LINE, borderRadius: 6, padding: '4px 10px', margin: 0 }} data-testid={'f159-group-' + g}>
            <legend style={{ fontSize: 11, fontWeight: 700 }}>{t('ws.xlgrep.g_' + g)}</legend>
            {g === 'documents' ? (
              <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{t('ws.xlgrep.rep_type')}
                <select value={repType} onChange={(e) => setRepType(e.target.value)} data-testid="f159-reptype">
                  {TYPES.map(k => <option key={k} value={k} disabled={!!offReason(app, k)}>{t('ws.xlgrep.t_' + k)}</option>)}
                </select>
              </label>) : null}
            {WRITERS.filter(w => w.group === g).map(w => { const l = last.get(w.key); return (
              <div key={w.key} style={ROW} data-testid={'f159-w-' + w.key}>
                <span style={{ flex: '1 1 220px', minWidth: 0, fontSize: 12 }}><b>{t('ws.xlgrep.w_' + w.key)}</b><br /><span style={MUTED}>{t('ws.xlgrep.wd_' + w.key)}</span></span>
                <span style={{ ...MUTED, flex: '0 1 140px' }}>{w.match ? (l ? t('ws.xlgrep.last', { when: whenText(l.at) }) : t('ws.xlgrep.never')) : ''}</span>
                {action(w, 'f159-run-' + w.key)}
              </div>); })}
          </fieldset>))}
      </section>
    </div>
  );
}
