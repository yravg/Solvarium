// F18 Method page: the Previous version picker (RCS-009, board L-06). Code names a project of the version store (this one by default), Storage is the store ("File" is
// not built: Solvarium reads no version from a file), Version lists the cut-offs of that code. The "Order read" line loads the chosen version and counts the activities
// of the open project it has by ID, so a wrong project is seen before the run.
import React from 'react';
import { versionsOfCode, findCutoff, matchStats } from '../logic/prevVersion.js';
import { Chip } from './c04kit.jsx';

/** the store rows (null while read) and the chosen version's order read: { id, ok, ver, verNo, code, n, matched, missing } (null when none is chosen) */
export function usePrevInfo(api, d) {
  const app = api.app, [rows, setRows] = React.useState(null), [info, setInfo] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    Promise.resolve(app.projApi ? app.projApi.projects() : []).then(r => live && setRows(r)).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [app.state && app.state.projRows]); // eslint-disable-line react-hooks/exhaustive-deps -- re-read when the project list changes
  React.useEffect(() => {
    let live = true;
    const f = rows && d.previousVersion ? findCutoff(rows, d.previousVersion) : null;
    if (!f) { setInfo(null); return undefined; }
    app.projApi.loadVersion(f.cutoff.id).then(({ project }) => live && setInfo({ id: f.cutoff.id, ok: true, ver: f.cutoff.label, verNo: f.cutoff.ver, code: f.row.code, ...matchStats(project, app.project) })).catch(() => live && setInfo({ id: f.cutoff.id, ok: false }));
    return () => { live = false; };
  }, [rows, d.previousVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, info };
}

export default function F18Prev({ api, d, set, hasScreen, rows, info }) {
  const t = api.t, app = api.app, act = app.projActive && app.projActive(), openId = act ? act.cutoff.id : null;
  const openCode = act ? act.project.code : app._custom && app._custom.proj ? app._custom.proj.code : '';
  const found = rows && d.previousVersion ? findCutoff(rows, d.previousVersion) : null;
  const [typed, setCode] = React.useState(null); // what the user typed; until then the code of the chosen version, else this project's
  const code = typed ?? (found ? found.row.code : openCode);
  const known = rows || [], vc = versionsOfCode(known, code, openId), chosen = vc.versions.find(c => c.id === d.previousVersion);
  const pick = (v) => {
    setCode(v);
    if (d.previousVersion && !versionsOfCode(known, v, openId).versions.some(c => c.id === d.previousVersion)) set({ previousVersion: null });
  };
  const loading = rows === null, bad = !loading && !vc.found && code.trim() !== '';
  const norm = (s) => String(s || '').trim().toUpperCase();
  return (
    <div style={{ marginTop: 8 }} data-testid="f18-prev">
      <div className="c4-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="c4-field">{t('ws.rcs.pv_code')} {norm(code) !== norm(openCode) ? <Chip kind="warn" testid="f18-prev-changed">{t('ws.rcs.pv_changed')}</Chip> : null}
          <input value={code} list="f18-prev-codes" onChange={(e) => pick(e.target.value)} aria-invalid={bad || undefined} aria-describedby="f18-prev-hint" data-testid="f18-prev-code" />
          <datalist id="f18-prev-codes">{known.map(r => <option key={r.id} value={r.code} />)}</datalist></label>
        <label className="c4-field">{t('ws.rcs.pv_storage')}
          <select value="project" onChange={() => {}} data-testid="f18-prev-storage"><option value="project">{t('ws.rcs.pv_project')}</option><option value="file" disabled>{t('ws.rcs.pv_file')}</option></select></label>
        <label className="c4-field">{t('ws.rcs.pv_version')}
          <select value={d.previousVersion || ''} disabled={loading || !vc.versions.length && !d.previousVersion && !hasScreen} onChange={(e) => set({ previousVersion: e.target.value ? +e.target.value : null })} data-testid="f18-prev-version">
            <option value="">{hasScreen ? t('ws.rcs.pv_screen') : t('ws.rcs.pv_none')}</option>
            {vc.versions.map(c => <option key={c.id} value={c.id}>{c.label} · {c.cutoff_date}</option>)}
            {d.previousVersion && !chosen && !loading ? <option value={d.previousVersion}>{t('ws.rcs.pv_gone')}</option> : null}
          </select></label>
      </div>
      <div className="c4-note" id="f18-prev-hint" role="status" data-testid="f18-prev-state">
        {loading ? t('ws.rcs.pv_loading', { code }) : bad ? <span className="c4-bad" role="alert" data-testid="f18-prev-notfound">{t('ws.rcs.pv_not_found', { code: code.trim() })}</span>
          : vc.found && !vc.versions.length ? t('ws.rcs.pv_no_versions', { code: vc.row.code }) : vc.found ? t('ws.rcs.pv_count', { n: vc.versions.length }) : t('ws.rcs.pv_code_hint')}
      </div>
      <div className="c4-note" data-testid="f18-prev-file-na">{t('ws.rcs.pv_file_na')}</div>
      {info && info.ok ? (
        <div className="c4-row" style={{ gap: 8 }} data-testid="f18-prev-read">
          <Chip kind={info.missing.length ? 'warn' : 'good'}>{info.missing.length ? t('ws.rcs.pv_read_poor', { matched: info.matched, n: info.n }) : t('ws.rcs.pv_read')}</Chip>
          <span>{t('ws.rcs.pv_read_ok', { code: info.code, ver: info.ver, n: info.n, matched: info.matched })}</span>
        </div>
      ) : null}
      {info && info.ok && info.missing.length ? <div className="c4-note c4-bad" role="alert" data-testid="f18-prev-poor">{t('ws.rcs.pv_poor', { k: info.missing.length, ver: info.ver })}</div> : null}
    </div>
  );
}
