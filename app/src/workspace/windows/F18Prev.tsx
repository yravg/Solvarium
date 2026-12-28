// F18 Method page: the Previous version picker (RCS-009, board L-06). Code names a project of the version store (this one by default), Storage is the store or a File
// (a Spider project file picked here and read in the browser, logic/prevVersion.js readPrevFile), Version lists the cut-offs of that code. The "Order read" line loads the chosen version and counts the activities
// of the open project it has by ID, so a wrong project is seen before the run.
import React, { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { versionsOfCode, findCutoff, matchStats, readPrevFile, prevFileProject } from '../logic/prevVersion.js';
import { Chip, Bar } from './c04kit.tsx';

export interface PrevProjectRow {
  id: string | number;
  code: string;
}

export interface PrevCutoff {
  id: number;
  label: string;
  ver?: number;
  cutoff_date?: string;
}

export interface PrevDraft {
  previousVersion: number | null;
  previousFile: string | null;
}

export interface PrevInfo {
  id?: number;
  ok: boolean;
  file?: boolean;
  ver?: string;
  verNo?: number;
  code?: string;
  n?: number;
  matched?: number;
  missing?: string[];
}

export interface F18PrevApi {
  t: (key: string, params?: Record<string, unknown>) => string;
  app: {
    project?: unknown;
    state?: { projRows?: unknown };
    projApi?: {
      projects: () => Promise<PrevProjectRow[]> | PrevProjectRow[];
      loadVersion: (id: number) => Promise<{ project: unknown }>;
    };
    projActive?: () => { cutoff: { id: number }; project: { code: string } } | null;
    _custom?: { proj?: { code?: string } } | null;
  };
}

/** the store rows (null while read) and the chosen version's order read: { id, ok, ver, verNo, code, n, matched, missing } (null when none is chosen) */
export function usePrevInfo(api: F18PrevApi, d: PrevDraft): { rows: PrevProjectRow[] | null; info: PrevInfo | null } {
  const app = api.app;
  const [rows, setRows] = useState<PrevProjectRow[] | null>(null);
  const [info, setInfo] = useState<PrevInfo | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(app.projApi ? app.projApi.projects() : []).then((r) => live && setRows(r)).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [app.state && app.state.projRows]); // eslint-disable-line react-hooks/exhaustive-deps -- re-read when the project list changes
  useEffect(() => {
    let live = true;
    const f = rows && d.previousVersion ? (findCutoff(rows, d.previousVersion) as { cutoff: PrevCutoff; row: PrevProjectRow } | null) : null;
    if (!f || !app.projApi) { setInfo(null); return undefined; }
    app.projApi.loadVersion(f.cutoff.id).then(({ project }) => live && setInfo({ id: f.cutoff.id, ok: true, ver: f.cutoff.label, verNo: f.cutoff.ver, code: f.row.code, ...(matchStats(project, app.project) as { n: number; matched: number; missing: string[] }) })).catch(() => live && setInfo({ id: f.cutoff.id, ok: false }));
    return () => { live = false; };
  }, [rows, d.previousVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const file = d.previousFile ? prevFileProject(d.previousFile) : null; // Storage = File: the file read when it was picked, so no async step
  const fileInfo = useMemo<PrevInfo | null>(() => (file && d.previousFile ? { ok: true, file: true, ver: d.previousFile, code: d.previousFile, ...(matchStats(file, app.project) as { n: number; matched: number; missing: string[] }) } : null), [file, app.project]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, info: d.previousFile !== null ? fileInfo : info };
}

export interface F18PrevProps {
  api: F18PrevApi;
  d: PrevDraft;
  set: (patch: Partial<PrevDraft>) => void;
  hasScreen?: boolean;
  rows: PrevProjectRow[] | null;
  info: PrevInfo | null;
}

export default function F18Prev({ api, d, set, hasScreen, rows, info }: F18PrevProps) {
  const t = api.t;
  const app = api.app;
  const act = app.projActive && app.projActive();
  const openId = act ? act.cutoff.id : null;
  const openCode = act ? act.project.code : app._custom && app._custom.proj ? app._custom.proj.code || '' : '';
  const found = rows && d.previousVersion ? (findCutoff(rows, d.previousVersion) as { row: PrevProjectRow } | null) : null;
  const [typed, setCode] = useState<string | null>(null); // what the user typed; until then the code of the chosen version, else this project's
  const code = typed ?? (found ? found.row.code : openCode);
  const known = rows || [];
  const vc = versionsOfCode(known, code, openId) as { found: boolean; row?: PrevProjectRow; versions: PrevCutoff[] };
  const chosen = vc.versions.find((c) => c.id === d.previousVersion);
  const isFileMode = d.previousFile !== null;
  const pick = (v: string) => {
    setCode(v);
    if (d.previousVersion && !(versionsOfCode(known, v, openId) as { versions: PrevCutoff[] }).versions.some((c) => c.id === d.previousVersion)) set({ previousVersion: null });
  };
  const newest = vc.versions[0]; // no plan on screen to start from: the newest version is preselected, as the board shows, so the run can start
  useEffect(() => { if (!isFileMode && !d.previousVersion && !hasScreen && newest && rows) set({ previousVersion: newest.id }); }, [isFileMode, d.previousVersion, hasScreen, newest && newest.id, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = rows === null;
  const bad = !loading && !vc.found && code.trim() !== '';
  const norm = (s: string) => String(s || '').trim().toUpperCase();
  const isFile = d.previousFile !== null;
  const [fileErr, setFileErr] = useState('');
  const browse = async (e: ChangeEvent<HTMLInputElement>) => { // the file is read here, in the browser; only its name goes into the saved options
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const r = readPrevFile(f.name, await f.arrayBuffer()) as { ok: boolean; error?: string };
    setFileErr(r.ok ? '' : t('ws.rcs.pv_file_err', { name: f.name, error: r.error }));
    set({ previousFile: r.ok ? f.name : '' });
  };
  const loaded = isFile && d.previousFile && prevFileProject(d.previousFile);
  const stateText = isFile ? (fileErr ? <span className="c4-bad" role="alert" data-testid="f18-prev-file-err">{fileErr}</span> : d.previousFile && !loaded ? <span className="c4-bad" role="alert" data-testid="f18-prev-file-again">{t('ws.rcs.pv_file_again', { name: d.previousFile })}</span> : t('ws.rcs.pv_file_note'))
    : loading ? t('ws.rcs.pv_loading', { code }) : bad ? null
      : vc.found && !vc.versions.length ? t('ws.rcs.pv_no_versions_f10', { code: vc.row?.code, rule: t('ws.calc.rule_prevversionmissing') }) : vc.found ? t(vc.versions.length === 1 ? 'ws.rcs.pv_count_one' : 'ws.rcs.pv_count', { n: vc.versions.length }) : null;
  return (
    <div style={{ marginTop: 8 }} data-testid="f18-prev">
      <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        {isFile ? null : (
          <label className="c4-field"><span>{t('ws.rcs.pv_code')} {norm(code) !== norm(openCode) ? <Chip kind="warn" testid="f18-prev-changed">{t('ws.rcs.pv_changed')}</Chip> : null}</span>
            <input value={code} list="f18-prev-codes" onChange={(e) => pick(e.target.value)} className={bad ? 'bad' : undefined} aria-invalid={bad || undefined} aria-describedby="f18-prev-code-hint" data-testid="f18-prev-code" />
            <datalist id="f18-prev-codes">{known.map((r) => <option key={r.id} value={r.code} />)}</datalist>
            {bad ? <span className="c4-note c4-bad c4-err" id="f18-prev-code-hint" role="alert" data-testid="f18-prev-notfound">{t('ws.rcs.pv_not_found', { code: code.trim() })}</span>
              : <span className="c4-note" id="f18-prev-code-hint">{t('ws.rcs.pv_code_hint')}</span>}</label>
        )}
        <label className="c4-field"><span>{t('ws.rcs.pv_storage')} {isFile ? <Chip kind="warn" testid="f18-prev-storage-changed">{t('ws.rcs.pv_changed')}</Chip> : null}</span>
          <select value={isFile ? 'file' : 'project'} onChange={(e) => set({ previousFile: e.target.value === 'file' ? '' : null })} data-testid="f18-prev-storage"><option value="project">{t('ws.rcs.pv_project_db')}</option><option value="file">{t('ws.rcs.pv_file')}</option></select></label>
        {isFile ? (
          <div className="c4-field" data-testid="f18-prev-file">{t('ws.rcs.pv_file')}
            <span className="c4-row" style={{ gap: 8 }}>
              <span data-testid="f18-prev-file-name">{d.previousFile || t('ws.rcs.pv_file_none')}</span>
              <label className="c4-btn" style={{ cursor: 'pointer' }}>{t('ws.rcs.pv_browse')}
                <input type="file" accept=".sprj,.json" onChange={browse} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} data-testid="f18-prev-file-input" /></label>
            </span>
            <span className="c4-note" role="status" data-testid="f18-prev-state">{stateText}</span></div>
        ) : (
          <label className="c4-field">{t('ws.rcs.pv_version')}
            <select value={d.previousVersion || ''} disabled={loading || (!vc.versions.length && !d.previousVersion && !hasScreen)} onChange={(e) => set({ previousVersion: e.target.value ? +e.target.value : null })} data-testid="f18-prev-version">
              <option value="">{hasScreen ? t('ws.rcs.pv_screen') : vc.versions.length ? t('ws.rcs.pv_choose') : t('ws.rcs.pv_none')}</option>
              {vc.versions.map((c) => <option key={c.id} value={c.id}>{c.label} · {c.cutoff_date}</option>)}
              {d.previousVersion && !chosen && !loading ? <option value={d.previousVersion}>{t('ws.rcs.pv_gone')}</option> : null}
            </select>
            {loading ? <Bar pct={0} /> : null}
            <span className="c4-note" role="status" data-testid="f18-prev-state">{loading ? <Chip kind="warn" testid="f18-prev-loading">{t('ws.rcs.pv_badge_loading')}</Chip> : vc.found && !vc.versions.length ? <Chip kind="na" testid="f18-prev-empty">{t('ws.rcs.pv_badge_empty')}</Chip> : null} {stateText}</span></label>
        )}
      </div>
      {info && info.ok && info.missing ? (
        <div className="c4-row" style={{ gap: 8 }} data-testid="f18-prev-read">
          <Chip kind={info.missing.length ? 'warn' : 'good'}>{info.missing.length ? t('ws.rcs.pv_read_poor', { matched: info.matched, n: info.n }) : t('ws.rcs.pv_read')}</Chip>
          <span>{info.file ? t('ws.rcs.pv_read_file', { name: info.ver, n: info.n, matched: info.matched }) : t('ws.rcs.pv_read_ok', { code: info.code, ver: info.ver, n: info.n, matched: info.matched })}</span>
        </div>
      ) : null}
      {info && info.ok && info.missing && info.missing.length ? <div className="c4-note c4-bad" role="alert" data-testid="f18-prev-poor">{t('ws.rcs.pv_poor', { k: info.missing.length, ver: info.ver })}</div> : null}
    </div>
  );
}
