// F08 Acceptance suite runner and golden datasets: the register of numbered tests (logic/acceptance.js), Run all / Run selected / Re-run failed,
// the golden dataset card (counts, minute CPM, hammock hours and cost), sw001 and workflow files the user loads, success-metric gauges,
// the requirement-id resolver and the fixture generator with the licence record. Absent fixtures print SKIP.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { REGISTER, EXPECT, runAll, summarize, goldenReport, resolveReq, metrics, LICENCES, toMarkdown, fmtMs } from '../logic/acceptance.ts';
import { houseALike, goldenText } from '../logic/goldenSet.ts';
import { benchSynthetic } from '../logic/levelBench.ts';
import CI_SUITES from '../logic/ciSuites.json';
import { Chip, Btn, Sec, Kpi, Tabs, Gauge, STATUS_KIND, readFile, winTip, onCtx, tipProps } from './c10kit.tsx';
import { centsText as money } from '../../util/money.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const readPublic = async (rel: any) => { try { const r = await fetch('/' + rel); return r.ok ? await r.text() : null; } catch { return null; } };
const tickUi = () => new Promise((r: any) => setTimeout(r, 0));
const n0 = (x: any) => Math.round(x).toLocaleString('en-US');
const SLOTS = [['sw001', 'ws.f08.slot_sw'], ['finmat', 'ws.f08.slot_mp'], ['cf2', 'ws.f08.slot_cf2'], ['cf3', 'ws.f08.slot_cf3']];

export default function F08Window({ api }: WinWindowProps) {
  const t = api.t, ext = api.ext('F08') || {}, retired = ext.retired || {};
  const [tab, setTab] = React.useState('register');
  const [seed, setSeed] = React.useState(ext.seed || 20090601);
  const [golden, setGolden] = React.useState<any>(null);        // a Spider JSON the user loaded in place of the generated stand-in
  const [files, setFiles] = React.useState({});
  const [results, setResults] = React.useState({});
  const [running, setRunning] = React.useState(false);
  const [sel, setSel] = React.useState<any[]>([]);
  const [q, setQ] = React.useState('');
  const [cls, setCls] = React.useState<any>(null), [basis, setBasis] = React.useState<any>(null), [stat, setStat] = React.useState<any>(null);
  const [feats, setFeats] = React.useState<any[]>([]);
  const [probe, setProbe] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [ms, setMs] = React.useState<any>(null);
  React.useEffect(() => { import('../features.js').then((m: any) => setFeats(m.FEATURES)).catch(() => {}); }, []);
  const goldenJson = React.useMemo(() => golden || houseALike(seed), [golden, seed]);
  const ctx = React.useMemo(() => ({ golden: goldenJson, files, readText: readPublic, tick: tickUi }), [goldenJson, files]);
  const rep = React.useMemo(() => goldenReport(goldenJson), [goldenJson]);
  const bench = React.useMemo(() => benchSynthetic(), []);

  const run = async (ids: any) => {
    if (running) return;
    setRunning(true); setMsg('');
    const t0 = Date.now();
    await runAll(ctx, { ids, onResult: (r: any) => setResults((prev: any) => ({ ...prev, [r.id]: r })) } as any);
    setMs(Date.now() - t0); setRunning(false);
  };
  const load = async (key: any, file?: any) => {
    const text = await readFile(file); if (!text) return;
    try {
      const j = JSON.parse(text); if (!Array.isArray(j.activities)) throw new Error('no activities table');
      if (key === 'golden') setGolden(j); else setFiles((f: any) => ({ ...f, [key]: j }));
      setMsg(file.name);
    } catch (e) { setMsg(t('ws.f08.bad_file', { e: String((e && (e as any).message) || e) })); }
  };
  const setRetired = (id: any, reason?: any) => {
    const next = { ...retired }; if (reason) next[id] = reason; else delete next[id];
    api.setExt('F08', { ...ext, retired: next }, 'Acceptance register: ' + id + (reason ? ' retired' : ' restored'));
  };
  const toggle = (id: any) => setSel((s: any) => (s.includes(id) ? s.filter((x: any) => x !== id) : [...s, id]));

  const all = REGISTER.map((r: any) => ({ ...r, res: retired[r.id] != null ? { status: 'retired', detail: retired[r.id] } : (results as any)[r.id] || null }));
  const shown = all.filter((r: any) => (!cls || r.cls === cls) && (!basis || r.basis === basis) && (!stat || (r.res && r.res.status === stat) || (stat === 'notrun' && !r.res)) &&
    (!q || (r.id + ' ' + r.req + ' ' + r.check + ' ' + r.source + ' ' + r.expected).toLowerCase().includes(q.toLowerCase())));
  const resList = Object.values(results);
  const sm = summarize(resList);
  const mt = metrics(resList, bench, (CI_SUITES as any));
  const sel1 = all.find((r: any) => r.id === sel[sel.length - 1]);
  const lines = REGISTER.filter((r: any) => (results as any)[r.id]).map((r: any) => { const x = (results as any)[r.id]; return (x.status === 'pass' ? 'ok   ' : x.status.toUpperCase().padEnd(5)) + r.id.padEnd(8) + x.detail; });
  const reqIds = [...new Set(REGISTER.map((r: any) => r.req))].filter((x: any) => /^SP-\d/.test(x));
  const ok = (v: any) => <span className={v ? 'c10-ok' : 'c10-no'}>{v ? '✓' : '✗'}</span>;
  const c = rep.counts, e = EXPECT;

  return (
    <div className="c4" data-testid="f08" {...winTip('F08')} onContextMenu={onCtx(api)} style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.f08.title')}</span>
        <span className="c4-sub">{t('ws.f08.sub')}</span>
        <span className="c4-grow" />
        <Btn kind="primary" onClick={() => run(null)} disabled={running} tip="ws.f08.tip_run" testid="f08-run">{running ? t('ws.f08.running') : t('ws.f08.run_all', { n: REGISTER.length })}</Btn>
        <Btn onClick={() => run(sel)} disabled={running || !sel.length} tip="ws.f08.tip_run_sel" testid="f08-run-sel">{t('ws.f08.run_sel', { n: sel.length })}</Btn>
        <Btn onClick={() => run(Object.keys(results).filter((id: any) => (results as any)[id].status === 'fail'))} disabled={running || !sm.fail} tip="ws.f08.tip_rerun" testid="f08-rerun">{t('ws.f08.rerun')}</Btn>
        <Btn kind="link" onClick={() => api.app.downloadText && api.app.downloadText('acceptance-run.md', toMarkdown(resList), 'text/markdown')} disabled={!resList.length} tip="ws.f08.tip_md" testid="f08-md">{t('ws.f08.md')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'register', label: t('ws.f08.tab_register') }, { v: 'golden', label: t('ws.f08.tab_golden') }, { v: 'files', label: t('ws.f08.tab_files') }, { v: 'metrics', label: t('ws.f08.tab_metrics') }, { v: 'req', label: t('ws.f08.tab_req') }, { v: 'fixtures', label: t('ws.f08.tab_fixtures') }]} />
      <div className="c4-body">
        <div className="c4-kpis" data-testid="f08-kpis">
          <Kpi label={t('ws.f08.k_tests')} value={REGISTER.length} sub={t('ws.f08.k_tests_sub')} />
          <Kpi label={t('ws.f08.k_pass')} value={sm.pass} sub={t('ws.f08.k_run', { n: sm.run })} testid="f08-pass" />
          <Kpi label={t('ws.f08.k_fail')} value={sm.fail} testid="f08-fail" />
          <Kpi label={t('ws.f08.k_warn')} value={sm.warn} sub={t('ws.f08.k_warn_sub')} />
          <Kpi label={t('ws.f08.k_skip')} value={sm.skip} sub={t('ws.f08.k_skip_sub')} testid="f08-skip" />
          <Kpi label={t('ws.f08.k_todo')} value={sm.todo} sub={t('ws.f08.k_todo_sub')} testid="f08-todo" />
          <Kpi label={t('ws.f08.k_time')} value={ms == null ? '—' : (ms / 1000).toFixed(1) + ' s'} />
        </div>

        {tab === 'register' && (
          <>
            <Sec title={t('ws.f08.register')} right={<span className="c4-muted">{t('ws.f08.register_sub')}</span>} testid="f08-register">
              <div className="c10-filters" {...tipProps('ws.f08.tip_filters')}>
                <input type="search" value={q} onChange={(ev: any) => setQ(ev.target.value)} placeholder={t('ws.f08.search')} aria-label={t('ws.f08.search')} data-testid="f08-q" />
                {['exact', 'tolerance', 'behaviour', 'render'].map((k: any) => <button key={k} type="button" className="c10-pill" aria-pressed={cls === k} onClick={() => setCls(cls === k ? null : k)}>{k}</button>)}
                {['RUN', 'BOOK', 'DOC', 'APP', 'OURS'].map((k: any) => <button key={k} type="button" className="c10-pill" aria-pressed={basis === k} onClick={() => setBasis(basis === k ? null : k)}>{k}</button>)}
                {['pass', 'fail', 'warn', 'skip', 'todo', 'notrun'].map((k: any) => <button key={k} type="button" className="c10-pill" aria-pressed={stat === k} onClick={() => setStat(stat === k ? null : k)} data-testid={'f08-st-' + k}>{k === 'notrun' ? t('ws.f08.notrun') : t('ws.f08.st_' + k)}</button>)}
              </div>
              <div className="c10-tbl-wrap" style={{ marginTop: 8 }}>
                <table className="c4-tbl" data-testid="f08-table">
                  <thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>AT</th><th>{t('ws.f08.col_req')}</th><th>{t('ws.f08.col_source')}</th><th>{t('ws.f08.col_script')}</th><th>{t('ws.f08.col_check')}</th><th>{t('ws.f08.col_expected')}</th><th>{t('ws.f08.col_class')}</th><th>{t('ws.f08.col_basis')}</th><th>{t('ws.f08.col_status')}</th></tr></thead>
                  <tbody>
                    {shown.map((r: any) => (
                      <tr key={r.id} className="clk" aria-selected={sel.includes(r.id)} data-testid={'f08-row-' + r.id} onClick={() => toggle(r.id)}>
                        <td><input type="checkbox" checked={sel.includes(r.id)} readOnly aria-label={r.id} /></td>
                        <td className="c4-mono">{r.id}</td><td className="c4-mono">{r.req}</td><td>{r.source}</td><td className="c4-key">{r.script}</td><td>{r.check}</td><td>{r.expected}</td><td>{r.cls}</td><td>{r.basis}</td>
                        <td><Chip kind={r.res ? STATUS_KIND[r.res.status] : 'na'} testid={'f08-status-' + r.id}>{r.res ? t('ws.f08.st_' + r.res.status) : '—'}</Chip></td>
                      </tr>
                    ))}
                    {!shown.length && <tr><td colSpan={10} className="c4-muted">{t('ws.f08.none')}</td></tr>}
                  </tbody>
                </table>
              </div>
              {sel1 && (
                <div className="c4-row" data-testid="f08-detail" style={{ marginTop: 6 }}>
                  <b className="c4-mono">{sel1.id}</b><span>{sel1.res ? sel1.res.detail : t('ws.f08.not_run')}</span><span className="c4-grow" />
                  {retired[sel1.id] != null ? <Btn kind="link" onClick={() => setRetired(sel1.id, null)} tip="ws.f08.tip_restore" testid="f08-restore">{t('ws.f08.restore')}</Btn>
                    : <Btn kind="link" onClick={() => setRetired(sel1.id, t('ws.f08.retired_by', { role: api.role() }))} tip="ws.f08.tip_retire" testid="f08-retire">{t('ws.f08.retire')}</Btn>}
                </div>
              )}
              <div className="c4-muted" style={{ marginTop: 6, fontSize: 11 }}>{t('ws.f08.book_note')}</div>
            </Sec>
            <Sec title={t('ws.f08.output')} testid="f08-output"><pre className="c10-pre">{lines.length ? lines.join('\n') : t('ws.f08.output_empty')}</pre></Sec>
          </>
        )}

        {tab === 'golden' && (
          <div className="c10-two" data-testid="f08-golden">
            <Sec title={t('ws.f08.g_counts')}>
              <div className="c4-muted" style={{ marginBottom: 6 }}>{golden ? t('ws.f08.g_loaded') : t('ws.f08.g_synth', { seed })}</div>
              <table className="c4-tbl"><tbody>
                <tr><td>{t('ws.f08.g_items')}</td><td className="n">{c.items} ({c.activities}+{c.milestones})</td><td>{ok(c.items === e.items && c.activities === e.activities && c.milestones === e.milestones)}</td></tr>
                <tr><td>{t('ws.f08.g_links')}</td><td className="n">{c.fs + c.ss + c.ff} ({c.fs}/{c.ss}/{c.ff})</td><td>{ok(c.fs === e.fs && c.ss === e.ss && c.ff === e.ff)}</td></tr>
                <tr><td>{t('ws.f08.g_res')}</td><td className="n">{c.resources}</td><td>{ok(c.resources === e.resources)}</td></tr>
                <tr><td>{t('ws.f08.g_asg')}</td><td className="n">{c.assigns}</td><td>{ok(c.assigns === e.assigns)}</td></tr>
                <tr><td>{t('ws.f08.g_ham')}</td><td className="n">{c.hammocks} / {e.hammocks}</td><td>{ok(c.hammocks === e.hammocks)}</td></tr>
                <tr><td>{t('ws.f08.g_cal')}</td><td className="n">{c.cal}</td><td>{ok(c.cal === e.cal)}</td></tr>
              </tbody></table>
            </Sec>
            <Sec title={t('ws.f08.g_cpm')}>
              {rep.ok ? (
                <table className="c4-tbl" data-testid="f08-cpm"><tbody>
                  <tr><td>{t('ws.f08.g_span')}</td><td className="n">{fmtMs(rep.start)} → {fmtMs(rep.finish)}</td><td>{ok(rep.start === e.start && rep.finish === e.finish)}</td></tr>
                  <tr><td>{t('ws.f08.g_wd')}</td><td className="n">{rep.wd}</td><td>{ok(rep.wd === e.wd)}</td></tr>
                  <tr><td>{t('ws.f08.g_dates')}</td><td className="n">{rep.datesOk} / {rep.items}</td><td>{ok(rep.datesOk === rep.items)}</td></tr>
                  <tr><td>{t('ws.f08.g_grid')}</td><td className="n">{(rep as any)!.grid.n - (rep as any)!.grid.tfDiff} / {(rep as any)!.grid.n} · {(rep as any)!.grid.critical}</td><td>{ok(!(rep as any)!.grid.tfDiff && !(rep as any)!.grid.critDiff)}</td></tr>
                </tbody></table>
              ) : <div className="c10-note">{rep.error}</div>}
              {rep.ok && <div className="c4-muted" style={{ marginTop: 6, fontSize: 11.5 }}>{t('ws.f08.g_grid_note', { n: (rep as any)!.grid.loe })}</div>}
            </Sec>
            <Sec title={t('ws.f08.g_cost')} testid="f08-cost">
              {rep.ok && (
                <table className="c4-tbl">
                  <thead><tr><th>{t('ws.f08.col_item')}</th><th className="n">{t('ws.f08.col_days')}</th><th className="n">{t('ws.f08.col_hours')}</th><th className="n">R$/h</th><th className="n">{t('ws.f08.col_cost')}</th></tr></thead>
                  <tbody>
                    {rep.hammocks.map((h: any) => <tr key={h.code}><td>{h.name}</td><td className="n">{h.days}</td><td className="n">{n0(h.hours)}</td><td /><td /></tr>)}
                    {(rep as any)!.classes.map((k: any) => <tr key={k.k}><td>{t('ws.f08.class', { k: k.k })}</td><td /><td className="n">{n0(k.hours)}</td><td className="n">{k.rate.toFixed(2)}</td><td className="n">{money(k.costCents)}</td></tr>)}
                    <tr><td><b>{t('ws.f08.total_cent')}</b></td><td /><td /><td /><td className="n"><b>{money((rep as any).totalCents)}</b></td></tr>
                  </tbody>
                </table>
              )}
            </Sec>
            <Sec title={t('ws.f08.g_swap')}>
              <div className="c4-muted" style={{ marginBottom: 6 }}>{t('ws.f08.g_swap_sub')}</div>
              <label className="c4-btn" data-testid="f08-load-golden">{t('ws.f08.load_golden')}<input type="file" accept=".json,application/json" hidden onChange={(ev: any) => load('golden', ev.target.files[0])} /></label>
              {golden && <Btn kind="link" onClick={() => setGolden(null)} tip="ws.f08.tip_golden_reset" testid="f08-golden-reset">{t('ws.f08.use_synth')}</Btn>}
              {msg && <div className="c4-muted" style={{ marginTop: 6 }}>{msg}</div>}
            </Sec>
          </div>
        )}

        {tab === 'files' && (
          <div className="c4-grid" data-testid="f08-files">
            {[['AT-010', 'sw001'], ['AT-011', 'sw001'], ['AT-W01', 'sw001'], ['AT-W02', null], ['AT-W03', 'finmat']].map(([id, slot]: any) => {
              const reg = REGISTER.find((r: any) => r.id === id), res = (results as any)[id];
              return (
                <div className="c10-card" key={id} data-testid={'f08-card-' + id}>
                  <h5>{reg.source} <span className="c4-key">{id}</span></h5>
                  <p>{reg.check}: {reg.expected}</p>
                  <div><Chip kind={res ? STATUS_KIND[res.status] : 'na'}>{res ? t('ws.f08.st_' + res.status) : '—'}</Chip> <span className="c4-muted">{res ? res.detail : ''}</span></div>
                  {slot && !(files as any)[slot] && <div className="c4-muted">{t('ws.f08.absent')}</div>}
                </div>
              );
            })}
            <Sec title={t('ws.f08.load_title')}>
              {SLOTS.map(([k, label]: any) => (
                <div className="c4-row" key={k}>
                  <span>{t(label)}</span><span className="c4-grow" />
                  {(files as any)[k] ? <><Chip kind="good">{((files as any)[k].activities || []).length}</Chip><Btn kind="link" tip="ws.f08.tip_clear" onClick={() => setFiles((f: any) => { const n = { ...f }; delete n[k]; return n; })}>{t('ws.f08.clear')}</Btn></>
                    : <label className="c4-btn">{t('ws.f08.choose')}<input type="file" accept=".json,application/json" hidden data-testid={'f08-file-' + k} onChange={(ev: any) => load(k, ev.target.files[0])} /></label>}
                </div>
              ))}
              <div className="c4-muted" style={{ marginTop: 6, fontSize: 11.5 }}>{t('ws.f08.local_only')}</div>
            </Sec>
          </div>
        )}

        {tab === 'metrics' && (
          <Sec title={t('ws.f08.metrics')} right={<span className="c4-muted">PRD 1.4</span>} testid="f08-metrics">
            <div className="c4-grid">
              <Gauge label={t('ws.f08.m_pass')} value={mt.pass.value} target={100} note={mt.pass.value == null ? t('ws.f08.m_run_first') : mt.pass.note} na={t('ws.f08.target', { v: '100 %' })} testid="f08-g-pass" />
              <Gauge label={t('ws.f08.m_rcs')} value={mt.rcs.value} target={90} note={mt.rcs.note} na={t('ws.f08.target', { v: '≥ 90 %' })} testid="f08-g-rcs" />
              <Gauge label={t('ws.f08.m_first')} value={mt.first.value} target={30} unit=" min" dir="max" note={t('ws.f08.m_first_note')} na={t('ws.f08.target', { v: '≤ 30 min' })} testid="f08-g-first" />
              <Gauge label={t('ws.f08.m_tsv')} value={mt.tsv.value} target={0} unit="" dir="max" note={t('ws.f08.m_tsv_note')} na={t('ws.f08.target', { v: '0' })} testid="f08-g-tsv" />
              <Gauge label={t('ws.f08.m_ci')} value={mt.ci.value} target={mt.ci.target} unit="" note={mt.ci.note + ' · ' + t('ws.f08.m_ci_note')} na={t('ws.f08.target', { v: mt.ci.target + ' + build' })} testid="f08-g-ci" />
            </div>
          </Sec>
        )}

        {tab === 'req' && (
          <Sec title={t('ws.f08.req')} right={<span className="c4-muted">{t('ws.f08.req_sub')}</span>} testid="f08-req">
            <div className="c10-filters">
              <input className="c10-input" value={probe} onChange={(ev: any) => setProbe(ev.target.value.trim())} placeholder="SP-20-01" aria-label={t('ws.f08.req_probe')} data-testid="f08-probe" />
              {probe && (() => { const r = resolveReq(probe, feats, retired); return <Chip kind={r.state === 'card' ? 'good' : 'na'} testid="f08-probe-res">{r.state === 'card' ? r.cards.join(', ') : r.state === 'retired' ? t('ws.f08.retired') + ': ' + r.reason : t('ws.f08.none_yet')}</Chip>; })()}
            </div>
            <table className="c4-tbl" style={{ marginTop: 8 }}>
              <thead><tr><th>{t('ws.f08.col_req')}</th><th>{t('ws.f08.req_card')}</th><th>AT</th></tr></thead>
              <tbody>{reqIds.map((id: any) => {
                const r = resolveReq(id, feats, retired);
                return <tr key={id} data-testid={'f08-req-' + id}><td className="c4-mono">{id}</td><td>{r.state === 'card' ? r.cards.map((x: any) => <Chip key={x} kind="good">{x}</Chip>) : <Chip kind="na">{t('ws.f08.none_yet')}</Chip>}</td><td className="c4-mono">{REGISTER.filter((x: any) => x.req === id).map((x: any) => x.id).join(', ')}</td></tr>;
              })}</tbody>
            </table>
          </Sec>
        )}

        {tab === 'fixtures' && (
          <>
            <Sec title={t('ws.f08.gen')} testid="f08-gen">
              <div className="c4-muted" style={{ marginBottom: 6 }}>{t('ws.f08.gen_sub')}</div>
              <div className="c10-filters">
                <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.f08.seed')}
                  <input className="c10-input" style={{ minWidth: 100, width: 110 }} type="number" value={seed} onChange={(ev: any) => setSeed(Math.max(1, Math.floor(+ev.target.value) || 1))} data-testid="f08-seed" /></label>
                <Btn tip="ws.f08.tip_seed_save" onClick={() => { const next = { ...ext, seed }; api.setExt('F08', next, 'Acceptance: golden seed ' + seed); }}>{t('ws.f08.seed_save')}</Btn>
                <Btn kind="primary" onClick={() => api.app.downloadText && api.app.downloadText('golden-synthetic-' + seed + '.json', goldenText(seed), 'application/json')} tip="ws.f08.tip_gen_dl" testid="f08-gen-dl">{t('ws.f08.gen_dl')}</Btn>
              </div>
            </Sec>
            <Sec title={t('ws.f08.lic')} testid="f08-lic">
              <table className="c4-tbl"><thead><tr><th>{t('ws.f08.lic_dataset')}</th><th>{t('ws.f08.lic_origin')}</th><th>{t('ws.f08.lic_licence')}</th></tr></thead>
                <tbody>{LICENCES.map((l: any) => <tr key={l.dataset}><td>{l.dataset}</td><td>{l.origin}</td><td>{l.licence}</td></tr>)}</tbody></table>
            </Sec>
          </>
        )}
      </div>
    </div>
  );
}
