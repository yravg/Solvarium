import { PrivateDemos } from '../views/PrivateDemos.tsx';
// Folder tiles in Demos (owner ask 2026-11-02): the public P6 and Spider demo files, same tiles and table as Project folders (FolderLibrary.jsx).
// The files ship with the app, so they reach every account; opening one goes through the normal import. Spider's demo users have no password, so Admin skips the login window.
import React, { useState } from 'react';
import { Icon, k, tint } from '../../vendor/yravg-a1/screens/app-shell';
import { stop } from './a1.jsx';
import { fmtSize } from './ProjectsTab.tsx';
import { DEMO_FOLDERS, demoFileUrl } from './demoFiles.ts';
import { INDUSTRY_SPECS, industryFiles } from '../demos/industry/catalog.js';
import { industryDemoBytes } from '../demos/industry/browser.js';
import { tr } from '../i18n/index.js';

// Industry demos (owner, 2026-11-11): one folder per industry, five progress updates and their _opt / _exp / _pes scenario files, generated in the
// browser on a click (demos/industry); no size until made, a Download beside Open writes the .sprj
const INDUSTRY_FOLDERS = INDUSTRY_SPECS.map(s => ({ id: 'industry-' + s.id, name: s.industry + ' · ' + s.name, generated: true, files: industryFiles(s).map(f => [f.name, 0]) }));
const FOLDERS = [...DEMO_FOLDERS, ...INDUSTRY_FOLDERS];
const fileOf = (folder, [name, size]) => (folder.generated ? { id: folder.id + '/' + name, name, size, generated: true, login: 'Admin' } : { id: folder.id + '/' + name, name, size, url: demoFileUrl(folder.id, name), login: 'Admin' });
function save(name, bytes) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const count = (n) => (n === 1 ? tr('ws.pj.lib_file_one') : tr('ws.pj.lib_files', { n }));

export function DemoFolders({ pv, needle }) {
  const [openId, setOpenId] = useState(null), [busy, setBusy] = useState(null);
  const folder = FOLDERS.find(f => f.id === openId);
  const all = FOLDERS.flatMap(f => f.files.map(x => fileOf(f, x)));
  const rows = needle ? all.filter(f => f.name.toLowerCase().includes(needle)) : folder ? folder.files.map(x => fileOf(folder, x)) : [];
  const open = async (f, toProject) => {
    if (busy) return;
    setBusy(f.id);
    try { await pv.openLibraryFile({ ...f, trainingDemo: true, ...(f.generated ? { file: await industryDemoBytes(f.name) } : {}) }, toProject); } catch (e) { if (pv.onError) pv.onError(e); } finally { setBusy(null); }
  };
  const download = async (f) => {
    if (busy) return;
    setBusy(f.id);
    try { save(f.name, await industryDemoBytes(f.name)); } catch (e) { if (pv.onError) pv.onError(e); } finally { setBusy(null); }
  };
  return (
    <div className="pj-lib" data-testid="demo-folders">
      {!needle && !folder ? <PrivateDemos pv={pv} /> : null}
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
          {FOLDERS.map((f, i) => (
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
                <tr key={f.id} title={f.name} onClick={() => open(f, false)} data-testid={'demo-file-' + f.name}>
                  <td><span className="yr-files__cell"><span className="yr-folder__badge" style={tint('var(--accent)')}>{f.name.split('.').pop().toUpperCase()}</span><button type="button" className="yr-files__name">{f.name}</button></span></td>
                  <td>{f.generated ? tr('ws.pj.lib_generated') : fmtSize(f.size)}</td>
                  <td className="pj-actions">{busy === f.id ? tr('ws.pj.lib_opening') : (
                    <span className="links">
                      <button className="linkish" onClick={stop(() => open(f, false))}>{tr('ws.pj.lib_open')}</button>
                      <button className="linkish" onClick={stop(() => open(f, true))} title={tr('ws.pj.lib_to_my_t')}>{tr('ws.pj.lib_to_my')}</button>
                      {f.generated ? <button className="linkish" onClick={stop(() => download(f))} title={tr('ws.pj.lib_download_t')} data-testid={'demo-download-' + f.name}>{tr('ws.pj.lib_download')}</button> : null}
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
