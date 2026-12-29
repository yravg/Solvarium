// F118 DSV schedule (XLG-20..31): the hourly Gantt of the latest DSV-Sch. cut-off sheet (4 h columns on the 06:00 report day, status from
// Progress with the hidden codes decoded, buffers, the shutdown window, summary AVERAGE vs weighted), the links read from the cell formulas,
// the cut-offs of the book folder with the finish trend and the baseline choice, and the revision diff with stable IDs and the fuzzy
// confirm list. Numbers: workspace/logic/dsvStore.js ganttModel / revModel over analysis/xlg/dsvGantt.js and dsvRevisions.js.
import React, { useState, useMemo, useRef } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.tsx';
import { useDsv, BookBar, DsvEmpty, Msg, SrcNote, Tbl, fm, hh, n1 } from './dsvkit.tsx';
import { ganttModel, revModel, heldFolder, holdFolder, dropBook } from '../logic/dsvStore.js';
import { scrollView } from '../../analysis/xlg/dsvGantt.ts';
import { MIN_DAY } from '../../analysis/xlg/dsvTime.ts';
import { useHostView } from '../logic/hostView.js';

interface DsvRow {
  row: number;
  no: number;
  text: string;
  loc: string;
  start: number;
  end: number;
  pct: number;
  kind: string;
  bar: string;
}

interface DsvWindowSpan {
  text: string;
  start: number;
  end: number;
}

interface DsvLink {
  from: number;
  to: number;
  type: string;
  lagMin: number;
  cell: string;
  formula: string;
  source: string;
}

interface DsvCutoff {
  key: string;
  label: string;
  sheet: string;
  dataDate: number;
  tasks: number;
  done: number;
  finish: number;
  held: unknown[];
  kept: string;
  check: { mark?: boolean; diffDays?: number };
  drafts: { label: string }[];
}

interface DsvDiffRow {
  id: string;
  group: string;
  left?: { text: string };
  right?: { text: string };
  dPrevH: number | null;
  dBaseH: number | null;
  slip: string;
}

interface DsvConfirmRow {
  key: string;
  at: string;
  from: string;
  to: string;
  score: number;
}

interface DsvDecidedRow {
  key: string;
  v: string;
}

export interface F118Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  [k: string]: unknown;
}

export interface F118WindowProps {
  api: F118Api;
  props?: Record<string, unknown>;
}

const W = 420, BAR: Record<string, string> = { complete: '#2F7D4F', active: '#C98A1B', planned: '#2F6FB0' };

function Bar({ r, from, to, win }: { r: DsvRow; from: number; to: number; win: DsvWindowSpan[] }) {
  const x = (m: number) => Math.max(0, Math.min(W, ((m - from) / (to - from)) * W)), fill = r.kind === 'buffer' ? 'url(#dsv-hatch)' : BAR[r.bar] || '#8A8F98';
  return (
    <svg width={W} height={12} aria-hidden="true" style={{ display: 'block' }}>
      <defs><pattern id="dsv-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill="#8A8F98" /></pattern></defs>
      {win.map((w, i) => <rect key={i} x={x(w.start)} y={0} width={Math.max(1, x(w.end) - x(w.start))} height={12} fill="var(--bad)" fillOpacity="0.12" />)}
      {r.end > from && r.start < to ? <rect x={x(r.start)} y={2} width={Math.max(1, x(r.end) - x(r.start))} height={8} fill={fill} /> : null}
    </svg>
  );
}

const VIEWS = ['gantt', 'links', 'cutoffs', 'diff'] as const;

export default function F118Window({ api, props }: F118WindowProps) {
  const t = api.t, pf = api.prefs('F118');
  const [st, save, held] = useDsv(api as never) as [Record<string, unknown> & { renames?: Record<string, string> } | null, (next: unknown, label: string) => void, unknown];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'gantt')) as [string, (v: string) => void];
  const [shift, setShift] = useState<number>(0);
  const [print, setPrint] = useState<boolean>(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const g = useMemo(() => (st ? ganttModel(st, held) : null), [st, held]);
  const fd = heldFolder(), dir = useRef<HTMLInputElement | null>(null);
  const rv = useMemo(() => (st && (tab === 'cutoffs' || tab === 'diff') ? revModel(st, fd) : null), [st, tab, fd]);
  // XLG-24: every .xlsx / .xlsm of the folder picked; the rest of the folder is not read
  const pickFolder = async (list: File[]) => {
    const books = [...list].filter((f) => /\.xls[xm]$/i.test(f.name));
    if (!books.length) { setMsg({ ok: false, text: t('ws.xlgdsv.folder_empty') }); return; }
    const got = holdFolder(await Promise.all(books.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    setMsg(got.refused.length ? { ok: false, text: t('ws.xlgdsv.folder_refused', { n: got.files.length, list: got.refused.map((r: { name: string; why: string }) => r.name + ' (' + r.why + ')').join('; ') }) }
      : { ok: true, text: t('ws.xlgdsv.folder_read', { n: got.files.length }) });
  };
  if (!st || !g) return <DsvEmpty t={t} save={save as never} testid="f118" />;
  const go = (v: string) => { pf.set('tab', v); setTab(v); setMsg(null); };
  const set = (patch: Record<string, unknown>, label: string) => save({ ...st, ...patch }, label);
  const view = scrollView(g.view.from + shift * MIN_DAY, 4), vFrom = view.start, vTo = vFrom + 4 * MIN_DAY;
  const rows = (g.dec.rows as unknown as DsvRow[]).filter((r) => filter === 'all' || r.bar === filter || r.kind === filter);
  const dirAttr = { webkitdirectory: '' } as Record<string, string>;

  return (
    <div className="c4" data-testid="f118">
      <BookBar t={t} api={api as never} title={t('ws.xlgdsv.f118')} testid="f118" save={save as never} held={held as never} setMsg={setMsg} />
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.xlgdsv.tab_' + v) }))} />
      <div className="c4-body">
        <Msg msg={msg} testid="f118-msg" />
        {tab === 'gantt' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.complete')} value={g.dec.counts.complete} testid="f118-complete" />
            <Kpi label={t('ws.xlgdsv.active')} value={g.dec.counts.active} testid="f118-active" />
            <Kpi label={t('ws.xlgdsv.planned')} value={g.dec.counts.planned} testid="f118-planned" />
            <Kpi label={t('ws.xlgdsv.codes')} value={g.dec.coded} sub={t('ws.xlgdsv.codes_sub')} testid="f118-coded" />
            <Kpi label={t('ws.xlgdsv.sum_avg')} value={n1(g.sum.average) + '%'} sub={t('ws.xlgdsv.sum_weighted', { pct: n1(g.sum.weighted) })} testid="f118-sum" />
            <Kpi label={t('ws.xlgdsv.datadate')} value={fm(g.dataDate)} sub={g.dataDateFrom === 'sample' ? t('ws.xlgdsv.dd_sample') : !g.check ? null : g.check.ok ? t('ws.xlgdsv.scroll_ok') : t('ws.xlgdsv.scroll_off', { d: n1(g.check.diffMin / MIN_DAY) })} testid="f118-dd" />
          </div>
          <Sec title={t('ws.xlgdsv.gantt_title', { sheet: g.sheet, n: g.dec.rows.length })} testid="f118-gantt" right={<>
            <Radio value={filter} onChange={setFilter} testid="f118-filter" options={['all', 'complete', 'active', 'planned', 'buffer'].map((v) => ({ v, label: t('ws.xlgdsv.f_' + v) }))} />
            <Btn onClick={() => setShift((s) => s - 7)} title={t('ws.xlgdsv.back7_tip')} data-testid="f118-back7">{t('ws.xlgdsv.back7')}</Btn>
            <Btn onClick={() => setShift((s) => s - 1)} title={t('ws.xlgdsv.back1_tip')} data-testid="f118-back1">{t('ws.xlgdsv.back1')}</Btn>
            <Btn onClick={() => setShift(0)} title={t('ws.xlgdsv.today_tip')} data-testid="f118-today">{t('ws.xlgdsv.today')}</Btn>
            <Btn onClick={() => setShift((s) => s + 1)} title={t('ws.xlgdsv.fwd1_tip')} data-testid="f118-fwd1">{t('ws.xlgdsv.fwd1')}</Btn>
            <Btn onClick={() => setPrint((p) => !p)} title={t('ws.xlgdsv.print_tip')} data-testid="f118-print">{t('ws.xlgdsv.print')}</Btn></>}>
            <SrcNote t={t} src={g.src} held={held as never} testid="f118-gantt-src" />
            <div className="c4-note" data-testid="f118-view">{t('ws.xlgdsv.view', { from: fm(vFrom), to: fm(vTo), cols: view.cols, per: g.scale.perDay })}</div>
            {print ? <div className="c4-note" data-testid="f118-print-plan">{t('ws.xlgdsv.print_plan', { paper: g.print.paper, o: g.print.orientation, titles: g.print.titles })}</div> : null}
            {g.dec.windows.length ? <div className="c4-note" data-testid="f118-windows">{t('ws.xlgdsv.windows', { list: (g.dec.windows as DsvWindowSpan[]).map((w) => `${w.text} ${fm(w.start)} - ${fm(w.end)}`).join('; ') })}</div> : null}
            <Tbl testid="f118-rows" rows={rows.slice(0, 120) as never} rowKey={(r) => (r as unknown as DsvRow).row} cols={[
              { k: 'no', label: t('ws.xlgdsv.no'), num: true }, { k: 'text', label: t('ws.xlgdsv.task') }, { k: 'loc', label: t('ws.xlgdsv.loc') },
              { k: 'd', label: t('ws.xlgdsv.dur_h'), num: true, f: (r) => { const row = r as unknown as DsvRow; return hh(row.end - row.start); } }, { k: 's', label: t('ws.xlgdsv.start'), f: (r) => fm((r as unknown as DsvRow).start) }, { k: 'e', label: t('ws.xlgdsv.finish'), f: (r) => fm((r as unknown as DsvRow).end) },
              { k: 'p', label: t('ws.xlgdsv.pct'), num: true, f: (r) => Math.round((r as unknown as DsvRow).pct * 100) },
              { k: 'kind', label: t('ws.xlgdsv.kind'), f: (r) => { const row = r as unknown as DsvRow; return row.kind === 'task' ? '' : <Chip kind={row.kind === 'buffer' || row.kind === 'window' ? undefined : 'warn'}>{t('ws.xlgdsv.k_' + row.kind)}</Chip>; } },
              { k: 'bar', label: t('ws.xlgdsv.bar'), f: (r) => <Bar r={r as unknown as DsvRow} from={vFrom} to={vTo} win={g.dec.windows} /> }]} />
            {rows.length > 120 ? <div className="c4-note">{t('ws.xlgdsv.more', { n: rows.length - 120 })}</div> : null}
          </Sec>
        </>) : null}
        {tab === 'links' ? (<>
          <div className="c4-kpis">
            {['links', 'FS', 'SS', 'FF', 'SF'].map((k) => <Kpi key={k} label={t('ws.xlgdsv.l_' + k.toLowerCase())} value={(g.links.counts as Record<string, number>)[k]} testid={'f118-l-' + k} />)}
            <Kpi label={t('ws.xlgdsv.src_formula')} value={g.links.counts.formula} sub={t('ws.xlgdsv.src_older', { n: g.links.counts.older, open: g.links.counts.open })} testid="f118-l-src" />
          </div>
          <Sec title={t('ws.xlgdsv.links_title')} testid="f118-links">
            <SrcNote t={t} src={g.src} held={held as never} testid="f118-links-src" />
            <Tbl testid="f118-links-tbl" rows={(g.links.links as DsvLink[]).slice(0, 150) as never} cols={[
              { k: 'from', label: t('ws.xlgdsv.from'), f: (l) => { const ln = l as unknown as DsvLink; return g.names.get(ln.from) ?? ln.from; } }, { k: 'to', label: t('ws.xlgdsv.to'), f: (l) => { const ln = l as unknown as DsvLink; return g.names.get(ln.to) ?? ln.to; } },
              { k: 'type', label: t('ws.xlgdsv.type') }, { k: 'lag', label: t('ws.xlgdsv.lag_h'), num: true, f: (l) => hh((l as unknown as DsvLink).lagMin) }, { k: 'cell', label: t('ws.xlgdsv.cell') },
              { k: 'formula', label: t('ws.xlgdsv.formula'), f: (l) => <code>{(l as unknown as DsvLink).formula}</code> }, { k: 'source', label: t('ws.xlgdsv.source'), f: (l) => t('ws.xlgdsv.s_' + (l as unknown as DsvLink).source) }]} />
          </Sec>
        </>) : null}
        {tab === 'cutoffs' && rv ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.files_read')} value={rv.R.filesRead} testid="f118-files" />
            <Kpi label={t('ws.xlgdsv.cutoffs')} value={rv.C.length} sub={t('ws.xlgdsv.fragments', { list: (rv.R.fragments as { sheet: string }[]).map((f) => f.sheet).join(', ') })} testid="f118-cutoffs" />
            <Kpi label={t('ws.xlgdsv.peak')} value={fm(rv.trend.peak && rv.trend.peak.finish)} sub={t('ws.xlgdsv.slip_base', { h: hh(rv.trend.slipToBase) })} testid="f118-peak" />
            <Kpi label={t('ws.xlgdsv.baseline')} value={rv.baseline.baseline ? rv.baseline.baseline.label : '—'} sub={rv.baseline.name || t('ws.xlgdsv.baseline_default')} testid="f118-baseline" />
          </div>
          <Sec title={t('ws.xlgdsv.cutoffs_title')} testid="f118-cut" right={<>
            <Btn onClick={() => dir.current && dir.current.click()} title={t('ws.xlgdsv.folder_tip')} data-help={t('ws.xlgdsv.folder_tip')} data-testid="f118-folder">{t('ws.xlgdsv.folder')}</Btn>
            <input ref={dir} type="file" multiple {...dirAttr} style={{ display: 'none' }} aria-label={t('ws.xlgdsv.folder')} data-testid="f118-folder-input"
              onChange={(e) => { const l = e.target.files; if (l && l.length) pickFolder([...l]); e.target.value = ''; }} />
            {fd ? <Btn onClick={() => { dropBook(); setMsg(null); }} title={t('ws.xlgdsv.drop_tip')} data-testid="f118-folder-drop">{t('ws.xlgdsv.drop')}</Btn> : null}</>}>
            <div className="c4-note" data-testid="f118-folder-src">{fd ? t('ws.xlgdsv.folder_src', { n: fd.files.length }) : t('ws.xlgdsv.folder_note')}</div>
            <Tbl testid="f118-cut-tbl" rows={rv.C as never} rowKey={(c) => (c as unknown as DsvCutoff).key} cols={[
              { k: 'label', label: t('ws.xlgdsv.cutoff') }, { k: 'sheet', label: t('ws.xlgdsv.sheet') }, { k: 'dd', label: t('ws.xlgdsv.datadate'), f: (c) => fm((c as unknown as DsvCutoff).dataDate, { year: true }) },
              { k: 'tasks', label: t('ws.xlgdsv.tasks'), num: true }, { k: 'done', label: t('ws.xlgdsv.done'), num: true }, { k: 'fin', label: t('ws.xlgdsv.finish'), f: (c) => fm((c as unknown as DsvCutoff).finish) },
              { k: 'held', label: t('ws.xlgdsv.held'), num: true, f: (c) => (c as unknown as DsvCutoff).held.length }, { k: 'kept', label: t('ws.xlgdsv.kept') },
              { k: 'chk', label: t('ws.xlgdsv.scroll'), f: (c) => { const cut = c as unknown as DsvCutoff; return cut.check.mark ? <Chip kind="bad">{t('ws.xlgdsv.scroll_off', { d: cut.check.diffDays })}</Chip> : ''; } },
              { k: 'drafts', label: t('ws.xlgdsv.drafts'), f: (c) => (c as unknown as DsvCutoff).drafts.map((d) => d.label).join(', ') },
              { k: 'b', label: t('ws.xlgdsv.baseline'), f: (c) => { const cut = c as unknown as DsvCutoff; return (rv.baseline.baseline as unknown) === cut ? <Chip kind="good">{t('ws.xlgdsv.is_baseline')}</Chip>
                : <Btn onClick={() => set({ baseline: cut.key }, t('ws.xlgdsv.set_baseline'))} title={t('ws.xlgdsv.set_baseline_tip')} data-testid={'f118-base-' + cut.label}>{t('ws.xlgdsv.set_baseline')}</Btn>; } }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.trend_title')} testid="f118-trend">
            <Tbl testid="f118-trend-tbl" rows={rv.trend.points as never} cols={[{ k: 'dd', label: t('ws.xlgdsv.datadate'), f: (p) => fm((p as { dataDate: number }).dataDate) }, { k: 'f', label: t('ws.xlgdsv.finish'), f: (p) => fm((p as { finish: number }).finish) }, { k: 'done', label: t('ws.xlgdsv.done'), num: true }]} />
          </Sec>
        </>) : null}
        {tab === 'diff' && rv ? (<>
          <Sec title={t('ws.xlgdsv.diff_title')} testid="f118-diff" right={<>
            <label className="c4-field">{t('ws.xlgdsv.left')}<select value={rv.left} onChange={(e) => set({ left: +e.target.value }, t('ws.xlgdsv.left'))} data-testid="f118-left">{(rv.C as unknown as DsvCutoff[]).map((c, i) => <option key={c.key} value={i}>{c.label}</option>)}</select></label>
            <label className="c4-field">{t('ws.xlgdsv.right')}<select value={rv.right} onChange={(e) => set({ right: +e.target.value }, t('ws.xlgdsv.right'))} data-testid="f118-right">{(rv.C as unknown as DsvCutoff[]).map((c, i) => <option key={c.key} value={i}>{c.label}</option>)}</select></label></>}>
            <div className="c4-kpis">
              {Object.entries(rv.diff.counts as Record<string, number>).map(([k, v]) => <Kpi key={k} label={t('ws.xlgdsv.g_' + k)} value={v} testid={'f118-d-' + k} />)}
            </div>
            {rv.diff.traps.length ? <div className="c4-note" data-testid="f118-traps">{t('ws.xlgdsv.traps', { n: rv.diff.traps.length })}</div> : null}
            <Tbl testid="f118-diff-tbl" rows={(rv.diff.rows as DsvDiffRow[]).filter((r) => r.group !== 'same').slice(0, 150) as never} rowKey={(r) => (r as unknown as DsvDiffRow).id} cols={[
              { k: 'id', label: t('ws.xlgdsv.id') }, { k: 'g', label: t('ws.xlgdsv.group'), f: (r) => { const row = r as unknown as DsvDiffRow; return <Chip kind={row.group === 'removed' ? 'bad' : row.group === 'added' ? 'good' : undefined}>{t('ws.xlgdsv.g_' + row.group)}</Chip>; } },
              { k: 'l', label: t('ws.xlgdsv.left'), f: (r) => { const row = r as unknown as DsvDiffRow; return row.left ? row.left.text : ''; } }, { k: 'r', label: t('ws.xlgdsv.right'), f: (r) => { const row = r as unknown as DsvDiffRow; return row.right ? row.right.text : ''; } },
              { k: 'dp', label: t('ws.xlgdsv.d_prev_h'), num: true, f: (r) => { const row = r as unknown as DsvDiffRow; return row.dPrevH == null ? '' : n1(row.dPrevH); } }, { k: 'db', label: t('ws.xlgdsv.d_base_h'), num: true, f: (r) => { const row = r as unknown as DsvDiffRow; return row.dBaseH == null ? '' : n1(row.dBaseH); } },
              { k: 'slip', label: t('ws.xlgdsv.slip'), f: (r) => { const row = r as unknown as DsvDiffRow; return row.slip === 'none' ? '' : <Chip kind={row.slip === 'red' ? 'bad' : 'warn'}>{t('ws.xlgdsv.slip_' + row.slip)}</Chip>; } }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.confirm_title', { n: rv.confirm.length })} testid="f118-confirm">
            <div className="c4-note">{t('ws.xlgdsv.confirm_note')}</div>
            <Tbl testid="f118-confirm-tbl" rows={rv.confirm as never} rowKey={(c) => (c as unknown as DsvConfirmRow).key} cols={[
              { k: 'at', label: t('ws.xlgdsv.cutoff') }, { k: 'from', label: t('ws.xlgdsv.was') }, { k: 'to', label: t('ws.xlgdsv.now') }, { k: 'score', label: t('ws.xlgdsv.score'), num: true },
              { k: 'act', label: t('ws.xlgdsv.decide'), f: (c) => { const row = c as unknown as DsvConfirmRow; return <>
                <Btn onClick={() => set({ renames: { ...(st.renames || {}), [row.key]: 'same' } }, t('ws.xlgdsv.same'))} title={t('ws.xlgdsv.same_tip')} data-testid="f118-same">{t('ws.xlgdsv.same')}</Btn>
                <Btn onClick={() => set({ renames: { ...(st.renames || {}), [row.key]: 'different' } }, t('ws.xlgdsv.different'))} title={t('ws.xlgdsv.different_tip')} data-testid="f118-different">{t('ws.xlgdsv.different')}</Btn></>; } }]} />
            {rv.decided.length ? <Tbl testid="f118-decided" rows={rv.decided as never} rowKey={(d) => (d as unknown as DsvDecidedRow).key} cols={[{ k: 'key', label: t('ws.xlgdsv.pair') }, { k: 'v', label: t('ws.xlgdsv.decision'), f: (d) => t('ws.xlgdsv.' + (d as unknown as DsvDecidedRow).v) },
              { k: 'x', label: '', f: (d) => { const row = d as unknown as DsvDecidedRow; return <Btn onClick={() => { const r = { ...(st.renames || {}) }; delete r[row.key]; set({ renames: r }, t('ws.xlgdsv.undo_decision')); }} data-testid="f118-undecide" title={t('ws.xlgdsv.undo_decision')}>{t('ws.xlgdsv.undo_decision')}</Btn>; } }]} /> : null}
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
