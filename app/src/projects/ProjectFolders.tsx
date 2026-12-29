// Projects home: folders first, then projects that are not in a folder (G42). One level. Delete asks first; a move does not.
import React, { useState, type DragEvent } from 'react';
import { tr } from '../i18n/index.js';
import { fmtDate } from './store.ts';
import { useRole } from './role.ts';
import { readAccount, pickOrg, savedOrg } from './account.ts';
import './folderStrings.ts';

export interface ProjectFolderItem {
  id: string | number;
  name: string;
  updated_at?: string;
  projectIds?: (string | number)[];
}

export interface ProjectFoldersProps {
  pv: Record<string, any>;
  projects: Record<string, any>[];
}

const holds = (f: ProjectFolderItem, p: Record<string, any>): boolean => String(p.folder_id) === String(f.id) || (f.projectIds || []).map(String).includes(String(p.id));
const when = (iso: unknown): string => fmtDate(String(iso || '').slice(0, 10));
const remote = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.store === 'remote';

function MoveTo({ p, folders, disabled, role, reason, onMove }: { p: Record<string, any>; folders: ProjectFolderItem[]; disabled: boolean; role: string; reason: string; onMove: (id: string | number, folderId: string | null) => void }): React.ReactElement {
  const tip = disabled ? reason : role === 'editor' ? tr('pf.editor_move') : undefined;
  return (
    <label className="pf-move">
      <span>{tr('pf.move')}</span>
      <select aria-label={tr('pf.move')} value={p.folder_id == null ? '' : String(p.folder_id)} disabled={disabled} title={tip} onChange={(e) => onMove(p.id, e.target.value || null)} data-testid={'pf-move-' + p.code}>
        <option value="">{tr('pf.loose')}</option>
        {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  );
}

function ProjectLine({ p, pv, folders, canMove, role, reason, onMove, onDragEnd }: { p: Record<string, any>; pv: Record<string, any>; folders: ProjectFolderItem[]; canMove: boolean; role: string; reason: string; onMove: (id: string | number, folderId: string | null) => void; onDragEnd: () => void }): React.ReactElement {
  const hasFolders = folders.length > 0;
  const active = pv.activeId != null && String(pv.activeId) === String(p.id);
  const cls = 'pf-project' + (hasFolders ? ' has-move' : '') + (active ? ' is-active' : '');
  return (
    <div className={cls} draggable={canMove && hasFolders} onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(p.id)); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={onDragEnd} data-testid={'pf-project-' + p.code}>
      <div className="pf-project-main">
        <button type="button" className="linkish pf-name" title={p.name} onClick={() => pv.requestOpen(p)}>{p.name}</button>
        {p.code && p.code !== p.name ? <span className="project-chip pf-code" title={p.code}>{p.code}</span> : null}
      </div>
      <span className="pf-date">{tr('pf.modified', { date: when(p.updated_at) })}</span>
      {hasFolders ? <MoveTo p={p} folders={folders} disabled={!canMove} role={role} reason={reason} onMove={onMove} /> : null}
      {canMove && <span className="links" data-testid={'project-actions-' + p.code}>
        <button type="button" className="linkish" data-testid={'project-duplicate-' + p.code} aria-label={tr('ws.pj.duplicate') + ' ' + p.name} onClick={() => pv.duplicate(p)}>{tr('ws.pj.duplicate')}</button>
        <button type="button" className="linkish danger" data-testid={'project-delete-' + p.code} aria-label={tr('ws.pj.delete') + ' ' + p.name} onClick={() => pv.askDelete(p)}>{tr('ws.pj.delete')}</button>
      </span>}
    </div>
  );
}

export default function ProjectFolders({ pv, projects }: ProjectFoldersProps): React.ReactElement {
  const role = useRole();
  const canMove = role === 'owner' || role === 'editor';
  const canManage = role === 'owner';
  const reason = canMove ? tr('pf.owner_only') : tr('pf.viewer');
  const [draft, setDraft] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | number | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmId, setConfirmId] = useState<string | number | null>(null);
  const [over, setOver] = useState<string | number | null>(null);
  const [error, setError] = useState('');
  const [shareId, setShareId] = useState<string | number | null>(null);
  const folders: ProjectFolderItem[] = [...(pv.folders || [])].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const loose = projects.filter(p => !folders.some(f => holds(f, p)));
  const fail = (e: any) => setError(e.message || String(e));
  const currentFolderOf = (id: string | number): string | null => {
    const f = folders.find(x => (x.projectIds || []).map(String).includes(String(id)));
    if (f) return String(f.id);
    const p = projects.find(x => String(x.id) === String(id));
    return p && p.folder_id != null && p.folder_id !== '' ? String(p.folder_id) : null;
  };
  const move = (id: string | number, folderId: string | number | null): void => {
    const next = folderId == null || folderId === '' ? null : String(folderId);
    if (currentFolderOf(id) === next) return;
    setError('');
    pv.moveProject(id, folderId).catch(fail);
  };
  const onLeave = (e: any): void => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); };
  const dropOn = (folderId: string | number | null) => (e: DragEvent<HTMLElement>): void => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    setOver(null);
    if (id && canMove) move(id, folderId);
  };
  const shareFolder = folders.find(f => f.id === shareId) || null;
  const showLoose = loose.length > 0 || folders.length > 0;
  return (
    <div className="pf-list" data-testid="pf-list">
      {error ? <div className="error" role="alert">{error}</div> : null}
      {!canManage ? <p className="pf-why">{reason}</p> : null}
      <div className="pf-bar">
        {folders.length ? null : <p data-testid="pf-none">{tr('pf.none_hint')}</p>}
        {draft ? (
          <form className="pf-form" onSubmit={(e) => { e.preventDefault(); setError(''); pv.createFolder(name).then(() => { setDraft(false); setName(''); }, fail); }} onKeyDown={(e) => { if (e.key === 'Escape') { setDraft(false); setName(''); } }}>
            <input className="pf-input" aria-label={tr('pf.name')} placeholder={tr('pf.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
            <button type="submit" className="dc-btn compact primary">{tr('pf.create')}</button>
            <button type="button" className="dc-btn compact ghost" onClick={() => { setDraft(false); setName(''); }}>{tr('pf.cancel')}</button>
          </form>
        ) : (
          <button type="button" className="dc-btn compact" data-testid="pf-new" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => { setError(''); setDraft(true); }}>{tr('pf.new')}</button>
        )}
      </div>
      {folders.map(f => {
        const held = projects.filter(p => holds(f, p));
        return (
          <section key={f.id} className={over === f.id ? 'pf-folder is-drop' : 'pf-folder'} data-testid={'pf-folder-' + f.id} onDragOver={(e: DragEvent<HTMLElement>) => { if (!canMove) return; e.preventDefault(); setOver(f.id); }} onDragLeave={onLeave} onDrop={dropOn(f.id)}>
            <div className="pf-folder-hd">
              {editing === f.id ? (
                <form className="pf-form" onSubmit={(e) => { e.preventDefault(); setError(''); pv.renameFolder(f.id, editName).then(() => setEditing(null), fail); }} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); }}>
                  <input className="pf-input" aria-label={tr('pf.name')} value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={80} autoFocus />
                  <button type="submit" className="dc-btn compact primary">{tr('pf.save')}</button>
                  <button type="button" className="dc-btn compact ghost" onClick={() => setEditing(null)}>{tr('pf.cancel')}</button>
                </form>
              ) : <h3 className="pf-name" title={f.name}>{f.name}</h3>}
              <span className="pf-date">{tr('pf.modified', { date: when(f.updated_at) })}</span>
              <span className="pf-folder-acts">
                <button type="button" className="dc-btn compact ghost" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => { setError(''); setEditing(f.id); setEditName(f.name); }}>{tr('pf.rename')}</button>
                <button type="button" className="dc-btn compact ghost" disabled={!canManage || !remote()} title={!canManage ? reason : !remote() ? tr('projects.share_signin') : undefined} onClick={() => { setError(''); setShareId(f.id); }}>{tr('pf.share')}</button>
                {confirmId === f.id ? (
                  <span className="pf-confirm">
                    <span>{tr('pf.delete_ask')}</span>
                    <button type="button" className="dc-btn compact danger" onClick={() => { setError(''); pv.deleteFolder(f.id).then(() => setConfirmId(null), fail); }}>{tr('pf.delete')}</button>
                    <button type="button" className="dc-btn compact ghost" onClick={() => setConfirmId(null)}>{tr('pf.cancel')}</button>
                  </span>
                ) : <button type="button" className="dc-btn compact ghost" disabled={!canManage} title={!canManage ? reason : undefined} onClick={() => { setError(''); setConfirmId(f.id); }}>{tr('pf.delete')}</button>}
              </span>
            </div>
            {held.length ? (
              <div className="pf-rows">
                {held.map(p => <ProjectLine key={p.id} p={{ ...p, folder_id: p.folder_id == null ? f.id : p.folder_id }} pv={pv} folders={folders} canMove={canMove} role={role} reason={tr('pf.viewer')} onMove={move} onDragEnd={() => setOver(null)} />)}
              </div>
            ) : <p className="pf-empty">{tr('pf.empty')}</p>}
          </section>
        );
      })}
      {showLoose ? (
        <div className={(over === 'loose' ? 'pf-loose is-drop' : 'pf-loose') + (loose.length ? '' : ' is-empty')} onDragOver={(e) => { if (!canMove || !folders.length) return; e.preventDefault(); setOver('loose'); }} onDragLeave={onLeave} onDrop={dropOn(null)}>
          <div className="pf-loose-hd">
            <h3>{tr('pf.drop_loose')}</h3>
            {loose.length ? <span className="pf-count">{loose.length}</span> : null}
          </div>
          {loose.length ? (
            <div className="pf-rows">
              {loose.map(p => <ProjectLine key={p.id} p={p} pv={pv} folders={folders} canMove={canMove} role={role} reason={tr('pf.viewer')} onMove={move} onDragEnd={() => setOver(null)} />)}
            </div>
          ) : null}
        </div>
      ) : null}
      {shareFolder ? <FolderShare folder={shareFolder} pv={pv} onClose={() => setShareId(null)} onError={fail} /> : null}
    </div>
  );
}

function FolderShare({ folder, pv, onClose, onError }: { folder: ProjectFolderItem; pv: Record<string, any>; onClose: () => void; onError: (e: any) => void }): React.ReactElement {
  const [members, setMembers] = useState<Record<string, any>[] | null>(null);
  const [error, setError] = useState('');
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  React.useEffect(() => {
    (async () => {
      const o = pickOrg((await readAccount()).me, savedOrg(localStorage));
      if (!o) throw new Error(tr('projects.share_signin'));
      const r = await fetch('/api/orgs/' + o.id + '/members', { credentials: 'same-origin' });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d && d.error) || ('HTTP ' + r.status));
      setMembers(d);
    })().catch((e: any) => setError(e.message));
  }, []);
  const toggle = (m: Record<string, any>, on: boolean) => {
    setError('');
    pv.shareFolder(folder.id, { memberId: m.id, on }).catch((e: any) => { setError(e.message); onError(e); });
  };
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="pf-share">
        <h3 className="pf-name" title={folder.name}>{tr('pf.share')}</h3>
        <p>{tr('pf.share_hint')}</p>
        {members ? members.map(m => (
          <label key={m.id} className="pf-share-row">
            <input type="checkbox" onChange={(e) => toggle(m, e.target.checked)} />
            <span>{m.name || m.email}</span>
          </label>
        )) : error ? null : <p>{tr('projects.share_loading')}</p>}
        {error ? <div className="error" role="alert">{error}</div> : null}
        <div className="actions">
          <button type="button" className="dc-btn" onClick={onClose}>{tr('projects.share_close')}</button>
        </div>
      </div>
    </div>
  );
}
