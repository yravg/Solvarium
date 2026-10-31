// F118 DSV schedule (XLG-20..31): the hourly Gantt of the latest DSV-Sch. cut-off sheet (4 h columns on the 06:00 report day, status from
// Progress with the hidden codes decoded, buffers, the shutdown window, summary AVERAGE vs weighted), the links read from the cell formulas,
// the cut-offs of the book folder with the finish trend and the baseline choice, and the revision diff with stable IDs and the fuzzy
// confirm list. Numbers: workspace/logic/dsvStore.js ganttModel / revModel over analysis/xlg/dsvGantt.js and dsvRevisions.js.
import React from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.jsx';
import { useDsv, BookBar, DsvEmpty, Msg, SrcNote, Tbl, fm, hh, n1 } from './dsvkit.jsx';
import { ganttModel, revModel, heldFolder, holdFolder, dropBook } from '../logic/dsvStore.js';
import { scrollView } from '../../analysis/xlg/dsvGantt.js';
import { MIN_DAY } from '../../analysis/xlg/dsvTime.js';
import { useHostView } from '../logic/hostView.js';

const W = 420, BAR = { complete: '#2F7D4F', active: '#C98A1B', planned: '#2F6FB0' };

function Bar({ r, from, to, win }) {
  const x = (m) => Math.max(0, Math.min(W, ((m - from) / (to - from)) * W)), fill = r.kind === 'buffer' ? 'url(#dsv-hatch)' : BAR[r.bar] || '#8A8F98';
  return (
    <svg width={W} height={12} aria-hidden="true" style={{ display: 'block' }}>
      <defs><pattern id="dsv-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill="#8A8F98" /></pattern></defs>
      {win.map((w, i) => <rect key={i} x={x(w.start)} y={0} width={Math.max(1, x(w.end) - x(w.start))} height={12} fill="var(--bad)" fillOpacity="0.12" />)}
      {r.end > from && r.start < to ? <rect x={x(r.start)} y={2} width={Math.max(1, x(r.end) - x(r.start))} height={8} fill={fill} /> : null}
    </svg>
  );
}

const VIEWS = ['gantt', 'links', 'cutoffs', 'diff'];

export default function F118Window({ api, props }) {
  const t = api.t, pf = api.prefs('F118');
  const [st, save, held] = useDsv(api);
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'gantt'));
  const [shift, setShift] = React.useState(0), [print, setPrint] = React.useState(false), [msg, setMsg] = React.useState(null);
  const [filter, setFilter] = React.useState('all');
  const g = React.useMemo(() => (st ? ganttModel(st, held) : null), [st, held]);
  const fd = heldFolder(), dir = React.useRef(null);
  const rv = React.useMemo(() => (st && (tab === 'cutoffs' || tab === 'diff') ? revModel(st, fd) : null), [st, tab, fd]);
  // XLG-24: every .xlsx / .xlsm of the folder picked; the rest of the folder is not read
  const pickFolder = async (list) => {
    const books = [...list].filter((f) => /\.xls[xm]$/i.test(f.name));
    if (!books.length) { setMsg({ ok: false, text: t('ws.xlgdsv.folder_empty') }); return; }
    const got = holdFolder(await Promise.all(books.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    setMsg(got.refused.length ? { ok: false, text: t('ws.xlgdsv.folder_refused', { n: got.files.length, list: got.refused.map((r) => r.name + ' (' + r.why + ')').join('; ') }) }
      : { ok: true, text: t('ws.xlgdsv.folder_read', { n: got.files.length }) });
  };
  if (!st) return <DsvEmpty t={t} save={save} testid="f118" />;
  const go = (v) => { pf.set('tab', v); setTab(v); setMsg(null); };
  const set = (patch, label) => save({ ...st, ...patch }, label);
  const view = scrollView(g.view.from + shift * MIN_DAY, 4), vFrom = view.start, vTo = vFrom + 4 * MIN_DAY;
  const rows = g.dec.rows.filter((r) => filter === 'all' || r.bar === filter || r.kind === filter);

  return (
    <div className="c4" data-testid="f118">
      <BookBar t={t} api={api} title={t('ws.xlgdsv.f118')} testid="f118" save={save} held={held} setMsg={setMsg} />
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
            <SrcNote t={t} src={g.src} held={held} testid="f118-gantt-src" />
            <div className="c4-note" data-testid="f118-view">{t('ws.xlgdsv.view', { from: fm(vFrom), to: fm(vTo), cols: view.cols.length, per: g.scale.perDay })}</div>
            {print ? <div className="c4-note" data-testid="f118-print-plan">{t('ws.xlgdsv.print_plan', { paper: g.print.paper, o: g.print.orientation, titles: g.print.titles })}</div> : null}
            {g.dec.windows.length ? <div className="c4-note" data-testid="f118-windows">{t('ws.xlgdsv.windows', { list: g.dec.windows.map((w) => `${w.text} ${fm(w.start)} - ${fm(w.end)}`).join('; ') })}</div> : null}
            <Tbl testid="f118-rows" rows={rows.slice(0, 120)} rowKey={(r) => r.row} cols={[
              { k: 'no', label: t('ws.xlgdsv.no'), num: true }, { k: 'text', label: t('ws.xlgdsv.task') }, { k: 'loc', label: t('ws.xlgdsv.loc') },
              { k: 'd', label: t('ws.xlgdsv.dur_h'), num: true, f: (r) => hh(r.end - r.start) }, { k: 's', label: t('ws.xlgdsv.start'), f: (r) => fm(r.start) }, { k: 'e', label: t('ws.xlgdsv.finish'), f: (r) => fm(r.end) },
              { k: 'p', label: t('ws.xlgdsv.pct'), num: true, f: (r) => Math.round(r.pct * 100) },
              { k: 'kind', label: t('ws.xlgdsv.kind'), f: (r) => (r.kind === 'task' ? '' : <Chip kind={r.kind === 'buffer' || r.kind === 'window' ? undefined : 'warn'}>{t('ws.xlgdsv.k_' + r.kind)}</Chip>) },
              { k: 'bar', label: t('ws.xlgdsv.bar'), f: (r) => <Bar r={r} from={vFrom} to={vTo} win={g.dec.windows} /> }]} />
            {rows.length > 120 ? <div className="c4-note">{t('ws.xlgdsv.more', { n: rows.length - 120 })}</div> : null}
          </Sec>
        </>) : null}
        {tab === 'links' ? (<>
          <div className="c4-kpis">
            {['links', 'FS', 'SS', 'FF', 'SF'].map((k) => <Kpi key={k} label={t('ws.xlgdsv.l_' + k.toLowerCase())} value={g.links.counts[k]} testid={'f118-l-' + k} />)}
            <Kpi label={t('ws.xlgdsv.src_formula')} value={g.links.counts.formula} sub={t('ws.xlgdsv.src_older', { n: g.links.counts.older, open: g.links.counts.open })} testid="f118-l-src" />
          </div>
          <Sec title={t('ws.xlgdsv.links_title')} testid="f118-links">
            <SrcNote t={t} src={g.src} held={held} testid="f118-links-src" />
            <Tbl testid="f118-links-tbl" rows={g.links.links.slice(0, 150)} cols={[
              { k: 'from', label: t('ws.xlgdsv.from'), f: (l) => g.names.get(l.from) ?? l.from }, { k: 'to', label: t('ws.xlgdsv.to'), f: (l) => g.names.get(l.to) ?? l.to },
              { k: 'type', label: t('ws.xlgdsv.type') }, { k: 'lag', label: t('ws.xlgdsv.lag_h'), num: true, f: (l) => hh(l.lagMin) }, { k: 'cell', label: t('ws.xlgdsv.cell') },
              { k: 'formula', label: t('ws.xlgdsv.formula'), f: (l) => <code>{l.formula}</code> }, { k: 'source', label: t('ws.xlgdsv.source'), f: (l) => t('ws.xlgdsv.s_' + l.source) }]} />
          </Sec>
        </>) : null}
        {tab === 'cutoffs' && rv ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.files_read')} value={rv.R.filesRead} testid="f118-files" />
            <Kpi label={t('ws.xlgdsv.cutoffs')} value={rv.C.length} sub={t('ws.xlgdsv.fragments', { list: rv.R.fragments.map((f) => f.sheet).join(', ') })} testid="f118-cutoffs" />
            <Kpi label={t('ws.xlgdsv.peak')} value={fm(rv.trend.peak && rv.trend.peak.finish)} sub={t('ws.xlgdsv.slip_base', { h: hh(rv.trend.slipToBase) })} testid="f118-peak" />
            <Kpi label={t('ws.xlgdsv.baseline')} value={rv.baseline.baseline ? rv.baseline.baseline.label : '—'} sub={rv.baseline.name || t('ws.xlgdsv.baseline_default')} testid="f118-baseline" />
          </div>
          <Sec title={t('ws.xlgdsv.cutoffs_title')} testid="f118-cut" right={<>
            <Btn onClick={() => dir.current && dir.current.click()} title={t('ws.xlgdsv.folder_tip')} data-help={t('ws.xlgdsv.folder_tip')} data-testid="f118-folder">{t('ws.xlgdsv.folder')}</Btn>
            <input ref={dir} type="file" multiple webkitdirectory="" style={{ display: 'none' }} aria-label={t('ws.xlgdsv.folder')} data-testid="f118-folder-input"
              onChange={(e) => { const l = e.target.files; if (l && l.length) pickFolder([...l]); e.target.value = ''; }} />
            {fd ? <Btn onClick={() => { dropBook(); setMsg(null); }} title={t('ws.xlgdsv.drop_tip')} data-testid="f118-folder-drop">{t('ws.xlgdsv.drop')}</Btn> : null}</>}>
            <div className="c4-note" data-testid="f118-folder-src">{fd ? t('ws.xlgdsv.folder_src', { n: fd.files.length }) : t('ws.xlgdsv.folder_note')}</div>
            <Tbl testid="f118-cut-tbl" rows={rv.C} rowKey={(c) => c.key} cols={[
              { k: 'label', label: t('ws.xlgdsv.cutoff') }, { k: 'sheet', label: t('ws.xlgdsv.sheet') }, { k: 'dd', label: t('ws.xlgdsv.datadate'), f: (c) => fm(c.dataDate, { year: true }) },
              { k: 'tasks', label: t('ws.xlgdsv.tasks'), num: true }, { k: 'done', label: t('ws.xlgdsv.done'), num: true }, { k: 'fin', label: t('ws.xlgdsv.finish'), f: (c) => fm(c.finish) },
              { k: 'held', label: t('ws.xlgdsv.held'), num: true, f: (c) => c.held.length }, { k: 'kept', label: t('ws.xlgdsv.kept') },
              { k: 'chk', label: t('ws.xlgdsv.scroll'), f: (c) => (c.check.mark ? <Chip kind="bad">{t('ws.xlgdsv.scroll_off', { d: c.check.diffDays })}</Chip> : '') },
              { k: 'drafts', label: t('ws.xlgdsv.drafts'), f: (c) => c.drafts.map((d) => d.label).join(', ') },
              { k: 'b', label: t('ws.xlgdsv.baseline'), f: (c) => (rv.baseline.baseline === c ? <Chip kind="good">{t('ws.xlgdsv.is_baseline')}</Chip>
                : <Btn onClick={() => set({ baseline: c.key }, t('ws.xlgdsv.set_baseline'))} title={t('ws.xlgdsv.set_baseline_tip')} data-testid={'f118-base-' + c.label}>{t('ws.xlgdsv.set_baseline')}</Btn>) }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.trend_title')} testid="f118-trend">
            <Tbl testid="f118-trend-tbl" rows={rv.trend.points} cols={[{ k: 'dd', label: t('ws.xlgdsv.datadate'), f: (p) => fm(p.dataDate) }, { k: 'f', label: t('ws.xlgdsv.finish'), f: (p) => fm(p.finish) }, { k: 'done', label: t('ws.xlgdsv.done'), num: true }]} />
          </Sec>
        </>) : null}
        {tab === 'diff' && rv ? (<>
          <Sec title={t('ws.xlgdsv.diff_title')} testid="f118-diff" right={<>
            <label className="c4-field">{t('ws.xlgdsv.left')}<select value={rv.left} onChange={(e) => set({ left: +e.target.value }, t('ws.xlgdsv.left'))} data-testid="f118-left">{rv.C.map((c, i) => <option key={c.key} value={i}>{c.label}</option>)}</select></label>
            <label className="c4-field">{t('ws.xlgdsv.right')}<select value={rv.right} onChange={(e) => set({ right: +e.target.value }, t('ws.xlgdsv.right'))} data-testid="f118-right">{rv.C.map((c, i) => <option key={c.key} value={i}>{c.label}</option>)}</select></label></>}>
            <div className="c4-kpis">
              {Object.entries(rv.diff.counts).map(([k, v]) => <Kpi key={k} label={t('ws.xlgdsv.g_' + k)} value={v} testid={'f118-d-' + k} />)}
            </div>
            {rv.diff.traps.length ? <div className="c4-note" data-testid="f118-traps">{t('ws.xlgdsv.traps', { n: rv.diff.traps.length })}</div> : null}
            <Tbl testid="f118-diff-tbl" rows={rv.diff.rows.filter((r) => r.group !== 'same').slice(0, 150)} rowKey={(r) => r.id} cols={[
              { k: 'id', label: t('ws.xlgdsv.id') }, { k: 'g', label: t('ws.xlgdsv.group'), f: (r) => <Chip kind={r.group === 'removed' ? 'bad' : r.group === 'added' ? 'good' : undefined}>{t('ws.xlgdsv.g_' + r.group)}</Chip> },
              { k: 'l', label: t('ws.xlgdsv.left'), f: (r) => (r.left ? r.left.text : '') }, { k: 'r', label: t('ws.xlgdsv.right'), f: (r) => (r.right ? r.right.text : '') },
              { k: 'dp', label: t('ws.xlgdsv.d_prev_h'), num: true, f: (r) => (r.dPrevH == null ? '' : n1(r.dPrevH)) }, { k: 'db', label: t('ws.xlgdsv.d_base_h'), num: true, f: (r) => (r.dBaseH == null ? '' : n1(r.dBaseH)) },
              { k: 'slip', label: t('ws.xlgdsv.slip'), f: (r) => (r.slip === 'none' ? '' : <Chip kind={r.slip === 'red' ? 'bad' : 'warn'}>{t('ws.xlgdsv.slip_' + r.slip)}</Chip>) }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.confirm_title', { n: rv.confirm.length })} testid="f118-confirm">
            <div className="c4-note">{t('ws.xlgdsv.confirm_note')}</div>
            <Tbl testid="f118-confirm-tbl" rows={rv.confirm} rowKey={(c) => c.key} cols={[
              { k: 'at', label: t('ws.xlgdsv.cutoff') }, { k: 'from', label: t('ws.xlgdsv.was') }, { k: 'to', label: t('ws.xlgdsv.now') }, { k: 'score', label: t('ws.xlgdsv.score'), num: true },
              { k: 'act', label: t('ws.xlgdsv.decide'), f: (c) => <>
                <Btn onClick={() => set({ renames: { ...(st.renames || {}), [c.key]: 'same' } }, t('ws.xlgdsv.same'))} title={t('ws.xlgdsv.same_tip')} data-testid="f118-same">{t('ws.xlgdsv.same')}</Btn>
                <Btn onClick={() => set({ renames: { ...(st.renames || {}), [c.key]: 'different' } }, t('ws.xlgdsv.different'))} title={t('ws.xlgdsv.different_tip')} data-testid="f118-different">{t('ws.xlgdsv.different')}</Btn></> }]} />
            {rv.decided.length ? <Tbl testid="f118-decided" rows={rv.decided} rowKey={(d) => d.key} cols={[{ k: 'key', label: t('ws.xlgdsv.pair') }, { k: 'v', label: t('ws.xlgdsv.decision'), f: (d) => t('ws.xlgdsv.' + d.v) },
              { k: 'x', label: '', f: (d) => <Btn onClick={() => { const r = { ...(st.renames || {}) }; delete r[d.key]; set({ renames: r }, t('ws.xlgdsv.undo_decision')); }} data-testid="f118-undecide" title={t('ws.xlgdsv.undo_decision')}>{t('ws.xlgdsv.undo_decision')}</Btn> }]} /> : null}
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
