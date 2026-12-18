// Projects home: folders first, then projects that are not in a folder (G42). One level. Delete asks first; a move does not.
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import { fmtDate } from './store.js';
import { useRole } from './role.js';
import { readAccount, pickOrg, savedOrg } from './account.js';
import './folderStrings.js';

const holds = (f, p) => String(p.folder_id) === String(f.id) || (f.projectIds || []).map(String).includes(String(p.id));
const when = (iso) => fmtDate(String(iso || '').slice(0, 10));
const remote = () => typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote';

function MoveTo({ p, folders, disabled, reason, onMove }) {
  return (
    <label>
      {tr('pf.move')}
      <select aria-label={tr('pf.move')} value={p.folder_id == null ? '' : String(p.folder_id)} disabled={disabled} title={disabled ? reason : tr('pf.editor_move')} onChange={(e) => onMove(p.id, e.target.value || null)} data-testid={'pf-move-' + p.code}>
        <option value="">{tr('pf.loose')}</option>
        {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  );
}

function ProjectLine({ p, pv, folders, canMove, reason, onMove }) {
  return (
    <div className="pf-project" draggable={canMove} onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(p.id)); e.dataTransfer.effectAllowed = 'move'; }} data-testid={'pf-project-' + p.code}>
      <button type="button" className="linkish pf-name" title={p.name} onClick={() => pv.requestOpen(p)}>{p.name}</button>
      <span className="pf-date">{tr('pf.modified', { date: when(p.updated_at) })}</span>
      <MoveTo p={p} folders={folders} disabled={!canMove} reason={reason} onMove={onMove} />
      <span className="links" data-testid={'project-actions-' + p.code}>
        <button type="button" className="linkish" data-testid={'project-duplicate-' + p.code} aria-label={tr('ws.pj.duplicate') + ' ' + p.name} onClick={() => pv.duplicate(p)}>{tr('ws.pj.duplicate')}</button>
        <button type="button" className="linkish danger" data-testid={'project-delete-' + p.code} aria-label={tr('ws.pj.delete') + ' ' + p.name} onClick={() => pv.askDelete(p)}>{tr('ws.pj.delete')}</button>
      </span>
    </div>
  );
}

export default function ProjectFolders({ pv, projects }) {
  const role = useRole();
  const canMove = role === 'owner' || role === 'editor';
  const canManage = role === 'owner';
  const reason = canMove ? tr('pf.owner_only') : tr('pf.viewer');
  const [draft, setDraft] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');
  const [confirmId, setConfirmId] = useState(null);
  const [over, setOver] = useState(null);
  const [error, setError] = useState('');
  const [shareId, setShareId] = useState(null);
  const folders = [...(pv.folders || [])].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const loose = projects.filter(p => !folders.some(f => holds(f, p)));
  const fail = (e) => setError(e.message || String(e));
  const move = (id, folderId) => pv.moveProject(id, folderId).catch(fail);
  const dropOn = (folderId) => (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    setOver(null);
    if (id && canMove) move(id, folderId);
  };
  const shareFolder = folders.find(f => f.id === shareId) || null;
  return (
    <div className="pf-list" data-testid="pf-list">
      {error ? <div className="error" role="alert">{error}</div> : null}
      {!canManage ? <p className="pf-why">{reason}</p> : null}
      {folders.length ? null : <p data-testid="pf-none">{tr('pf.none_hint')}</p>}
      {draft ? (
        <form onSubmit={(e) => { e.preventDefault(); pv.createFolder(name).then(() => { setDraft(false); setName(''); }, fail); }}>
          <input aria-label={tr('pf.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button type="submit">{tr('pf.create')}</button>
          <button type="button" onClick={() => setDraft(false)}>{tr('pf.cancel')}</button>
        </form>
      ) : (
        <button type="button" data-testid="pf-new" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => { setError(''); setDraft(true); }}>{tr('pf.new')}</button>
      )}
      {folders.map(f => {
        const held = projects.filter(p => holds(f, p));
        return (
          <section key={f.id} className={over === f.id ? 'pf-folder is-drop' : 'pf-folder'} data-testid={'pf-folder-' + f.id} onDragOver={(e) => { if (!canMove) return; e.preventDefault(); setOver(f.id); }} onDragLeave={() => setOver(null)} onDrop={dropOn(f.id)}>
            {editing === f.id ? (
              <form onSubmit={(e) => { e.preventDefault(); pv.renameFolder(f.id, editName).then(() => setEditing(null), fail); }}>
                <input aria-label={tr('pf.name')} value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={80} />
                <button type="submit">{tr('pf.save')}</button>
                <button type="button" onClick={() => setEditing(null)}>{tr('pf.cancel')}</button>
              </form>
            ) : <h3 className="pf-name" title={f.name}>{f.name}</h3>}
            <span className="pf-date">{tr('pf.modified', { date: when(f.updated_at) })}</span>
            <button type="button" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => { setEditing(f.id); setEditName(f.name); }}>{tr('pf.rename')}</button>
            <button type="button" disabled={!canManage || !remote()} title={!canManage ? reason : tr('projects.share_signin')} onClick={() => setShareId(f.id)}>{tr('pf.share')}</button>
            {confirmId === f.id ? (
              <span>
                <span>{tr('pf.delete_ask')}</span>
                <button type="button" onClick={() => pv.deleteFolder(f.id).then(() => setConfirmId(null), fail)}>{tr('pf.delete')}</button>
                <button type="button" onClick={() => setConfirmId(null)}>{tr('pf.cancel')}</button>
              </span>
            ) : <button type="button" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => setConfirmId(f.id)}>{tr('pf.delete')}</button>}
            {held.length ? held.map(p => <ProjectLine key={p.id} p={{ ...p, folder_id: p.folder_id == null ? f.id : p.folder_id }} pv={pv} folders={folders} canMove={canMove} reason={tr('pf.viewer')} onMove={move} />) : <p>{tr('pf.empty')}</p>}
          </section>
        );
      })}
      <div className={over === 'loose' ? 'pf-loose is-drop' : 'pf-loose'} onDragOver={(e) => { if (!canMove) return; e.preventDefault(); setOver('loose'); }} onDragLeave={() => setOver(null)} onDrop={dropOn(null)}>
        <h3>{tr('pf.drop_loose')}</h3>
        {loose.map(p => <ProjectLine key={p.id} p={p} pv={pv} folders={folders} canMove={canMove} reason={tr('pf.viewer')} onMove={move} />)}
      </div>
      {shareFolder ? <FolderShare folder={shareFolder} pv={pv} onClose={() => setShareId(null)} onError={fail} /> : null}
    </div>
  );
}

function FolderShare({ folder, pv, onClose, onError }) {
  const [members, setMembers] = useState(null);
  const [error, setError] = useState('');
  React.useEffect(() => {
    (async () => {
      const o = pickOrg((await readAccount()).me, savedOrg(localStorage));
      if (!o) throw new Error(tr('projects.share_signin'));
      const r = await fetch('/api/orgs/' + o.id + '/members', { credentials: 'same-origin' });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d && d.error) || ('HTTP ' + r.status));
      setMembers(d);
    })().catch(e => setError(e.message));
  }, []);
  const toggle = (m, on) => {
    setError('');
    pv.shareFolder(folder.id, { memberId: m.id, on }).catch(e => { setError(e.message); onError(e); });
  };
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="pf-share">
        <h3 className="pf-name" title={folder.name}>{tr('pf.share')}</h3>
        <p>{tr('pf.share_hint')}</p>
        {members ? members.map(m => (
          <label key={m.id}>
            <input type="checkbox" onChange={(e) => toggle(m, e.target.checked)} />
            {m.name || m.email}
          </label>
        )) : error ? null : <p>{tr('projects.share_loading')}</p>}
        {error ? <div className="error" role="alert">{error}</div> : null}
        <button type="button" onClick={onClose}>{tr('projects.share_close')}</button>
      </div>
    </div>
  );
}
