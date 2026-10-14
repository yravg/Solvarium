// A-04 F13 tab "Import from text" (the F4 key): paste lines, pick the separator, see each line checked with its reason, import the valid ones as ONE undo step.
// Rules and parsing: logic/importLines.js (the cell rules of F09). A viewer can open the dialog; Import is off with the reason as text.
import React from 'react';
import { parseImport, splitLines, MAX_LINES } from '../logic/importLines.js';
import { Btn, Chip, Sec } from './c07kit.jsx';

const BIG = 80; // above this many lines the check runs after a short pause and the dialog says "Reading N lines ..."
const SEPS = ['tab', 'semicolon', 'comma'];
const SAMPLE = '1.7.1\tAbutment A backfill\t6\n1.7.2\tAbutment B backfill\t6\n1.8.1\tSurfacing\t8';

export default function F13Text({ api }) {
  const T = React.useCallback((k, v) => api.t('ws.uia.' + k, v), [api]);
  const [text, setText] = React.useState('');
  const [sep, setSep] = React.useState('tab');
  const [header, setHeader] = React.useState(false);
  const [res, setRes] = React.useState(null);
  const [busy, setBusy] = React.useState(0); // lines being read
  const project = api.project(), ro = api.role() === 'viewer';
  const count = text.trim() ? splitLines(text, sep, header).length : 0;
  const E = api.engine(); // stable; api itself may be a new object per render, so it stays out of the effect deps
  React.useEffect(() => {
    if (!count || !project) { setRes(null); setBusy(0); return undefined; }
    setBusy(count);
    const h = setTimeout(() => { setRes(parseImport(project, text, { sep, header, ctx: { E } })); setBusy(0); }, count > BIG ? 60 : 0);
    return () => clearTimeout(h);
  }, [text, sep, header, project, count, E]);

  const bad = res ? res.rows.filter(r => !r.ok) : [];
  const ready = res ? res.ready : 0;
  const why = !project ? T('a4_nopj') : ro ? T('a4_viewer') : res && res.tooMany ? T('a4_many', { n: MAX_LINES }) : !count ? T('a4_empty') : busy ? T('a4_reading', { n: busy }) : !ready ? T('a4_off') : '';
  const doImport = () => {
    if (!res || !ready || ro) return;
    const r = api.commit(res.project, T('a4_label', { n: ready }));
    if (!r || !r.ok) { api.toast((r && r.error) || T('a4_off')); return; }
    api.toast(T('a4_done', { n: ready })); api.log('import', T('a4_title'), ready + '');
    setText('');
  };
  return (
    <Sec title={T('a4_title')} testid="f13t">
      <label className="c7-lab" htmlFor="f13t-in">{T('a4_paste')}</label>
      <textarea id="f13t-in" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={SAMPLE} spellCheck={false} data-testid="f13t-in" />
      <div className="c7-row">
        <label className="c7-lab">{T('a4_sep')}
          <select value={sep} onChange={e => setSep(e.target.value)} data-testid="f13t-sep">{SEPS.map(s => <option key={s} value={s}>{T('a4_sep_' + s)}</option>)}</select>
        </label>
        <label className="c7-chk"><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)} data-testid="f13t-header" /> {T('a4_header')}</label>
      </div>
      <div className="c7-note">{T('a4_note')}</div>
      {res && !res.tooMany && !busy ? (
        <div className="c7-scroll" style={{ maxHeight: 280 }}>
          <table className="c7-tbl" data-testid="f13t-tbl">
            <thead><tr><th className="n">{T('a4_c_line')}</th><th>{T('a4_c_id')}</th><th>{T('a4_c_name')}</th><th className="n">{T('a4_c_dur')}</th><th>{T('a4_c_check')}</th></tr></thead>
            <tbody>{res.rows.map(r => (
              <tr key={r.line} data-testid={'f13t-row-' + r.line} data-ok={r.ok ? '1' : '0'}>
                <td className="n">{r.line}</td><td className="c7-mono">{r.id}</td><td>{r.name}</td><td className="n">{r.dur}</td>
                <td data-testid={'f13t-chk-' + r.line}>{r.ok ? <Chip kind="good"><span aria-hidden="true">✓ </span>{T('a4_ok')}</Chip> : <Chip kind="bad"><span aria-hidden="true">✕ </span>{r.error}</Chip>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : null}
      {bad.length ? <div className="c7-errbox" role="alert" data-testid="f13t-bad"><span aria-hidden="true">✕ </span>{bad.length === 1 ? T('a4_bad', { n: bad[0].line }) : T('a4_bads', { n: bad.length })}</div> : null}
      {why ? <div className="c7-note" id="f13t-why" data-testid="f13t-why">{why}</div> : null}
      {busy ? <progress aria-label={why} style={{ width: '100%' }} data-testid="f13t-progress" /> : null}
      <div className="c7-row" style={{ justifyContent: 'flex-end' }}>
        <span className="c7-note" role="status" data-testid="f13t-status">{res && !busy && !res.tooMany ? T('a4_ready', { n: ready, m: res.rows.length }) : ''}</span>
        <Btn onClick={() => setText('')} disabled={!text} data-testid="f13t-cancel">{T('a4_cancel')}</Btn>
        <Btn kind="primary" onClick={doImport} disabled={!!why} aria-describedby={why ? 'f13t-why' : undefined} data-testid="f13t-import">{ready === 0 ? T('a4_import_none') : ready === 1 ? T('a4_import_one') : T('a4_import', { n: ready })}</Btn>
      </div>
    </Sec>
  );
}
