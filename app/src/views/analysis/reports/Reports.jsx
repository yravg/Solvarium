import React, { useRef, useState } from 'react';
import { Th, Mark, Tag, Head, Ref, Cite, download } from './bits.jsx';
import { useReport } from './useReport.js';
import { PACKS, execHtml, dcmaMd, workbook, riskHtml, trace as traceOf, svgOf } from '../../../analysis/reports/pack.js';
import { answerAnalysis } from '../../../agent/analysisTools.js';
import { latestCutoff } from '../../../projects/store.js';

// Reports · Reports (Reports.dc.html, F37–F39): report pack, draft narrative, activity trace, agent.
const DEMO_NAR = {
  title: 'Riverside · 30 · update rev 07, data date 15/10/2024 08:00',
  sections: [
    { label: 'Quality', lines: [
      { text: 'Schedule quality scores 78.0 (L3): 9 of 14 DCMA checks pass, 2 warn, 3 fail.', cite: 'Quality · rev 07' },
      { text: 'High float affects 6.7% of incomplete activities (1 of 15), above the 5% threshold.', cite: 'DCMA · rev 07' },
      { text: 'Four hard constraints remain; A1270, A1290 and A1300 carry −4 wd of negative float.', cite: 'Quality · rev 07' }] },
    { label: 'Progress and slip', lines: [
      { text: 'M060 Handover is forecast for 06/12/2024 17:00, 11 wd later than the rev 01 baseline finish of 21/11/2024 and 5 wd past the contract date of 29/11/2024.', cite: 'Compare · MIP 3.3 · rev 01→07' },
      { text: 'In the last window it moved 5 wd: 2 from reported progress and 3 from plan revisions; responsibility is not assigned.', cite: 'Windows · MIP 3.4 · rev 06→07' }] },
    { label: 'Risk', lines: [
      { text: 'The P80 finish is 12/12/2024 (P50 09/12, P90 17/12) on the base scenario, 5,000 iterations, seed 42; the chance of meeting the contract date is 8% and the LD date 05/12/2024 24%.', cite: 'Risk · rev 07' },
      { text: 'A1220 MEP second fix ranks first by cruciality, then A1260 Commissioning and A1200 Cladding.', cite: 'Risk · rev 07' },
      { text: 'At P80 the finish is 5 wd past the LD date held in the Contract/EoT register.', cite: 'Exposure · rev 07' }] },
    { label: 'Benchmark', lines: [{ text: '3 of 9 metrics sit in the bottom quartile of 14 comparable schedules.', cite: 'Benchmark · rev 07' }] },
  ],
};
const DEMO_ROWS = [
  { id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, share: 0.38 },
  { id: 'A1260', name: 'Commissioning', checks: 0, slipWd: 0, share: 0.24 },
  { id: 'A1200', name: 'Cladding', checks: 2, slipWd: 0, share: 0.17 },
];
const DEMO_TRACE = {
  id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, projSlipWd: 5, share: 0.38,
  cites: ['DCMA · rev 07', 'MIP 3.3 · rev 06→07', 'at P80 · rev 07'],
  lines: [
    { label: 'Quality', text: 'Lag FS+3 d from A1160 MEP first fix, added in rev 07', cite: 'DCMA 3 · rev 07' },
    { label: 'Delay', text: 'Finish 08/11 → 14/11/2024 17:00, entered the longest path in W6 · responsibility not assigned', cite: 'Windows · MIP 3.3' },
    { label: 'Risk', text: 'Criticality index 0.81 · cruciality rank 1 of 30', cite: 'Risk · 5,000 it · seed 42 · rev 07' },
  ],
};
const DEMO_CHAT = [{ q: 'What is the P80 finish?' }, { q: 'Crash to least cost' }];
const pctS = (x) => (x == null ? 'not run' : Math.round(x * 100) + '%');
const wdS = (x) => (x == null ? '—' : x + ' wd');
const bag = (ctx) => ctx.an.reports || {};

// ---------------------------------------------------------------- report pack
function PackPanel({ ctx, R }) {
  const b = bag(ctx);
  const pick = b.pack || 'exec';
  const logoRef = useRef(null);
  const set = (patch) => ctx.setAn('reports', patch);
  const st = R.st;
  const generate = () => {
    if (!R.real) return ctx.toast('Demo · open your own project to generate a report pack');
    if (!R.F) return ctx.toast('The schedule does not solve: ' + R.error);
    const base = (ctx.meta.name || 'project').replace(/\W+/g, '-') + '-' + String(ctx.meta.rev).replace(/\W+/g, '');
    const withLogo = (html) => (b.logo ? html.replace('<body>', `<body><img src="${b.logo}" alt="" style="max-height:48px">`) : html);
    if (pick === 'exec') download(base + '-summary.html', withLogo(execHtml(R.nar, R.rows, st, b.recipient)), 'text/html');
    else if (pick === 'workbook') download(base + '-workbook.xlsx', new Blob([workbook(ctx.project, R.F, st)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    else if (pick === 'dcma') download(base + '-dcma.md', dcmaMd(ctx.project, R.F, st), 'text/markdown');
    else if (pick === 'risk') { const h = riskHtml(ctx.project, R.meta, R.sim, st); if (!h) return ctx.toast('Risk package needs a simulation · run one on Risk › Results'); download(base + '-risk.html', withLogo(h), 'text/html'); }
    else return ctx.toast('Forensic package is not built yet · export Compare and Windows from Forensics');
    ctx.toast('Generated ' + PACKS.find(p => p.key === pick).name);
  };
  const chart = () => {
    const svgs = [...document.querySelectorAll('svg')].filter(s => s.getBoundingClientRect().width > 200);
    const s = svgs.length ? svgOf({ querySelector: () => svgs[0] }) : null;
    if (!s) return ctx.toast('No chart on this screen · open a chart, then export it');
    download('chart.svg', s, 'image/svg+xml');
  };
  const onLogo = (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = new FileReader(); r.onload = () => set({ logo: r.result, logoName: f.name }); r.readAsDataURL(f);
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Head label="Report pack" cap="pick one" />
      <div style={{ padding: '10px 12px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {PACKS.map(p => {
          const on = p.key === pick;
          return (
            <div key={p.key} role="radio" aria-checked={on} tabIndex={0} data-testid={'pack-' + p.key} onClick={() => set({ pack: p.key })} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && set({ pack: p.key })}
              style={{ border: on ? '1.5px solid var(--ink)' : '1px solid #E0D6C2', background: on ? '#F2EBDD' : '#FBF7EE', borderRadius: 8, padding: '7px 10px', display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) auto', gap: '1px 8px', alignItems: 'center', cursor: 'pointer' }}>
              <span style={{ width: 12, height: 12, borderRadius: '50%', border: on ? '4px solid var(--ink)' : '1px solid #B3A88C', boxSizing: 'border-box', background: on ? '#FBF7EE' : undefined }} />
              <b style={{ fontSize: 12.5, fontWeight: on ? 700 : 600 }}>{p.name}</b>
              <span className="mono" style={{ fontSize: 9.5, color: '#5C6B60' }}>{p.fmt}</span>
              <span /><span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{p.desc}</span><span />
            </div>
          );
        })}
      </div>
      <div style={{ padding: '12px 12px 0', display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', gap: '6px 10px', alignItems: 'center' }}>
        <span className="lbl">Recipient</span>
        <input value={b.recipient || ''} placeholder="‹recipient›" onChange={e => set({ recipient: e.target.value })} style={{ height: 26, padding: '0 8px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', font: 'inherit', fontSize: 12, color: 'var(--ink)', minWidth: 0 }} />
        <span className="lbl">Logo</span>
        <button type="button" onClick={() => (b.logo ? set({ logo: null, logoName: null }) : logoRef.current && logoRef.current.click())} style={{ height: 26, display: 'flex', alignItems: 'center', padding: '0 8px', borderRadius: 6, border: '1px dashed #C9BCA3', background: 'transparent', font: 'inherit', fontSize: 11.5, color: 'var(--muted)', cursor: 'pointer', textAlign: 'left' }}>{b.logo ? b.logoName + ' · remove' : '＋ add logo · generic template'}</button>
        <input ref={logoRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onLogo} />
      </div>
      <div style={{ padding: '12px 12px 0' }}>
        <div className="lbl" style={{ marginBottom: 5 }}>Footer stamp · every page</div>
        <div className="mono" style={{ borderTop: '2px solid var(--ink)', background: '#F6F0E2', borderRadius: '0 0 8px 8px', padding: '8px 10px', display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: '3px 8px', fontSize: 10.5, color: '#3E4B41' }}>
          <span style={{ color: 'var(--muted)' }}>revision</span><span>{st.revision}</span>
          <span style={{ color: 'var(--muted)' }}>data date</span><span>{st.dataDate}</span>
          <span style={{ color: 'var(--muted)' }}>parity</span><span style={{ color: st.parityOk ? '#2F6B4F' : '#B4451F' }}>{st.parity}</span>
          <span style={{ color: 'var(--muted)' }}>version</span><span>{st.version}</span>
          <span style={{ color: 'var(--muted)' }}>generated</span><span>{st.generated}</span>
        </div>
      </div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 12px 12px' }}>
        <button className="btn ink sm" type="button" data-testid="pack-generate" onClick={generate}>Generate</button>
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={chart}>Chart → SVG</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- draft narrative
function NarrativePanel({ ctx, R }) {
  const b = bag(ctx);
  const set = (patch) => ctx.setAn('reports', patch);
  const nar = R.real ? R.nar : DEMO_NAR;
  const rows = R.real ? R.rows : DEMO_ROWS;
  const rev = ctx.meta.rev;
  const reviewed = b.reviewed && b.reviewed.rev === rev ? b.reviewed : null;
  const discarded = b.discarded === rev;
  const openTrace = (id) => { set({ traceId: id }); };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Head label="Draft narrative" cap={'executive summary · ' + rev}>
        {reviewed ? <Tag kind="ok">Reviewed · {reviewed.at}</Tag> : <Tag kind="warn">Review before issue</Tag>}
      </Head>
      {discarded || !nar ? (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <span className="cap">{nar ? 'Draft discarded.' : 'The schedule does not solve: ' + R.error}</span>
          {nar ? <button className="btn sm" type="button" onClick={() => set({ discarded: null })}>Draft again</button> : null}
        </div>
      ) : (
        <div style={{ padding: '10px 16px 0', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, lineHeight: 1.6, color: '#3E4B41', overflow: 'auto', minHeight: 0 }} data-testid="narrative">
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-.2px' }}>{nar.title}</div>
          {nar.sections.map(s => (
            <div key={s.label}><div className="lbl" style={{ color: 'var(--ink)', marginBottom: 1 }}>{s.label}</div>
              {s.lines.map((l, i) => <React.Fragment key={i}>{i ? ' ' : ''}{l.text}<Cite>{l.cite}</Cite></React.Fragment>)}
            </div>
          ))}
          <div>
            <div className="lbl" style={{ color: 'var(--ink)', marginBottom: 3 }}>Activities driving quality, delay and exposure <Cite>Trace · {rev}</Cite></div>
            <div style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 90px 90px 96px', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid #EAE0CC' }}><Th>ID</Th><Th>Activity</Th><Th>Checks failed</Th><Th>{R.real ? 'Slip' : 'Slip · W6'}</Th><Th>Exposure share</Th></div>
            {rows.map((r, i) => (
              <div key={r.id} className="mono" onClick={() => openTrace(r.id)} style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 90px 90px 96px', gap: 8, alignItems: 'center', height: 24, borderBottom: i < rows.length - 1 ? '1px solid #F0E8D8' : 0, fontSize: 11, cursor: 'pointer' }}>
                <b>{r.id}</b><span style={{ fontFamily: 'var(--font-sans, inherit)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span>{r.checks}</span><span>{wdS(r.slipWd)}</span><span>{pctS(r.share)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ flexGrow: 1 }} />
      <div className="mono" style={{ margin: '0 16px', padding: '6px 0', borderTop: '1px solid #D8CDB8', fontSize: 9.5, color: 'var(--muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <span>{R.st.rev}</span><span>DD {R.st.dataDate}</span><span style={{ color: R.st.parityOk ? '#2F6B4F' : '#B4451F' }}>parity {R.st.parityOk ? 'passed' : 'not passed'}</span><span>{R.st.version}</span><span>generated {R.st.generated}</span><div style={{ flexGrow: 1 }} /><span>p 1/2</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 16px 12px' }}>
        <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>Model rewrite keeps every citation.</span>
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={() => set({ discarded: rev, reviewed: null })}>Discard</button>
        <button className="btn sm" type="button" onClick={() => ctx.toast('Model rewrite is not connected yet · the draft stays as generated')}>Rewrite with model</button>
        <button className="btn primary sm" type="button" disabled={discarded} onClick={() => { const d = new Date(); const p2 = n => String(n).padStart(2, '0'); set({ reviewed: { rev, at: p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) } }); ctx.toast('Narrative marked reviewed'); }}>Mark reviewed</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- activity trace
export function TracePanel({ ctx, R, grow }) {
  const b = bag(ctx);
  const id = b.traceId || (R.real ? R.rows && R.rows[0] && R.rows[0].id : 'A1220');
  const t = R.real ? (R.F && id ? traceOf(ctx.project, R.meta, R.F, R.sim, id) : null) : DEMO_TRACE;
  const cites = R.real ? ['DCMA · ' + ctx.meta.rev, R.F && R.F.prevLabel ? 'CPM · ' + R.F.prevLabel + '→' + ctx.meta.rev.replace(/^rev /, '') : 'CPM · no earlier revision', R.sim ? 'criticality · ' + ctx.meta.rev : 'Risk · not run'] : t.cites;
  const opens = [['Gantt', () => ctx.go('gantt')], ['DCMA list', () => ctx.go('assurance', 'quality')], ['Diff', () => ctx.go('forensics', 'compare')], ['Risk', () => ctx.go('risk', 'results')]];
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: grow ? 1 : 0 }} data-testid="trace-panel">
      <Head label="Activity trace" cap={null}>
        {t ? <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginRight: 'auto' }}><span className="mono" style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>{t.id}</span> {t.name}</span> : null}
        {R.real && ctx.project ? (
          <select value={id || ''} onChange={e => ctx.setAn('reports', { traceId: e.target.value })} className="mono" style={{ height: 24, fontSize: 11, maxWidth: 130, borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6' }}>
            {ctx.project.activities.filter(a => a.dur > 0).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
          </select>
        ) : <button className="btn ghost sm" type="button" onClick={() => ctx.setAn('reports', { traceId: null })}>×</button>}
      </Head>
      {!t ? <div className="cap" style={{ padding: 14 }}>{R.real ? 'Pick an activity to trace.' : ''}</div> : <>
        <div style={{ padding: '8px 14px 0', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>opens from</span>
          {opens.map(([l, go]) => <button key={l} type="button" className="cite" style={{ marginLeft: 0, cursor: 'pointer' }} onClick={go}>{l}</button>)}
        </div>
        <div style={{ padding: '8px 14px 0', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          <div style={{ border: '1px solid ' + (t.checks ? '#EDB9A9' : '#E0D6C2'), borderRadius: 8, padding: '6px 9px', background: t.checks ? '#FBE9E2' : '#F6F0E2' }}><span className="lbl">Checks failed</span><br /><b style={{ fontSize: 18 }}>{t.checks}</b><br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{cites[0]}</span></div>
          <div style={{ border: '1px solid ' + (t.slipWd > 0 ? '#E4CD98' : '#E0D6C2'), borderRadius: 8, padding: '6px 9px', background: t.slipWd > 0 ? '#FBF1DA' : '#F6F0E2' }}><span className="lbl">Days to slip</span><br /><b style={{ fontSize: 18 }}>{t.slipWd ?? '—'}</b>{t.projSlipWd != null ? <span style={{ fontSize: 11, color: 'var(--muted)' }}> of {t.projSlipWd} wd</span> : null}<br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{cites[1]}</span></div>
          <div style={{ border: '1px solid #E0D6C2', borderRadius: 8, padding: '6px 9px', background: '#F6F0E2' }}><span className="lbl">Exposure share</span><br /><b style={{ fontSize: 18 }}>{t.share == null ? '—' : Math.round(t.share * 100) + '%'}</b><br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{cites[2]}</span></div>
        </div>
        <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column', fontSize: 11.5, color: '#3E4B41' }}>
          {t.lines.map((l, i) => (
            <div key={l.label} style={{ display: 'grid', gridTemplateColumns: '58px minmax(0, 1fr)', gap: 8, alignItems: 'baseline', padding: '4px 0', borderBottom: i < t.lines.length - 1 ? '1px solid #F0E8D8' : 0 }}><span className="lbl">{l.label}</span><span>{l.text}<Cite>{l.cite}</Cite></span></div>
          ))}
        </div>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- agent
const Parts = ({ parts }) => <>{parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : <b key={i}>{p.b}</b>))}</>;
export function AgentPanel({ ctx, R }) {
  const b = bag(ctx);
  const [q, setQ] = useState('');
  const env = { E: ctx.E, project: ctx.project, meta: R.meta || ctx.meta, parity: ctx.parity, F: R.F, sim: R.sim, crash: [], isDemo: !R.real, demo: ctx.demo };
  const chat = b.chat || (R.real ? [] : DEMO_CHAT.map(c => ({ ...c, a: answerAnalysis(c.q, env) })));
  const setChat = (c) => ctx.setAn('reports', { chat: c });
  const ask = (e) => {
    e.preventDefault();
    const text = q.trim(); if (!text) return;
    const a = answerAnalysis(text, env) || { text: ['I answer questions on P-dates, quality score, "trace <ID>" and "crash to least cost". Schedule edits go through the Agent tab.'] };
    if (a.traceId) ctx.setAn('reports', { traceId: a.traceId });
    setChat([...chat, { q: text, a }].slice(-12)); setQ('');
  };
  const decide = (i, verdict) => setChat(chat.map((c, k) => (k === i ? { ...c, verdict } : c)));
  const accept = async (i) => {
    const p = chat[i].a.proposal;
    if (p.demo || !R.real) { decide(i, 'accepted (demo · nothing written)'); return ctx.toast('Demo · accepting writes a new revision on your own project'); }
    const row = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store.openId); const c = row && latestCutoff(row);
    if (!c) return ctx.toast('Open a saved project to accept the proposal');
    try {
      const nv = await ctx.store.api.saveVersion(c.id, { project: p.project, startDate: ctx.startDate, notes: 'Crash to least cost accepted: ' + p.cuts.map(x => `${x.id} −${x.wd}`).join(', ') });
      decide(i, 'accepted into ' + nv.label); await ctx.store.reload(); ctx.toast('Crash accepted into ' + nv.label);
    } catch (err) { ctx.toast(err.message); }
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} data-testid="agent-panel">
      <Head label="Agent" cap="answers cite their source · edits come back as proposals" />
      <div style={{ padding: '10px 14px 8px', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'auto', minHeight: 0, flexGrow: 1 }}>
        {chat.map((c, i) => (
          <React.Fragment key={i}>
            <div style={{ alignSelf: 'flex-end', padding: '6px 11px', borderRadius: '10px 10px 2px 10px', background: 'var(--ink)', color: 'var(--on-ink, #F2EBDD)', fontSize: 12 }}>{c.q}</div>
            {c.a.proposal ? (
              <div style={{ border: '1.5px dashed #D9482B', borderRadius: 10, background: '#FFF8EE', padding: '8px 11px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl" style={{ color: '#D9482B' }}>Proposal</span><b style={{ fontSize: 12.5 }}>{c.a.proposal.title}</b><div style={{ flexGrow: 1 }} /><Tag kind={c.verdict ? 'ok' : 'warn'} style={{ height: 18, fontSize: 9.5 }}>{c.verdict || 'nothing changed yet'}</Tag></div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: '50px minmax(0, 1fr) 44px', gap: '2px 8px', fontSize: 10.5, color: '#3E4B41' }}>
                  {c.a.proposal.cuts.map(x => <React.Fragment key={x.id}><b>{x.id}</b><span style={{ fontFamily: 'inherit', fontSize: 11.5 }}>{x.name}</span><span style={{ textAlign: 'right' }}>−{x.wd} wd</span></React.Fragment>)}
                </div>
                <span style={{ fontSize: 11.5, color: '#3E4B41' }}><Parts parts={c.a.proposal.summary} />{c.a.proposal.placeholder ? <Mark>{c.a.proposal.placeholder}</Mark> : null}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {c.a.ref ? <Ref ctx={ctx} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}<div style={{ flexGrow: 1 }} />
                  {c.verdict ? null : <><button className="btn ghost sm" type="button" onClick={() => decide(i, 'rejected')}>Reject</button><button className="btn primary sm" type="button" onClick={() => accept(i)}>Accept</button></>}
                </div>
              </div>
            ) : (
              <div style={{ border: '1px solid #E0D6C2', borderRadius: '10px 10px 10px 2px', background: '#F6F0E2', padding: '8px 11px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12.5 }}><Parts parts={c.a.text} /></span>
                {c.a.meta ? <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{c.a.meta}</span> : null}
                {c.a.ref ? <Ref ctx={ctx} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
      <form onSubmit={ask} style={{ display: 'flex', gap: 6, padding: '0 14px 12px' }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ask about P80, quality, trace A1220, crash…" data-testid="agent-ask" style={{ flexGrow: 1, minWidth: 0, height: 28, padding: '0 8px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', font: 'inherit', fontSize: 12 }} />
        <button className="btn ink sm" type="submit">Ask</button>
      </form>
    </div>
  );
}

export default function Reports({ ctx }) {
  const R = useReport(ctx);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '330px minmax(0, 1fr) 430px', gap: 10, padding: '10px 14px 12px', height: '100%', minHeight: 640, boxSizing: 'border-box' }} data-testid="reports">
      <PackPanel ctx={ctx} R={R} />
      <NarrativePanel ctx={ctx} R={R} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <TracePanel ctx={ctx} R={R} />
        <AgentPanel ctx={ctx} R={R} />
      </div>
    </div>
  );
}
Reports.caption = () => <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Generate, review and issue · every finding cites the module and revision behind it</span>;
