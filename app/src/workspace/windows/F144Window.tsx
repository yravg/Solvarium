// F144 Solvarium for Excel (XLG-231, design board 1 and the ribbon of boards 2-76): Excel's chrome (title bar with Quick Access Toolbar
// and command search, the native ribbon tabs, name box and formula bar, the linked workbook in the grid, sheet tabs, status bar) with the
// three ADD-IN tabs Solvarium, Solvarium Field and Solvarium Contract. Every command opens its feature's own window (props.cmd = the view)
// as a task pane, a dialog over the sheet or a sheet tab of its own (registry: xlhost/ribbon.js). Nothing is re-implemented here: the grid
// is the book Save workbook would write (as F115 shows it), the panes are the feature windows.
import React from 'react';
import { useAppRev } from './c08kit.tsx';
import LazyWindow from '../LazyWindow.jsx';
import { FEATURES } from '../features.js';
import { TABS, keyOf, boardsOf, commandById } from '../xlhost/ribbon.ts';
import { searchCommands, clickOf, statusOf, cardOf } from '../xlhost/host.ts';
import XlGrid, { sheetSize, MAX_R, MAX_C } from '../xlhost/XlGrid.tsx';
import { readBook, changedCells, cellText } from '../logic/xlgView.ts';
import { vesselRows, sequenceOf } from '../logic/xlgSync.ts';
import { projectToGanttWorkbook } from '../../io/xlsxGantt.js';
import { addStrings } from '../../i18n/index.js';
import xlhost from '../../i18n/ws/xlhost.ts';
import '../xlhost/xlhost.css';
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(xlhost);

const Ico = ({ d, s = 18 }: any) => <svg width={s} height={s} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const X = 'M4 4l8 8M12 4l-8 8', UNDOCK = 'M9 2h5v5M14 2L8 8M12 9v5H2V4h5', WIDE = 'M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3';
const cmdKey = (c: any) => c.tab + ':' + c.id;
const SAVE = () => (clickOf(commandById('sol', 'writeback')) as any).items.find((x: any) => x.cmd === 'save');

function useBook(api: any) {
  const app = api.app, rev = useAppRev(api), project = api.project(), cpm = api.cpm();
  const c = app._custom && project && project.key === 'custom' ? app._custom : null;
  const meta = c && c.meta && c.meta.layout && c.meta.layout.vessels ? c.meta : null;
  const xlsx = c && c.kind === 'XLSX' && c.raw ? c : null, solved = !!(cpm && cpm.ok);
  return React.useMemo(() => {
    const out = { linked: !!meta, xlsx: !!xlsx, solved, name: (c && c.name) || '', sheets: null, changed: new Map(), computed: new Map(), report: null, moved: 0, breaks: 0, error: '' };
    if (!meta || !solved) return out;
    out.moved = vesselRows(project, cpm, meta).reduce((n: any, r?: any) => n + r.bars.filter((b: any) => b.moved).length, 0);
    out.breaks = sequenceOf(project, cpm, meta).violations.length;
    if (!xlsx) return out;
    try {
      const report = {}, bytes = projectToGanttWorkbook(project, app.exportRes ? app.exportRes() : cpm, { day0: meta.day0, meta, template: xlsx.raw, report, strictTemplate: true });
      (out as any).sheets = readBook(bytes); out.changed = changedCells(readBook(xlsx.raw), out.sheets); (out as any).report = report;
      out.computed = new Map(((report as any).ntp || []).map((n: any) => [n.sheet, new Set(n.computed || [])]));
    } catch (e) { out.error = (e as any).message || String(e); }
    return out;
  }, [rev, solved, !!xlsx]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Missing({ t, cmd }: any) {
  return <div className="xlh-empty" role="status" data-testid="f144-missing"><div className="xlh-call">{t('ws.xlh.missing', { name: t(keyOf(cmd.tab, cmd.id)), card: cardOf(cmd.feature), board: boardsOf(cmd).join(', ') })}</div></div>;
}
// the feature's own window; remounted when the command changes, so props.cmd is always the view it opens on
function Body({ api, cmd, close }: any) {
  const f = FEATURES.find((x: any) => x.id === cmd.feature);
  if (!f || typeof f.load !== 'function') return <Missing t={api.t} cmd={cmd} />;
  return <LazyWindow key={cmdKey(cmd)} feature={f} api={api} win={{ id: f.id, mode: 'host' }} props={{ cmd: cmd.cmd, inHost: true }} close={close} />;
}

function Overview({ t, book, api, pickSheet, pickTab }: any) {
  const cpm = api.cpm(), app = api.app, names = book.report && book.report.names, ntp = (book.report && book.report.ntp) || [];
  const kpi = (k: any, v?: any, id?: any) => <div className="xlh-kpi" data-testid={'f144-ov-' + id}><div className="k">{t(k)}</div><div className="v">{v}</div></div>;
  return (
    <div className="xlh-ov" data-testid="f144-overview">
      {!book.linked ? <div className="xlh-call" role="status">{t('ws.xlh.ov_none')}</div> : null}
      {book.linked && book.solved ? (
        <div className="xlh-kpis">
          {kpi('ws.xlh.ov_start', app.fmtDate(0), 'start')}
          {kpi('ws.xlh.ov_finish', cpm && cpm.ok && app.span ? app.fmtDate(Math.max(0, app.span(cpm) - 1)) : '', 'finish')}
          {kpi('ws.xlh.ov_breaks', book.breaks, 'breaks')}
          {kpi('ws.xlh.ov_moved', book.moved, 'moved')}
          {names ? kpi('ws.xlh.ov_names', names.moved + names.kept, 'names') : null}
          {ntp.length ? kpi('ws.xlh.ov_ntp', ntp.reduce((n: any, s?: any) => n + (s.recomputed || 0), 0), 'ntp') : null}
        </div>
      ) : null}
      {book.sheets ? <>
        <div className="xlh-sec">{t('ws.xlh.ov_sheets')}</div>
        {book.sheets.map((s: any, i?: any) => <button type="button" key={s.name} className="xlh-li" onClick={() => pickSheet(i)}>{s.name}<small>{(book.changed.get(s.name) || new Set()).size ? t('ws.xlh.st_cells', { n: book.changed.get(s.name).size }) : ''}</small></button>)}
      </> : null}
      <div className="xlh-sec">{t('ws.xlh.ov_tabs')}</div>
      {TABS.filter((x: any) => x.addin).map((x: any) => <button type="button" key={x.id} className="xlh-li" onClick={() => pickTab(x.id)} data-testid={'f144-ov-tab-' + x.id}>{t('ws.xlh.t_' + x.id)}<small>{t('ws.xlh.ov_cmds', { n: x.groups.reduce((n: any, g?: any) => n + g.cmds.length, 0) })}</small></button>)}
    </div>
  );
}

export default function F144Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app, book = useBook(api);
  const [tab, setTab] = React.useState(() => (TABS.some((x: any) => x.id === (props && props.tab)) ? props.tab : 'sol'));
  const [pane, setPane] = React.useState<any>(null), [paneOff, setPaneOff] = React.useState(false), [dialog, setDialog] = React.useState<any>(null);
  const [sheetCmds, setSheetCmds] = React.useState<any[]>([]), [view, setView] = React.useState({ kind: 'book', i: 0 });
  const [sel, setSel] = React.useState('A1'), [menu, setMenu] = React.useState<any>(null), [q, setQ] = React.useState(''), [fileOpen, setFileOpen] = React.useState(false);
  const [width, setWidth] = React.useState(440);
  const root = React.useRef<any>(null), search = React.useRef<any>(null);

  const run = React.useCallback((cmd: any) => {
    setMenu(null); setQ(''); setFileOpen(false);
    if (cmd.mode === 'dialog') setDialog(cmd);
    else if (cmd.mode === 'sheet') { setSheetCmds((l: any) => [...l.filter((x: any) => cmdKey(x) !== cmdKey(cmd) && x.feature + x.cmd !== cmd.feature + cmd.cmd)].slice(-5).concat(cmd)); setView(({ kind: 'cmd', key: cmdKey(cmd) } as any)); }
    else { setPane(cmd); setPaneOff(false); }
    if (cmd.tab && TABS.find((x: any) => x.id === cmd.tab && x.addin)) setTab(cmd.tab);
  }, []);
  React.useEffect(() => {
    // focus falls back to the body when a clicked menu item or dialog unmounts, so the host also takes keys aimed at nothing
    const onKey = (e: any) => {
      const a = document.activeElement;
      if (!root.current || !(root.current.contains(a) || !a || a === document.body)) return;
      if (e.altKey && (e.key === 'q' || e.key === 'Q')) { e.preventDefault(); if (search.current) search.current.focus(); }
      else if (e.key === 'Escape') { if (menu) setMenu(null); else if (dialog) setDialog(null); else if (fileOpen) setFileOpen(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu, dialog, fileOpen]);

  const click = (cmd: any, e?: any) => {
    const c = clickOf(cmd);
    if (c.kind === 'open') run(c.cmd);
    else if (c.kind === 'menu') { const r = e.currentTarget.getBoundingClientRect(), o = root.current.getBoundingClientRect(); setMenu({ key: cmdKey(cmd), items: c.items, x: r.left - o.left, y: r.bottom - o.top }); }
  };
  const drag = (e: any) => {
    const x0 = e.clientX, w0 = width, move = (ev: any) => setWidth(Math.max(320, Math.min(900, w0 + x0 - ev.clientX))), up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const tabRec = TABS.find((x: any) => x.id === tab) || TABS[0];
  const active = (c: any) => [pane, dialog, view.kind === 'cmd' ? sheetCmds.find((x: any) => cmdKey(x) === (view as any).key) : null].some((o: any) => o && o.tab === c.tab && (o.id === c.id || o.id.startsWith(c.id + ':')));
  const label = (c: any) => t(keyOf(c.tab, c.id));
  const sheets = book.sheets || [{ name: t('ws.xlh.book1'), cells: [], hidden: false }];
  const sheet = view.kind === 'book' ? sheets[Math.min(view.i, sheets.length - 1)] : null;
  const sheetCmd = view.kind === 'cmd' ? sheetCmds.find((x: any) => cmdKey(x) === (view as any).key) : null;
  const cell = sheet && sheet.cells.find((x: any) => x.ref === sel);
  const computedHere = sheet ? book.computed.get(sheet.name) || new Set() : new Set();
  const st = statusOf(book), size = sheet ? sheetSize(sheet) : null, hits = q ? searchCommands(q, t) : [];
  const changedN = sheet ? (book.changed.get(sheet.name) || new Set()).size : 0;

  return (
    <div className="xlh c4" ref={root} data-testid="f144" data-help="F144" data-tab={tab}>
      <div className="xlh-t">
        <span className="xlh-bn">Solvarium <i>{t('ws.xlh.for_excel')}</i></span>
        <button type="button" className="xlh-q" title={t('ws.xlh.qat_save')} aria-label={t('ws.xlh.qat_save')} disabled={!book.xlsx} aria-disabled={!book.xlsx} onClick={() => run(SAVE())} data-testid="f144-qat-save"><Ico d="M3 2h8l2 2v10H3zM5 2v4h6V2M5 14v-4h6v4" s={16} /></button>
        <button type="button" className="xlh-q" title={t('ws.xlh.qat_undo')} aria-label={t('ws.xlh.qat_undo')} onClick={() => app.undo && app.undo()} data-testid="f144-qat-undo"><Ico d="M5 3L2 6l3 3M2 6h8a4 4 0 010 8H7" s={16} /></button>
        <button type="button" className="xlh-q" title={t('ws.xlh.qat_redo')} aria-label={t('ws.xlh.qat_redo')} onClick={() => app.redo && app.redo()} data-testid="f144-qat-redo"><Ico d="M11 3l3 3-3 3M14 6H6a4 4 0 000 8h3" s={16} /></button>
        <span className="xlh-fn" data-testid="f144-file">{book.name || t('ws.xlh.book1')}<small>{book.linked ? t(st.key, (st as any)) : ''}</small></span>
        <div className="xlh-s">
          <input ref={search} value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={t('ws.xlh.search')} aria-label={t('ws.xlh.search')} data-testid="f144-search"
            onKeyDown={(e: any) => { if (e.key === 'Enter' && hits[0]) run(hits[0]); if (e.key === 'Escape') setQ(''); }} />
          {q ? <div className="xlh-hits" role="listbox" data-testid="f144-hits">
            {hits.length ? hits.map((c: any) => <button type="button" role="option" aria-selected="false" key={cmdKey(c)} onClick={() => run(c)}><Ico d={c.icon} s={14} />{label(c)}<small>{t('ws.xlh.t_' + c.tab)}</small></button>) : <span style={{ padding: 8, display: 'block' }}>{t('ws.xlh.no_hits')}</span>}
          </div> : null}
        </div>
        <span className="xlh-av" aria-hidden="true">{String((app.wsUser && app.wsUser()) || 'S').slice(0, 1).toUpperCase()}</span>
      </div>

      <div className="xlh-tabs" role="tablist" aria-label={t('ws.xlh.ribbon')}>
        {TABS.map((x: any) => (
          <button type="button" role="tab" key={x.id} aria-selected={x.file ? fileOpen : !fileOpen && tab === x.id} className={'xlh-tab' + (x.file ? ' file' : '') + (x.addin ? ' addin' : '')}
            onClick={() => { if (x.file) setFileOpen((o: any) => !o); else { setTab(x.id); setFileOpen(false); } setMenu(null); }} data-testid={'f144-tab-' + x.id}>
            {t('ws.xlh.t_' + x.id)}{x.addin ? <span className="ai">{t('ws.xlh.addin')}</span> : null}
          </button>
        ))}
      </div>

      <div className="xlh-rb" role="toolbar" aria-label={t('ws.xlh.t_' + tabRec.id)} data-testid="f144-ribbon">
        {tabRec.groups.map((gr: any) => (
          <div className="xlh-g" key={gr.id} role="group" aria-label={t('ws.xlh.g_' + tabRec.id + '_' + gr.id)}>
            <div className="cm">
              {gr.cmds.map((raw: any) => {
                const c = commandById(tabRec.id, raw.id);
                const inert = !c!.feature;
                return (
                  <button type="button" key={c!.id} className={'xlh-c' + (c!.menu ? ' dd' : '') + (c!.extends ? ' ext' : '')} aria-pressed={!inert && active(c)} aria-disabled={inert || undefined} aria-haspopup={c!.menu ? 'menu' : undefined}
                    title={inert ? t('ws.xlh.native') : (c!.extends ? t('ws.xlh.extends') + ' · ' : '') + c!.feature + ' · ' + t('ws.xlh.board', { n: boardsOf((c as any)).join(', ') })}
                    onClick={inert ? undefined : (e: any) => click(c, e)} data-testid={'f144-cmd-' + tabRec.id + '-' + c!.id}>
                    <Ico d={c!.icon} /><span>{label(c)}</span>
                  </button>
                );
              })}
            </div>
            <div className="gl">{t('ws.xlh.g_' + tabRec.id + '_' + gr.id)}</div>
          </div>
        ))}
      </div>

      <div className="xlh-fb">
        <span className="xlh-nb" aria-label={t('ws.xlh.namebox')} data-testid="f144-namebox">{sheetCmd ? '' : sel}</span>
        <span className="xlh-fx" aria-hidden="true">{t('ws.xlh.fx')}</span>
        <span className="xlh-fv" aria-label={t('ws.xlh.formula')} data-testid="f144-formula">
          {sheetCmd ? t('ws.xlh.pane', { name: label(sheetCmd) }) : cell ? ((cell as any).f ? '=' + (cell as any).f : cellText(cell)) : ''}
          {!sheetCmd && cell && computedHere.has(sel) ? <span className="cmp">{t('ws.xlh.computed')}</span> : null}
        </span>
      </div>

      <div className="xlh-ws">
        {sheetCmd ? <div className="xlh-sheet" data-testid="f144-sheet"><Body api={api} cmd={sheetCmd} close={() => setSheetCmds((l: any) => l.filter((x: any) => cmdKey(x) !== (view as any).key))} /></div> : (
          <div className="xlh-grid" data-testid="f144-grid">
            {book.error ? <div className="xlh-empty" role="alert">{t('ws.xlh.err', { error: book.error })}</div>
              : <XlGrid sheet={sheet} changed={book.changed.get(sheet!.name)} computed={computedHere} sel={sel} onSel={setSel} label={t('ws.xlh.grid', { name: sheet!.name })} testid="f144-cells" />}
          </div>
        )}
        {!paneOff ? (
          <aside className="xlh-pane" style={{ width }} aria-label={pane ? t('ws.xlh.pane', { name: label(pane) }) : t('ws.xlh.overview')} data-testid="f144-pane" data-cmd={pane ? cmdKey(pane) : 'overview'}>
            <span className="xlh-grip" role="separator" aria-orientation="vertical" aria-label={t('ws.xlh.resize')} title={t('ws.xlh.resize')} onPointerDown={drag} />
            <div className="xlh-ph">
              <span className="ai">{t('ws.xlh.addin')}</span>
              <span className="tt">{t('ws.xlh.pane', { name: pane ? label(pane) : t('ws.xlh.overview') })}</span>
              <button type="button" className="xlh-x" title={t('ws.xlh.wide')} aria-label={t('ws.xlh.wide')} onClick={() => setWidth((w: any) => (w < 640 ? 720 : 440))} data-testid="f144-wide"><Ico d={WIDE} s={14} /></button>
              {pane ? <button type="button" className="xlh-x" title={t('ws.xlh.undock')} aria-label={t('ws.xlh.undock')} onClick={() => api.open(pane.feature, { cmd: pane.cmd })} data-testid="f144-undock"><Ico d={UNDOCK} s={14} /></button> : null}
              <button type="button" className="xlh-x" title={t('ws.xlh.close')} aria-label={t('ws.xlh.close')} onClick={() => (pane ? setPane(null) : setPaneOff(true))} data-testid="f144-pane-close"><Ico d={X} s={14} /></button>
            </div>
            <div className="xlh-pb">{pane ? <Body api={api} cmd={pane} close={() => setPane(null)} /> : <Overview t={t} book={book} api={api} pickSheet={(i: any) => setView({ kind: 'book', i })} pickTab={setTab} />}</div>
          </aside>
        ) : null}
      </div>

      <div className="xlh-stabs" role="tablist" aria-label={t('ws.xlh.sheets')}>
        {sheets.map((s: any, i?: any) => <button type="button" role="tab" key={s.name} aria-selected={view.kind === 'book' && sheet === s} className={'xlh-st' + (s.hidden ? ' hid' : '')} onClick={() => { setView({ kind: 'book', i }); setSel('A1'); }} data-testid={'f144-st-' + i}>{s.name}{(book.changed.get(s.name) || new Set()).size ? ' *' : ''}</button>)}
        {sheetCmds.map((c: any) => <button type="button" role="tab" key={cmdKey(c)} aria-selected={view.kind === 'cmd' && (view as any).key === cmdKey(c)} className="xlh-st" onClick={() => setView(({ kind: 'cmd', key: cmdKey(c) } as any))} data-testid={'f144-st-' + c.tab + '-' + c.id}><span className="d" />{label(c)}</button>)}
      </div>

      <div className="xlh-stat" data-testid="f144-status">
        <b>{t('ws.xlh.st_ready')}</b>
        <span className={st.tone} data-testid="f144-sync">{t(st.key, (st as any))}</span>
        {changedN ? <span>{t('ws.xlh.st_cells', { n: changedN })}</span> : null}
        <span className="sp" />
        {size && (size.rows > MAX_R || size.cols > MAX_C) ? <span>{t('ws.xlh.capped', { r: size.r, c: size.c, rows: size.rows, cols: size.cols })}</span> : null}
      </div>

      {menu ? (
        <div className="xlh-menu" role="menu" style={{ left: menu.x, top: menu.y }} data-testid="f144-menu">
          {menu.items.map((m: any) => <button type="button" role="menuitem" key={m.id} onClick={() => run(m)} data-testid={'f144-mi-' + m.id.replace(/[^a-z0-9]/gi, '_')}>{label(m)}<small>{m.feature}</small></button>)}
        </div>
      ) : null}
      {fileOpen ? (
        <div className="xlh-file" role="menu" data-testid="f144-filemenu">
          <button type="button" role="menuitem" onClick={() => { setFileOpen(false); setPane(null); setPaneOff(false); }}>{t('ws.xlh.file_info')}</button>
          <button type="button" role="menuitem" disabled={!book.xlsx} onClick={() => run(SAVE())}>{t('ws.xlh.file_save')}</button>
          <button type="button" role="menuitem" onClick={() => run(commandById('sol', 'link'))}>{t('ws.xlh.file_link')}</button>
          <button type="button" role="menuitem" onClick={() => run(commandById('sol', 'export'))}>{t('ws.xlh.file_export')}</button>
          <button type="button" role="menuitem" onClick={() => setFileOpen(false)}>{t('ws.xlh.file_close')}</button>
        </div>
      ) : null}
      {dialog ? (
        <div className="xlh-scrim" onMouseDown={(e: any) => { if (e.target === e.currentTarget) setDialog(null); }}>
          <div className="xlh-dlg" role="dialog" aria-modal="true" aria-label={label(dialog)} data-testid="f144-dialog" data-cmd={cmdKey(dialog)}>
            <div className="dh"><span className="ai">{t('ws.xlh.addin')}</span><span className="tt">{label(dialog)}</span>
              <button type="button" className="xlh-x" title={t('ws.xlh.undock')} aria-label={t('ws.xlh.undock')} onClick={() => { api.open(dialog.feature, { cmd: dialog.cmd }); setDialog(null); }}><Ico d={UNDOCK} s={14} /></button>
              <button type="button" className="xlh-x" title={t('ws.xlh.close')} aria-label={t('ws.xlh.close')} onClick={() => setDialog(null)} data-testid="f144-dialog-close"><Ico d={X} s={14} /></button>
            </div>
            <div className="xlh-pb"><Body api={api} cmd={dialog} close={() => setDialog(null)} /></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
