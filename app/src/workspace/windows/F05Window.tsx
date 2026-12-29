// F05 Storage, Save as and the version manager: Versions (lifecycle, baseline, properties), Open from storage (and from a file), Save as /
// Save without costs, Backups and crash recovery. Rules and store calls: workspace/logic/versions.js; autosave, backups on save and the
// journal are written by state/history.js. Every change of the stored versions goes through the Projects store (never overwrites).
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as V from '../logic/versions.js';
import * as S from '../logic/schedulePage.ts';
import { fmtDate, nextPeriod, latestCutoff, reviveProject } from '../../projects/store.ts';
import { createAuditLog, auditUser } from '../../projects/auditLog.ts';
import { loadBookmarks } from '../logic/viewState.ts';
import { projectHash } from '../logic/refBooks.ts';
import { addStrings } from '../../i18n/index.js';
import ui6 from '../../i18n/ws/ui6.json' with { type: 'json' };
import { useWatch, useAppRev, useRun, Btn, Chip, Sec, Tabs, Kpi, Check, stamp, hhmm, downloadText } from './c08kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

addStrings(ui6);
const STATE_KIND: any = { Draft: 'warn', Calculated: 'warn', Saved: 'good', Updated: 'good', Scenario: 'na', Truncated: 'na', Baseline: 'good', Exported: 'na' };
const ACCEPT: any = '.xer,.xml,.p6xml,.xlsx,.xlsm,.sm,.json,.sprj,.txt';

export default function F05Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app, store: any = app.projApi;
  useAppRev(api);
  useWatch(() => { const i = app.histInfo(); return i.unsaved + '|' + (app._auto ? app._auto.at : 0) + '|' + (app._recovery ? 1 : 0) + '|' + (app.state.projRows || []).length; });
  const rows: any = app.state.projRows || [], active: any = app.projActive ? app.projActive() : null;
  const info: any = app.histInfo(), project: any = api.project();
  const [tabSel, setTab] = React.useState<any>(null), tab: any = tabSel || (props && props.tab) || (active ? 'versions' : 'open');
  const [run, err, setErr] = useRun();
  const [ok, setOk] = React.useState('');
  const [sel, setSel] = React.useState<any>(null);
  const [q, setQ] = React.useState('');
  const [guard, setGuard] = React.useState<any>(null);
  const [stTab, setStTab] = React.useState('my');
  const [extIt, setExtIt] = React.useState<any>(null);
  const [relink, setRelink] = React.useState('backup');
  const [tick, bump] = React.useReducer((n: any) => n + 1, 0);
  React.useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const storageMode: any = (typeof document !== 'undefined' && document.documentElement.dataset.store) || 'local';
  const orgOn: any = storageMode === 'remote';
  const ls: any = typeof localStorage !== 'undefined' ? localStorage : null;
  const row: any = active ? active.project : null;
  const reg: any = ls ? V.readStorages(ls) : null; // W-57: the user-named storages (V.readStorages), re-read on every render so a create / rename / delete shows at once
  const [newName, setNewName] = React.useState('');
  const userSt: any = reg && reg.list.find((x: any) => x.id === stTab);
  const stOpts: any = (extra: any = []) => [...extra, ...(reg ? reg.list : []).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)];
  const audit: any = row ? createAuditLog().list(row.code) : [];
  const exported: any = row ? V.exportedSet(audit, row.code) : new Set();
  const baseline: any = V.baselineOf(project), bstat: any = V.baselineStatus(baseline, rows, row ? row.code : '', ((cid: any) => S.listTags(store, cid)) as any);
  const superseded: any = row ? V.supersededIds(row) : new Set();
  const stateOf: any = (c: any) => {
    const isOpen: any = !!active && active.cutoff.id === c.id;
    return V.lifecycleOf({ stored: V.readState(store, c.id), open: isOpen, dirty: info.unsaved > 0, calculated: !!app.leveled, baseline: !!baseline && String(c.ver) === baseline.version && (!baseline.code || baseline.code === (row && row.code)), exported: exported.has(c.label), superseded: superseded.has(c.id) });
  };
  const feedOf: any = (c: any) => { const u = (app.state.updates || []).find((x: any) => x.kind === 'version' && x.title.includes(row.code + ' · ' + c.label)); return u ? u.title : ''; };
  React.useEffect(() => {
    if (tab !== 'open' || (stTab !== 'books' && stTab !== 'reports')) return undefined;
    let dead: any = false; setExtIt(null);
    V.extItems(store, rows).then((r: any) => { if (!dead) setExtIt(r); }).catch(() => { if (!dead) setExtIt({ books: [], reports: [] }); });
    return () => { dead = true; };
  }, [tab, stTab, rows.length, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const after: any = async (msg: any) => { await app.projLoad(); bump(); setOk(msg || ''); };

  // ---- open another version, with the unsaved-changes prompt
  const guarded: any = (fn: any) => (info.unsaved > 0 ? setGuard(() => fn) : run(fn));
  const openVersion: any = (p: any, c: any) => guarded(async () => { setGuard(null); await app.projOpen(p, c.id); await after(t('ws.ver.opened', { name: p.code + ' ' + c.label })); });
  const saveThenOpen: any = async () => { const fn = guard; await run(async () => { if (active) await app.projSaveVersion(active.cutoff.id); setGuard(null); await fn(); }); };
  const onFile: any = (e: any) => run(async () => {
    const f: any = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    const text: any = /\.json$/i.test(f.name) ? await f.text() : null;
    if (text && V.isContainerText(text)) {
      const c: any = V.readContainer(text), p: any = reviveProject(app.E, c.project);
      const r: any = await V.saveAs(store, { code: c.code, name: c.name, project: p, startDate: c.startDate, date: undefined, label: c.label });
      await app.projLoad(); await app.projOpen((await store.projects()).find((x: any) => x.id === r.project.id), r.cutoff.id); bump(); setOk(t('ws.ver.opened', { name: c.code + ' ' + c.label })); return;
    }
    if (text) { try { const c = JSON.parse(text); if (c && c.kind === V.KIND) V.readContainer(text); } catch (x: any) { if (x.code) throw x; } }
    await app.importFile(f, { toProject: true }); setOk(t('ws.ver.imported', { name: f.name }));
  });

  // ---- baseline
  const [bpick, setBpick] = React.useState({ code: '', ver: '' });
  const [bslot, setBslot] = React.useState('project'); // FEAT-08: which named baseline a Set writes
  const named: any = V.baselinesOf(project);
  const setBaseline: any = (p: any, c: any, tag: any = null) => run(async () => { // tag: a saved tag of that schedule (WS-006)
    const r: any = api.commit(V.withNamedBaseline(project, bslot, { code: p.code, version: c.ver, storage: storageMode === 'remote' ? 'organisation' : 'local', ...(tag ? { tag: tag.id, tagName: tag.name } : {}) }), t('ws.ver.baseline_label'));
    if (!r.ok) throw new Error(r.error); setOk(t('ws.ver.baseline_set', { name: (bslot !== 'project' ? t('ws.ver.bl_' + bslot) + ': ' : '') + p.code + ' ' + c.label + (tag ? ' · ' + tag.name : '') }));
  });
  const bOpt: any = bstat.missing ? V.relinkOptions(baseline, ls && row ? V.listBackups(ls, row.id) : [], row ? row.code : '') : null;
  const doRelink: any = () => {
    if (relink === 'clear') { clearBaseline(); return; }
    if (relink === 'choose') { const el = document.querySelector('[data-testid="f05-bl-code"]'); if (el) (el as any).focus(); return; }
    run(async () => {
      const r: any = await V.relinkFromBackup(store, ls, app.E, project, baseline, bOpt.backup, row.code);
      const res: any = api.commit(r.project, t('ws.ver.baseline_label')); if (!res.ok) throw new Error(res.error);
      await app.projLoad(); bump(); setOk(t('ws.ver.rl_done', { file: V.versionFileName(row.code, r.cutoff.ver) }));
    });
  };
  const clearBaseline: any = () => run(async () => { api.commit(V.withBaseline(project, null), t('ws.ver.baseline_label')); setOk(t('ws.ver.baseline_cleared')); });

  // ---- project page (PlanLab WS-003 / 004 / 006 / 007 / 010): baseline, editors and last update per schedule, the Open caret, saved tags
  const [bl, setBl] = React.useState<any>({}), [hashes, setHashes] = React.useState<any>({});
  const [ren, setRen] = React.useState<any>(null);
  const [del, setDel] = React.useState<any>(null);
  const [tagName, setTagName] = React.useState('');
  React.useEffect(() => {
    if (tab !== 'versions' || !row) return undefined;
    let dead: any = false;
    // ponytail: reads every stored version once to name its baseline; keep the reference on the version record when projects hold many large versions
    Promise.all(row.cutoffs.filter((c: any) => c.id !== active.cutoff.id).map((c: any) => store.loadVersion(c.id).then((v: any) => [c.id, V.baselineOf(v.project), projectHash(v.project)], () => [c.id, null, null]))).then((e: any) => { if (!dead) { setBl(Object.fromEntries(e.map((x: any) => [x[0], x[1]]))); setHashes(Object.fromEntries(e.filter((x: any) => x[2]).map((x: any) => [x[0], x[2]]))); } });
    return () => { dead = true; };
  }, [tab, row && row.id, row && row.cutoffs.length, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const tagsOf: any = (cid: any) => { try { return S.listTags(store, cid); } catch { return []; } };
  const srows: any = row ? S.scheduleRows(row, { audit, projects: rows, baselines: { ...bl, [active.cutoff.id]: baseline }, openCid: active.cutoff.id, hashes: { ...hashes, [active.cutoff.id]: projectHash(project) }, bookmarks: loadBookmarks(), scenarios: app.scenarios || [], tags: Object.fromEntries(row.cutoffs.map((c: any) => [c.id, tagsOf(c.id)])) }) : [];
  const caret: any = (e: any, r: any, c: any) => {
    const act: any = {
      newtab: () => window.open(app.viewShareUrl({ tab: 'gantt', project: row.code, version: c.label }), '_blank', 'noopener'),
      clone: () => run(async () => { const n = await store.saveVersion(c.id, {}); await after(t('ws.ver.cloned', { label: n.label })); }),
      baseline: () => setBaseline(row, c),
      rename: () => setRen({ id: c.id, label: c.label }),
      delete: () => setDel(r),
    };
    const b: any = e.currentTarget.getBoundingClientRect();
    api.contextMenu({ x: b.left, y: b.bottom, items: S.openMenu(r, { role: api.role(), versions: row.cutoffs.length, locked: superseded.has(c.id) }).map((i: any) => ({ id: i.id, label: t('ws.ver.m_' + i.id), disabled: i.disabled, reason: i.disabled ? t('ws.ver.why_' + i.reason) : '', run: act[i.id] })) });
  };
  const doRename: any = () => run(async () => { await V.patchVersionMeta(store, row, ren.id, { label: ren.label }); setRen(null); await after(''); });
  const doDelete: any = () => run(async () => {
    if (del.kind === 'tag') store.deleteRecord(del.cid, S.TAG, del.id); else await store.deleteCutoff(del.id);
    setDel(null); await after(t('ws.ver.deleted', { name: del.name }));
  });
  const doTag: any = () => run(async () => {
    try { S.saveTag(store, active.cutoff.id, tagName, { project, startDate: app.state.startDate, by: auditUser() }); } catch (x: any) { throw x.problem ? new Error(t('ws.ver.tag_' + x.problem)) : x; }
    setOk(t('ws.ver.tag_saved', { name: tagName.trim() })); setTagName(''); bump();
  });
  const restoreTag: any = (g: any) => run(async () => {
    const f: any = S.tagProject(store, app.E, g.cid, g.id), r: any = f && api.commit(f.project, t('ws.ver.tag_restore_label', { name: g.name }));
    if (!r || !r.ok) throw new Error((r && r.error) || t('ws.ver.tag_gone'));
  });

  // ---- save as
  const [sa, setSa] = React.useState<any>(null);
  const form: any = { code: row ? row.code : 'NEW', name: project ? project.name : '', label: '', date: null, noCosts: false, storage: 'local', userStorage: '', ...(sa || {}) };
  const setForm: any = (patch: any) => setSa({ ...form, ...patch });
  const codeUp: any = String(form.code || '').trim().toUpperCase();
  const targetRow: any = rows.find((p: any) => p.code === codeUp);
  // a new version of an existing code follows its latest data date by a week; a new code keeps the data date of the version it copies
  const defDate: any = targetRow ? nextPeriod(latestCutoff(targetRow).cutoff_date) : active ? active.cutoff.cutoff_date : new Date().toISOString().slice(0, 10);
  form.date = form.date || defDate;
  const nextVer: any = targetRow ? Math.max(...targetRow.cutoffs.map((c: any) => c.ver)) + 1 : 1;
  const costList: any = project ? V.costFields(project) : [];
  const doSave: any = () => run(async () => {
    if (form.storage === 'organisation' && !orgOn) throw new Error(t('ws.ver.org_off'));
    const res: any = await V.saveAs(store, { code: codeUp, name: form.name, label: form.label, date: form.date, project, startDate: app.state.startDate, noCosts: form.noCosts });
    if (res.created && form.userStorage) V.assignProject(ls, res.project.id, form.userStorage); // a NEW project goes into the chosen named storage; a new version stays where its project is
    const v: any = await store.loadVersion(res.cutoff.id);
    const prow: any = (await store.projects()).find((p: any) => p.id === res.project.id);
    V.onVersionSaved(store, ls, { row: prow, cutoff: res.cutoff, project: v.project, startDate: v.startDate, steps: app._hist ? app._hist.steps.slice(0, app._hist.cursor) : [] });
    app.pushUpdate('version', 'Saved ' + prow.code + ' · ' + res.cutoff.label, 'data date ' + res.cutoff.cutoff_date + ' · ' + res.cutoff.activity_count + ' activities');
    await app.projLoad();
    if (!form.noCosts) { app.histClearAuto(); app._histDirty = 0; await app.projOpen((await store.projects()).find((p: any) => p.id === prow.id), res.cutoff.id); }
    setSa(null); bump(); setOk(t(form.noCosts ? 'ws.ver.saved_nocost' : 'ws.ver.saved_as', { file: V.versionFileName(prow.code, res.cutoff.ver), label: res.cutoff.label }));
  });

  // ---- backups
  // the backups of every project in the chosen storage (the open project's storage first): the list is per storage, as the Open dialog is
  const [bkSel, setBkSel] = React.useState('');
  const bkTab: any = bkSel || (row && V.rowsIn([row], 'demo').length ? 'demo' : (reg && V.storageOfProject(reg, row && row.id)) || 'my');
  const rowOf: any = (pid: any) => rows.find((p: any) => p.id === pid);
  // NFR-006: the backups browser storage could not hold (large projects) are in the IndexedDB journal, listed after the others
  const [jbak, setJbak] = React.useState<any[]>([]);
  React.useEffect(() => { if (tab === 'backups' && typeof indexedDB !== 'undefined') V.journalBackups(indexedDB).then(setJbak); }, [tab, tick, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const inTab: any = (b: any) => { const r = rowOf(b.pid); return r && V.rowsIn([r], bkTab, reg).length === 1; };
  const backups: any = (ls ? V.listBackups(ls).filter(inTab) : []).concat(jbak.filter(inTab));
  const lastTest: any = ls ? V.lastRestoreTest(ls) : null;
  const autoRow: any = ls && row ? V.readAutoSave(ls, app.histAutoId ? app.histAutoId() : '') : null;
  const restore: any = (b: any) => run(async () => {
    // the open version is backed up first, so a restore can itself be undone from this list
    if (active && project) V.makeBackup(ls, { pid: row.id, code: row.code, cid: active.cutoff.id, ver: active.cutoff.ver, label: active.cutoff.label, project, startDate: app.state.startDate, trigger: 'before-restore', backupMax: app.histPrefs().backupMax });
    const c: any = await (b.key ? V.restoreJournalBackup(store, indexedDB, app.E, b.key) : V.restoreBackup(store, ls, app.E, b.id)); await after(t('ws.ver.restored', { label: c.label }));
  });
  const testB: any = (b: any) => run(async () => { const r = V.testRestore(ls, app.E, b.id); bump(); if (!r.ok) throw new Error(t('ws.ver.test_failed', { error: r.error })); setOk(t('ws.ver.test_ok', { n: r.activities })); });
  const exportV: any = (c: any) => run(async () => {
    const v: any = await store.loadVersion(c.id);
    downloadText(api, V.versionFileName(row.code, c.ver) + '.json', V.serializeContainer(V.containerOf({ code: row.code, name: row.name, ver: c.ver, label: c.label, cutoff_date: c.cutoff_date, startDate: v.startDate, notes: c.notes, project: v.project, journal: V.journalOf(store, c.id) })), 'application/json');
    logAuditExport(row, c);
  });
  const logAuditExport: any = (r: any, c: any) => { try { createAuditLog().append({ action: 'export', project: r.code, version: c.label, text: 'Version file ' + V.versionFileName(r.code, c.ver) }); } catch { /* audit is best effort */ } bump(); };

  const auto: any = app._auto, rec: any = app._recovery;
  const shownRows: any = V.rowsIn(rows, stTab, reg).filter((p: any) => !q || (p.code + ' ' + p.name).toLowerCase().includes(q.toLowerCase()));
  const sc: any = sel && row ? row.cutoffs.find((c: any) => c.id === sel) : null;

  return (
    <div className="c4" data-testid="f05" data-tick={tick}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.ver.title')}</span>
        <span className="c4-sub">{row ? row.code + ' · ' + row.name + ' · ' + active.cutoff.label : t('ws.ver.no_project')}</span>
        <span className="c4-grow" />
        <Chip kind={orgOn ? 'good' : 'na'} testid="f05-storage">{orgOn ? t('ws.ver.st_org') : t('ws.ver.st_local')}</Chip>
        <span className="c4-sub" data-testid="f05-auto">{info.unsaved > 0 ? t('ws.ver.auto_on', { time: auto ? hhmm(auto.at) : t('ws.ver.auto_soon'), n: info.unsaved }) : t('ws.ver.auto_idle')}</span>
        {active ? <Btn kind="primary" onClick={() => run(async () => { const c = await app.projSaveVersion(active.cutoff.id); await after(c ? t('ws.ver.saved', { label: c.label }) : ''); })} data-testid="f05-save">{t('ws.ver.save_version')}</Btn> : null}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'versions', label: t('ws.ver.tab_versions') }, { v: 'open', label: t('ws.ver.tab_open') }, { v: 'saveas', label: t('ws.ver.tab_saveas') }, { v: 'backups', label: t('ws.ver.tab_backups') }]} />
      <div className="c4-body">
        {rec ? (
          <div className="c8-banner" data-testid="f05-recovery"><b>{V.recoveryNote(rec)}</b><span>{(rec.labels || []).join(', ')}</span><span className="c4-grow" />
            <Btn kind="primary" onClick={() => run(async () => { const r = app.histRecover(); if (!r.ok) throw new Error(r.error); bump(); })} data-testid="f05-recover">{t('ws.ver.recover')}</Btn>
            <Btn onClick={() => { app.histClearAuto(); bump(); }} data-testid="f05-discard">{t('ws.ver.discard')}</Btn></div>
        ) : null}
        {err ? <div className="c8-banner bad" data-testid="f05-error" role="alert"><span>{err}</span><span className="c4-grow" /><Btn onClick={() => setErr('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f05-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {ren ? (
          <div className="c8-banner" data-testid="f05-rename"><input type="text" value={ren.label} aria-label={t('ws.ver.m_rename')} onChange={(e: any) => setRen({ ...ren, label: e.target.value })} onKeyDown={(e: any) => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRen(null); }} autoFocus /><span className="c4-grow" />
            <Btn kind="primary" onClick={doRename} data-testid="f05-rename-ok">{t('ws.ver.m_rename')}</Btn><Btn onClick={() => setRen(null)}>{t('ws.ver.cancel')}</Btn></div>
        ) : null}
        {del ? (
          <div className="c8-banner bad" data-testid="f05-delete" role="alertdialog"><span>{t('ws.ver.delete_ask', { name: del.name })}</span><span className="c4-grow" />
            <Btn kind="primary" onClick={doDelete} data-testid="f05-delete-ok">{t('ws.ver.m_delete')}</Btn><Btn onClick={() => setDel(null)}>{t('ws.ver.cancel')}</Btn></div>
        ) : null}
        {guard ? (
          <div className="c8-banner" data-testid="f05-guard" role="alertdialog"><span>{t('ws.ver.guard', { n: info.unsaved, steps: info.count })}</span><span className="c4-grow" />
            {active ? <Btn kind="primary" onClick={saveThenOpen} data-testid="f05-guard-save">{t('ws.ver.guard_save')}</Btn> : null}
            <Btn onClick={() => run(guard)} data-testid="f05-guard-discard">{t('ws.ver.guard_discard')}</Btn><Btn onClick={() => setGuard(null)}>{t('ws.ver.cancel')}</Btn></div>
        ) : null}

        {tab === 'versions' ? (
          row ? (
            <>
              <div className="c8-scroll">
                <table className="c4-tbl" data-testid="f05-versions" data-page="f05-schedules">
                  <thead><tr><th>{t('ws.ver.version')}</th><th>{t('ws.ver.file')}</th><th>{t('ws.ver.date')}</th><th className="n">{t('ws.ver.acts')}</th><th>{t('ws.ver.state')}</th><th>{t('ws.ver.baseline')}</th><th>{t('ws.ui6.col_type')}</th><th>{t('ws.ver.editors')}</th><th>{t('ws.ver.last_update')}</th><th>{t('ws.ui6.col_outdated')}</th><th>{t('ws.ui6.col_bookmarks')}</th><th>{t('ws.ver.feed')}</th><th>{t('ws.ui6.col_actions')}</th></tr></thead>
                  <tbody>
                    {srows.filter((r: any) => r.kind === 'schedule').map((r0: any) => row.cutoffs.find((c: any) => c.id === r0.id)).map((c: any) => {
                      const lc: any = stateOf(c), isOpen: any = active.cutoff.id === c.id, sr: any = srows.find((r: any) => r.key === 'v' + c.id) || { editors: [] };
                      return (
                        <React.Fragment key={c.id}>
                        <tr className={'c8-click' + (sel === c.id ? ' c8-sel' : '')} onClick={() => setSel(sel === c.id ? null : c.id)} data-testid={'f05-ver-' + c.ver} tabIndex={0} onKeyDown={keyActivate(() => setSel(sel === c.id ? null : c.id))}>
                          <td style={sr.depth ? { paddingLeft: 14 * sr.depth + 8 } : undefined}>{sr.depth ? '└ ' : ''}<b>{c.label}</b>{isOpen ? <span className="c4-sub"> {t('ws.ver.open_mark')}</span> : null}</td>
                          <td className="c4-mono">{V.versionFileName(row.code, c.ver)}</td><td className="c8-nw">{fmtDate(c.cutoff_date)}</td><td className="n">{c.activity_count}</td>
                          <td><Chip kind={(STATE_KIND as any)[lc.state]} testid={'f05-state-' + c.ver}>{t('ws.ver.s_' + lc.state.toLowerCase())}</Chip>{lc.superseded ? <Chip kind="na" title={t('ws.ver.immutable')}>{t('ws.ver.locked')}</Chip> : null}{lc.exported ? <Chip kind="na">{t('ws.ver.s_exported')}</Chip> : null}</td>
                          <td>{lc.baseline ? <Chip kind="good" testid={'f05-bl-' + c.ver}>{t('ws.ver.bl_mark')}</Chip> : ''}<span data-testid={'f05-blof-' + c.ver}>{sr.baseline || ''}</span></td>
                          <td data-testid={'f05-type-' + c.ver}>{t('ws.ui6.t_' + sr.type)}</td>
                          <td data-testid={'f05-editors-' + c.ver}>{sr.editors.join(', ')}</td><td className="c8-nw" data-testid={'f05-last-' + c.ver}>{sr.last ? stamp(sr.last) : ''}</td>
                          <td data-testid={'f05-outdated-' + c.ver}>{sr.outdated ? <Chip kind="warn" title={t('ws.ui6.outdated_tip')}>{t('ws.ui6.outdated_yes')}</Chip> : ''}</td>
                          <td className="n" data-testid={'f05-bm-' + c.ver}>{sr.bookmarks || ''}</td>
                          <td className="c4-muted">{feedOf(c)}</td>
                          <td style={{ whiteSpace: 'nowrap' }} onClick={(e: any) => e.stopPropagation()}>
                            {!isOpen ? <Btn kind="link" onClick={() => openVersion(row, c)} data-testid={'f05-open-' + c.ver}>{t('ws.ver.open')}</Btn> : null}
                            <Btn kind="link" aria-haspopup="menu" aria-label={t('ws.ver.more', { name: c.label })} onClick={(e: any) => caret(e, sr, c)} data-testid={'f05-caret-' + c.ver}>▾</Btn>
                            <Btn kind="link" onClick={() => setBaseline(row, c)} data-testid={'f05-setbl-' + c.ver}>{t('ws.ver.set_baseline')}</Btn>
                            {!isOpen ? <Btn kind="link" onClick={() => api.open('F36', { a: c.id })} data-testid={'f05-cmp-' + c.ver}>{t('ws.ver.compare')}</Btn> : null}
                          </td>
                        </tr>
                        {srows.filter((r: any) => (r.kind === 'tag' && r.cid === c.id) || (r.kind === 'clone' && isOpen)).map((r: any) => (
                          <tr key={r.key} className="c4-muted" data-testid={'f05-sub-' + r.key}>
                            <td colSpan={5} style={{ paddingLeft: 14 * r.depth + 8 }}>{'└ '}{r.name} <Chip kind="na">{t('ws.ver.k_' + r.kind)}</Chip></td>
                            <td /><td>{r.kind === 'clone' ? t('ws.ui6.t_cloned') : ''}</td><td>{r.editors.join(', ')}</td><td className="c8-nw">{r.last ? stamp(r.last) : ''}</td><td /><td /><td />
                            <td style={{ whiteSpace: 'nowrap' }}>{r.kind === 'tag'
                              ? <><Btn kind="link" onClick={() => restoreTag(r)} data-testid={'f05-tag-restore-' + r.id}>{t('ws.ver.tag_restore')}</Btn><Btn kind="link" onClick={() => setBaseline(row, c, r)} disabled={api.role() === 'viewer'} data-testid={'f05-tag-setbl-' + r.id}>{t('ws.ver.set_baseline')}</Btn><Btn kind="link" onClick={() => setDel(r)}>{t('ws.ver.m_delete')}</Btn></>
                              : <Btn kind="link" onClick={() => app.restoreScenario(r.id)}>{t('ws.ver.open')}</Btn>}</td>
                          </tr>
                        ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="c8-bar" data-testid="f05-page-actions">
                <Btn onClick={() => run(async () => { const n = await store.saveVersion(active.cutoff.id, {}); await after(t('ws.ver.cloned', { label: n.label })); })} disabled={api.role() === 'viewer'} data-testid="f05-add-schedule" {...api.tip(t('ws.ui6.add_schedule_t'))}>{t('ws.ui6.add_schedule')}</Btn>
                <label className="c4-btn" style={{ cursor: 'pointer' }}>{t('ws.ui6.upload_schedule')}<input type="file" accept={ACCEPT} onChange={onFile} style={{ display: 'none' }} data-testid="f05-upload" /></label>
                <span className="c4-grow" />
                <div data-testid="f05-derived" className="c4-sub"><b>{t('ws.ui6.derived')}</b>: {(() => { const d = S.derivedPanel(srows, active.cutoff.id); return d.length ? d.map((r: any) => r.name).join(', ') : t('ws.ui6.derived_none'); })()}</div>
              </div>
              <div className="c8-bar" data-testid="f05-tags">
                <b>{t('ws.ver.tags_title')}</b>
                <input type="text" value={tagName} maxLength={60} placeholder={t('ws.ver.tag_name')} aria-label={t('ws.ver.tag_name')} onChange={(e: any) => setTagName(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') doTag(); }} data-testid="f05-tag-name" />
                <Btn onClick={doTag} disabled={api.role() === 'viewer'} data-testid="f05-tag-save">{t('ws.ver.tag_save')}</Btn>
                <span className="c4-sub">{t('ws.ver.tags_n', { n: srows.filter((r: any) => r.kind === 'tag').length })}</span>
                <span className="c4-grow" />
                <Btn onClick={() => api.open('F85', { tab: 'all', run: true })} data-testid="f05-checks">{t('ws.ver.checks')}</Btn>
              </div>
              <div className="c8-cols">
                <Sec title={t('ws.ver.baseline_title')} testid="f05-baseline" kind={bstat.missing ? 'bad' : ''}>
                  {bstat.set ? (
                    <div className="c4-row"><b data-testid="f05-bl-ref">{baseline.code || row.code} · {t('ws.ver.version')} {baseline.version}</b>{bstat.ok ? <Chip kind="good">{bstat.cutoff.label}{baseline.tag != null ? ' · ' + baseline.tagName : ''}</Chip> : <Chip kind="bad">{t('ws.ver.missing')}</Chip>}<span className="c4-grow" /><Btn kind="link" onClick={clearBaseline}>{t('ws.ver.clear')}</Btn></div>
                  ) : <div className="c4-note">{t('ws.ver.no_baseline')}</div>}
                  {['contract', 'last'].filter((s: any) => named[s]).map((s: any) => <div key={s} className="c4-row" data-testid={'f05-bl-named-' + s}><b>{t('ws.ver.bl_' + s)}</b><span>{named[s].code || row.code} · {t('ws.ver.version')} {named[s].version}{named[s].tag != null ? ' · ' + named[s].tagName : ''}</span><span className="c4-grow" /><Btn kind="link" onClick={() => run(async () => { api.commit(V.withNamedBaseline(project, s, null), t('ws.ver.baseline_label')); setOk(t('ws.ver.baseline_cleared')); })} data-testid={'f05-bl-clear-' + s}>{t('ws.ver.clear')}</Btn></div>)}
                  {bstat.missing ? (
                    <div className="c8-banner bad" data-testid="f05-relink" style={{ display: 'block' }}>
                      <div>{t('ws.ver.relink', { reason: bstat.reason })}</div>
                      <div className="c4-field" role="radiogroup" aria-label={t('ws.ver.relink_h')} style={{ marginTop: 6 }}>
                        <label><input type="radio" name="f05-rl" checked={relink === 'backup'} disabled={!bOpt.backup} onChange={() => setRelink('backup')} data-testid="f05-rl-backup" /> {bOpt.backup ? t('ws.ver.rl_backup', { file: V.versionFileName(bOpt.code, bOpt.version), date: stamp(bOpt.backup.at) }) : t('ws.ver.rl_nobackup', { file: V.versionFileName(bOpt.code, bOpt.version) })}</label>
                        <label><input type="radio" name="f05-rl" checked={relink === 'choose'} onChange={() => setRelink('choose')} data-testid="f05-rl-choose" /> {t('ws.ver.rl_choose')}</label>
                        <label><input type="radio" name="f05-rl" checked={relink === 'clear'} onChange={() => setRelink('clear')} data-testid="f05-rl-clear" /> {t('ws.ver.rl_clear')}</label>
                      </div>
                      <div className="c8-bar" style={{ marginTop: 6 }}><Btn kind="primary" onClick={doRelink} data-testid="f05-rl-apply">{t('ws.ver.rl_apply')}</Btn>
                        <span className="c4-sub" data-testid="f05-rl-used">{t('ws.ver.rl_used')} {V.BASELINE_USED_BY.map((k: any) => t('ws.ver.used_' + k)).join(', ')}</span></div>
                    </div>
                  ) : null}
                  <div className="c8-bar" style={{ marginTop: 8 }}>
                    <select value={bslot} onChange={(e: any) => setBslot(e.target.value)} aria-label={t('ws.ver.bl_slot')} data-testid="f05-bl-slot">{V.BASELINE_SLOTS.map((s: any) => <option key={s} value={s}>{t('ws.ver.bl_' + s)}</option>)}</select>
                    <select value={bpick.code || row.code} onChange={(e: any) => setBpick({ code: e.target.value, ver: '' })} aria-label={t('ws.ver.code')} data-testid="f05-bl-code">{rows.map((p: any) => <option key={p.id} value={p.code}>{p.code}</option>)}</select>
                    <select value={bpick.ver} onChange={(e: any) => setBpick({ ...bpick, ver: e.target.value })} aria-label={t('ws.ver.version')} data-testid="f05-bl-ver"><option value="">{t('ws.ver.pick')}</option>{(rows.find((p: any) => p.code === (bpick.code || row.code)) || row).cutoffs.map((c: any) => <option key={c.id} value={c.ver}>{c.label}</option>)}</select>
                    <Chip kind="na">{orgOn ? t('ws.ver.st_org') : t('ws.ver.st_local')}</Chip>
                    <Btn onClick={() => { const p = rows.find((x: any) => x.code === (bpick.code || row.code)), c = p && p.cutoffs.find((x: any) => String(x.ver) === String(bpick.ver)); if (c) setBaseline(p, c); }} disabled={!bpick.ver} data-testid="f05-bl-apply">{t('ws.ver.set_baseline')}</Btn>
                  </div>
                  <div className="c4-note">{t('ws.ver.baseline_note')}</div>
                </Sec>
                <Sec title={t('ws.ver.props')} testid="f05-props">
                  {sc ? (
                    <>
                      <div className="c4-kpis">
                        <Kpi label={t('ws.ver.format')} value={V.FORMAT} testid="f05-format" />
                        <Kpi label={t('ws.ver.journal')} value={isOpenSel(active, sc) ? info.count : V.journalOf(store, sc.id).length} sub={t('ws.ver.steps')} testid="f05-journal" />
                        <Kpi label={t('ws.ver.file')} value={V.versionFileName(row.code, sc.ver)} />
                      </div>
                      <div className="c4-note" style={{ marginTop: 6 }}>{sc.notes || ''}</div>
                      <div className="c8-bar" style={{ marginTop: 6 }}><Btn onClick={() => exportV(sc)} data-testid="f05-export">{t('ws.ver.export_file')}</Btn>
                        {superseded.has(sc.id) ? <span className="c4-sub">{t('ws.ver.immutable')}</span> : null}</div>
                    </>
                  ) : <div className="c4-note">{t('ws.ver.select_row')}</div>}
                </Sec>
              </div>
              <Sec title={t('ws.ver.lifecycle')} testid="f05-lifecycle">
                <div className="c4-flow">{V.STATES.map((s: any) => <span key={s}>{t('ws.ver.s_' + s.toLowerCase())}</span>)}</div>
                <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.ver.lifecycle_note')}</div>
              </Sec>
            </>
          ) : <Sec><div className="c4-note" data-testid="f05-noproject">{t('ws.ver.not_stored')}</div><div className="c8-bar" style={{ marginTop: 8 }}><Btn kind="primary" onClick={() => setTab('saveas')}>{t('ws.ver.tab_saveas')}</Btn></div></Sec>
        ) : null}

        {tab === 'open' ? (
          <>
            <div className="c8-bar">
              <label className="c4-sub" htmlFor="f05-storage-sel">{t('ws.ver.storage')}</label>
              <select id="f05-storage-sel" value={stTab} onChange={(e: any) => setStTab(e.target.value)} data-testid="f05-storage-sel">{stOpts(V.STORAGE_TABS.map((k: any) => <option key={k} value={k}>{t('ws.ver.stab_' + k)}</option>))}</select>
              <Chip kind={orgOn ? 'good' : 'na'}>{orgOn ? t('ws.ver.st_org') : t('ws.ver.st_local')}</Chip>
              <input type="search" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={t('ws.ver.search')} aria-label={t('ws.ver.search')} data-testid="f05-search" />
              <span className="c4-grow" />
              <Btn disabled title={t('ws.ver.no_path')} data-testid="f05-show-folder">{t('ws.ver.show_folder')}</Btn>
              <label className="c4-btn" style={{ cursor: 'pointer' }}>{t('ws.ver.open_file')}<input type="file" accept={ACCEPT} onChange={onFile} style={{ display: 'none' }} data-testid="f05-file" /></label>
            </div>
            <div className="c8-bar" data-testid="f05-userstorages">
              <input value={newName} onChange={(e: any) => setNewName(e.target.value)} maxLength={V.STORAGE_NAME_MAX} placeholder={t('ws.ver.ust_name')} aria-label={t('ws.ver.ust_name')} data-testid="f05-ust-name" />
              <Btn onClick={() => run(async () => { const s = V.createStorage(ls, newName); setStTab(s.id); setNewName(''); bump(); setOk(t('ws.ver.ust_created', { name: s.name })); })} disabled={!ls || !newName.trim()} data-testid="f05-ust-create">{t('ws.ver.ust_create')}</Btn>
              <Btn onClick={() => run(async () => { V.renameStorage(ls, stTab, newName); setNewName(''); bump(); setOk(t('ws.ver.ust_renamed')); })} disabled={!userSt || !newName.trim()} data-testid="f05-ust-rename">{t('ws.ver.ust_rename')}</Btn>
              <Btn onClick={() => run(async () => { const back = V.deleteStorage(ls, stTab); setStTab('my'); bump(); setOk(t('ws.ver.ust_deleted', { n: back.length })); })} disabled={!userSt} data-testid="f05-ust-delete">{t('ws.ver.ust_delete')}</Btn>
              {userSt && shownRows.length ? <span className="c4-note">{t('ws.ver.ust_hint')}</span> : null}
            </div>
            <div className="c4-note">{t('ws.ver.formats')}</div>
            {stTab === 'books' || stTab === 'reports' ? (
              <div className="c8-scroll" style={{ flex: 1, minHeight: 140 }}>
                <table className="c4-tbl" data-testid={'f05-' + stTab}>
                  <thead>{stTab === 'books' ? <tr><th>{t('ws.ver.code')}</th><th>{t('ws.ver.name')}</th><th>{t('ws.ver.version')}</th><th className="n">{t('ws.ver.rules')}</th><th>{t('ws.ver.in_project')}</th><th aria-label={tr('ws.au.col_actions')} /></tr>
                    : <tr><th>{t('ws.ver.name')}</th><th>{t('ws.ver.kind')}</th><th>{t('ws.ver.scope')}</th><th>{t('ws.ver.saved')}</th><th>{t('ws.ver.in_project')}</th><th aria-label={tr('ws.au.col_actions')} /></tr>}</thead>
                  <tbody>
                    {!extIt ? <tr><td colSpan={6} className="c4-muted">{t('ws.ver.loading')}</td></tr> : null}
                    {extIt && stTab === 'books' ? extIt.books.filter((b: any) => !q || (b.code + ' ' + b.name).toLowerCase().includes(q.toLowerCase())).map((b: any) => (
                      <tr key={b.project.id + b.code} data-testid={'f05-book-' + b.code}><td className="c4-mono">{b.code}</td><td>{b.name}</td><td>v{b.version}</td><td className="n">{b.rules}</td><td>{b.project.code}</td>
                        <td><Btn kind="link" onClick={() => api.open('F70', { tab: 'book', book: JSON.stringify(b.book, null, 1) })} data-testid={'f05-open-book-' + b.code}>{t('ws.ver.open')}</Btn></td></tr>)) : null}
                    {extIt && stTab === 'reports' ? extIt.reports.filter((r: any) => !q || r.name.toLowerCase().includes(q.toLowerCase())).map((r: any) => (
                      <tr key={r.project.id + r.id} data-testid={'f05-report-' + r.id}><td>{r.name}</td><td>{r.kind}</td><td>{r.scope}</td><td className="c8-nw">{r.at}</td><td>{r.project.code}</td>
                        <td><Btn kind="link" onClick={() => (active && active.project.id === r.project.id ? api.open('F47') : openVersion(r.project, r.cutoff))} data-testid={'f05-open-report-' + r.id}>{t('ws.ver.open')}</Btn></td></tr>)) : null}
                    {extIt && ((stTab === 'books' && !extIt.books.length) || (stTab === 'reports' && !extIt.reports.length)) ? <tr><td colSpan={6} className="c4-muted" data-testid="f05-nothing">{t(stTab === 'books' ? 'ws.ver.no_books' : 'ws.ver.no_reports')}</td></tr> : null}
                  </tbody>
                </table>
              </div>
            ) : null}
            <div className="c8-scroll" style={{ flex: 1, minHeight: 140, display: stTab === 'books' || stTab === 'reports' ? 'none' : undefined }}>
              <table className="c4-tbl" data-testid="f05-list">
                <thead><tr><th>{t('ws.ver.code')}</th><th>{t('ws.ver.name')}</th><th>{t('ws.ver.version')}</th><th>{t('ws.ver.date')}</th><th className="n">{t('ws.ver.acts')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {shownRows.flatMap((p: any) => p.cutoffs.slice().sort((a: any, b: any) => b.ver - a.ver).map((c: any) => (
                    <tr key={c.id} data-testid={'f05-item-' + p.code + '-' + c.ver}>
                      <td className="c4-mono">{p.code}</td><td>{p.name}</td><td>{c.label} <span className="c4-key">{V.versionFileName(p.code, c.ver)}</span></td><td className="c8-nw">{fmtDate(c.cutoff_date)}</td><td className="n">{c.activity_count}</td>
                      <td><Btn kind="link" onClick={() => openVersion(p, c)} data-testid={'f05-do-open-' + p.code + '-' + c.ver}>{t('ws.ver.open')}</Btn></td>
                    </tr>
                  )))}
                  {!shownRows.length ? <tr><td colSpan={6} className="c4-muted">{t('ws.ver.none')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <Sec title={t('ws.ver.newer_title')} kind="warn" testid="f05-newer"><div className="c4-note">{t('ws.ver.newer_note', { routes: V.ROUTES.join(', ') })}</div></Sec>
          </>
        ) : null}

        {tab === 'saveas' ? (
          <>
            <Sec title={t('ws.ver.saveas_title')} testid="f05-saveas">
              <div className="c8-form">
                <label className="c4-field">{t('ws.ver.code')}<input value={form.code} onChange={(e: any) => setForm({ code: e.target.value })} data-testid="f05-sa-code" /></label>
                <label className="c4-field">{t('ws.ver.name')}<input value={form.name} onChange={(e: any) => setForm({ name: e.target.value })} data-testid="f05-sa-name" disabled={!!targetRow} /></label>
                <label className="c4-field">{t('ws.ver.label')}<input value={form.label} placeholder={'Update ' + nextVer} onChange={(e: any) => setForm({ label: e.target.value })} data-testid="f05-sa-label" /></label>
                <label className="c4-field">{t('ws.ver.date')}<input type="date" value={form.date} onChange={(e: any) => setForm({ date: e.target.value })} data-testid="f05-sa-date" /></label>
                <label className="c4-field">{t('ws.ver.storage')}<select value={form.storage} onChange={(e: any) => setForm({ storage: e.target.value })} data-testid="f05-sa-storage"><option value="local">{t('ws.ver.st_local')}</option><option value="organisation" disabled={!orgOn}>{t('ws.ver.st_org')}{orgOn ? '' : ' (' + t('ws.ver.signin') + ')'}</option></select></label>
                {reg && reg.list.length && !targetRow ? <label className="c4-field">{t('ws.ver.ust_folder')}<select value={form.userStorage} onChange={(e: any) => setForm({ userStorage: e.target.value })} data-testid="f05-sa-ustorage"><option value="">{t('ws.ver.stab_my')}</option>{stOpts()}</select></label> : null}
              </div>
              <div className="c4-note" style={{ marginTop: 8 }} data-testid="f05-sa-file">{t('ws.ver.will_write', { file: V.versionFileName(codeUp || '?', nextVer), n: nextVer, kind: targetRow ? t('ws.ver.new_version') : t('ws.ver.new_project') })}</div>
              <Check checked={form.noCosts} onChange={(v: any) => setForm({ noCosts: v })} label={t('ws.ver.nocosts')} sub={t('ws.ver.nocosts_sub')} testid="f05-sa-nocosts" />
              {form.noCosts ? (
                <div data-testid="f05-nocosts-list">
                  {costList.length ? costList.map((f: any) => <div key={f.id} className="c4-row"><b>{f.field}</b><span className="c4-muted">{f.count} · {f.sample}</span></div>) : <div className="c4-note">{t('ws.ver.nocosts_none')}</div>}
                  <div className="c4-note">{t('ws.ver.nocosts_label', { label: V.noCostsLabel(form.label || 'Update ' + nextVer) })}</div>
                </div>
              ) : null}
              <div className="c8-bar" style={{ marginTop: 10 }}><Btn kind="primary" onClick={doSave} disabled={!project} data-testid="f05-sa-save">{form.noCosts ? t('ws.ver.save_nocosts') : t('ws.ver.save_as')}</Btn></div>
            </Sec>
          </>
        ) : null}

        {tab === 'backups' ? (
          <>
            <div className="c4-kpis">
              <Kpi label={t('ws.ver.retention')} value={V.RETENTION_DAYS + ' d'} />
              <Kpi label={t('ws.ver.last_test')} value={lastTest ? (lastTest.ok ? t('ws.ver.test_pass') : t('ws.ver.test_fail')) : '—'} sub={lastTest ? stamp(lastTest.at) : t('ws.ver.never')} testid="f05-lasttest" />
              <Kpi label={t('ws.ver.autosave')} value={info.unsaved > 0 ? t('ws.ver.auto_pending', { n: info.unsaved }) : t('ws.ver.auto_clean')} sub={auto ? hhmm(auto.at) : t('ws.ver.auto_every')} testid="f05-auto-kpi" />
            </div>
            <div className="c8-bar"><label className="c4-sub" htmlFor="f05-bakstore">{t('ws.ver.storage')}</label>
              <select id="f05-bakstore" value={bkTab} onChange={(e: any) => setBkSel(e.target.value)} data-testid="f05-bakstore"><option value="my">{t('ws.ver.stab_my')}</option><option value="demo">{t('ws.ver.stab_demo')}</option>{stOpts()}</select></div>
            <div className="c8-scroll" style={{ flex: 1, minHeight: 120 }}>
              <table className="c4-tbl" data-testid="f05-backups">
                <thead><tr><th>{t('ws.ver.time')}</th><th>{t('ws.ver.version')}</th><th>{t('ws.ver.trigger')}</th><th className="n">{t('ws.ver.acts')}</th><th className="n">{t('ws.ver.size')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {backups.map((b: any) => (
                    <tr key={b.key || b.id} data-testid={'f05-bak-' + (b.key || b.id)}><td className="c4-mono">{stamp(b.at)}</td><td>{b.label} <span className="c4-key">{V.versionFileName(b.code, b.ver)}</span></td><td data-testid={'f05-trig-' + (b.key || b.id)}>{t('ws.ver.trig_' + (b.trigger || 'save').replace(/-/g, '_'))}</td><td className="n">{b.activities}</td><td className="n">{Math.round(b.bytes / 1024)} kB</td>
                      <td><Btn kind="link" onClick={() => restore(b)} data-testid={'f05-restore-' + (b.key || b.id)}>{t('ws.ver.restore')}</Btn>{b.key ? null : <Btn kind="link" onClick={() => testB(b)} data-testid={'f05-test-' + b.id}>{t('ws.ver.test')}</Btn>}</td></tr>
                  ))}
                  {autoRow ? <tr data-testid="f05-bak-auto"><td className="c4-mono">{stamp(autoRow.at)}</td><td>{row.name} <span className="c4-key">{t('ws.ver.auto_edits', { n: autoRow.edits })}</span></td><td>{t('ws.ver.trig_autosave')}</td><td className="n">{project.activities.length}</td><td className="n">-</td>
                    <td><Btn kind="link" onClick={() => run(async () => { const r = app.histRecover(); if (!r.ok) throw new Error(r.error); bump(); })} data-testid="f05-restore-auto">{t('ws.ver.restore')}</Btn></td></tr> : null}
                  {!backups.length && !autoRow ? <tr><td colSpan={6} className="c4-muted" data-testid="f05-nobak">{row ? t('ws.ver.no_backups') : t('ws.ver.not_stored')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <Sec title={t('ws.ver.server_title')}><div className="c4-note">{orgOn ? t('ws.ver.server_org') : t('ws.ver.server_local')}</div></Sec>
          </>
        ) : null}
      </div>
    </div>
  );
}
const isOpenSel: any = (active: any, c: any) => !!active && active.cutoff.id === c.id;
