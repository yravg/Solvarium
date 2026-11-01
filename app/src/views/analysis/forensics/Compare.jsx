import React, { useMemo, useState } from 'react';
import './forensics.css';
import { useRevisions, useOtherProject } from './useRevisions.js';
import { CATS, CAT_LABEL, CHIPS, FIELDS, MIP_DIFF, chipOf, defaultFieldSettings, diffRevisions, registerRows, registerHtml, changeListMd, changeListCsv } from '../../../analysis/forensics/diff.js';
import { printHtml } from '../../../analysis/forensics/print.js';
import { milestoneGrid, finishMovements, snapshotMatrix, SNAP_FIELDS, gridRows, movementRows, matrixRows, historyMd } from '../../../analysis/forensics/history.js';
import { prep, dataDateIso, dmy, dm, dmyShort, sgn, revisionFromRead } from '../../../analysis/forensics/rev.js';
import { COMPARE, HISTORY, MOVEMENTS } from '../../../analysis/forensics/demo.js';
import { writeXlsx, download, rowsCsv } from '../../../analysis/forensics/xlsx.js';
import { tr } from '../../../i18n/index.js';
import { createStore } from '../../../projects/store.js';

export const UNITS = ['d', 'h:mm', 'h:mm:ss'];
export function UnitSeg({ unit, set }) {
  return <div className="seg">{UNITS.map(u => <button key={u} type="button" className={'pill' + (u === unit ? ' on' : '')} onClick={() => set(u)}>{u}</button>)}</div>;
}
// The time-unit seg sets the clock resolution of date-times (d = date only, h:mm, h:mm:ss); durations stay in d.
export const inUnit = (v, unit) => {
  const m = /^(.*\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2})$/.exec(String(v));
  return !m ? v : unit === 'd' ? m[1] : unit === 'h:mm:ss' ? m[1] + ' ' + m[2] + ':00' : v;
};
const Mip = ({ m }) => <span className="tag sm ink">{m}</span>;
export const showInGantt = (ctx, ids, label) => {
  if (ctx.showInGantt) ctx.showInGantt(ids, label);
  else { ctx.go('gantt'); ctx.toast(tr('forensics.gantt_changed_activities', { length: ids.length, v1: ids.slice(0, 6).join(', '), v2: ids.length > 6 ? ' …' : '' })); }
};

function Pick({ lbl, rev, revs, value, onChange, on }) {
  return (
    <div className="pick" style={{ flexGrow: 1, borderColor: on ? 'var(--ink)' : undefined }}>
      <span className="lbl" style={{ fontSize: 8.5 }}>{lbl} ▾</span><b style={{ fontSize: 13 }}>{rev.label}</b><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>DD {rev.dd}</span>
      {revs ? <select aria-label={lbl} value={value} onChange={e => onChange(Number(e.target.value))}>{revs.map((r, i) => <option key={i} value={i}>{r.label} · DD {dmy(r.ddIso)}</option>)}</select> : null}
    </div>
  );
}

function Fields({ settings, set, close }) {
  return (
    <div className="panel" style={{ position: 'absolute', right: 110, top: 38, zIndex: 20, width: 300, padding: '8px 12px', boxShadow: '0 12px 30px -12px rgba(20,40,32,.4)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 56px 64px', gap: 4, alignItems: 'center', fontSize: 11.5 }}>
        <span className="lbl">{tr('forensics.field')}</span><span className="lbl">{tr('forensics.shown')}</span><span className="lbl">{tr('forensics.compared')}</span>
        {FIELDS.map(f => (
          <React.Fragment key={f.key}>
            <span>{f.label} <span className="mut" style={{ fontSize: 10 }}>· {CAT_LABEL[f.cat]}</span></span>
            <input type="checkbox" checked={settings[f.key].shown} onChange={e => set({ ...settings, [f.key]: { ...settings[f.key], shown: e.target.checked } })} />
            <input type="checkbox" checked={settings[f.key].compared} onChange={e => set({ ...settings, [f.key]: { ...settings[f.key], compared: e.target.checked } })} />
          </React.Fragment>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}><button className="btn sm" type="button" onClick={close}>{tr('forensics.done')}</button></div>
    </div>
  );
}

const pairKey = (A, B, settings) => A.cid + '>' + B.cid + ':' + JSON.stringify(settings);

export default function Compare({ ctx }) {
  const bag = ctx.an.forensics || {};
  const [unit, setUnit] = useState(bag.unit || 'h:mm');
  const [cat, setCat] = useState('all');
  const [wbs, setWbs] = useState('');
  const [fields, setFields] = useState(false);
  const [settings, setSettings] = useState(() => bag.fieldSettings || defaultFieldSettings());
  const [msMode, setMsMode] = useState('prev');
  const [msVs, setMsVs] = useState(null); // FC04: any revision as the comparison for the milestone grid delta (null = follow the mode)
  const [top, setTop] = useState(6);
  const [snapField, setSnapField] = useState('critical');
  const [snapChanged, setSnapChanged] = useState(false);
  const [pid, setPid] = useState(null); // null = the open project; another id = its saved versions, read-only
  const [chip, setChip] = useState('all'); // US-FC01 change-type chip: all | added | deleted | duration | logic | constraint | resource
  const [files, setFiles] = useState(null); // two schedule files read directly: [baseRev, compareRev], replaces the saved versions
  const [fileErr, setFileErr] = useState('');
  const own = useRevisions(ctx), other = useOtherProject(ctx, pid);
  const foreign = pid != null && pid !== other.open;
  const raw = files || (foreign ? other.revs : own.revs), loading = files ? false : foreign ? other.loading || !other.revs : own.loading;
  const [revs, unreadable] = useMemo(() => {
    const bad = [...((raw && raw.unreadable) || [])];
    const ok = (raw || []).map(r => { try { const p = prep(r); return { ...p, ddIso: dataDateIso(p) }; } catch (e) { bad.push(r.label); return null; } }).filter(Boolean);
    return [ok, bad];
  }, [raw]);
  const [sel, setSel] = useState(null); // [baseIdx, cmpIdx] applied by the Compare button
  const [draft, setDraft] = useState(null);
  const [stored, setStored] = useState(null); // { key, diff } from store.compareVersions for two saved versions
  const n = revs.length;
  const pair = sel || [Math.max(0, n - 2), n - 1];
  const dr = draft || pair;
  // a saved version has a cutoff id and is not the working state standing in for the open version
  const saved = (r) => r && r.cid != null && r.project !== ctx.project;
  const runCompare = async () => {
    const A = revs[draft[0]], B = revs[draft[1]];
    if (saved(A) && saved(B)) {
      const r = await createStore({ E: ctx.E, fetchText: async () => '' }).compareVersions(A.cid, B.cid, settings);
      if (r && r.diff) setStored({ key: pairKey(A, B, settings), diff: r.diff });
    }
    setSel(draft); setDraft(null);
  };
  const pickProject = (v) => { setPid(v === '' ? null : Number(v)); setSel(null); setDraft(null); };
  const swap = () => { setSel([dr[1], dr[0]]); setDraft(null); };
  const setU = (u) => { setUnit(u); ctx.setAn('forensics', { unit: u }); };
  const setS = (s) => { setSettings(s); ctx.setAn('forensics', { fieldSettings: s }); };

  const real = useMemo(() => {
    if (ctx.isDemo || n < 1) return null;
    const A = revs[pair[0]], B = revs[pair[1]];
    const d = stored && stored.key === pairKey(A, B, settings) ? stored.diff : diffRevisions(A, B, settings);
    const hist = milestoneGrid(revs, null, msVs != null && msVs < n ? msVs : msMode === 'first' ? 0 : Math.max(0, n - 2));
    return { A, B, d, hist, mv: finishMovements(A, B, top), snap: msMode === 'snap' ? snapshotMatrix(revs, snapField, 0) : null };
  }, [ctx.isDemo, revs, pair[0], pair[1], settings, msMode, msVs, top, snapField, stored]);

  const demo = ctx.isDemo;
  const base = demo ? COMPARE.base : { label: real ? real.A.label : '—', dd: real ? dmy(real.A.ddIso) : '—' };
  const cmp = demo ? COMPARE.compare : { label: real ? real.B.label : '—', dd: real ? dmy(real.B.ddIso) : '—' };
  const all = demo ? COMPARE.rows : real ? real.d.changes : [];
  const counts = demo ? COMPARE.counts : real ? real.d.counts : {};
  const total = demo ? COMPARE.total : real ? real.d.total : 0;
  const red = demo ? COMPARE.redFlags : real ? real.d.redFlags : 0;
  const changed = demo ? COMPARE.changedIds : real ? real.d.changedIds : [];
  const wbsOf = (r) => (real && r.acts && r.acts[0] && real.B.byId.get(r.acts[0]) ? real.B.byId.get(r.acts[0]).wbs || '' : '');
  const wbsList = real ? [...new Set(real.B.project.activities.map(a => a.wbs).filter(Boolean))] : [];
  const chipCounts = demo ? Object.fromEntries(CHIPS.map(([k]) => [k, all.filter(r => chipOf(r) === k).length])) : real ? real.d.chips : {};
  const rows = all.filter(r => (cat === 'all' || r.cat === cat) && (chip === 'all' || chipOf(r) === chip) && (!wbs || wbsOf(r) === wbs));
  const shownRows = rows.slice(0, 200);

  const exportXlsx = (fmt) => {
    const d = demo ? { mip: MIP_DIFF, base: base.label, compare: cmp.label, changes: all, total: all.length } : real.d;
    const name = 'change-register-' + base.label.replace(/\s+/g, '') + '-' + cmp.label.replace(/\s+/g, '');
    if (fmt === 'csv') return download(name + '.csv', changeListCsv(d), 'text/csv');
    if (fmt === 'md') return download(name + '.md', changeListMd(d), 'text/markdown');
    download(name + '.xlsx',
      writeXlsx([{ name: 'Change register', rows: [['AACE 29R-03 ' + MIP_DIFF + ' · forensic diff · ' + base.label + ' → ' + cmp.label + (demo ? ' · demo data' : '')], ...registerRows(d)] }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };

  // US-FC01 · Print / PDF of the whole change register (not only the filtered rows), labelled MIP 3.3
  const printRegister = () => {
    const d = demo ? { mip: MIP_DIFF, base: base.label, compare: cmp.label, changes: all, total: all.length, counts, redFlags: red } : real.d;
    const html = registerHtml(d, { demo });
    if (!printHtml(html)) download('change-register-' + base.label.replace(/\s+/g, '') + '-' + cmp.label.replace(/\s+/g, '') + '.html', html, 'text/html');
  };
  // US-FC01 · load two schedule files (XER, P6 XML, Spider JSON, Excel) straight into the compare, without saving versions
  const loadFiles = async (list) => {
    setFileErr('');
    if (!list || list.length !== 2) { setFileErr(tr('forensics.files_pick_two')); return; }
    try {
      const { readSchedule } = await import('../../../io/readSchedule.js');
      const revs2 = [];
      for (const f of [...list].sort((a, b) => a.lastModified - b.lastModified)) revs2.push(prep(revisionFromRead(readSchedule(await f.arrayBuffer(), f.name), f.name, ctx.startDate)));
      setFiles(revs2); setSel(null); setDraft(null); setStored(null);
    } catch (e) { setFileErr(tr('forensics.files_read_failed', { msg: e.message })); }
  };

  // CSV per table and one Markdown report (grid + movements + matrix for the chosen field); real versions only
  const exportHist = (what) => {
    if (!real) return;
    const tag = real.A.label.replace(/\s+/g, '') + '-' + real.B.label.replace(/\s+/g, '');
    if (what === 'grid') return download('milestone-history.csv', rowsCsv(gridRows(real.hist)), 'text/csv');
    if (what === 'snap') return download('snapshot-' + snapField + '.csv', rowsCsv(matrixRows(real.snap)), 'text/csv');
    if (what === 'mv') return download('finish-movements-' + tag + '.csv', rowsCsv(movementRows(real.mv)), 'text/csv');
    download('milestone-history-' + tag + '.md', historyMd({ grid: real.hist, movements: real.mv, matrix: real.snap || snapshotMatrix(revs, snapField, 0), from: real.A.label, to: real.B.label }), 'text/markdown');
  };

  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;

  return (
    <div className="fx" data-testid="fx-compare">
      {!demo && unreadable.length ? <div className="panel" style={{ padding: '7px 12px', background: 'var(--warn-soft)', fontSize: 11.5 }} data-testid="fx-unreadable">{tr('forensics.unreadable_versions', { n: unreadable.length, labels: unreadable.join(', ') })}</div> : null}
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', height: 430, flexShrink: 0, position: 'relative' }}>
        <div className="ph"><span className="lbl">{tr('forensics.change_register')}</span><Mip m={MIP_DIFF} /><span className="cap">{tr('forensics.changes_only_changes_shown', { label: base.label, label_: cmp.label, total })}</span>
          {real ? <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-2)' }} data-testid="fx-compare-stats" title={tr('forensics.stats_title')}>{tr('forensics.stats_changed', { pct: (real.d.pctChanged * 100).toFixed(1) + '%', n: real.d.matched })} · {tr('forensics.stats_dur_shift', { v: sgn(real.d.durShiftWd) })}</span> : null}<div style={{ flexGrow: 1 }} />
          <UnitSeg unit={unit} set={setU} />
          <button className="btn sm cream-on" type="button" disabled={!changed.length || foreign || !!files} onClick={() => showInGantt(ctx, changed, base.label + ' → ' + cmp.label)} data-testid="fx-show-gantt">{tr('forensics.show_in_gantt_activities', { length: changed.length })}</button>
          <button className="btn ghost sm" type="button" onClick={() => setFields(!fields)}>{tr('forensics.fields_shown_compared')}</button>
          <button className="btn ghost sm" type="button" onClick={() => exportXlsx('xlsx')}>{tr('forensics.export_xlsx')}</button>
          <button className="btn ghost sm" type="button" title={tr('forensics.export_csv_title')} onClick={() => exportXlsx('csv')} data-testid="fx-compare-csv">{tr('shell.ext_csv')}</button>
          <button className="btn ghost sm" type="button" title={tr('forensics.export_md_title')} onClick={() => exportXlsx('md')} data-testid="fx-compare-md">{tr('shell.ext_md')}</button>
          <button className="btn ghost sm" type="button" title={tr('forensics.print_pdf_title')} onClick={printRegister} data-testid="fx-compare-print">{tr('forensics.print_pdf')}</button>
          <button className="btn ink sm" type="button" disabled={demo || !draft} onClick={runCompare} data-testid="fx-compare-run">{tr('forensics.compare')}</button>
        </div>
        {fields ? <Fields settings={settings} set={setS} close={() => setFields(false)} /> : null}
        <div style={{ display: 'grid', gridTemplateColumns: '236px minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)', flexGrow: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRight: '1px solid var(--line)', minHeight: 0, overflowY: 'auto' }}>
            {!demo && other.projects.length > 1 ? <select className="btn ghost sm" aria-label={tr('forensics.project')} value={foreign ? pid : ''} onChange={e => pickProject(e.target.value)} data-testid="fx-compare-project">
              {other.projects.map(p => <option key={p.id} value={p.id === other.open ? '' : p.id}>{(p.code ? p.code + ' · ' : '') + p.name}{p.id === other.open ? ' · ' + tr('forensics.open') : ''}</option>)}
            </select> : null}
            <div style={{ display: 'flex', alignItems: 'center' }}><span className="lbl">{tr('forensics.revisions_2')}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" disabled={demo || n < 2} title={tr('forensics.swap_title')} onClick={swap} data-testid="fx-compare-swap">⇄ {tr('forensics.swap')}</button></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Pick lbl={tr('forensics.base')} rev={draft && !demo ? { label: revs[dr[0]].label, dd: dmy(revs[dr[0]].ddIso) } : base} revs={demo ? null : revs} value={dr[0]} onChange={i => setDraft([i, dr[1]])} />
              <span style={{ color: 'var(--muted)' }}>→</span>
              <Pick lbl={tr('forensics.compare')} on rev={draft && !demo ? { label: revs[dr[1]].label, dd: dmy(revs[dr[1]].ddIso) } : cmp} revs={demo ? null : revs} value={dr[1]} onChange={i => setDraft([dr[0], i])} />
            </div>
            <span className="lbl" style={{ marginTop: 4 }}>{tr('forensics.change_type')}</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <button type="button" className={'cat' + (cat === 'all' ? ' on' : '')} onClick={() => setCat('all')}>{tr('forensics.all_changes')}<b>{total}</b></button>
              {CATS.map(([k, l]) => (
                <button type="button" key={k} className={'cat' + (cat === k ? ' on' : '')} onClick={() => setCat(k)}>{l}{k === 'general' && red ? <span className="tag sm bad">{tr('forensics.red_flag', { red, v1: red > 1 ? 's' : '' })}</span> : null}<b>{counts[k] || 0}</b></button>
              ))}
            </div>
            <select className="mono" value={wbs} onChange={e => setWbs(e.target.value)} disabled={demo} style={{ fontSize: 10, color: 'var(--muted)', border: 0, background: 'transparent', padding: 0, cursor: 'pointer', alignSelf: 'flex-start' }}>
              <option value="">{tr('forensics.wbs_all')}</option>{wbsList.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
            {!demo ? <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }} data-testid="fx-compare-files">
              <span className="lbl">{tr('forensics.load_two_files')}</span>
              <input type="file" multiple accept=".xer,.xml,.p6xml,.json,.xlsx,.xlsm" aria-label={tr('forensics.load_two_files')} style={{ fontSize: 10, maxWidth: '100%' }} onChange={e => { loadFiles(e.target.files); e.target.value = ''; }} data-testid="fx-compare-files-input" />
              {files ? <button className="btn ghost sm" type="button" onClick={() => { setFiles(null); setSel(null); setDraft(null); setStored(null); setFileErr(''); }}>{tr('forensics.clear_files')}</button> : null}
              {fileErr ? <span className="cap" style={{ color: 'var(--bad-ink)' }} data-testid="fx-compare-files-err">{fileErr}</span> : null}
            </div> : null}
          </div>
          <div className="t-reg" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', padding: '5px 10px', borderBottom: '1px solid var(--line)' }} data-testid="fx-compare-chips">
              <button type="button" className={'pill' + (chip === 'all' ? ' on' : '')} aria-pressed={chip === 'all'} onClick={() => setChip('all')}>{tr('forensics.chip_all')}</button>
              {CHIPS.map(([k]) => <button type="button" key={k} className={'pill' + (chip === k ? ' on' : '')} aria-pressed={chip === k} onClick={() => setChip(k)} data-testid={'fx-chip-' + k}>{tr('forensics.chip_' + k)} <b className="mono">{chipCounts[k] || 0}</b></button>)}
            </div>
            <div className="r h" style={{ gridTemplateColumns: REG }}><span>{tr('forensics.flag')}</span><span>{tr('forensics.type')}</span><span>ID</span><span>{tr('forensics.activity_item')}</span><span>{tr('forensics.field')}</span><span>{base.label}</span><span>{cmp.label}</span><span>{tr('forensics.note')}</span></div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {shownRows.map((r, i) => {
                const redRow = r.flag === 'red', ren = r.flag === 'renumbered';
                return (
                  <div key={i} className="r" style={{ gridTemplateColumns: REG, background: redRow ? 'var(--bad-soft)' : ren ? 'var(--warn-soft)' : undefined, boxShadow: redRow ? 'inset 3px 0 0 #C2410C' : undefined }}>
                    <span>{redRow ? <span className="tag sm bad">{tr('forensics.red_flag_2')}</span> : ren ? <span className="tag sm warn">{tr('forensics.renumbered')}</span> : null}</span>
                    <span>{CAT_LABEL[r.cat]}</span>
                    <span className={'num' + (r.id === '—' ? ' mut' : '')}>{r.id}</span>
                    <span style={{ fontWeight: redRow || ren || r.bold ? 600 : undefined }}>{r.item}</span>
                    <span>{r.field}</span>
                    <span className="num">{inUnit(r.a, unit)}</span>
                    <span className={'num' + (redRow || r.dir > 0 ? ' up' : r.dir < 0 ? ' dn' : '')} style={{ fontWeight: redRow || r.bold ? 600 : undefined }}>{inUnit(r.b, unit)}</span>
                    <span className={redRow || r.dir > 0 ? 'up' : ''} style={{ fontSize: 11, color: ren ? 'var(--warn-ink)' : redRow || r.dir > 0 ? undefined : '#6B6B6B' }}>{r.note}</span>
                  </div>
                );
              })}
              {!shownRows.length ? <div className="foot">{n < 2 && !demo ? tr('forensics.save_a_second_version_of_this_project') : !total ? tr('forensics.no_differences') : tr('forensics.no_changes_in_this_filter')}</div> : null}
            </div>
            <div className="foot"><span className="mono" style={{ fontSize: 10 }}>{tr('forensics.showing_of', { length: shownRows.length, total })}</span><span>·</span><span>{tr('forensics.gantt_filters_to_the_changed_activities', { length: changed.length })}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10 }}>{tr('forensics.activities_matched_on_code_links_on', { MIP_DIFF })}</span></div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <History ctx={ctx} real={real} mode={msMode} setMode={m => { setMsMode(m); setMsVs(null); }} vs={msVs} setVs={setMsVs} field={snapField} setField={setSnapField} changedOnly={snapChanged} setChangedOnly={setSnapChanged} onExport={exportHist} />
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('forensics.largest_finish_movements')}</span><Mip m={MIP_DIFF} /><span className="cap">{tr('forensics.working_days', { label: base.label, label_: cmp.label })}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_csv_title')} onClick={() => exportHist('mv')} data-testid="fx-mv-csv">{tr('shell.ext_csv')}</button>
            <select className="btn ghost sm" style={{ appearance: 'none' }} value={top} onChange={e => setTop(Number(e.target.value))} disabled={demo}>{[6, 10, 20].map(k => <option key={k} value={k}>{tr('forensics.top', { k })}</option>)}</select>
          </div>
          <div className="r h" style={{ gridTemplateColumns: MV }}><span>ID</span><span>{tr('forensics.activity')}</span><span>{tr('forensics.was')}</span><span>{tr('forensics.now')}</span><span>{tr('forensics.finish')}</span><span style={{ textAlign: 'right' }}>Δ TF</span></div>
          <div style={{ overflow: 'auto', minHeight: 0 }}>
            {(demo ? MOVEMENTS : real ? real.mv.map(m => ({ id: m.id, name: m.name, was: dmyShort(m.wasIso), now: dmyShort(m.nowIso), dF: m.dF, dTF: m.dTF, wasId: m.was })) : []).map(m => (
              <div key={m.id} className="r" style={{ gridTemplateColumns: MV, fontWeight: m.bold ? 600 : undefined }}>
                <span className="num">{m.id}</span><span>{m.name}{m.wasId ? <span className="tag sm warn" style={{ marginLeft: 4 }}>{tr('forensics.was_2', { wasId: m.wasId })}</span> : null}</span>
                <span className="num">{m.was}</span><span className="num">{m.now}</span>
                <span className={'num ' + (m.dF > 0 ? 'up' : 'dn')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="bar" style={{ width: Math.min(70, Math.abs(m.dF) * 7), background: m.dF > 0 ? 'var(--bad)' : 'var(--ok)' }} />{sgn(m.dF)}</span>
                <span className={'num ' + (m.dTF > 0 ? 'dn' : m.dTF < 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>{sgn(m.dTF)}</span>
              </div>
            ))}
          </div>
          <div style={{ padding: '7px 12px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('forensics.tf_negative_float_lost', { v0: demo ? tr('forensics.cladding_left_the_longest_path_in_rev') : '' })}</div>
        </div>
      </div>
    </div>
  );
}
const REG = '84px 92px 112px minmax(0,1fr) 128px 118px 150px 182px';
const MV = '96px minmax(0,1fr) 72px 72px 104px 52px';

function History({ ctx, real, mode, setMode, vs, setVs, field, setField, changedOnly, setChangedOnly, onExport }) {
  const demo = ctx.isDemo;
  const cols = demo ? HISTORY.cols : real ? real.hist.cols.map(c => c.label) : [];
  const GRID = `minmax(0,1fr) repeat(${Math.max(1, cols.length)}, 50px) 58px`;
  const vsPrev = demo ? 'rev 06' : real && real.hist.cols.length > 1 ? real.hist.cols[real.hist.cols.length - 2].label : '—';
  const vsFirst = demo ? 'rev 01' : real ? real.hist.cols[0].label : '—';
  // change filter: keep activities whose mark differs between versions
  const snapRows = real && real.snap ? real.snap.rows.filter(r => !changedOnly || new Set(r.cells).size > 1) : [];
  const fieldLabel = tr('forensics.snap_' + field);
  // activity code → Gantt selection, only when the activity is in the latest version (the Gantt shows that one)
  const Code = ({ id, inLatest }) => inLatest
    ? <button type="button" className="linkbtn mono" title={tr('forensics.select_in_gantt_latest', { id })} onClick={() => showInGantt(ctx, [id], id)} data-testid="fx-hist-code">{id}</button>
    : <span className="mono mut" title={tr('forensics.not_in_latest_version')}>{id}</span>;
  const cellCls = (c) => 'num cell' + (c.actual ? ' a' : c.moved ? ' mv' : '');
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">{mode === 'snap' ? tr('forensics.snapshot_matrix_of', { label: fieldLabel }) : tr('forensics.milestone_history')}</span><Mip m={MIP_DIFF} /><span className="cap">{tr('forensics.one_column_per_revision')}</span><div style={{ flexGrow: 1 }} />
        {mode === 'snap' ? <>
          <select className="btn ghost sm" aria-label={tr('forensics.field')} value={field} onChange={e => setField(e.target.value)} data-testid="fx-snap-field">{Object.keys(SNAP_FIELDS).map(k => <option key={k} value={k}>{tr('forensics.snap_' + k)}</option>)}</select>
          <label className="cap" style={{ display: 'flex', alignItems: 'center', gap: 3 }}><input type="checkbox" checked={changedOnly} onChange={e => setChangedOnly(e.target.checked)} data-testid="fx-snap-changed" />{tr('forensics.snap_changed_only')}</label>
        </> : null}
        <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_csv_title')} onClick={() => onExport(mode === 'snap' ? 'snap' : 'grid')} data-testid="fx-hist-csv">{tr('shell.ext_csv')}</button>
        <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_history_md_title')} onClick={() => onExport('md')} data-testid="fx-hist-md">{tr('shell.ext_md')}</button>
        {!demo && mode !== 'snap' && real && real.hist.cols.length > 1 ? <select className="btn ghost sm" aria-label={tr('forensics.delta_vs_pick')} title={tr('forensics.delta_vs_pick')} value={vs ?? ''} onChange={e => setVs(e.target.value === '' ? null : Number(e.target.value))} data-testid="fx-hist-vs">
          <option value="">{tr('forensics.delta_vs_auto')}</option>{real.hist.cols.map((c, i) => <option key={i} value={i}>{c.label}</option>)}</select> : null}
        <div className="seg">
          <button type="button" className={'pill' + (mode === 'prev' ? ' on' : '')} onClick={() => setMode('prev')}>Δ vs {vsPrev}</button>
          <button type="button" className={'pill' + (mode === 'first' ? ' on' : '')} onClick={() => setMode('first')}>Δ vs {vsFirst}</button>
          <button type="button" className={'pill' + (mode === 'snap' ? ' on' : '')} onClick={() => setMode('snap')} disabled={demo} title={tr('forensics.activity_revision_critical_tf_0')}>{tr('forensics.snapshot')}</button>
        </div>
      </div>
      <div style={{ overflow: 'auto', minHeight: 0 }}>
        <div className="r h" style={{ gridTemplateColumns: GRID, columnGap: 6 }}><span>{mode === 'snap' ? tr('forensics.activity') : tr('forensics.milestone')}</span>{cols.map(c => <span key={c} style={{ textAlign: 'center' }}>{c}</span>)}<span style={{ textAlign: 'right' }}>{mode === 'snap' ? '' : 'Δ wd'}</span></div>
        {mode !== 'snap' ? <div className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, height: 17, borderBottom: '1px solid #EBEBEB', fontSize: 9, color: '#A3A3A3' }}><span className="mono">{tr('forensics.data_date')}</span>{(demo ? HISTORY.dd : real ? real.hist.cols.map(c => dm(c.dd)) : []).map((d, i) => <span key={i} className="mono" style={{ textAlign: 'center' }}>{d}</span>)}<span /></div> : null}
        {!demo && real && real.hist.cols.length < 2 ? <div className="foot" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }} data-testid="fx-hist-one"><span>{tr('forensics.save_two_versions_history')}</span><button className="btn ghost sm" type="button" onClick={() => ctx.go('projects')}>{tr('forensics.open_projects_tab')}</button></div> : null}
        {!demo && real && mode !== 'snap' && real.hist.cols.length > 1 && !real.hist.rows.length ? <div className="foot">{tr('forensics.no_milestones_found')}</div> : null}
        {demo ? HISTORY.rows.map(([name, cells, mask, dPrev, dFirst, bold]) => (
          <div key={name} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, fontWeight: bold ? 600 : undefined }}>
            <span>{name}</span>{cells.map((c, i) => <span key={i} className={'num cell' + (c.endsWith('A') ? ' a' : mask[i] === '1' ? ' mv' : '')}>{c}</span>)}
            {(() => { const d = mode === 'first' ? dFirst : dPrev; return <span className={'num ' + (d > 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>{sgn(d)}</span>; })()}
          </div>
        )) : null}
        {!demo && real && mode !== 'snap' && real.hist.cols.length > 1 ? real.hist.rows.map(r => (
          <div key={r.id} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6 }}>
            <span><Code id={r.id} inLatest={!!r.cells[r.cells.length - 1].iso} /> {r.name}</span>{r.cells.map((c, i) => <span key={i} className={cellCls(c) + (c.iso ? '' : ' nf')} title={c.iso ? undefined : tr('forensics.not_in_this_version')}>{c.iso ? dm(c.iso) + (c.actual ? 'A' : '') : '—'}</span>)}
            <span className={'num ' + (r.delta > 0 ? 'up' : r.delta < 0 ? 'dn' : 'mut')} style={{ textAlign: 'right' }}>{sgn(r.delta)}</span>
          </div>
        )) : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 ? snapRows.map(r => (
          <div key={r.id} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6 }}>
            <span><Code id={r.id} inLatest={r.cells[r.cells.length - 1] !== 'not in file'} /> {r.name}</span>{r.cells.map((c, i) => <span key={i} className={'num cell' + (c === 'present' ? ' pr' : c === 'not in file' ? ' nf' : '')} title={r.moves[i] ? tr('forensics.the_critical_path', { v0: r.moves[i] }) : c}>{c === 'present' ? (r.moves[i] === 'entered' ? '▲' : '✓') : c === 'not in file' ? '—' : r.moves[i] === 'left' ? '▽' : '·'}</span>)}<span />
          </div>
        )) : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 && !snapRows.length ? <div className="foot">{tr('forensics.snap_no_match', { label: fieldLabel })}</div> : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 ? <div className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, borderTop: '1px solid #EBEBEB', fontWeight: 600 }} data-testid="fx-snap-counts"><span>{tr('forensics.snap_count')}</span>{real.snap.counts.map((k, i) => <span key={i} className="num" style={{ textAlign: 'center' }}>{k}</span>)}<span /></div> : null}
      </div>
      <div className="foot" style={{ fontSize: 10.5 }}>
        {mode === 'snap'
          ? <><span>{tr('forensics.snap_legend', { label: fieldLabel })}</span></>
          : <><span><span className="mono" style={{ color: 'var(--ok-ink)' }}>A</span>{' '}{tr('forensics.actual')}</span><span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: 'var(--bad-soft)', verticalAlign: -1 }} />{' '}{tr('forensics.moved_vs_previous_revision')}</span><span className="mono">— {tr('forensics.not_in_this_version')}</span></>}
        <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10 }}>{demo ? tr('forensics.all_dates_2024_finishes_17_00') : tr('forensics.finishes_17_00')}</span>
      </div>
    </div>
  );
}

// Strip caption shared by the forensic sub-tabs (artboards: "7 revisions · rev 07 · DD … · CPM to the minute · seconds optional").
export const fxCaption = (ctx) => (
  <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>
    {tr('forensics.dd_cpm_to_the_minute_seconds_optional', { v0: ctx.isDemo ? tr('forensics.revisions', { length: ctx.demo.revisions.length }) : '', rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}</span>
);
Compare.caption = fxCaption;
