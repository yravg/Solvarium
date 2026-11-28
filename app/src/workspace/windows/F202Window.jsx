import React from 'react'; // F202 Files (HOD-021, board HM21): granted folders of this computer; a schedule goes to the import check
import { tr, addStrings } from '../../i18n/index.js';
import home from '../../i18n/ws/home.js';
import { G } from '../shell/glyphs.jsx';
import { FILE_FILTERS, fileKindOf, fileMatches } from '../logic/homeWorkTabs.js';
import { ACCEPT } from '../logic/homeDrop.js';
import { useDesk, deskJson } from '../../views/homeDesk.js';

addStrings(home);
const KB = (n) => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
const BADGE = { schedule: 'SCH', excel: 'XLS', pdf: 'PDF', doc: 'DOC', other: 'FILE' };
const canImport = (name) => ACCEPT.includes((/\.[a-z0-9]+$/i.exec(name) || [''])[0].toLowerCase());

export default function F202Window({ api }) {
  const app = api.app, desk = useDesk();
  const [grants, setGrants] = React.useState(null), [dir, setDir] = React.useState(null), [list, setList] = React.useState(null);
  const [filter, setFilter] = React.useState('all'), [err, setErr] = React.useState(''), [busy, setBusy] = React.useState('');
  const open = (p) => { setErr(''); deskJson('/api/fs/list?path=' + encodeURIComponent(p)).then(j => { setDir(j.path); setList(j); }).catch(e => setErr(e.message)); };
  React.useEffect(() => {
    if (!desk.local) return;
    deskJson('/api/fs/grants').then(j => { setGrants(j.grants); const first = j.grants.find(g => g.ok); if (first) open(first.path); }).catch(e => setErr(e.message));
  }, [desk.local]); // eslint-disable-line react-hooks/exhaustive-deps
  if (desk.status !== null && !desk.local) return <div className="f202" data-testid="f202"><p className="f202-em" data-testid="f202-local-only">{tr('ws.home.od.files_local_only')}</p></div>;
  if (!grants) return <div className="f202" data-testid="f202"><p className="f202-em">{err || tr('ws.home.od.mcp_loading')}</p></div>;
  if (!grants.length) return <div className="f202" data-testid="f202"><p className="f202-em" data-testid="f202-none">{tr('ws.home.od.files_none')}</p></div>;
  const root = list && list.root, up = dir && root && dir !== root ? dir.slice(0, Math.max(dir.lastIndexOf('/'), dir.lastIndexOf('\\'))) : null;
  const rows = list ? list.entries.filter(e => e.dir || fileMatches(filter, e.name)) : [];
  const counts = Object.fromEntries(FILE_FILTERS.map(f => [f, list ? list.entries.filter(e => !e.dir && fileMatches(f, e.name)).length : 0]));
  const importIt = (e) => {
    const p = dir + (dir.includes('\\') ? '\\' : '/') + e.name;
    setBusy(e.name); setErr('');
    fetch('/api/fs/read?path=' + encodeURIComponent(p)).then(r => (r.ok ? r.blob() : r.json().then(j => { throw new Error(j.error || 'HTTP ' + r.status); })))
      .then(b => { app.importFile(new File([b], e.name, { lastModified: e.mtime }), { preview: true, toProject: true }); app.setState({ tab: 'home', menu: null }); })
      .catch(x => setErr(x.message)).finally(() => setBusy(''));
  };
  return (
    <div className="f202" data-testid="f202">
      <div className="f202-roots" role="group" aria-label={tr('ws.home.od.folders_title')}>
        {grants.map(g => <button key={g.path} type="button" className={'f202-root' + (root === g.path ? ' on' : '')} aria-pressed={root === g.path} disabled={!g.ok} title={g.path} data-testid="f202-root" onClick={() => open(g.path)}><G n="folder" s={13} />{g.name}</button>)}
      </div>
      <div className="f202-filt" role="group" aria-label={tr('ws.home.od.files_filter')}>
        {FILE_FILTERS.map(f => <button key={f} type="button" aria-pressed={filter === f} data-testid={'f202-filter-' + f} onClick={() => setFilter(f)}>{tr('ws.home.od.filter_' + f)} ({counts[f]})</button>)}
      </div>
      {dir ? <p className="f202-path" title={dir} data-testid="f202-path">{up ? <button type="button" className="home-lnk" data-testid="f202-up" onClick={() => open(up)}><G n="chevl" s={12} />{tr('ws.home.od.files_up')}</button> : null}<span>{dir}</span></p> : null}
      <ul className="f202-ls" data-testid="f202-list">
        {rows.map(e => (
          <li key={e.name} data-testid={e.dir ? 'f202-dir' : 'f202-file'}>
            {e.dir ? <button type="button" className="f202-row" onClick={() => open(dir + (dir.includes('\\') ? '\\' : '/') + e.name)}><G n="folder" s={14} /><b>{e.name}</b></button> : (
              <span className="f202-row"><i className="f202-k">{BADGE[fileKindOf(e.name)]}</i><b title={e.name}>{e.name}</b><span className="f202-mu">{KB(e.size)}</span>
                {canImport(e.name) ? <button type="button" className="home-strip-btn" disabled={!!busy} data-testid="f202-import" onClick={() => importIt(e)}>{busy === e.name ? '...' : tr('ws.home.od.files_import')}</button> : null}</span>)}
          </li>))}
        {list && !rows.length ? <li className="f202-em">{tr('ws.home.od.files_empty')}</li> : null}
        {list && list.more ? <li className="f202-em">{tr('ws.home.od.files_more', { n: list.more })}</li> : null}
      </ul>
      {err ? <p className="hc-desk-err" role="alert" data-testid="f202-err">{err}</p> : null}
    </div>
  );
}
