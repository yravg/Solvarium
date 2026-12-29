import React, { useEffect, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import { bestEffort } from '../../util/safe.js';
import home from '../../i18n/ws/home.json' with { type: 'json' };
import { G as RawG } from '../shell/glyphs.jsx';
import { FILE_FILTERS, fileKindOf, fileMatches, filterTreeEntries } from '../logic/homeWorkTabs.js';
import { ACCEPT } from '../logic/homeDrop.js';
import { useDesk, deskJson } from '../../views/homeDesk.js';

addStrings(home);

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;
const KB = (n: number | null | undefined) => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
const BADGE: Record<string, string> = { schedule: 'SCH', excel: 'XLS', pdf: 'PDF', doc: 'DOC', other: 'FILE' };
const canImport = (name: string) => ACCEPT.includes((/\.[a-z0-9]+$/i.exec(name) || [''])[0].toLowerCase());
const joinPath = (dir: string, name: string) => dir + (dir.includes('\\') ? '\\' : '/') + name;

interface FsGrant {
  path: string;
  name: string;
  ok: boolean;
}

interface FsEntry {
  name: string;
  dir?: boolean;
  size?: number;
  mtime?: number;
}

interface FsListResponse {
  path: string;
  root?: string;
  entries: FsEntry[];
  more?: number;
}

export interface F202WindowProps {
  api: {
    app: {
      importFile: (file: File, opts: { preview: boolean; toProject: boolean }) => void;
      setState: (patch: { tab: string; menu: null }) => void;
    };
  };
}

export default function F202Window({ api }: F202WindowProps) {
  const app = api.app;
  const desk = useDesk() as { local?: boolean; status: unknown };
  const [grants, setGrants] = useState<FsGrant[] | null>(null);
  const [dir, setDir] = useState<string | null>(null);
  const [list, setList] = useState<FsListResponse | null>(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [kids, setKids] = useState<Record<string, FsEntry[]>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const open = (p: string) => {
    setErr('');
    setExpanded({});
    setKids({});
    (deskJson('/api/fs/list?path=' + encodeURIComponent(p)) as Promise<FsListResponse>).then((j) => { setDir(j.path); setList(j); }).catch((e: Error) => setErr(e.message));
  };
  useEffect(() => {
    if (!desk.local) return;
    (deskJson('/api/fs/grants') as Promise<{ grants: FsGrant[] }>).then((j) => {
      setGrants(j.grants);
      const first = j.grants.find((g) => g.ok);
      if (first) open(first.path);
    }).catch((e: Error) => setErr(e.message));
  }, [desk.local]); // eslint-disable-line react-hooks/exhaustive-deps
  if (desk.status !== null && !desk.local) return <div className="f202" data-testid="f202"><p className="f202-em" data-testid="f202-local-only">{tr('ws.home.od.files_local_only')}</p></div>;
  if (!grants) return <div className="f202" data-testid="f202"><p className="f202-em">{err || tr('ws.home.od.mcp_loading')}</p></div>;
  if (!grants.length) return <div className="f202" data-testid="f202"><p className="f202-em" data-testid="f202-none">{tr('ws.home.od.files_none')}</p></div>;
  const root = list && list.root;
  const up = dir && root && dir !== root ? dir.slice(0, Math.max(dir.lastIndexOf('/'), dir.lastIndexOf('\\'))) : null;
  const rows = list ? (filterTreeEntries(list.entries, { filter, query }) as FsEntry[]) : [];
  const counts: Record<string, number> = Object.fromEntries((FILE_FILTERS as string[]).map((f) => [f, list ? list.entries.filter((e) => !e.dir && fileMatches(f, e.name)).length : 0]));
  const toggleDir = (p: string) => {
    if (expanded[p]) { setExpanded((m) => ({ ...m, [p]: false })); return; }
    setExpanded((m) => ({ ...m, [p]: true }));
    if (!kids[p]) (deskJson('/api/fs/list?path=' + encodeURIComponent(p)) as Promise<FsListResponse>).then((j) => setKids((m) => ({ ...m, [p]: j.entries || [] }))).catch((e: Error) => setErr(e.message));
  };
  const expandAll = () => {
    if (!dir) return;
    const dirs = (list ? list.entries : []).filter((e) => e.dir).slice(0, 12);
    const next: Record<string, boolean> = {};
    dirs.forEach((e) => {
      const p = joinPath(dir, e.name);
      next[p] = true;
      if (!kids[p]) (deskJson('/api/fs/list?path=' + encodeURIComponent(p)) as Promise<FsListResponse>).then((j) => setKids((m) => ({ ...m, [p]: j.entries || [] }))).catch(bestEffort('F202: a folder that cannot be listed stays closed'));
    });
    setExpanded((m) => ({ ...m, ...next }));
  };
  const importIt = (baseDir: string, e: FsEntry) => {
    const p = joinPath(baseDir, e.name);
    setBusy(p);
    setErr('');
    fetch('/api/fs/read?path=' + encodeURIComponent(p)).then((r) => (r.ok ? r.blob() : r.json().then((j: { error?: string }) => { throw new Error(j.error || 'HTTP ' + r.status); })))
      .then((b) => { app.importFile(new File([b], e.name, { lastModified: e.mtime }), { preview: true, toProject: true }); app.setState({ tab: 'home', menu: null }); })
      .catch((x: Error) => setErr(x.message)).finally(() => setBusy(''));
  };
  const renderRows = (entries: FsEntry[], baseDir: string, depth: number): ReactNode => entries.map((e) => {
    const full = joinPath(baseDir, e.name);
    const isOpen = !!expanded[full];
    const sub = isOpen && kids[full] ? (filterTreeEntries(kids[full], { filter, query }) as FsEntry[]) : null;
    return (
      <React.Fragment key={full}>
        <li data-testid={e.dir ? 'f202-dir' : 'f202-file'} style={depth ? { paddingLeft: (depth * 14) + 'px' } : undefined}>
          {e.dir ? (
            <button type="button" className="f202-row" aria-expanded={isOpen} onClick={() => toggleDir(full)}>
              <span className="f202-tw">{isOpen ? '−' : '+'}</span><G n="folder" s={14} /><b>{e.name}</b>
              {kids[full] ? <span className="f202-mu">{kids[full].length}</span> : null}
            </button>
          ) : (
            <span className="f202-row"><i className="f202-k">{BADGE[fileKindOf(e.name) as string]}</i><b title={e.name}>{e.name}</b><span className="f202-mu">{KB(e.size)}</span>
              {canImport(e.name) ? <button type="button" className="home-strip-btn" disabled={!!busy} data-testid="f202-import" onClick={() => importIt(baseDir, e)}>{busy === full ? '...' : tr('ws.home.od.files_import')}</button> : null}</span>
          )}
        </li>
        {sub && depth < 3 ? renderRows(sub, full, depth + 1) : null}
      </React.Fragment>
    );
  });
  return (
    <div className="f202" data-testid="f202">
      <div className="f202-roots" role="group" aria-label={tr('ws.home.od.folders_title')}>
        {grants.map((g) => <button key={g.path} type="button" className={'f202-root' + (root === g.path ? ' on' : '')} aria-pressed={root === g.path} disabled={!g.ok} title={g.path} data-testid="f202-root" onClick={() => open(g.path)}><G n="folder" s={13} />{g.name}</button>)}
      </div>
      <div className="f202-bar">
        <input type="search" className="f202-srch" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('ws.home.od.files_search')} aria-label={tr('ws.home.od.files_search')} data-testid="f202-search" />
        <button type="button" className="home-strip-btn" data-testid="f202-expand-all" onClick={expandAll}>{tr('ws.home.od.files_expand')}</button>
        <button type="button" className="home-strip-btn" data-testid="f202-collapse-all" onClick={() => setExpanded({})}>{tr('ws.home.od.files_collapse')}</button>
      </div>
      <div className="f202-filt" role="group" aria-label={tr('ws.home.od.files_filter')}>
        {(FILE_FILTERS as string[]).map((f) => <button key={f} type="button" aria-pressed={filter === f} data-testid={'f202-filter-' + f} onClick={() => setFilter(f)}>{tr('ws.home.od.filter_' + f)} ({counts[f]})</button>)}
      </div>
      {dir ? <p className="f202-path" title={dir} data-testid="f202-path">{up ? <button type="button" className="home-lnk" data-testid="f202-up" onClick={() => open(up)}><G n="chevl" s={12} />{tr('ws.home.od.files_up')}</button> : null}<span>{dir}</span></p> : null}
      <ul className="f202-ls" data-testid="f202-list">
        {dir ? renderRows(rows, dir, 0) : null}
        {list && !rows.length ? <li className="f202-em">{tr('ws.home.od.files_empty')}</li> : null}
        {list && list.more ? <li className="f202-em">{tr('ws.home.od.files_more', { n: list.more })}</li> : null}
      </ul>
      {err ? <p className="hc-desk-err" role="alert" data-testid="f202-err">{err}</p> : null}
    </div>
  );
}
