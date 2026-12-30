import React, { useState, useEffect } from 'react';
import type { CSSProperties, ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { RiskStyle, RunStamp, riskState, riskCaption, riskTags, download, startRun, fmtFinish, fmt1, saveRegister } from './common.tsx';
import type { RiskContext, RiskStateData } from './common.tsx';
import { PROB_BANDS, IMPACT_BANDS, CATEGORIES, cellOf, score, heat, scoreHeat, sortRegister, parseDue, isOverdue, proposeRisks, p6Risks, acceptProposal, validateRisk, registerToCsv, registerFromCsv, registerToXlsx, registerFromXlsx } from '../../../analysis/risk/register.ts';
import { DEMO_PROPOSED, DEMO_ACT_MAP } from '../../../analysis/risk/demo.ts';
import { docRisks, applyDocRisks, kbFacts } from '../../../agent/docRisks.ts';
import { percentiles } from '../../../analysis/risk/sensitivity.ts';
import { XLSX_MIME } from '../../../analysis/quality/xlsx.ts';
import { tr } from '../../../i18n/index.js';
import { KpiBand, KpiTile, Section, Table, Th } from '../../../design/ui';

// Risk · register and 5×5 map (F26). Port of the register + heatmap panels of Exposure.dc.html.
const RG: Array<number | null> = [30, 46, null, 72, 64, 76, 78, 46, 92, 60, 118, 78];
const isOpportunity = (r: Record<string, any>): boolean => r.kind === 'opportunity' || (r.kind !== 'threat' && ((r.ml != null && +r.ml < 0) || (r.cost != null && +r.cost < 0)));
const shown = (r: Record<string, any>): string => ((r.actsShown || r.acts || []) as string[]).join(' ');
// The date overdue is judged against: the data date of what is open (dd/mm/yyyy or ISO), else today.
const asOfOf = (ctx: RiskContext): Date => parseDue(ctx.meta && ctx.meta.dataDate) || new Date();

export type EditTarget = string | { proposal: Record<string, any> };
// A chip on the map or a row in the list opens that risk: in the editor on the Register screen, else by going there.
export const openRisk = (ctx: RiskContext, onEdit: ((target: EditTarget) => void) | undefined, id: string): void => { if (onEdit) onEdit(id); else { ctx.setAn('risk', { focus: id, openRisk: id }); ctx.go('risk', 'register'); } };

export function proposals(ctx: RiskContext, st: RiskStateData): Array<Record<string, any>> {
  const done: Record<string, string> = (ctx.an.risk && ctx.an.risk.decided) || {};
  const list: Array<Record<string, any>> = ctx.isDemo && (!ctx.project || !ctx.an.risk || !ctx.an.risk.result) ? DEMO_PROPOSED.map(p => ({ ...p, actsShown: p.acts, acts: p.acts.map(a => (DEMO_ACT_MAP as Record<string, string>)[a] || a) }))
    // ponytail: the knowledge base is parsed from localStorage on every call; cache it if it shows in profiles
    : [...proposeRisks(ctx.project, ctx.cpm, st.result), ...p6Risks(ctx.project, st.register), ...docRisks(kbFacts(), { project: ctx.project, register: st.register as any }).rows];
  return list.filter(p => !done[p.text]);
}

// into the session and, for a Projects-store version, its 'risk' records (kept across reloads)
function setReg(ctx: RiskContext, register: Array<Record<string, any>>, extra?: Record<string, unknown>): void {
  try { saveRegister(ctx, register, extra); } catch (e) { ctx.toast(tr('risk.register_not_saved', { error: e instanceof Error ? e.message : String(e) })); }
}

export function RegisterPanel({ ctx, st, edit, onEdit, style }: { ctx: RiskContext; st: RiskStateData; edit?: boolean; onEdit?: (target: EditTarget) => void; style?: CSSProperties }) {
  const cell: string | null | undefined = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status !== 'proposed');
  const post = st.mode === 'post', asOf = asOfOf(ctx);
  const rows: Array<Record<string, any>> = sortRegister(cell ? acc.filter(r => cellOf(r, post) === cell) : acc, post); // high (red) first, low (green) last
  const props = proposals(ctx, st);
  const decide = (p: Record<string, any>, ok: boolean): void => {
    const decided = { ...((ctx.an.risk && ctx.an.risk.decided) || {}), [p.text]: ok ? 'accepted' : 'rejected' };
    const doc = ok && p.origin === 'document' ? applyDocRisks(st.register, [p], { actIds: new Set((ctx.project.activities as Array<{ id: string }>).map(a => a.id)) as any }) : null;
    if (doc && doc.refused.length) { ctx.toast(doc.refused[0].error); return; }
    if (doc) setReg(ctx, doc.register, { decided }); else if (ok) setReg(ctx, acceptProposal(st.register, p).map((r: Record<string, any>, i: number, a: Array<Record<string, any>>) => (i === a.length - 1 ? { ...r, actsShown: p.actsShown } : r)), { decided }); else ctx.setAn('risk', { decided });
    ctx.toast(ok ? tr('risk.proposed_risk_accepted_into_the') : tr('risk.proposed_risk_rejected'));
  };
  const importCsv = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    let imported: Array<Record<string, any>>;
    try { imported = /\.xlsx$/i.test(f.name) ? registerFromXlsx(await f.arrayBuffer()) : registerFromCsv(await f.text()); } catch (err) { ctx.toast(`Import refused: ${err instanceof Error ? err.message : String(err)}`); e.target.value = ''; return; }
    const ids = ctx.project ? new Set<string>((ctx.project.activities as Array<{ id: string }>).map(a => a.id)) : null;
    const bad = imported.map(r => validateRisk(r, ids as any)).filter(Boolean);
    if (bad.length) ctx.toast(`Import refused: ${bad[0]}${bad.length > 1 ? ` (+${bad.length - 1} more)` : ''}`);
    else { setReg(ctx, imported); ctx.toast(`Imported ${imported.length} risks`); }
    e.target.value = '';
  };
  const toggleEnabled = (id: string, enabled: boolean): void => {
    setReg(ctx, st.register.map(x => (x.id === id ? { ...x, enabled } : x)));
  };
  return (
    <div className="panel" style={style} data-testid="risk-register">
      <div className="hd"><span className="lbl">{tr('risk.risk_register')}</span><span className="cap">{tr('risk.accepted_proposed_pre_post_mitigation', { length: acc.length, length_: props.length })}</span>
        {cell ? <button type="button" className="tag sm" style={{ cursor: 'pointer' }} onClick={() => ctx.setAn('risk', { cell: null })}>{tr('risk.cell', { cell })}</button> : null}
        <div style={{ flexGrow: 1 }} />
        {edit ? <label className="btn cream ghost sm rk-file" style={{ cursor: 'pointer' }}>{tr('risk.import')}<input className="sr-only" type="file" accept=".csv,.xlsx,text/csv" data-testid="risk-import" onChange={importCsv} /></label> : null}
        <button className="btn cream ghost sm" type="button" onClick={() => download('risk-register.xlsx', registerToXlsx(st.register), XLSX_MIME)}>{tr('risk.excel')}</button>
        <button className="btn cream ghost sm" type="button" onClick={() => download('risk-register.csv', registerToCsv(st.register))}>{tr('risk.csv')}</button>
        <button className="btn cream sm" type="button" data-testid="risk-add-btn" onClick={() => (onEdit ? onEdit('new') : ctx.go('risk', 'register'))}>{tr('risk.risk')}</button></div>
      <Table label={tr('risk.risk_register')} className="rk-register-table">
        <colgroup>{RG.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead><tr><Th><span className="sr-only">{tr('ws.rk.active')}</span></Th><Th>ID</Th><Th>{tr('risk.risk_event')}</Th><Th>{tr('risk.rr_category')}</Th><Th>{tr('risk.mapped')}</Th><Th>{tr('risk.prob')}</Th><Th>O/ML/P wd</Th><Th>{tr('risk.cost')}</Th><Th>{tr('risk.owner')}</Th><Th>{tr('risk.due')}</Th><Th>{tr('risk.mitigation')}</Th><Th>{tr('risk.score')}</Th></tr></thead>
        <tbody>{rows.map(r => {
          const s0 = score(r), s1 = score(r, true), od = isOverdue(r, asOf), focus = ctx.an.risk && ctx.an.risk.focus === r.id, on = r.enabled !== false, opp = isOpportunity(r);
          return <tr key={r.id} style={on ? undefined : { opacity: 0.55 }} className={[onEdit && 'click', focus && 'focus'].filter(Boolean).join(' ') || undefined} data-testid={'risk-row-' + r.id} data-enabled={on ? '1' : '0'} data-kind={opp ? 'opportunity' : 'threat'} title={[r.source && tr('risk.rr_source') + ': ' + r.source, r.description].filter(Boolean).join(' · ') || undefined} onClick={onEdit ? () => onEdit(r.id) : undefined}>
            <td style={{ textAlign: 'center' }} onClick={e => e.stopPropagation()}><input type="checkbox" checked={on} aria-label={tr('ws.rk.toggle_risk', { id: r.id })} data-testid={'risk-toggle-' + r.id} onChange={e => toggleEnabled(r.id, e.target.checked)} /></td>
            <td>{onEdit ? <button type="button" className="lnk" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{r.id}</button> : <b>{r.id}</b>}</td><td title={r.title}>{r.title}{' '}{opp ? <span className="tag ok sm">{tr('ws.rk.opportunity')}</span> : null}</td><td style={{ color: 'var(--muted)' }}>{r.category || '—'}</td><td title={shown(r)}>{shown(r)}</td>
            <td>{r.prob}→{r.postProb ?? r.prob}%</td>
            <td>{r.weather || r.ml == null ? <span style={{ color: 'var(--ok-ink)' }}>{tr('risk.weather_win')}</span> : `${r.o} / ${r.ml} / ${r.p}`}</td>
            <td style={{ color: opp ? 'var(--ok-ink)' : 'var(--warn-ink)' }}>{r.cost && !ctx.isDemo ? fmt1(r.cost) : '‹est.›'}</td>
            <td title={r.owner}>{r.owner || '—'}</td><td data-testid={od ? 'risk-overdue' : undefined} title={od ? tr('risk.rr_overdue') : undefined} style={od ? { color: 'var(--bad-ink)', fontWeight: 700 } : {}}>{r.due || '—'}{od ? ' !' : ''}</td>
            <td title={r.mitigation} style={{ color: 'var(--muted)' }}>{r.mitigation || '—'}</td>
            <td><b style={{ background: scoreHeat(s0), padding: '0 4px', borderRadius: 3 }}>{s0}</b> → <b style={{ background: scoreHeat(s1), padding: '0 4px', borderRadius: 3 }}>{s1}</b></td></tr>;
        })}</tbody>
      </Table>
      {!rows.length ? <div className="cap" style={{ padding: '8px 12px' }}>{cell ? tr('risk.no_accepted_risk_in_this_cell') : tr('risk.no_accepted_risks_yet_add_one_or_accept')}</div> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, minHeight: 32, padding: '0 12px' }}><span className="lbl" style={{ font: '600 13px/18px var(--font-sans)', color: 'var(--text)' }}>{tr('risk.proposed_from_schedule_analysis')}</span><span className="cap">{tr('risk.not_in_the_register_or_the_simulation')}</span></div>
      <div style={{ padding: '0 12px 10px' }} data-testid="risk-proposed">
        {props.map(p => <div key={p.id + p.text} className="rk-prop">
          <b className="mono" style={{ color: 'var(--warn-ink)' }}>{p.id}</b><span className="tag sm">{p.kind}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.text}>{p.text}</span><span className="mono" style={{ color: 'var(--muted)' }}>{shown(p)}</span>
          <div style={{ display: 'flex', gap: 4 }}><button className="btn ink sm" type="button" onClick={() => decide(p, true)}>{tr('risk.accept')}</button>{onEdit && p.state !== 'update' ? <button className="btn cream sm" type="button" onClick={() => onEdit({ proposal: p })}>{tr('risk.edit_then_accept')}</button> : null}<button className="btn cream ghost sm" type="button" onClick={() => decide(p, false)}>{tr('risk.reject')}</button></div></div>)}
        {!props.length ? <div className="cap">{tr('risk.no_open_proposals')}</div> : null}
      </div>
    </div>
  );
}

export function Heatmap({ ctx, st, onEdit }: { ctx: RiskContext; st: RiskStateData; onEdit?: (target: EditTarget) => void }) {
  const post = !!(ctx.an.risk && ctx.an.risk.heatPost);
  const cell: string | null | undefined = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status === 'accepted' && r.enabled !== false);
  const by: Record<string, string[]> = {};
  for (const r of sortRegister(acc, post) as Array<Record<string, any>>) (by[cellOf(r, post)] = by[cellOf(r, post)] || []).push(r.id);
  const nProp = proposals(ctx, st).length;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="risk-heatmap">
      <div className="hd"><span className="lbl">{tr('risk.probability_impact')}</span><span className="cap">{tr('risk.5_5_accepted_risks')}</span><div style={{ flexGrow: 1 }} />
        <div className="seg cream"><button type="button" className={post ? '' : 'on'} onClick={() => ctx.setAn('risk', { heatPost: false })}>{tr('risk.pre')}</button><button type="button" className={post ? 'on' : ''} onClick={() => ctx.setAn('risk', { heatPost: true })}>{tr('risk.post')}</button></div></div>
      <div style={{ padding: '10px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gridAutoRows: 40, gap: 3 }}>
        {[4, 3, 2, 1, 0].map(pb => <React.Fragment key={pb}>
          <span className="lbl" style={{ display: 'grid', placeItems: 'center' }}>{PROB_BANDS[pb]}</span>
          {[0, 1, 2, 3, 4].map(ib => {
            const k = `${PROB_BANDS[pb]}:${ib}`, ids = by[k] || [];
            return <div key={ib} className={ids.length ? 'click' : ''} role={ids.length ? 'button' : undefined} tabIndex={ids.length ? 0 : undefined} title={ids.length ? tr('risk.filter_the_register_to_this_cell') : undefined}
              onClick={ids.length ? () => ctx.setAn('risk', { cell: cell === k ? null : k }) : undefined}
              onKeyDown={ids.length ? (e: KeyboardEvent<HTMLDivElement>) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ctx.setAn('risk', { cell: cell === k ? null : k }); } } : undefined}
              style={{ background: heat(pb, ib), borderRadius: 4, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: 2, ...(cell === k ? { boxShadow: 'inset 0 0 0 2px var(--text)' } : {}) }}>
              {ids.map(id => <button key={id} type="button" className="mono" data-testid={'risk-chip-' + id} title={tr('risk.rr_open_risk', { id })} onClick={e => { e.stopPropagation(); openRisk(ctx, onEdit, id); }} style={{ fontSize: 11, fontWeight: 600, padding: '1px 4px', borderRadius: 3, background: 'var(--panel)', border: '1px solid transparent', cursor: 'pointer', color: 'inherit' }}>{id}</button>)}</div>;
          })}
        </React.Fragment>)}
      </div>
      <div style={{ padding: '4px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gap: 3 }} className="mono"><span style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>P↑</span>{(IMPACT_BANDS as string[]).map(b => <span key={b} style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>{b}</span>)}</div>
      <div className="mono" style={{ padding: '2px 14px 0px 44px', fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>{tr('risk.impact_most_likely_wd')}</div>
      <div style={{ flexGrow: 1 }} />
      <div className="cap" style={{ margin: '8px 12px 10px' }}>{tr('risk.proposed_risk_stay_off_the_map_until', { nProp, v1: nProp === 1 ? '' : 's' })}</div>
    </div>
  );
}

const L = ({ l, children, w }: { l: string; children: ReactNode; w: number }) => <label style={{ display: 'flex', flexDirection: 'column', gap: 2, width: w, maxWidth: '100%', minWidth: 0, fontSize: 11 }}><span className="lbl">{l}</span>{children}</label>;
const BLANK: Record<string, any> = { title: '', kind: 'threat', enabled: true, category: '', source: 'manual', description: '', acts: [], prob: 30, postProb: 30, o: 1, ml: 3, p: 6, cost: 0, mitigationCost: 0, owner: '', due: '', mitigation: '', status: 'accepted' };
// id: a register id, 'new', or { proposal } for Edit then accept (the proposal enters the register on Save only).
function Editor({ ctx, st, id, onClose }: { ctx: RiskContext; st: RiskStateData; id: EditTarget; onClose: () => void }) {
  const prop = typeof id === 'object' ? id.proposal : null;
  const orig = id === 'new' || prop ? null : st.register.find(r => r.id === id);
  const next = 'R-' + String(Math.max(0, ...st.register.map(r => +String(r.id).replace(/\D/g, '') || 0)) + 1).padStart(2, '0');
  const [r, setR] = useState<Record<string, any>>(orig ? { enabled: true, kind: isOpportunity(orig) ? 'opportunity' : 'threat', ...orig } : prop ? { enabled: true, kind: 'threat', ...acceptProposal(st.register, prop).pop(), actsShown: prop.actsShown } : { ...BLANK, id: next });
  const ids = ctx.project ? new Set<string>((ctx.project.activities as Array<{ id: string }>).map(a => a.id)) : null;
  const err: string | null = validateRisk(r, ids as any);
  const switchKind = (kind: 'threat' | 'opportunity'): void => {
    if ((r.kind || 'threat') === kind) return;
    const sign = kind === 'opportunity' ? -1 : 1;
    const nums = [r.o, r.ml, r.p].map(v => (typeof v === 'number' && Number.isFinite(v) ? Math.abs(v) * sign : v));
    const ordered = nums.every((v): v is number => typeof v === 'number' && Number.isFinite(v)) ? [...nums].sort((a, b) => a - b) : nums;
    const cost = typeof r.cost === 'number' && Number.isFinite(r.cost) ? Math.abs(r.cost) * sign : r.cost;
    setR({ ...r, kind, o: ordered[0], ml: ordered[1], p: ordered[2], cost });
  };
  const f = (k: string, num?: number) => ({ value: Array.isArray(r[k]) ? r[k].join(' ') : (typeof r[k] === 'number' && !Number.isFinite(r[k])) || r[k] == null ? '' : r[k], onChange: (e: ChangeEvent<HTMLInputElement>) => setR({ ...r, [k]: k === 'acts' ? e.target.value.split(/[\s,]+/).filter(Boolean) : num ? (e.target.value === '' || e.target.value === '-' ? e.target.value : !Number.isFinite(+e.target.value) ? null : +e.target.value) : e.target.value, ...(k === 'acts' ? { actsShown: undefined } : {}) }) });
  const save = (): void => {
    if (err) return;
    const cleaned = { ...r, enabled: r.enabled !== false, kind: r.kind === 'opportunity' || isOpportunity(r) ? 'opportunity' : 'threat' };
    const register = orig ? st.register.map(x => (x.id === id ? cleaned : x)) : [...st.register, cleaned];
    if (prop) { setReg(ctx, register, { decided: { ...((ctx.an.risk && ctx.an.risk.decided) || {}), [prop.text]: 'accepted' } }); ctx.toast(tr('risk.proposed_risk_accepted_into_the')); } else setReg(ctx, register);
    onClose();
  };
  return (
    <div className="panel" style={{ padding: '8px 14px 10px 14px' }} data-testid="risk-editor">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">{orig ? tr('risk.edit_2', { id: r.id }) : tr('risk.new_risk', { id: r.id })}</span>
        <div className="seg cream" role="group" aria-label={tr('ws.rk.kind')}>
          <button type="button" data-testid="risk-kind-threat" className={r.kind === 'opportunity' ? '' : 'on'} onClick={() => switchKind('threat')}>{tr('ws.rk.threat')}</button>
          <button type="button" data-testid="risk-kind-opportunity" className={r.kind === 'opportunity' ? 'on' : ''} onClick={() => switchKind('opportunity')}>{tr('ws.rk.opportunity')}</button>
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}><input type="checkbox" data-testid="risk-editor-enabled" checked={r.enabled !== false} onChange={e => setR({ ...r, enabled: e.target.checked })} />{tr('ws.rk.active')}</label>
        <div style={{ flexGrow: 1 }} />
        {orig ? <button type="button" className="btn cream ghost sm" onClick={() => { setReg(ctx, st.register.filter(x => x.id !== id)); onClose(); }}>{tr('risk.remove')}</button> : null}
        <button type="button" className="btn cream sm" onClick={onClose}>{tr('risk.cancel')}</button><button type="button" className="btn ink sm" data-testid="risk-editor-save" disabled={!!err} onClick={save}>{tr('risk.save')}</button></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <L l={tr('risk.risk_event')} w={260}><input className="cell" data-testid="risk-editor-title" {...f('title')} /></L>
        <L l={tr('risk.rr_category')} w={130}><input className="cell" list="risk-categories" {...f('category')} /><datalist id="risk-categories">{(CATEGORIES as string[]).map(c => <option key={c} value={c} />)}</datalist></L>
        <L l={tr('risk.rr_description')} w={400}><input className="cell" data-testid="risk-description" {...f('description')} placeholder={tr('risk.rr_description_hint')} /></L>
        {r.source ? <L l={tr('risk.rr_source')} w={130}><span className="mono" style={{ fontSize: 11, lineHeight: '22px' }}>{r.source}</span></L> : null}
        <L l={tr('risk.mapped_activities')} w={130}><input className={'cell mono' + (err && /activity|map it/.test(err) ? ' err' : '')} data-testid="risk-editor-acts" {...f('acts')} placeholder="A18 A28" /></L>
        <L l={tr('risk.prob_2')} w={56}><input className="cell mono" data-testid="risk-editor-prob" {...f('prob', 1)} /></L>
        <L l={tr('risk.post_2')} w={56}><input className="cell mono" data-testid="risk-editor-postprob" {...f('postProb', 1)} /></L>
        {!r.weather ? ['o', 'ml', 'p'].map(k => <L key={k} l={k.toUpperCase() + ' wd'} w={46}><input className={'cell mono' + (err && /O ≤ ML/.test(err) ? ' err' : '')} data-testid={'risk-editor-' + k} {...f(k, 1)} /></L>) : <L l={tr('risk.impact')} w={120}><span className="mono" style={{ color: 'var(--ok-ink)' }}>{tr('risk.weather_window_2')}</span></L>}
        <L l={tr('risk.cost_idx')} w={60}><input className="cell mono" data-testid="risk-editor-cost" {...f('cost', 1)} /></L>
        <L l={tr('risk.mitig_cost')} w={66}><input className="cell mono" {...f('mitigationCost', 1)} /></L>
        <L l={tr('risk.owner')} w={110}><input className="cell" {...f('owner')} /></L>
        <L l={tr('risk.due')} w={90}><input className="cell mono" {...f('due')} placeholder={tr('risk.dd_mm')} /></L>
        <L l={tr('risk.mitigation')} w={240}><input className="cell" {...f('mitigation')} /></L>
      </div>
      {err ? <div className="mono" style={{ marginTop: 6, fontSize: 11, color: 'var(--bad-ink)' }}>{err}</div> : null}
    </div>
  );
}

function PrePost({ ctx, st }: { ctx: RiskContext; st: RiskStateData }) {
  const p80 = (r: Record<string, any> | null): number | null => (r ? (percentiles(r, 0) as Record<number, number>)[80] : null);
  const a = p80(st.result), b = p80(st.resultPost);
  const mit = st.register.filter(r => r.status === 'accepted').reduce((s, r) => s + (+r.mitigationCost || 0), 0);
  const gain = a != null && b != null && st.result && st.result.wdIdx ? st.result.wdIdx[a] - st.result.wdIdx[b] : null;
  return (
    <Section testid="risk-prepost" title={tr('risk.pre_vs_post_mitigation')} meta={tr('risk.same_seed_p80_of_the_finish')}
      actions={<>{riskCaption(ctx)}{riskTags(ctx)}<button type="button" className="btn cream sm" onClick={() => startRun(ctx, 'pre')}>{tr('risk.run_pre')}</button><button type="button" className="btn ink sm" onClick={() => startRun(ctx, 'post')}>{tr('risk.run_post')}</button></>}>
      <div className="rk-kpis"><KpiBand cols={3} label={tr('risk.pre_vs_post_mitigation')}>
        <KpiTile label={tr('risk.p80_pre')} value={a != null ? fmtFinish(ctx.startDate, a, 'd') : '—'} note={st.result ? <RunStamp ctx={ctx} res={st.result} /> : tr('risk.not_run')} />
        <KpiTile label={tr('risk.p80_post')} value={b != null ? fmtFinish(ctx.startDate, b, 'd') : '—'} unit={gain != null ? `${gain >= 0 ? '−' : '+'}${Math.abs(gain)} wd` : undefined} note={st.resultPost ? <RunStamp ctx={ctx} res={st.resultPost} /> : tr('risk.not_run')} />
        <KpiTile label={tr('risk.mitigation_cost')} value={fmt1(mit)} unit={tr('risk.index')} note={tr('risk.sum_over_accepted_risks', { v0: ctx.isDemo ? tr('risk.demo_value') : tr('risk.from_the_register') })} />
      </KpiBand></div>
    </Section>
  );
}

export default function Register({ ctx }: { ctx: RiskContext }) {
  const st = riskState(ctx);
  const want: string | null | undefined = ctx.an.risk && ctx.an.risk.openRisk; // set by a chip clicked on another screen
  const [editing, setEditing] = useState<EditTarget | null>(want && st.register.some((r: Record<string, any>) => r.id === want) ? want : null);
  useEffect(() => { if (want) ctx.setAn('risk', { openRisk: null }); }, []);
  return (
    <div className="rk rk-page" data-testid="risk-register-screen">
      <RiskStyle />
      <PrePost ctx={ctx} st={st} />
      {editing ? <Editor key={typeof editing === 'object' ? 'prop:' + editing.proposal.text : editing} ctx={ctx} st={st} id={editing} onClose={() => setEditing(null)} /> : null}
      <div className="rk-band rk-reg">
        <RegisterPanel ctx={ctx} st={st} edit onEdit={setEditing} />
        <Heatmap ctx={ctx} st={st} onEdit={setEditing} />
      </div>
    </div>
  );
}
Register.caption = () => null;
Register.tags = () => null;
