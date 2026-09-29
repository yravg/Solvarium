import React, { useEffect, useRef, useState } from 'react';
import { Th, Mark, Tag, Seg, Head, download } from '../reports/bits.jsx';
import { portfolioRow, sortRows, scoreSubmission, deficiencyCsv, DEFAULT_GATES, returnTemplateCsv, proposalsFromCsv, applyProposals, acceptNote, dmy } from '../../../analysis/reports/portfolio.js';
import { runDcma } from '../../../agent/dcma.js';
import { latestCutoff } from '../../../projects/store.js';
import { decodeXERBytes, xerToProject } from '../../../io/xer.js';

// Projects · Portfolio (Portfolio.dc.html, F34–F36): portfolio assurance table, submittal gate, progress collection.
const RAGC = { red: '#D9482B', amber: '#C08A1E', green: '#2F6B4F' };
const COLS = 'minmax(0, 1fr) 96px 54px 144px 88px 150px 118px 40px';
const NOT_RUN = <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', fontStyle: 'italic' }}>not run</span>;
const Spark = ({ pts, color }) => {
  const v = pts.filter(x => x != null); if (v.length < 2) return <svg width="46" height="16" />;
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  return <svg width="46" height="16" viewBox="0 0 46 16"><polyline points={v.map((y, i) => `${1 + i * 44 / (v.length - 1)},${14 - (y - lo) / sp * 12}`).join(' ')} fill="none" stroke={color} strokeWidth="1.5" /></svg>;
};
const Ld = ({ wd, rate }) => <><div className="mono" style={{ fontSize: 11 }}>{wd} × ‹{rate || 'LD rate'}›</div><Mark>placeholder rate</Mark></>;

const DEMO_ROWS = [
  { name: 'Demo · Depot B', sub: '42 activities · subcontract', score: 81, trend: [4, 7, 9, 6, 11], slip: '+11 wd', rag: 'red', ms: 'Section 1 handover', msSub: '30/10/2024 · TF −4 wd', rev: 'rev 04', at: '22/09/2024 14:10', status: 'active' },
  { name: 'Riverside · 30', open: true, sub: '30 activities · demo', score: '78.0', trend: [12, 10, 11, 7, 5, 7, 8], slip: '+11 wd', rag: 'amber', ms: 'M040 Structure complete', msSub: '30/10/2024 17:00 · −3 wd', p80: '12/12/2024', p80Sub: 'LD 05/12/2024', exp: <Ld wd="5.0 wd" />, rev: 'rev 07', at: '15/10/2024 08:00', status: 'active' },
  { name: 'Demo · Jetty E', sub: '118 activities · marine', score: 74, trend: [10, 9, 6, 7, 5], slip: '+4 wd', rag: 'amber', ms: 'Deck pour 1', msSub: '04/11/2024 · TF 1 wd', p80: '19/03/2025', exp: <Ld wd="7.1 d" rate="vessel day rate" />, rev: 'rev 11', at: '20/09/2024 17:25', status: 'active' },
  { name: 'Demo · Pump station C', sub: '64 activities · main contract', score: 69, trend: [6, 8, 7, 4, 4], slip: '+3 wd', rag: 'amber', ms: 'Commissioning start', msSub: '18/11/2024 · TF 5 wd', p80: '28/01/2025', exp: <Ld wd="2.4 wd" />, rev: 'rev 09', at: '09/09/2024 11:20', status: 'active' },
  { name: 'Demo · Warehouse A', sub: '210 activities · main contract', score: 84, trend: [5, 7, 8, 10, 12], slip: '+0 wd', rag: 'green', ms: 'Practical completion', msSub: '06/12/2024 · TF 9 wd', p80: '20/12/2024', exp: <><div className="mono" style={{ fontSize: 11 }}>0.0 wd × ‹LD rate›</div><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>P80 before LD date</span></>, rev: 'rev 12', at: '13/09/2024 16:05', status: 'active' },
  { name: 'Demo · Car park F', sub: '88 activities · design & build', score: 79, trend: [7, 7, 8, 8, 9], slip: '+0 wd', rag: 'green', ms: 'Frame complete', msSub: '20/12/2024 · TF 12 wd', rev: 'rev 05', at: '18/09/2024 10:00', status: 'active' },
  { name: 'Demo · School block D', sub: '156 activities · in defects', score: 88, trend: [8, 10, 10, 11, 12], slip: '−2 wd', rag: 'green', ms: 'End of defects', msSub: '15/08/2025 · fixed date', rev: 'rev 03', at: '02/09/2024 08:55', status: 'defects' },
];
const DEMO_SUB = {
  label: 'Depot B · set A',
  current: { rev: 'rev 04', received: '22/09/2024 14:10', score: 81, disposition: 'Return', text: <>Failed hard-stop <b>negative float</b>: 3 activities (B2040, B2060, B2110) at −4 wd, required 0. Returned whatever the overall score (81 ≥ 70). All category minimums met.</> },
  history: [['rev 04', '22/09/2024', 81, 'Return', 'hard-stop · negative float'], ['rev 03', '25/08/2024', 74, 'Conditional', 'durations 55 < 60'], ['rev 02', '28/07/2024', 77, 'Pass', 'all gates met'], ['rev 01', '30/06/2024', 68, 'Return', 'minimum score 68 < 70']],
};
const DEMO_PROG = {
  label: 'Riverside · to 31/10/2024 · for rev 08',
  rows: [
    { id: 'A1210', name: 'Roof sheeting', now: 70, prop: 100, var: 30, from: 'Envelope', sel: true },
    { id: 'A1200', name: 'Cladding', now: 40, prop: 60, var: 20, from: 'Envelope', sel: true },
    { id: 'A1160', name: 'MEP first fix', now: 45, prop: 70, var: 25, from: 'MEP', sel: true },
    { id: 'A1240', name: 'External works', now: 0, prop: 15, var: 15, from: 'Civils', notDue: true },
  ],
  outstanding: '2 of 5 returns', who: 'fit-out lead · commissioning lead',
};
const DISP = { Pass: '#2F6B4F', Conditional: '#C08A1E', Return: '#D9482B' };
const SUB_KEY = 'airl.submittals.v1';
const readSubs = () => { try { return JSON.parse(localStorage.getItem(SUB_KEY) || '{}'); } catch { return {}; } };
const writeSubs = (x) => { try { localStorage.setItem(SUB_KEY, JSON.stringify(x)); } catch { /* storage off: history lives for the session */ } };

// Real rows: load the last versions of every project, score them (cached per store signature).
function useRealRows(ctx) {
  const st = ctx.store; const rows = (st && st.rows) || [];
  const sig = rows.map(r => r.id + ':' + r.updated_at + ':' + (r.archived_at || '')).join('|');
  const cache = (ctx.an.reports || {}).portfolio;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (ctx.isDemo || !st || (cache && cache.sig === sig) || busy) return;
    let live = true; setBusy(true);
    (async () => {
      const out = [];
      for (const r of rows) {
        const cuts = [...r.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)).slice(-6);
        const versions = [];
        for (const c of cuts) { try { versions.push({ cutoff: c, ...(await st.api.loadVersion(c.id)) }); } catch { /* version without data */ } }
        try { out.push(versions.length ? portfolioRow(ctx.E, r, versions, null) : { id: r.id, row: r, name: r.name, error: 'no data' }); } catch (e) { out.push({ id: r.id, row: r, name: r.name, error: e.message }); }
        await new Promise(res => setTimeout(res, 0));
      }
      if (live) { ctx.setAn('reports', { portfolio: { sig, rows: out } }); setBusy(false); }
    })();
    return () => { live = false; setBusy(false); };
  }, [sig, ctx.isDemo]);
  return { rows: cache && cache.sig === sig ? cache.rows : null, busy };
}
// Simulation results for the open project (risk builder publishes into an.risk); anything else is "not run".
function simFor(ctx, row) {
  if (row.id !== (ctx.store && ctx.store.openId)) return null;
  const r = ctx.an.risk || {}; const res = r.result || r.results || null;
  const p80 = res && (res.p80 || (res.pDates && res.pDates.p80));
  return p80 ? { p80, exposure: res.exposure || null } : null;
}

export default function Portfolio({ ctx }) {
  const [status, setStatus] = useState('all');
  const [ragF, setRagF] = useState('all');
  const fileRef = useRef(null), retRef = useRef(null);
  const bag = ctx.an.reports || {};
  const real = !ctx.isDemo && !!ctx.store;
  const { rows: realRows, busy } = useRealRows(ctx);

  // ---- rows (demo or real)
  const rows = real ? sortRows((realRows || []).filter(r => !r.error).map(r => ({ ...r, ...(simFor(ctx, r) ? { p80: simFor(ctx, r).p80 } : {}) }))).map(r => ({
    key: r.id, name: r.name, open: r.id === ctx.store.openId, sub: r.sub, score: r.score, trend: r.trend, rag: r.rag, status: r.status,
    slip: (r.slipWd > 0 ? '+' : r.slipWd < 0 ? '−' : '+') + Math.abs(r.slipWd) + ' wd',
    ms: r.next ? r.next.id + ' ' + r.next.name : '—', msSub: r.next ? dmy(r.next.date) + (r.next.tf != null ? ' · TF ' + r.next.tf + ' d' : '') : '',
    p80: r.p80 || null, exp: r.p80 ? <Ld wd="—" /> : null, rev: r.from.rev, at: dmy(r.from.at), onOpen: () => ctx.store.open(r.row),
  })) : DEMO_ROWS.map((r, i) => ({ ...r, key: i, onOpen: () => (r.open ? ctx.go('dashboard') : ctx.toast(r.name + ' is a demo row · open your own projects from Projects')) }));
  const shown = rows.filter(r => (status === 'all' || r.status === status) && (ragF === 'all' || r.rag === ragF));
  const count = k => rows.filter(r => r.rag === k).length;
  const sims = rows.filter(r => r.p80).length;

  // ---- submittal gate
  const projKey = real && ctx.store.openId != null ? 'p' + ctx.store.openId : null;
  const [subs, setSubs] = useState(readSubs);
  const history = real ? (projKey && subs[projKey]) || [] : null;
  const scoreProject = (project, label) => {
    const cpm = ctx.E.solveCPM(project); if (!cpm.ok) return ctx.toast('Cannot score: ' + cpm.error);
    const res = scoreSubmission(runDcma(project, cpm), DEFAULT_GATES);
    const at = new Date(); const pad = n => String(n).padStart(2, '0');
    const row = { rev: label, received: pad(at.getDate()) + '/' + pad(at.getMonth() + 1) + '/' + at.getFullYear() + ' ' + pad(at.getHours()) + ':' + pad(at.getMinutes()), score: res.score, disposition: res.disposition, deciding: res.deciding, res };
    const next = { ...subs, [projKey]: [row, ...(subs[projKey] || [])].slice(0, 30) };
    setSubs(next); writeSubs(next);
    ctx.toast(label + ' · score ' + res.score + ' · ' + res.disposition);
  };
  const onScoreFile = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const { project } = xerToProject(decodeXERBytes(new Uint8Array(await f.arrayBuffer())), {}); scoreProject(project, f.name.replace(/\.[^.]+$/, '')); }
    catch (err) { ctx.toast(f.name + ': ' + err.message); }
  };
  const scoreClick = () => {
    if (!real) return ctx.toast('Demo · open your own project to score a received file');
    if (!projKey) return ctx.toast('Open a saved project first (Projects home)');
    fileRef.current && fileRef.current.click();
  };
  const cur = real ? history[0] : null;

  // ---- progress collection
  const prog = real ? (bag.progress && bag.progress.pid === ctx.store.openId ? bag.progress : { pid: ctx.store.openId, rows: [], sel: [] }) : null;
  const pRows = real ? prog.rows.map(r => ({ ...r, sel: prog.sel.includes(r.id) })) : DEMO_PROG.rows;
  const nSel = pRows.filter(r => r.sel).length;
  const setProg = (patch) => ctx.setAn('reports', b => ({ progress: { ...(b.progress && b.progress.pid === ctx.store.openId ? b.progress : prog), ...patch } }));
  const toggle = (id) => real && setProg({ sel: prog.sel.includes(id) ? prog.sel.filter(x => x !== id) : [...prog.sel, id] });
  const onReturn = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f || !ctx.project) return;
    try { const ps = proposalsFromCsv(await f.text(), ctx.project); setProg({ rows: ps, sel: ps.map(p => p.id), file: f.name }); ctx.toast(ps.length + ' proposals from ' + f.name + ' · nothing written yet'); }
    catch (err) { ctx.toast(f.name + ': ' + err.message); }
  };
  const accept = async () => {
    if (!real) return ctx.toast('Demo · accepting writes a new revision on your own project');
    const chosen = prog.rows.filter(r => prog.sel.includes(r.id)); if (!chosen.length) return;
    const row = (ctx.store.rows || []).find(r => r.id === ctx.store.openId); const c = row && latestCutoff(row);
    if (!c) return ctx.toast('Open a saved project first');
    const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    try {
      const nv = await ctx.store.api.saveVersion(c.id, { project: applyProposals(ctx.project, chosen), startDate: ctx.startDate, notes: acceptNote(chosen, at) });
      await ctx.store.reload();
      setProg({ rows: prog.rows.filter(r => !prog.sel.includes(r.id)), sel: [] });
      const fresh = (ctx.store.rows || []).find(r => r.id === row.id) || row;
      ctx.store.open({ ...fresh, cutoffs: [...fresh.cutoffs.filter(x => x.id !== nv.id), nv] }, nv.id);
      ctx.toast(chosen.length + ' proposals accepted into ' + nv.label);
    } catch (err) { ctx.toast(err.message); }
  };
  const progLabel = real ? (ctx.meta.name + (prog.file ? ' · ' + prog.file : ' · no return imported')) : DEMO_PROG.label;

  const focus = (id) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 450px', gap: 10, padding: '10px 14px 12px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="portfolio">
      <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Seg items={[['portfolio', 'Portfolio'], ['submittals', 'Submittals'], ['progress', 'Progress']]} value="portfolio" onPick={k => focus('pf-' + k)} />
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Every project on one screen · click a row to open it</span>
        <Tag kind="warn" style={{ height: 20, fontSize: 9.5 }}>More than 2 projects needs a paid plan</Tag>
        {busy ? <span className="cap">scoring revisions…</span> : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }} id="pf-portfolio">
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
          <div className="kpi"><span className="lbl">Projects</span><span className="v">{rows.length}</span><span className="d">{real ? rows.filter(r => r.status === 'active').length + ' active · ' + rows.filter(r => r.status === 'archived').length + ' archived' : '6 active · 1 in defects'}</span></div>
          <div className="kpi"><span className="lbl">RAG</span><span className="v" style={{ display: 'flex', gap: 10 }}><span style={{ color: RAGC.red }}>{count('red')}</span><span style={{ color: RAGC.amber }}>{count('amber')}</span><span style={{ color: RAGC.green }}>{count('green')}</span></span><span className="d">red · amber · green</span></div>
          <div className="kpi"><span className="lbl">Simulations</span><span className="v">{sims}<small>of {rows.length}</small></span><span className="d">{rows.length - sims} projects show “not run”</span></div>
          <div className="kpi"><span className="lbl">Submittals</span>{real
            ? <><span className="v" style={{ color: history.filter(h => h.disposition === 'Return').length ? RAGC.red : undefined }}>{history.filter(h => h.disposition === 'Return').length}<small>returned</small></span><span className="d">{cur ? cur.rev + ' · ' + cur.deciding : 'none scored yet'}</span></>
            : <><span className="v" style={{ color: RAGC.red }}>1<small>returned</small></span><span className="d">Depot B · rev 04 · hard-stop</span></>}</div>
          <div className="kpi"><span className="lbl">Progress returns</span>{real
            ? <><span className="v" style={{ color: pRows.length ? RAGC.amber : undefined }}>{pRows.length}<small>proposals</small></span><span className="d">{prog.file || 'no return imported'}</span></>
            : <><span className="v" style={{ color: RAGC.amber }}>2<small>outstanding</small></span><span className="d">Riverside · period to 31/10</span></>}</div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
          <Head label="Portfolio assurance" cap="sorted by RAG, then slip">
            <span className="lbl">Status</span><Seg items={[['all', 'All'], ['active', 'Active'], [real ? 'archived' : 'defects', real ? 'Archived' : 'Defects']]} value={status} onPick={setStatus} />
            <span className="lbl" style={{ marginLeft: 6 }}>RAG</span><Seg items={[['all', 'All'], ['red', 'Red'], ['amber', 'Amber'], ['green', 'Green']]} value={ragF} onPick={setRagF} />
          </Head>
          <div style={{ padding: '2px 14px 0', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', height: 26, borderBottom: '1px solid #EAE0CC' }}><Th>Project</Th><Th>Score · trend</Th><Th>Slip</Th><Th>Next milestone</Th><Th>P80 finish</Th><Th>Exposure @ P80</Th><Th>Numbers from</Th><Th>RAG</Th></div>
            {shown.map((r, i) => (
              <div key={r.key} onClick={r.onOpen} data-testid="portfolio-row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', height: 54, borderBottom: i < shown.length - 1 ? '1px solid #F0E8D8' : 0, background: r.rag === 'red' ? '#FFF8EE' : undefined, cursor: 'pointer' }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name} {r.open ? <span className="tag" style={{ height: 16, padding: '0 6px', fontSize: 9 }}>open</span> : null}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.sub}</div></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><b className="mono" style={{ fontSize: 13 }}>{r.score ?? '—'}</b><Spark pts={r.trend} color={RAGC[r.rag]} /></div>
                <b className="mono" style={{ fontSize: 12, color: RAGC[r.rag] }}>{r.slip}</b>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.ms}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.msSub}</div></div>
                {r.p80 ? <div><div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>{r.p80}</div>{r.p80Sub ? <div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.p80Sub}</div> : null}</div> : NOT_RUN}
                {r.p80 && r.exp ? <div>{r.exp}</div> : NOT_RUN}
                <div className="mono" style={{ fontSize: 10, color: '#5C6B60', lineHeight: 1.4 }}>{r.rev}<br />{r.at}</div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 12, height: 12, borderRadius: '50%', background: RAGC[r.rag] }} /><span style={{ color: 'var(--muted)' }}>›</span></span>
              </div>
            ))}
            {real && !realRows ? <div className="cap" style={{ padding: '12px 0' }}>Scoring every project's latest revisions…</div> : null}
            {real && realRows && !rows.length ? <div className="cap" style={{ padding: '12px 0' }}>No saved projects yet. Import a schedule or create one on Projects.</div> : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, padding: '10px 14px 12px', borderTop: '1px solid #EAE0CC', fontSize: 11, lineHeight: 1.5, color: '#5C6B60' }}>
            <span><b style={{ color: 'var(--ink)' }}>Numbers from.</b> Every figure on a row comes from the revision and timestamp shown on that row.</span>
            <span><b style={{ color: 'var(--ink)' }}>“not run”.</b> No simulation exists for that revision. P80 and exposure are never shown as zero.</span>
            <span><b style={{ color: 'var(--ink)' }}>Exposure.</b> Days past the LD date from the Contract/EoT register, times a placeholder rate until the contract rate is confirmed. Rates are set in Project setup by the planner / contract engineer · demo value on demo projects.</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} id="pf-submittals">
          <Head label="Submittal gate" cap={real ? ctx.meta.name + ' · ' + DEFAULT_GATES.name : DEMO_SUB.label}>
            <button className="btn sm" type="button" onClick={() => ctx.toast('Gates: minimum score ' + DEFAULT_GATES.minScore + ' · hard-stops ' + DEFAULT_GATES.hardStops.map(h => h.label).join(', ') + ' · editing comes with contract schemes')}>Edit gates</button>
            {real && projKey ? <button className="btn sm" type="button" onClick={() => scoreProject(ctx.project, ctx.meta.rev)}>Score current</button> : null}
            <button className="btn ink sm" type="button" onClick={scoreClick}>⬆ Score file</button>
            <input ref={fileRef} type="file" accept=".xer" style={{ display: 'none' }} onChange={onScoreFile} />
          </Head>
          <div style={{ padding: '8px 14px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '4px 10px', fontSize: 11.5, alignItems: 'baseline' }}>
              <span className="lbl">Minimum score</span><span className="mono" style={{ fontSize: 11 }}>≥ {DEFAULT_GATES.minScore}</span>
              <span className="lbl">Hard-stop</span><span className="mono" style={{ fontSize: 11 }}>{real ? DEFAULT_GATES.hardStops.map(h => h.label + ' = fail').join(' · ') : 'missing logic ≤ 5% · negative float = 0 · hard constraints ≤ 5%'}</span>
              <span className="lbl">Category min.</span><span className="mono" style={{ fontSize: 11 }}>{real ? Object.entries(DEFAULT_GATES.categoryMin).map(([k, v]) => k + ' ≥ ' + v).join(' · ') : 'logic ≥ 75 · float ≥ 60 · durations ≥ 60 · constraints ≥ 70'}</span>
            </div>
            {(real ? cur : DEMO_SUB.current) ? (() => {
              const c = real ? cur : DEMO_SUB.current;
              const bad = c.disposition === 'Return', cond = c.disposition === 'Conditional';
              const text = real ? <>{c.res.hard.length ? <>Failed hard-stop <b>{c.res.hard.map(h => h.label).join(', ')}</b>: {c.res.hard.map(h => (h.f.ids || []).slice(0, 6).join(', ')).join('; ')}. Returned whatever the overall score ({c.score}).</> : c.deciding}{!c.res.lowCats.length ? ' All category minimums met.' : ''}</> : c.text;
              return (
                <div style={{ border: '1px solid ' + (bad ? '#EDB9A9' : cond ? '#E4CD98' : '#B7CFC0'), borderRadius: 8, background: bad ? '#FBE9E2' : cond ? '#FBF1DA' : '#EEF5F0', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ fontSize: 12.5 }}>{c.rev}</b><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>received {c.received} · score {c.score}</span><div style={{ flexGrow: 1 }} /><Tag kind={bad ? 'bad' : cond ? 'warn' : 'ok'}>{c.disposition}</Tag></div>
                  <div style={{ fontSize: 11.5, lineHeight: 1.5, color: '#3E4B41' }}>{text}</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn sm" type="button" onClick={() => (real ? download('deficiencies-' + c.rev + '.csv', deficiencyCsv(c.res, { name: ctx.meta.name, rev: c.rev }), 'text/csv') : ctx.toast('Demo · the deficiency list exports on your own project'))}>↓ Deficiency list</button>
                    <button className="btn ghost sm" type="button" onClick={() => real && download('submittals.csv', ['Rev,Received,Score,Disposition,Deciding gate', ...history.map(h => [h.rev, h.received, h.score, h.disposition, '"' + h.deciding + '"'].join(','))].join('\n'), 'text/csv')}>Export</button>
                  </div>
                </div>
              );
            })() : <div className="cap">No submission scored yet. Score the current revision or a received XER.</div>}
          </div>
          <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column' }}>
            <div className="lbl" style={{ marginBottom: 2 }}>Submission history</div>
            <div style={{ display: 'grid', gridTemplateColumns: '46px 80px 36px 88px minmax(0, 1fr)', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid #EAE0CC' }}><Th>Rev</Th><Th>Received</Th><Th>Score</Th><Th>Disposition</Th><Th>Deciding gate</Th></div>
            {(real ? history.map(h => [h.rev, h.received.slice(0, 10), h.score, h.disposition, h.deciding]) : DEMO_SUB.history).map((h, i, a) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '46px 80px 36px 88px minmax(0, 1fr)', gap: 8, alignItems: 'center', height: 26, borderBottom: i < a.length - 1 ? '1px solid #F0E8D8' : 0, fontSize: 11.5 }}>
                <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h[0]}</span><span className="mono" style={{ fontSize: 10.5 }}>{h[1]}</span><span className="mono">{h[2]}</span><span style={{ color: DISP[h[3]], fontWeight: 600 }}>{h[3]}</span><span className="mono" style={{ fontSize: 10, color: '#5C6B60', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h[4]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} id="pf-progress">
          <Head label="Progress collection" cap={progLabel}><Tag kind="warn">proposals · not written</Tag></Head>
          <div style={{ padding: '4px 14px 0', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) 44px 50px 36px 76px', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid #EAE0CC' }}><span /><Th>Activity</Th><Th>Now</Th><Th>Prop.</Th><Th>Var</Th><Th>From</Th></div>
            {pRows.map(r => (
              <div key={r.id} onClick={() => toggle(r.id)} style={{ display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) 44px 50px 36px 76px', gap: 8, alignItems: 'center', height: 25, borderBottom: '1px solid #F0E8D8', fontSize: 11.5, cursor: real ? 'pointer' : 'default' }}>
                {r.sel ? <span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--ink)', color: 'var(--on-ink-2)', fontSize: 9, display: 'grid', placeItems: 'center' }}>✓</span> : <span style={{ width: 12, height: 12, borderRadius: 3, border: '1px solid #C9BCA3', boxSizing: 'border-box' }} />}
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{r.id}</span> {r.name} {r.notDue ? <span className="mono" style={{ fontSize: 9, color: '#C08A1E' }}>start not due</span> : null}</span>
                <span className="mono">{r.now}%</span><b className="mono">{r.prop}%</b><span className="mono" style={{ color: r.notDue ? '#C08A1E' : r.var >= 0 ? '#2F6B4F' : '#B4451F' }}>{r.var > 0 ? '+' : ''}{r.var}</span><span style={{ fontSize: 10.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.from}</span>
              </div>
            ))}
            {real ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 32, fontSize: 11.5 }}>
                <button className="btn sm" type="button" disabled={!ctx.project} onClick={() => download((ctx.meta.name || 'project').replace(/\W+/g, '-') + '-return.csv', returnTemplateCsv(ctx.project), 'text/csv')}>↓ Return template</button>
                <button className="btn sm" type="button" disabled={!ctx.project} onClick={() => retRef.current && retRef.current.click()}>⬆ Import return</button>
                <input ref={retRef} type="file" accept=".csv,.txt" style={{ display: 'none' }} onChange={onReturn} />
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, fontSize: 11.5, color: '#3E4B41' }}><span className="lbl">Outstanding</span><b>{DEMO_PROG.outstanding}</b><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{DEMO_PROG.who}</span></div>
            )}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '4px 14px 0' }}>Nothing writes until accepted · {real ? 'the new revision' : 'rev 08'} logs what was accepted and when.</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px 10px' }}>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => (real ? setProg({ rows: prog.rows.filter(r => !prog.sel.includes(r.id)), sel: [] }) : ctx.toast('Demo · nothing to reject'))}>Reject</button>
            <button className="btn sm" type="button" onClick={() => ctx.toast(real ? 'Send the return template to the leads who have not replied' : 'Chased fit-out lead and commissioning lead')}>{real ? 'Chase' : 'Chase 2'}</button>
            <button className="btn primary sm" type="button" disabled={real && !nSel} onClick={accept}>Accept {nSel} · batch</button>
          </div>
        </div>
      </div>
    </div>
  );
}
