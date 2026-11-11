// F100 Execute script (board S-05): the two small dialogs of Action > Script - Execute script from file and Execute script from project. Neither has a log of its own: Run opens F71 with
// the script and runs it there, so the output is F71's run panel (proposal, Accept, Undo). Logic in logic/scriptRun.js. Opened with props { dlg: 'file' | 'project' }.
import React from 'react';
import { Chip, Btn, Callout, lead, useRev } from './c07kit.jsx';
import * as S from '../logic/scriptRun.js';

const Note = ({ kind = 'info', id, children }) => <Callout kind={kind} testid={id}>{typeof children === 'string' ? lead(children) : children}</Callout>;
const boldName = (s, name) => { const i = s.indexOf(name); return i < 0 ? s : <>{s.slice(0, i)}<b>{name}</b>{s.slice(i + name.length)}</>; };
const day = (at) => (at ? new Date(String(at).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }) : '');

function Mode({ now, setNow, t }) {
  return (
    <div className="c7-lab" data-testid="xs-mode">
      <span className="c7-seg" role="radiogroup" aria-label={t('mode_label')}>
        <label><input type="radio" name="xs-mode" checked={!now} onChange={() => setNow(false)} data-testid="xs-mode-prop" />{t('mode_prop')}</label>
        <label><input type="radio" name="xs-mode" checked={now} onChange={() => setNow(true)} data-testid="xs-mode-now" />{t('mode_now')}</label>
      </span>
      <span className="c7-note" data-testid="xs-mode-note">{t(now ? 'mode_now_note' : 'mode_prop_note')}</span>
    </div>
  );
}

/** what the script is made of, in the words of the mock: implemented / not, the stop, shortened commands, problems found before the run */
function Check({ m, t }) {
  const bad = m.stops.length, ok = m.count - bad; // a command the registry does not know stops the run like an unsupported one
  const first = m.problems[0];
  return (
    <div data-testid="xs-check">
      <Note id="xs-check-line">{!m.count ? t('chk_empty') : bad ? t('chk_stop', { n: m.count, ok, bad, list: m.stops.map(u => u.name + ': ' + (u.note || t('chk_nolist'))).join('; ') }) : t('chk_all', { n: m.count })}</Note>
      {m.stubs ? <div className="c7-note" data-testid="xs-check-stub">{t('chk_stub', { n: m.stubs })}</div> : null}
      {first ? <Note kind="warn" id="xs-check-problem">{t('chk_problem', { line: first.line, msg: first.message })}</Note> : null}
    </div>
  );
}

function FileDialog({ api, t, role, close }) {
  const pick = React.useRef(null), [file, setFile] = React.useState(null), [now, setNow] = React.useState(false), [err, setErr] = React.useState('');
  const take = async (list) => {
    const f = list && list[0]; if (!f) return;
    const r = await S.readCheck(f); setErr(r.ok ? '' : r.error); setFile(r.ok ? r : null);
  };
  const m = file ? S.scriptModel(file.text) : null, why = !file ? t('run_off') : !S.canRun(role, m.needs) ? t('run_role', { r: m.needs, me: role }) : '';
  const go = (what) => { close(); api.open('F71', what === 'run' ? { run: { text: file.text, name: file.name, now }, nonce: Date.now() } : { insert: file.text, insertName: file.name, nonce: Date.now() }); };
  return (
    <div data-testid="xs-file">
      <div className="c7-row">
        <Btn onClick={() => pick.current && pick.current.click()} data-testid="xs-file-pick">{t('choose')}</Btn>
        <input ref={pick} type="file" accept={S.FILE_ACCEPT} style={{ display: 'none' }} aria-label={t('choose')} data-testid="xs-file-input" onChange={e => { take(e.target.files); e.target.value = ''; }} />
        <span className="c7-mono" data-testid="xs-file-name">{file ? file.name : t('no_file')}</span>
        {file ? <Chip kind="na" testid="xs-file-size">{t('size_kb', { kb: file.kb })}</Chip> : null}
      </div>
      {err ? <Note kind="bad" id="xs-err">{t('err_h') + ' ' + t(err === 'large' ? 'err_large' : 'err_bin')}</Note> : null}
      {file ? (
        <>
          <div data-testid="xs-preview-sec"><div className="c7-note" style={{ padding: '8px 2px 4px' }}>{t('preview')}</div><pre className="c7-code lt" style={{ margin: 0, maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap' }} tabIndex={0} aria-label={t('preview')} data-testid="xs-preview">{file.text}</pre></div>
          <Check m={m} t={t} />
          <div className="c7-row"><Chip kind={S.canRun(role, m.needs) ? 'na' : 'warn'} testid="xs-needs">{t('needs', { r: m.needs })}</Chip></div>
        </>
      ) : null}
      <Mode now={now} setNow={setNow} t={t} />
      <div className="c7-row" style={{ marginTop: 10 }}>
        <Btn kind="primary" onClick={() => go('run')} disabled={!!why} title={why || undefined} data-testid="xs-run">{t('run')}</Btn>
        <Btn onClick={() => go('edit')} disabled={!file} data-testid="xs-editor">{t('open_editor')}</Btn>
        <Btn onClick={close} data-testid="xs-cancel">{t('cancel')}</Btn>
      </div>
      {why ? <div className="c7-note" data-testid="xs-why">{why}</div> : null}
    </div>
  );
}

function ProjectDialog({ api, t, role, close }) {
  useRev(api);
  const pf = api.prefs('F71'), rows = S.libraryRows(S.libraryOf(api), role), [sel, setSel] = React.useState(''), [now, setNow] = React.useState(false);
  const cur = rows.find(r => r.id === sel) || null, why = !cur ? t('run_off') : !cur.canRun ? t('run_role', { r: cur.needs, me: role }) : '';
  const setFav = () => { const nx = cur.fav ? '' : cur.id; pf.set('fav', nx); api.app.setState(s => ({ editRev: (s.editRev | 0) + 1 })); api.toast(nx ? t('fav_set', { name: cur.name }) : t('fav_clear')); };
  if (!rows.length) {
    return (
      <div data-testid="xs-proj">
        <Note id="xs-empty">{t('empty')}</Note>
        <div className="c7-row" style={{ marginTop: 10 }}>
          <Btn kind="primary" onClick={() => { close(); api.open('F71', { blank: true, nonce: Date.now() }); }} disabled={role === 'viewer'} data-testid="xs-new">{t('new_btn')}</Btn>
          <Btn onClick={close} data-testid="xs-cancel">{t('cancel')}</Btn>
        </div>
      </div>
    );
  }
  return (
    <div data-testid="xs-proj">
      <div className="c7-note">{t('lib_hint')}</div>
      <div className="c7-scroll">
        <table className="c7-tbl" data-testid="xs-table"><caption className="c7-vh">{t('lib_table')}</caption>
          <thead><tr><th scope="col" style={{ width: 28 }}><span className="c7-vh">{t('c_fav')}</span></th><th scope="col">{t('c_script')}</th><th scope="col">{t('c_needs')}</th><th scope="col">{t('c_last')}</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id} className={'click' + (r.id === sel ? ' sel' : '')} aria-selected={r.id === sel} onClick={() => setSel(r.id)} data-testid={'xs-row-' + r.id} tabIndex={0} onKeyDown={keyActivate(() => setSel(r.id))}>
              <td aria-hidden="true" data-testid={'xs-star-' + r.id}>{r.fav ? '★' : ''}</td>
              <th scope="row" className="c7-rowh"><button type="button" className="c7-mono" style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }} aria-pressed={r.id === sel} onClick={() => setSel(r.id)} data-testid={'xs-pick-' + r.id}>{r.name}</button>{r.fav ? <span className="c7-vh">{' (' + t('c_fav') + ')'}</span> : null}</th>
              <td className={r.canRun ? '' : 'c7-note'}>{r.needs}</td>
              <td>{r.lastAt ? t('last', { d: day(r.lastAt), e: r.lastExit }) : t('never')}</td>
            </tr>))}
          </tbody>
        </table>
      </div>
      <div className="c7-sec" role="status" data-testid="xs-sel">{cur ? boldName(t('sel', { name: cur.name, kind: t(cur.writes ? 'k_writes' : 'k_reads'), n: cur.count }), cur.name) : t('sel_none')}</div>
      <Mode now={now} setNow={setNow} t={t} />
      <div className="c7-row" style={{ marginTop: 10 }}>
        <Btn kind="primary" onClick={() => { close(); api.open('F71', { run: { script: cur.id, now }, nonce: Date.now() }); }} disabled={!!why} title={why || undefined} data-testid="xs-run">{t('run')}</Btn>
        <Btn onClick={setFav} disabled={!cur} data-testid="xs-fav">{cur && cur.fav ? t('unset_fav') : t('set_fav')}</Btn>
        <Btn onClick={close} data-testid="xs-cancel">{t('cancel')}</Btn>
      </div>
      {why ? <div className="c7-note" data-testid="xs-why">{why}</div> : null}
    </div>
  );
}

export default function F100Window({ api, props }) {
  const t = React.useCallback((k, v) => api.t('ws.s5.' + k, v), [api]);
  useRev(api);
  const dlg = props && props.dlg === 'project' ? 'project' : 'file', role = api.role(), close = () => api.close('F100');
  return (
    <div className="c7" data-testid="xs" data-dlg={dlg}>
      <div className="c7-head"><span className="c7-title" data-testid="xs-title">{t(dlg === 'project' ? 'title_proj' : 'title_file')}</span></div>
      <div className="c7-main" style={{ padding: 12 }}>
        {role === 'viewer' ? <Note kind="warn lock" id="xs-lock">{t('lock')}</Note> : null}
        {dlg === 'project' ? <ProjectDialog api={api} t={t} role={role} close={close} key="p" /> : <FileDialog api={api} t={t} role={role} close={close} key="f" />}
      </div>
    </div>
  );
}
