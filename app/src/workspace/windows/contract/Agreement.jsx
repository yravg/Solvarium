// Contract tab · Agreement (CT-07): form picker with what the library knows about it, parties, price, dates, exhibit index. Writes only the agreement and
// exhibits of project.ext.F189 through ctx.save (one undo snapshot per Save); LD rates stay in the Milestones section / Project setup.
import React from 'react';
import { confirmDialog } from '../../../util/appDialog.js';
import { EmptyState, Field, Input, Select, StatusPill, Table } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractAgreement.json' with { type: 'json' };
import { CONTRACTS, INDUSTRY_PACKS, detectIndustry, packById } from '../../../agent/industry/index.js';
import { CONTRACT_FAMILIES } from '../../../agent/industry/contracts.js';
import { formFor } from '../../../analysis/contract/forms.js';
import { defaultFormFor } from '../../../analysis/contract/exhibitA.js';
import { makeAgreement } from '../../../analysis/contract/seed.js';
import { EXHIBIT_ROLES, validate } from '../../../analysis/contract/model.js';
addStrings(S);

const note = { font: '400 11px/15px var(--font-sans)', color: 'var(--muted)' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 };
const shortLabel = (p) => p.label.split(' (')[0];
const projectName = (ctx) => { const b = ctx.api.app && ctx.api.app._tcBase; return (b && b.name) || (ctx.project && ctx.project.name) || ''; };
const FormOptions = ({ current, t }) => (
  <>
    <option value="">{t('ws.ct.agreement.choose_form')}</option>
    {CONTRACT_FAMILIES.map((f) => <optgroup key={f} label={f}>{CONTRACTS.filter((c) => c.family === f).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
    {current && !CONTRACTS.some((c) => c.id === current) && <option value={current}>{current + ' ' + t('ws.ct.agreement.not_in_library')}</option>}
  </>
);
// api.setExt refuses a viewer and a missing project with { ok:false, error }; show that text instead of failing silently
const run = (ctx, next, label, setErr) => {
  const r = ctx.save(next, label);
  if (r && r.ok === false) { setErr(r.error || ctx.t('ws.ct.agreement.save_failed')); return false; }
  setErr(null); return true;
};

function Empty({ ctx }) {
  const { t } = ctx, k = (s) => t('ws.ct.agreement.' + s), readOnly = ctx.api.role() === 'viewer';
  const [pack, setPack] = React.useState(() => detectIndustry(projectName(ctx)) || INDUSTRY_PACKS[0].id);
  const [form, setForm] = React.useState(null), [err, setErr] = React.useState(null);
  const formId = form || defaultFormFor(pack) || '';
  return (
    <EmptyState title={k('empty_title')} body={k('empty_body')} testid="ct-agreement-empty">
      <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0, display: 'grid', gap: 10, justifyItems: 'center' }}>
        <div style={{ ...grid, width: 'min(560px, 100%)', textAlign: 'left' }}>
          <Field label={k('pack')} testid="ct-pack"><Select value={pack} aria-label={k('pack')} onChange={(e) => { setPack(e.target.value); setForm(null); }} options={INDUSTRY_PACKS.map((p) => ({ value: p.id, label: shortLabel(p) }))} /></Field>
          <Field label={k('form')} hint={form ? null : k('typical_hint')} testid="ct-form-new"><Select value={formId} aria-label={k('form')} onChange={(e) => setForm(e.target.value)}><FormOptions current={formId} t={t} /></Select></Field>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button type="button" className="btn primary" disabled={!formId} data-testid="ct-create" title={k('create_tip')} onClick={() => run(ctx, makeAgreement({ packId: pack, formId, sample: false }), k('create_label'), setErr)}>{k('create')}</button>
          <button type="button" className="btn" data-testid="ct-sample" title={k('sample_tip')} onClick={() => run(ctx, makeAgreement({ packId: pack, formId, ...(ctx.seedOpts || {}) }), k('sample_label'), setErr)}>{k('sample')}</button>
        </div>
        {readOnly && <div style={note} data-testid="ct-readonly">{k('readonly')}</div>}
        {err && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-error">{err}</div>}
      </fieldset>
    </EmptyState>
  );
}

function AgreementForm({ ctx }) {
  const { t, ct01 } = ctx, k = (s, v) => t('ws.ct.agreement.' + s, v), readOnly = ctx.api.role() === 'viewer';
  const fresh = () => JSON.parse(JSON.stringify({ agreement: ct01.agreement || { form: '' }, exhibits: ct01.exhibits || [] }));
  const [d, setD] = React.useState(fresh), [err, setErr] = React.useState(null);
  const dirty = JSON.stringify(d) !== JSON.stringify(fresh());
  const a = d.agreement, f = formFor(a.form), lib = CONTRACTS.find((c) => c.id === a.form), packId = detectIndustry(projectName(ctx));
  const problems = validate({ ...ct01, ...d }), bad = (path) => problems.find((p) => p.path === path);
  const err1 = (path) => { const p = bad(path); return p ? k('v.' + p.code) : null; };
  const setA = (key, v) => setD((s) => ({ ...s, agreement: { ...s.agreement, [key]: v } }));
  const setParty = (key, v) => setD((s) => ({ ...s, agreement: { ...s.agreement, parties: { ...(s.agreement.parties || {}), [key]: v } } }));
  const setX = (i, key, v) => setD((s) => ({ ...s, exhibits: s.exhibits.map((e, j) => (j === i ? { ...e, [key]: v } : e)) }));
  const addX = () => setD((s) => ({ ...s, exhibits: [...s.exhibits, { letter: String.fromCharCode(65 + Math.min(s.exhibits.length, 25)), role: 'other', title: '', revision: '', date: '' }] }));
  const text = (key, label, extra) => <Field label={label} error={err1('agreement.' + key)}><Input value={a[key] ?? ''} onChange={(e) => setA(key, e.target.value)} aria-label={label} invalid={!!bad('agreement.' + key)} {...extra} /></Field>;
  const pickForm = (id) => setD((s) => ({ ...s, agreement: { ...s.agreement, form: id, edition: (formFor(id) || {}).edition || s.agreement.edition || '' } }));
  const save = () => { if (run(ctx, { ...ct01, agreement: d.agreement, exhibits: d.exhibits }, k('save_label'), setErr)) ctx.api.toast(k('saved')); };
  const remove = async () => { if (await confirmDialog({ title: k('remove_label'), message: k('remove_confirm'), confirmLabel: k('remove'), tone: 'danger', testid: 'ct-agreement-remove' })) run(ctx, null, k('remove_label'), setErr); };
  const clause = f && f.ld.clauseRef, clauseVerify = f && f.verify.includes('ld.clauseRef');
  return (
    <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }} data-testid="ct-agreement">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 16, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 13 }}>{k('form_title')}</h3>
            {ct01.sample && <StatusPill tone="none" dot={false} title={k('sample_tip')} testid="ct-sample-badge">{k('sample_badge')}</StatusPill>}
          </div>
          <Field label={k('form')} error={err1('agreement.form')} testid="ct-form"><Select value={a.form || ''} aria-label={k('form')} aria-invalid={bad('agreement.form') ? 'true' : undefined} onChange={(e) => pickForm(e.target.value)}><FormOptions current={a.form} t={t} /></Select></Field>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-testid="ct-form-tags">
            {packId && a.form === defaultFormFor(packId) && <StatusPill tone="none" dot={false}>{k('typical_hint_pack', { pack: shortLabel(packById(packId)) })}</StatusPill>}
            {clause && <StatusPill tone={clauseVerify ? 'warn' : 'ok'} dot={false} testid="ct-clause-tag">{(clauseVerify ? k('verify') + ': ' : '') + k('ld_clause', { ref: clause })}</StatusPill>}
            {f && f.ld.where && f.verify.includes('ld.where') && <StatusPill tone="warn" dot={false}>{k('verify') + ': ' + k('ld_where_tag')}</StatusPill>}
          </div>
          {lib && !f && <div style={note}>{k('no_row')}</div>}
          <div style={grid}>
            {text('edition', k('edition'))}
            {text('title', k('title'))}
            {text('currency', k('currency'), { maxLength: 8 })}
            {text('contractPrice', k('price'), { type: 'number', min: 0, step: 'any', value: a.contractPrice ?? '', onChange: (e) => setA('contractPrice', e.target.value === '' ? undefined : Number(e.target.value)) })}
            {text('signedDate', k('signed'), { type: 'date' })}
            {text('commencementDate', k('commencement'), { type: 'date' })}
          </div>
          <div style={grid}>
            <Field label={k('employer')}><Input value={(a.parties || {}).employer ?? ''} aria-label={k('employer')} onChange={(e) => setParty('employer', e.target.value)} /></Field>
            <Field label={k('contractor')}><Input value={(a.parties || {}).contractor ?? ''} aria-label={k('contractor')} onChange={(e) => setParty('contractor', e.target.value)} /></Field>
            {text('governingLaw', k('law'))}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 13 }}>{k('exhibits_title')}</h3>
          <Table label={k('exhibits_title')} dense testid="ct-exhibits" style={{ minWidth: 620 }}>
            <thead><tr>{['ltr', 'role', 'x_title', 'rev', 'date', 'file'].map((h) => <th key={h} scope="col">{k('col_' + h)}</th>)}<th scope="col"><span style={{ position: 'absolute', left: -9999 }}>{k('remove')}</span></th></tr></thead>
            <tbody>
              {d.exhibits.length === 0 && <tr><td colSpan={7} style={note}>{k('no_exhibits')}</td></tr>}
              {d.exhibits.map((e, i) => (
                <tr key={i} data-testid={'ct-exhibit-' + i}>
                  <td style={{ width: 56 }}><Input value={e.letter ?? ''} maxLength={4} aria-label={k('col_ltr') + ' ' + (i + 1)} onChange={(ev) => setX(i, 'letter', ev.target.value)} /></td>
                  <td><Select value={e.role || 'other'} aria-label={k('col_role') + ' ' + (i + 1)} onChange={(ev) => setX(i, 'role', ev.target.value)} options={EXHIBIT_ROLES.map((r) => ({ value: r, label: k('role.' + r) }))} /></td>
                  <td><Input value={e.title ?? ''} aria-label={k('col_x_title') + ' ' + (i + 1)} title={e.title} onChange={(ev) => setX(i, 'title', ev.target.value)} /></td>
                  <td style={{ width: 64 }}><Input value={e.revision ?? ''} aria-label={k('col_rev') + ' ' + (i + 1)} onChange={(ev) => setX(i, 'revision', ev.target.value)} /></td>
                  <td style={{ width: 130 }}><Input type="date" value={e.date ?? ''} invalid={!!bad(`exhibits[${i}].date`)} aria-label={k('col_date') + ' ' + (i + 1)} onChange={(ev) => setX(i, 'date', ev.target.value)} /></td>
                  <td><Input value={e.fileRef ?? ''} aria-label={k('col_file') + ' ' + (i + 1)} onChange={(ev) => setX(i, 'fileRef', ev.target.value)} /></td>
                  <td><button type="button" className="btn sm" aria-label={k('remove') + ' ' + (e.letter || i + 1)} title={k('remove')} data-testid={'ct-exhibit-rm-' + i} onClick={() => setD((s) => ({ ...s, exhibits: s.exhibits.filter((_, j) => j !== i) }))}>{'×'}</button></td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn sm" data-testid="ct-exhibit-add" onClick={addX}>{k('add_exhibit')}</button>
            <span style={note}>{k('exhibit_note')}</span>
          </div>
          <div role="note" data-testid="ct-ld-where" style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 'var(--radius-m)', background: 'var(--card)', font: '400 12px/17px var(--font-sans)' }}>
            <b>{k('ld_where_title')}</b><div>{k('ld_where_body', { where: (f && f.ld.where) || k('ld_where_unknown') })}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" disabled={readOnly || !dirty || problems.length > 0} data-testid="ct-save" title={problems.length ? k('fix_first') : k('save_tip')} onClick={save}>{k('save')}</button>
            <button type="button" className="btn" disabled={!dirty} data-testid="ct-revert" onClick={() => { setD(fresh()); setErr(null); }}>{k('revert')}</button>
            <button type="button" className="btn" disabled={readOnly} data-testid="ct-remove" title={k('remove_tip')} onClick={remove}>{k('remove_agreement')}</button>
            <span style={note}>{k('save_note')}</span>
          </div>
          {problems.length > 0 && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-problems">{k('fix_first')}</div>}
          {readOnly && <div style={note} data-testid="ct-readonly">{k('readonly')}</div>}
          {err && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-error">{err}</div>}
        </div>
      </div>
    </fieldset>
  );
}

export default function Agreement({ ctx }) {
  if (!ctx.ct01) return <Empty ctx={ctx} />;
  // a new key per stored record resets the draft after Save, Undo or a version switch
  return <AgreementForm ctx={ctx} key={JSON.stringify([ctx.ct01.agreement, ctx.ct01.exhibits])} />;
}
