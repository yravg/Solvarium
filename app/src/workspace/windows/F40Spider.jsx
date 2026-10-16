// F40 Workspace options, the Spider pages Primary / Additional / Column names / New projects and documents (help wave E4).
// Logic: logic/wsSpiderOptions.js (options) and logic/columnNames.js (the 14 bracket tokens). Strings: i18n/ws/e4.js (ws.e4.*).
// Values: api.prefs('F40') key 'spider' (one object) and 'colNames'; Autosave and Undo depth are written to the Undo and saving preferences (logic/savePrefs.js).
import React from 'react';
import * as SO from '../logic/wsSpiderOptions.js';
import * as CN from '../logic/columnNames.js';
import { readPrefs, writePrefs } from '../logic/savePrefs.js';
import { setTextFilter } from '../../i18n/index.js';
import { Chip, Btn, Sec, Check, Radio, Num, Sel, Txt } from './c12kit.jsx';

const PAGES = ['primary', 'additional', 'colnames', 'newdocs'];
const LISTS = {
  dateDelim: [['.', 'dl_point'], ['/', 'dl_slash'], ['-', 'dl_hyphen']], timeDelim: [[':', 'dl_colon'], ['.', 'dl_point']],
  dateOrder: [['dmy', 'od_dmy'], ['mdy', 'od_mdy'], ['ymd', 'od_ymd']], spreadsheet: [['excel', 'ss_excel'], ['calc', 'ss_calc']], newDateFmt: [['d', 'nd_d'], ['h:mm', 'nd_min'], ['h:mm:ss', 'nd_sec']],
};
const PORTS = ['apiPort', 'chatPort'], TEXTS = ['tempFolder', 'newLayout', 'serverIp'];

export default function Spider({ api, refresh }) {
  const h = (k, v) => api.t('ws.e4.' + k, v), P = React.useMemo(() => api.prefs('F40'), [api]);
  const [page, setPage] = React.useState('primary');
  const [vals, setVals] = React.useState(() => {
    const o = SO.readAll(P.get), sp = readPrefs(localStorage);
    return { ...o, autosaveMin: Math.round(sp.autoSec / 6) / 10, undoDepth: Math.min(1000, sp.undoSteps) }; // the saving preferences are the one truth for these two
  });
  const [names, setNames] = React.useState(() => CN.normNames(P.get('colNames', {})));
  const set = (k, v) => {
    const n = SO.norm(k, v);
    setVals(c => ({ ...c, [k]: n }));
    if (SO.OPTS[k].via === 'bridge') writePrefs(localStorage, k === 'autosaveMin' ? { autoSec: Math.round(n * 60) } : { undoSteps: n });
    else P.set('spider', { ...(P.get('spider', {}) || {}), [k]: n });
    if (refresh) refresh();
  };
  const setName = (key, v) => {
    const next = CN.normNames({ ...names, [key]: v });
    setNames(next); P.set('colNames', next); setTextFilter(CN.filterFor(next)); if (refresh) refresh();
  };
  const resetNames = () => { setNames({}); P.set('colNames', {}); setTextFilter(null); if (refresh) refresh(); };
  const ctl = (k) => {
    const o = SO.OPTS[k], lb = h('o_' + k), tid = 'f40-sp-' + k;
    if (LISTS[k]) return <Sel label={lb} value={vals[k]} testid={tid} options={LISTS[k].map(([v, l]) => ({ v, label: h(l) }))} onChange={v => set(k, v)} />;
    if (k === 'notifText') return <textarea aria-label={lb} value={vals[k]} rows={2} maxLength={600} onChange={e => set(k, e.target.value)} data-testid={tid} style={{ width: 260 }} />;
    if (typeof o.def === 'boolean') return <Check checked={vals[k]} testid={tid} onChange={v => set(k, v)} label={lb} />;
    if (typeof o.def === 'number') return <Num label={lb} value={vals[k]} min={k === 'autosaveMin' ? 0.2 : PORTS.includes(k) ? 1024 : k === 'undoDepth' ? 1 : 0} max={k === 'autosaveMin' ? 10 : PORTS.includes(k) ? 65535 : k === 'undoDepth' ? 1000 : 50} step={k === 'autosaveMin' ? 0.1 : 1} width={90} testid={tid} onChange={v => set(k, v)} />;
    return <Txt label={lb} value={vals[k]} width={TEXTS.includes(k) ? 220 : 160} testid={tid} onChange={v => set(k, v)} />;
  };
  const frames = (pg) => [...new Set(SO.KEYS.filter(k => SO.OPTS[k].page === pg).map(k => SO.OPTS[k].frame))];
  const today = '2021-03-07', pd = SO.parseTypedDate('7_3_21_15', vals);
  const marks = SO.changed(vals).length + Object.keys(names).length;
  return (
    <Sec title={h('sp_title')} testid="f40-spider" right={<Btn data-testid="f40-sp-reset" disabled={!marks} onClick={() => { SO.KEYS.forEach(k => set(k, SO.OPTS[k].def)); resetNames(); }}>{h('sp_reset_all')}</Btn>}>
      <div className="c4-note">{h('sp_note')}</div>
      <Radio testid="f40-sp-page" value={page} onChange={setPage} options={PAGES.map(v => ({ v, label: h('pg_' + v) }))} />
      {page === 'colnames' ? (
        <div data-testid="f40-colnames">
          <div className="c4-note" style={{ margin: '6px 0' }}>{h('cn_note')}</div>
          {CN.FRAMES.map(f => (
            <div key={f} style={{ marginBottom: 6 }}>
              <b>{h('cn_' + f)}</b>
              {CN.TOKENS.filter(t => t.frame === f).map(t => (
                <div key={t.key} className="c4-row" data-testid={'f40-cn-row-' + t.key}>
                  <Txt label={t.def} value={names[t.key] || t.def} width={170} testid={'f40-cn-' + t.key} onChange={v => setName(t.key, v)} />
                  <span className="c4-note" style={{ flex: 1 }}>{h('cn_' + t.key)}</span>
                  {names[t.key] ? <Chip kind="warn">{h('cn_default', { w: t.def })}</Chip> : null}
                </div>
              ))}
            </div>
          ))}
          <Btn data-testid="f40-cn-reset" disabled={!Object.keys(names).length} onClick={resetNames}>{h('sp_reset_all')}</Btn>
          <div className="c4-note" data-testid="f40-cn-preview" style={{ marginTop: 6 }}>{h('cn_preview', { a: CN.applyNames('Volume [Remaining] / Volume [Actual] / Cost [Cumulative]', names) })}</div>
        </div>
      ) : (
        <table className="c4-tbl" data-testid={'f40-sp-' + page}>
          <tbody>
            {frames(page).map(fr => (
              <React.Fragment key={fr}>
                <tr><th colSpan={3}>{h('fr_' + fr)}</th></tr>
                {SO.KEYS.filter(k => SO.OPTS[k].page === page && SO.OPTS[k].frame === fr).map(k => (
                  <tr key={k} data-testid={'f40-sp-row-' + k}>
                    <td>{SO.OPTS[k].via === 'na' || typeof SO.OPTS[k].def !== 'boolean' ? <b>{h('o_' + k)}</b> : ctl(k)}</td>
                    <td>{SO.OPTS[k].via === 'na' ? <span className="c4-note" data-testid={'f40-sp-why-' + k}>{h('why_' + k)}</span> : typeof SO.OPTS[k].def === 'boolean' ? null : ctl(k)}</td>
                    <td><Chip kind={SO.OPTS[k].via === 'stored' || SO.OPTS[k].via === 'na' ? 'na' : 'good'} testid={'f40-sp-via-' + k}>{h('via_' + SO.OPTS[k].via)}</Chip></td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
      {page === 'additional' ? <div className="c4-note" data-testid="f40-sp-datepreview">{h('sp_date_preview', { d: SO.dateWithOptions(today, vals), t: SO.timeWithOptions(15, 0, vals), p: pd ? SO.dateWithOptions(pd.iso, vals) + ' ' + pd.time : h('sp_bad_date') })}</div> : null}
      {page === 'newdocs' ? <div className="c4-note">{h('sp_layout_note')}</div> : null}
    </Sec>
  );
}
