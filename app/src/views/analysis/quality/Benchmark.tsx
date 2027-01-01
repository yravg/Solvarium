import { engineApi } from '../../../engine/engineApi.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement, ReactNode } from 'react';
import './quality.css';
import RailRow from '../../RailRow.tsx';
import { BENCHMARK } from '../../../analysis/quality/demo.ts';
import { scheduleOf } from '../../../analysis/quality/schedule.ts';
import { runGuards } from '../../../analysis/quality/integrity.ts';
import { maturity } from '../../../analysis/quality/scorecard.ts';
import { schemeOf } from './Metrics.tsx';
import { BENCH, SECTORS, CONTRACTORS, THIN, QLABEL, benchValues, entryOf, positionAll, MIN_SET, inSet, fmtV, fmtQ, narrative, scoreBands, loadLibrary, saveLibrary, benchMarkdown, demoLibrary, exportLibrary, importLibrary, sameEntry, addOrReplace, retag } from '../../../analysis/quality/benchmark.ts';
import { OFFLINE_BUILD } from '../../../analysis/context.ts';
import { openOrgLibrary } from '../../../analysis/quality/benchmarkSync.ts';
import { download } from '../../../analysis/quality/xlsx.ts';
import { tr } from '../../../i18n/index.js';
import { Select } from '../../../design/ui';
import { keyActivate } from '../../../util/keyActivate.ts';
import { fileStem } from '../../../util/fileStem.ts';

interface BenchFilter {
  sector: string | null;
  contractor: string | null;
}

interface BenchEntry {
  id: string;
  label: string;
  rev: string;
  added?: string;
  sector?: string | null;
  contractor?: string | null;
  values: { score?: number | null; [key: string]: number | null | undefined };
}

interface BenchMetricDef {
  key: string;
  name: string;
  dir: 'lower' | 'higher' | string;
  note?: string;
}

interface BenchRowPos {
  key: string;
  name: string;
  v: number | null;
  q: { n: number; p25: number; p50: number; p75: number };
  pos: number | null;
  quart: number | null;
  verdict?: string;
}

interface BenchPosition {
  enough: boolean;
  rows: BenchRowPos[];
  bottom: BenchRowPos[];
  top: BenchRowPos[];
}

interface BenchNarrative {
  head: string;
  lines: string[];
  cite: string;
  foot: string;
}

interface OrgLibraryHandle {
  entries?: BenchEntry[] | null;
  push: (entries: BenchEntry[]) => Promise<boolean>;
}

interface TagValues {
  label: string;
  sector: string | null;
  contractor: string | null;
}

interface BenchCtx {
  isDemo?: boolean;
  project?: Record<string, unknown> | null;
  cpm?: Record<string, unknown> | null;
  meta: { rev: string; name: string; dataDate?: string };
  an?: Record<string, Record<string, unknown> | undefined>;
  toast: (msg: string) => void;
  [key: string]: unknown;
}

const RailSection = RailRow as (props: { testid?: string; title?: string; status?: string; children?: ReactNode }) => ReactElement;

// Assurance · Benchmark (Benchmark.dc.html, F33): position this revision against the local library's quartiles.
const RCOLS = '200px 64px minmax(0, 1fr) 150px 120px';
const CCOLS = '128px 56px minmax(0, 1fr) 112px 104px';
const LCOLS = '14px minmax(0, 1fr) 150px 30px 18px';
const QTAG: Array<[string, string | null]> = [['tag ok', null], ['tag', 'var(--ok-ink)'], ['tag warn', null], ['tag bad', null]];
const DOT = ['var(--ok-ink)', 'var(--ok-ink)', 'var(--warn)', 'var(--bad)'];
const BANDS: Array<[string, string, string, string]> = [['TOP', 'var(--line-2)', 'var(--ok-soft)', 'var(--ok-ink)'], ['SECOND', 'var(--line)', 'var(--card)', 'var(--text-2)'], ['THIRD', 'var(--warn-line)', 'var(--warn-soft)', 'var(--warn-ink)'], ['BOTTOM', 'var(--bad-line)', 'var(--bad-soft)', 'var(--bad-ink)']];
const store = (): Storage | null => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };
const dmy = (iso?: string): string => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
const tagTxt = (e: BenchEntry): string => [(e.sector || 'untagged').toLowerCase(), e.contractor ? e.contractor.replace('Main contractor', 'main contr.') : ''].filter(Boolean).join(' · ');

function Bar({ pos, quart }: { pos: number | null; quart: number | null }): ReactElement {
  return (
    <div style={{ position: 'relative', height: 22 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 7, height: 8, borderRadius: 4, display: 'flex', overflow: 'hidden' }}>
        <span style={{ flex: 1, background: 'var(--ok-soft)' }} /><span style={{ flex: 1, background: 'var(--card-2)' }} /><span style={{ flex: 1, background: 'var(--card-2)' }} /><span style={{ flex: 1, background: 'var(--bad-soft)' }} /></div>
      <span style={{ position: 'absolute', left: '25%', top: 4, width: 1, height: 14, background: 'var(--line-2)' }} />
      <span style={{ position: 'absolute', left: '50%', top: 2, width: 2, height: 18, background: 'var(--dim)' }} />
      <span style={{ position: 'absolute', left: '75%', top: 4, width: 1, height: 14, background: 'var(--line-2)' }} />
      {pos == null || quart == null ? null : <span style={{ position: 'absolute', left: pos + '%', top: 4, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: DOT[quart], border: '2px solid var(--line)', boxSizing: 'border-box', boxShadow: '0 0 0 1px ' + DOT[quart] }} />}
    </div>
  );
}
function Seg({ opts, all, value, onPick }: { opts: string[]; all: string; value: string | null; onPick: (v: string | null) => void }): ReactElement {
  return <div className="seg" style={{ justifySelf: 'start' }}>{[all, ...opts].map(o => <button key={o} type="button" className={'pill' + ((o === all ? !value : value === o) ? ' on' : '')} onClick={() => onPick(o === all ? null : o)}>{o}</button>)}</div>;
}

// Sector + contractor picker, used by the add form and the tag editor.
function TagForm({ init, label, onSave, onCancel, saveText, testid }: { init: { label?: string; sector?: string | null; contractor?: string | null }; label?: boolean; onSave: (v: TagValues) => void; onCancel: () => void; saveText: string; testid: string }): ReactElement {
  const [t, setT] = useState({ label: init.label || '', sector: init.sector || '', contractor: init.contractor || '' });
  return (
    <div data-testid={testid} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 12 }}>
      {label ? <input aria-label={tr('quality.bench_entry_label')} value={t.label} onChange={e => setT({ ...t, label: e.target.value })} style={{ fontSize: 12, width: 150 }} /> : null}
      <Select aria-label={tr('quality.bench_sector')} value={t.sector} onChange={(e: ChangeEvent<HTMLSelectElement>) => setT({ ...t, sector: e.target.value })} style={{ fontSize: 11 }}>
        <option value="">{tr('quality.bench_untagged')}</option>{(SECTORS as string[]).map(x => <option key={x} value={x}>{x}</option>)}</Select>
      <Select aria-label={tr('quality.bench_contractor')} value={t.contractor} onChange={(e: ChangeEvent<HTMLSelectElement>) => setT({ ...t, contractor: e.target.value })} style={{ fontSize: 11 }}>
        <option value="">{tr('quality.bench_untagged')}</option>{(CONTRACTORS as string[]).map(x => <option key={x} value={x}>{x}</option>)}</Select>
      <button className="btn sm" type="button" disabled={label && !t.label.trim()} onClick={() => onSave({ label: t.label.trim(), sector: t.sector || null, contractor: t.contractor || null })}>{saveText}</button>
      <button className="btn ghost sm" type="button" onClick={onCancel}>{tr('quality.bench_cancel')}</button>
    </div>
  );
}

export default function Benchmark({ ctx, compact }: { ctx: BenchCtx; compact?: boolean }): ReactElement {
  const demo = !!ctx.isDemo;
  const fixed = demo && !compact; // the Assurance screen shows the artboard fixture; the Validation section always positions live
  const [lib, setLib] = useState<BenchEntry[]>(() => (demo ? demoLibrary() : loadLibrary(store())));
  const [filter, setFilter] = useState<BenchFilter>(demo ? BENCHMARK.filter : { sector: null, contractor: null });
  const [runN, setRunN] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  useEffect(() => { void engineApi.load().then(() => setEngineReady(true)); }, []);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false); // add form open
  const [clash, setClash] = useState<{ e: BenchEntry; old: BenchEntry } | null>(null); // { e, old }: same label + revision already stored
  const [tagging, setTagging] = useState<string | null>(null); // entry id whose tags are being edited
  const [delId, setDelId] = useState<string | null>(null); // entry id waiting for delete confirmation
  const fileRef = useRef<HTMLInputElement | null>(null);
  const orgRef = useRef<OrgLibraryHandle | null>(null); // the organisation library when signed in; null keeps the browser only
  const edited = useRef(false);
  useEffect(() => {
    if (demo) return undefined;
    let live = true;
    openOrgLibrary(store(), { embed: OFFLINE_BUILD }).then((o: OrgLibraryHandle | null) => {
      if (!live || !o) return;
      orgRef.current = o;
      if (o.entries && !edited.current) { setLib(o.entries); saveLibrary(store(), o.entries); }
      else if (!o.entries) { const mine = loadLibrary(store()) as BenchEntry[]; if (mine.length) o.push(mine); }
    });
    return () => { live = false; };
  }, [demo]);
  const setAndSave = (next: BenchEntry[]): void => {
    setLib(next); edited.current = true;
    if (demo) return;
    if (!saveLibrary(store(), next)) ctx.toast(tr('quality.browser_storage_blocked_library_kept'));
    if (orgRef.current) orgRef.current.push(next).then(ok => { if (!ok) ctx.toast(tr('quality.bench_org_save_failed')); });
  };

  const cur = useMemo(() => {
    if (fixed) return null;
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked as { ids: string[] } };
    const s = scheduleOf(ctx.project, ctx.cpm);
    return { s, ...(benchValues(s, schemeOf(ctx) as any) as { values: Record<string, number | null>; counts: { hard: number; neg: number; float: number; pop: number } }) };
  }, [fixed, ctx.project, ctx.cpm, runN, engineReady]);
  if (cur && 'blocked' in cur && cur.blocked) return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="benchmark-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_positioned_circular_logic')}</b> {cur.blocked.ids.join(' → ')} → {cur.blocked.ids[0]}.</div></div>;

  const liveCur = cur && !('blocked' in cur) ? cur : null;
  const set = lib.filter(e => inSet(e, filter));
  const setName = [filter.sector ? filter.sector.toLowerCase() : tr('quality.all_sectors'), filter.contractor ? filter.contractor.toLowerCase() : tr('quality.any_contractor')].join(' · ');
  const pos: BenchPosition | null = fixed || !liveCur ? null : (positionAll(liveCur.values, set) as BenchPosition);
  const nar: BenchNarrative = fixed || !pos ? BENCHMARK.narrative : (narrative(pos, ctx.meta.rev) as BenchNarrative);
  const K = fixed || !pos ? BENCHMARK.kpis : (() => {
    const sc = pos.rows.find(r => r.key === 'score')!, m = maturity(sc.v);
    const nm = (rs: BenchRowPos[]): string => rs.map(r => r.name.toLowerCase().replace('constraints', 'constr').replace('negative', 'neg')).join(' · ') || 'none';
    return { rev: ctx.meta.rev, sub: `${ctx.meta.name} · DD ${ctx.meta.dataDate}`, n: set.length, set: setName, bottom: pos.bottom.length, bottomSub: nm(pos.bottom), top: pos.top.length, topSub: nm(pos.top),
      score: sc.v == null ? '—' : sc.v.toFixed(1), scoreSub: (m ? m.code : '—') + (sc.q.n && sc.quart != null ? ` · set P50 ${Math.round(sc.q.p50)} · ${QLABEL[sc.quart].toLowerCase()}` : tr('quality.no_set')) };
  })();
  const demoRows = BENCHMARK.rows as Record<string, { v: string; p: string; pos: number | null; quart: number | null }>;
  const demoNotes = BENCHMARK.notes as Record<string, string | undefined>;
  const rows = (BENCH as BenchMetricDef[]).map(m => {
    if (fixed || !pos || !liveCur) { const d = demoRows[m.key]; return { m, v: d.v, p: d.p, pos: d.pos, quart: d.quart, note: demoNotes[m.key], verdict: undefined as string | undefined }; }
    const r = pos.rows.find(x => x.key === m.key)!, c = liveCur.counts;
    const noteMap: Record<string, string> = { hard: `${c.hard} of ${c.pop} incomplete`, neg: `${c.neg} of ${c.pop} incomplete`, float: `${c.float} of ${c.pop} · TF > 44 wd` };
    return { m, v: fmtV(m, r.v) as string, p: fmtQ(m, r.q) as string, pos: r.pos, quart: r.quart, note: noteMap[m.key], verdict: r.verdict };
  });
  const bands = fixed ? BENCHMARK.bands : (() => { const b = scoreBands(set), q = b.q, r = (x: number) => Math.round(x); return { n: b.n as number[], total: q.n as number, lbl: q.n ? ['≥ ' + r(q.p75), r(q.p50) + '–' + r(q.p75), r(q.p25) + '–' + r(q.p50), '< ' + r(q.p25)] : ['—', '—', '—', '—'] }; })();
  const nNote = fixed || !pos ? BENCHMARK.nNote : (() => {
    const ns = pos.rows.map(r => [r.name.toLowerCase(), r.q.n] as [string, number]);
    const lo = ns.filter(x => x[1] !== set.length);
    return tr('quality.every_metric_n', { length: set.length, v1: lo.length ? ' except ' + lo.map(([k, n]) => `${k} n = ${n}`).join(', ') + ' (entries without that value)' : '' });
  })();

  const pick = (k: keyof BenchFilter, v: string | null): void => { if (demo) { ctx.toast(tr('quality.demo_project_comparison_sets_filter_on')); return; } setFilter(f => ({ ...f, [k]: v })); };
  const remove = (id: string): void => { if (demo) { ctx.toast(tr('quality.demo_library_remove_entries_from_your')); return; } setDelId(null); setAndSave(lib.filter(e => e.id !== id)); ctx.toast(tr('quality.removed_its_values_leave_every_quartile')); };
  const addRev = (): void => {
    if (demo) { ctx.toast(tr('quality.demo_project_add_revisions_from_your')); return; }
    setAdding(true);
  };
  const submitAdd = (t: TagValues): void => {
    if (!liveCur) return;
    const e = entryOf(liveCur.s, { label: t.label, rev: ctx.meta.rev, sector: t.sector, contractor: t.contractor, added: undefined, scheme: schemeOf(ctx) as any }) as BenchEntry;
    setAdding(false);
    const old = sameEntry(lib, e.label, e.rev) as BenchEntry | null;
    if (old) { setClash({ e, old }); return; }
    setAndSave(addOrReplace(lib, e)); ctx.toast(tr('quality.added_derived_values_only', { rev: ctx.meta.rev }));
  };
  const resolveClash = (how: 'replace' | 'new' | null): void => {
    const c = clash; setClash(null);
    if (!c) return;
    if (how === 'replace') { setAndSave(addOrReplace(lib, c.e, c.old.id as any)); ctx.toast(tr('quality.bench_replaced', { label: c.e.label, rev: c.e.rev })); }
    else if (how === 'new') { setAndSave(addOrReplace(lib, c.e)); ctx.toast(tr('quality.added_derived_values_only', { rev: c.e.rev })); }
  };
  const saveTags = (id: string, t: TagValues): void => { setTagging(null); setAndSave(retag(lib, id, t)); };
  const seed = (): void => { setAndSave([...lib, ...(demoLibrary() as BenchEntry[])]); ctx.toast(tr('quality.demo_library_loaded_22_synthetic_entries')); };
  const exportLib = (): void => download('benchmark-library.json', exportLibrary(lib), 'application/json');
  const importLib = (e: ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (demo) { ctx.toast(tr('quality.demo_library_remove_entries_from_your')); return; }
    f.text().then(t => {
      const inc = importLibrary(t) as BenchEntry[], have = new Set(lib.map(x => x.id));
      const add = inc.filter(x => !have.has(x.id));
      setAndSave([...lib, ...add]); ctx.toast(tr('quality.library_imported', { n: add.length }));
    }).catch((err: Error) => ctx.toast(tr('quality.import_refused', { message: err.message })));
  };
  const md = (): void => { if (demo) { ctx.toast(tr('quality.demo_project_export_the_benchmark_from')); return; } download('benchmark-' + fileStem(ctx.meta.name) + '.md', benchMarkdown(pos, nar, { rev: ctx.meta.rev, name: ctx.meta.name, set: setName }), 'text/markdown'); };
  const shown = more ? lib : lib.slice(0, 8);
  const hiddenInSet = lib.slice(8).filter(e => inSet(e, filter)).length;
  const thin = set.length < THIN;

  const clashBox = clash ? (
    <div role="alertdialog" data-testid="bench-replace" style={{ padding: '6px 8px', margin: '6px 0', border: '1px solid var(--warn-line)', borderRadius: 6, background: 'var(--card)', fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <span>{tr('quality.bench_replace_prompt', { label: clash.e.label, rev: clash.e.rev, added: dmy(clash.old.added) })}</span>
      <button className="btn sm" type="button" onClick={() => resolveClash('replace')}>{tr('quality.bench_replace')}</button>
      <button className="btn ghost sm" type="button" onClick={() => resolveClash('new')}>{tr('quality.bench_add_as_new')}</button>
      <button className="btn ghost sm" type="button" onClick={() => resolveClash(null)}>{tr('quality.bench_cancel')}</button>
    </div>
  ) : null;

  // Validation tab section (T-55-01): one column, plain verdict per metric, no percentiles under MIN_SET projects.
  if (compact && pos) {
    const VT: Record<string, string> = { better: tr('quality.verdict_better'), typical: tr('quality.verdict_typical'), worse: tr('quality.verdict_worse'), below: tr('quality.verdict_below'), within: tr('quality.verdict_within'), above: tr('quality.verdict_above') };
    const VC: Record<string, string> = { better: 'var(--ok-ink)', typical: 'var(--text-2)', worse: 'var(--bad)', below: 'var(--warn-ink)', within: 'var(--ok-ink)', above: 'var(--warn-ink)' };
    return (
      <RailSection testid="benchmark-section" title={tr('quality.bench_section')} status={tr('quality.of', { length: set.length, length_: lib.length })}>
      <div className="anq" style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="ph">
          <span className="cap">{setName}</span>
          <div style={{ flexGrow: 1 }} />
          <button className="btn ghost sm" type="button" data-testid="bench-export" onClick={exportLib}>{tr('quality.export')}</button>
          <button className="btn sm" type="button" data-testid="bench-add" onClick={addRev}>{tr('quality.bench_add_this')}</button>
        </div>
        {adding || clash ? <div style={{ padding: '0 14px' }}>{adding ? <TagForm init={{ label: ctx.meta.name, sector: filter.sector, contractor: filter.contractor }} label saveText={tr('quality.add_revision')} testid="bench-add-form" onSave={submitAdd} onCancel={() => setAdding(false)} /> : null}{clashBox}</div> : null}
        {!pos.enough ? (
          <div data-testid="bench-not-enough" style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-2)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span>{tr('quality.bench_not_enough', { n: set.length, min: MIN_SET })}</span>
            <button className="btn sm" type="button" onClick={addRev}>{tr('quality.bench_add_this')}</button>
            {!lib.length ? <button className="btn ghost sm" type="button" data-testid="bench-seed" onClick={seed}>{tr('quality.use_demo_library_22_synthetic_entries')}</button> : null}
          </div>
        ) : (
          <div style={{ padding: '4px 14px 8px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: CCOLS, gap: 10, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}>
              <span className="th">{tr('quality.metric_direction')}</span><span className="th">{K.rev}</span>
              <div style={{ position: 'relative', height: 14 }}><span className="th" style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>P25</span><span className="th" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: 'var(--text-2)' }}>P50</span><span className="th" style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>P75</span></div>
              <span className="th">P25 · P50 · P75</span><span className="th">{tr('quality.verdict')}</span></div>
            {rows.map((r, i) => (
              <div key={r.m.key} style={{ display: 'grid', gridTemplateColumns: CCOLS, gap: 10, alignItems: 'center', height: 36, ...(i < rows.length - 1 ? { borderBottom: '1px solid var(--line)' } : {}) }} data-testid={'bench-' + r.m.key}>
                <span style={{ fontSize: 12, fontWeight: r.m.key === 'score' ? 700 : 600 }}>{r.m.name}</span>
                <b className="mono" style={{ fontSize: 12 }}>{r.v}</b>
                <Bar pos={r.pos} quart={r.quart} />
                <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{r.p}</span>
                <span data-testid="bench-verdict" data-verdict={r.verdict || ''} style={{ fontSize: 12, fontWeight: 600, color: (r.verdict && VC[r.verdict]) || 'var(--muted)' }}>{r.verdict ? VT[r.verdict] : '—'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      </RailSection>
    );
  }

  return (
    <div className="anq" data-testid="benchmark-screen">
        <div className="anq-kpis">
          <div className="kpi"><span className="lbl">{tr('quality.positioned')}</span><span className="v">{K.rev}</span><span className="d">{K.sub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.comparison_set')}</span><span className="v">{K.n}<small>{tr('quality.schedules')}</small></span><span className="d">{K.set}{thin && !demo ? ' · thin' : ''}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.bottom_quartile')}</span><span className="v" style={{ color: 'var(--bad-ink)' }}>{K.bottom}<small>{tr('quality.of_9')}</small></span><span className="d">{K.bottomSub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.top_quartile')}</span><span className="v" style={{ color: 'var(--ok-ink)' }}>{K.top}<small>{tr('quality.of_9')}</small></span><span className="d">{K.topSub}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.overall_score')}</span><span className="v">{K.score}<small>/100</small></span><span className="d">{K.scoreSub}</span></div>
          <div className="anq-kpi-acts">
            <button className="btn ink sm" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(demo ? tr('quality.demo_project_positions_are_the_artboard') : tr('quality.re_positioned_against_schedules', { length: set.length })); }}>{tr('quality.re_position')}</button>
            <button className="btn ghost sm" type="button" onClick={md}>{tr('quality.benchmark_md')}</button></div>
        </div>
      <div className="anq-split">
      <div className="anq-main">
        <div className="panel">
          <div className="ph">
            <span className="lbl">{tr('quality.position_vs_library_9_metrics')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.bar_the_set_split_into_quartiles_dot')}</span><div style={{ flexGrow: 1 }} />
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 7, borderRadius: 2, background: 'var(--ok-soft)' }} />{tr('quality.better_end')}<span style={{ width: 14, height: 7, borderRadius: 2, background: 'var(--bad-soft)', marginLeft: 6 }} />{tr('quality.worse_end')}</span></div>
          <div style={{ padding: '4px 14px 6px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 24, borderBottom: '1px solid var(--line)' }}>
              <span className="th">{tr('quality.metric_direction')}</span><span className="th">{K.rev}</span>
              <div style={{ position: 'relative', height: 14 }}><span className="th" style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>P25</span><span className="th" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: 'var(--text-2)' }}>P50</span><span className="th" style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>P75</span></div>
              <span className="th">P25 · P50 · P75</span><span className="th">{tr('quality.quartile')}</span></div>
            {rows.map((r, i) => (
              <div key={r.m.key} style={{ display: 'grid', gridTemplateColumns: RCOLS, gap: 14, alignItems: 'center', height: 45, ...(i < rows.length - 1 ? { borderBottom: '1px solid var(--line)' } : {}) }} data-testid={'bench-' + r.m.key}>
                <div><div style={{ fontSize: 12, fontWeight: r.m.key === 'score' ? 700 : 600 }}>{r.m.name}</div><div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{r.m.dir === 'lower' ? tr('quality.lower_is_better') : tr('quality.higher_is_better')} · {r.note || r.m.note}</div></div>
                <b className="mono" style={{ fontSize: 13, ...(r.quart === 3 ? { color: 'var(--bad)' } : {}) }}>{r.v}</b>
                <Bar pos={r.pos} quart={r.quart} />
                <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{r.p}</span>
                {r.quart == null ? <span className="tag" style={{ justifySelf: 'start' }}>{tr('quality.no_set_2')}</span>
                  : <span className={QTAG[r.quart][0]} style={{ justifySelf: 'start', ...(QTAG[r.quart][1] ? { color: QTAG[r.quart][1]! } : {}) }}>{r.quart === 1 ? null : <span className="dot" />}{QLABEL[r.quart]}</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="bench-narrative">
          <div className="ph"><span className="lbl">{tr('quality.narrative')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.composed_from_the_positions_above')}</span><div style={{ flexGrow: 1 }} /><span className={'tag ' + (K.bottom ? 'bad' : 'ok')}><span className="dot" />{nar.head}</span></div>
          <div style={{ padding: '9px 14px 11px', fontSize: 12, lineHeight: 1.6, color: 'var(--text-2)' }}>
            {nar.lines.map((l, i) => <React.Fragment key={i}>{l} <span className="cite">{nar.cite}</span>{i < nar.lines.length - 1 ? ' ' : null}</React.Fragment>)}
            <span style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'var(--muted)' }}>{nar.foot}</span></div>
        </div>
      </div>

      <aside className="anq-rail">
        <div className="panel">
          <div className="ph"><span className="lbl">{tr('quality.comparison_set')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.filters_the_library_by_tag')}</span></div>
          <div style={{ padding: '10px 14px 12px', display: 'grid', gridTemplateColumns: '80px minmax(0, 1fr)', gap: '8px 10px', alignItems: 'center' }}>
            <span className="cap">{tr('quality.sector')}</span><Seg opts={SECTORS} all={tr('quality.all')} value={filter.sector} onPick={v => pick('sector', v)} />
            <span className="cap">{tr('quality.contractor')}</span><Seg opts={CONTRACTORS} all={tr('quality.any')} value={filter.contractor} onPick={v => pick('contractor', v)} />
            <span className="cap">{tr('quality.result')}</span><span style={{ fontSize: 12, color: 'var(--text-2)' }} data-testid="bench-result"><b>{tr('quality.of', { length: set.length, length_: lib.length })}</b>{' '}{tr('quality.library_schedules_match_quartiles')}{thin ? <span className="tag warn" style={{ marginLeft: 6 }}><span className="dot" />{tr('quality.thin_set')}</span> : null}</span>
            <span /><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.a_set_under_schedules_is_flagged_thin', { THIN })}</span>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }} data-testid="bench-library">
          <div className="ph"><span className="lbl">{tr('quality.library')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.schedules_2', { length: lib.length })}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" data-testid="bench-import" onClick={() => fileRef.current && fileRef.current.click()}>{tr('quality.import')}</button>
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={importLib} />
            <button className="btn ghost sm" type="button" onClick={exportLib}>{tr('quality.export')}</button><button className="btn sm" type="button" onClick={addRev}>{tr('quality.add_revision')}</button></div>
          <div style={{ padding: '10px 14px 4px' }}>
            <div className="cap" style={{ marginBottom: 6 }}>{tr('quality.quartiles_based_on_overall_score_n', { total: bands.total })}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
              {BANDS.map(([t, , bg, fg], i) => (
                <div key={t} style={{ padding: '4px 8px', background: bg }} data-testid={'bench-band-' + i}>
                  <span className="mono" style={{ fontSize: 11, color: fg }}>{t}</span><br /><b style={{ fontSize: 16 }}>{bands.n[i]}</b><span style={{ fontSize: 11, color: 'var(--muted)' }}>{' '}{tr('quality.schedules')}</span><br /><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{bands.lbl[i]}</span></div>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 5 }}>{nNote}</div>
          </div>
          <div style={{ padding: '6px 14px 0', display: 'flex', flexDirection: 'column', overflow: 'auto', minHeight: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><span /><span className="th">{tr('quality.entry')}</span><span className="th">{tr('quality.tags')}</span><span className="th">{tr('quality.score')}</span><span /></div>
            {adding ? <TagForm init={{ label: ctx.meta.name, sector: filter.sector, contractor: filter.contractor }} label saveText={tr('quality.add_revision')} testid="bench-add-form" onSave={submitAdd} onCancel={() => setAdding(false)} /> : null}
            {clashBox}
            {shown.map(e => {
              const on = inSet(e, filter);
              if (tagging === e.id) return <TagForm key={e.id} init={e} saveText={tr('quality.bench_save_tags')} testid="bench-tag-form" onSave={t => saveTags(e.id, t)} onCancel={() => setTagging(null)} />;
              if (delId === e.id) return (
                <div key={e.id} role="alertdialog" data-testid="bench-delete-confirm" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minHeight: 30, borderBottom: '1px solid var(--line)', fontSize: 12 }}>
                  <span>{tr('quality.bench_delete_prompt', { label: e.label, rev: e.rev })}</span>
                  <button className="btn sm" type="button" onClick={() => remove(e.id)}>{tr('quality.bench_delete')}</button>
                  <button className="btn ghost sm" type="button" onClick={() => setDelId(null)}>{tr('quality.bench_cancel')}</button>
                </div>
              );
              return (
                <div key={e.id} style={{ display: 'grid', gridTemplateColumns: LCOLS, gap: 8, alignItems: 'center', minHeight: 30, padding: '2px 0', borderBottom: '1px solid var(--line)', fontSize: 12, ...(on ? {} : { color: 'var(--muted)' }) }} data-testid="bench-entry">
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: on ? 'var(--ok)' : 'var(--track)' }} />
                  <span style={{ lineHeight: 1.25 }}><b>{e.label}</b> <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{e.rev} · {on ? 'added ' + dmy(e.added) : tr('quality.not_in_set')}</span></span>
                  <span className="mono" role="button" tabIndex={0} title={tr('quality.bench_edit_tags')} data-testid="bench-tags" style={{ fontSize: 11, color: 'var(--muted)', cursor: 'pointer', textDecoration: 'underline dotted', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={() => (demo ? ctx.toast(tr('quality.demo_library_remove_entries_from_your')) : setTagging(e.id))}>{tagTxt(e)}</span>
                  <span className="mono" style={{ fontSize: 11 }}>{e.values.score == null ? '—' : Math.round(e.values.score)}</span>
                  <button className="btn ghost sm" type="button" title={tr('quality.remove_from_the_library')} style={{ padding: '0 5px' }} onClick={() => (demo ? remove(e.id) : setDelId(e.id))}>×</button>
                </div>
              );
            })}
            {lib.length > 8 && !more ? <div className="mono lnk" style={{ fontSize: 11, color: 'var(--muted)', padding: '6px 0', cursor: 'pointer' }} onClick={() => setMore(true)} role="button" tabIndex={0} onKeyDown={keyActivate(() => setMore(true))}>{tr('quality.more_of_them_in_the_set', { v0: lib.length - 8, hiddenInSet })}</div> : null}
            {!lib.length ? <div style={{ padding: '10px 0', fontSize: 12, color: 'var(--muted)' }}>{tr('quality.the_library_is_empty_add_this_revision')}{' '}<button className="btn ghost sm" type="button" onClick={seed}>{tr('quality.use_demo_library_22_synthetic_entries')}</button></div> : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ padding: '8px 14px 10px', borderTop: '1px solid var(--line)', fontSize: 11, lineHeight: 1.45, color: 'var(--muted)' }}><b style={{ color: 'var(--text-2)' }}>{tr('quality.derived_values_only')}</b>{' '}{tr('quality.each_entry_stores_its_nine_metric')}</div>
        </div>
      </aside>
      </div>
    </div>
  );
}
Benchmark.caption = (): ReactElement => <span className="cap">{tr('quality.position_this_revision_against_past')}</span>;
