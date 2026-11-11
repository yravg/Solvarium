// Folder tiles in Demos (owner ask 2026-11-02): the public P6 and Spider demo files, same tiles and table as Project folders (FolderLibrary.jsx).
// The files ship with the app, so they reach every account; opening one goes through the normal import. Spider's demo users have no password, so Admin skips the login window.
import React, { useState } from 'react';
import { Icon, k, tint } from '../../vendor/yravg-a1/screens/app-shell';
import { stop } from './a1.jsx';
import { fmtSize } from './ProjectsTab.jsx';
import { DEMO_FOLDERS, demoFileUrl } from './demoFiles.js';
import { tr } from '../i18n/index.js';
import { keyActivate } from '../util/keyActivate.js';

const fileOf = (folder, [name, size]) => ({ id: folder.id + '/' + name, name, size, url: demoFileUrl(folder.id, name), login: 'Admin' });
const count = (n) => (n === 1 ? tr('ws.pj.lib_file_one') : tr('ws.pj.lib_files', { n }));

export function DemoFolders({ pv, needle }) {
  const [openId, setOpenId] = useState(null), [busy, setBusy] = useState(null);
  const folder = DEMO_FOLDERS.find(f => f.id === openId);
  const all = DEMO_FOLDERS.flatMap(f => f.files.map(x => fileOf(f, x)));
  const rows = needle ? all.filter(f => f.name.toLowerCase().includes(needle)) : folder ? folder.files.map(x => fileOf(folder, x)) : [];
  const open = async (f, toProject) => {
    if (busy) return;
    setBusy(f.id);
    try { await pv.openLibraryFile(f, toProject); } finally { setBusy(null); }
  };
  return (
    <div className="pj-lib" data-testid="demo-folders">
      {needle ? null : folder ? (
        <div className="yr-folder__top">
          <nav className="yr-folder__crumbs" aria-label={tr('ws.pj.lib_crumbs')}>
            <ol>
              <li><button type="button" className="yr-folder__crumb" onClick={() => setOpenId(null)} data-testid="demo-folder-back">{tr('ws.pj.demos')}</button><Icon name="right" size={14} /></li>
              <li><span aria-current="page">{folder.name}</span></li>
            </ol>
          </nav>
        </div>
      ) : (
        <div className="yr-files__dirs" role="group" aria-label={tr('ws.pj.lib_folders')}>
          {DEMO_FOLDERS.map((f, i) => (
            <button key={f.id} type="button" className="yr-files__dir" style={{ animationDelay: i * 40 + 'ms' }} title={f.name} onClick={() => setOpenId(f.id)} data-testid={'demo-folder-' + f.id}>
              <span><Icon name="folder" size={18} /></span>
              <span><b>{f.name}</b><small>{count(f.files.length)}</small></span>
            </button>
          ))}
        </div>
      )}
      {rows.length ? (
        <div className="yr-files__wrap">
          <table className="yr-files__table" aria-label={folder && !needle ? folder.name : tr('ws.pj.demos')}>
            <thead><tr><th>{tr('ws.pj.col_name')}</th><th>{tr('ws.pj.lib_col_size')}</th><th><span className={k('sr')}>{tr('ws.pj.col_actions')}</span></th></tr></thead>
            <tbody>
              {rows.map(f => (
                <tr key={f.id} title={f.name} tabIndex={0} onClick={() => open(f, false)} onKeyDown={keyActivate(() => open(f, false))} data-testid={'demo-file-' + f.name}>
                  <td><span className="yr-files__cell"><span className="yr-folder__badge" style={tint('var(--accent)')}>{f.name.split('.').pop().toUpperCase()}</span><button type="button" className="yr-files__name">{f.name}</button></span></td>
                  <td>{fmtSize(f.size)}</td>
                  <td className="pj-actions">{busy === f.id ? tr('ws.pj.lib_opening') : (
                    <span className="links">
                      <button className="linkish" onClick={stop(() => open(f, false))}>{tr('ws.pj.lib_open')}</button>
                      <button className="linkish" onClick={stop(() => open(f, true))} title={tr('ws.pj.lib_to_my_t')}>{tr('ws.pj.lib_to_my')}</button>
                    </span>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
