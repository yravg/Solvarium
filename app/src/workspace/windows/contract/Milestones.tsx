// Contract tab · Milestones + LD (CT-07): one milestone list over the CT01 record, Project setup LD rows and the EoT register (analysis/contract/view.js).
// Dates, type, activity, name go to project.ext.F189 (ctx.save); LD rate, cap and exhibit / clause / page go to Project setup through setLd + saveSetup,
// the same path as the Setup screen, so the two never disagree. Nothing here edits the schedule.
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import { EmptyState, Field, Input, Select, StatusPill, Table } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractAgreement.json' with { type: 'json' };
import { milestoneView } from '../../../analysis/contract/view.ts';
import { MILESTONE_TYPES, RATE_UNITS, blankCT01, validate } from '../../../analysis/contract/model.ts';
import { formFor } from '../../../analysis/contract/forms.ts';
import { inputsFor, saveSetup } from '../../../analysis/timecost/model.ts';
import { ldCapFrom, setLd, wholeKey } from '../../../analysis/timecost/costs.js';
import { loadRegister } from '../../../analysis/forensics/eot.ts';
import { projectKey } from '../../../analysis/forensics/stores.ts';
import { ldSheetRows } from '../../../analysis/contract/sheet.ts';
import { csvText } from '../../../util/csv.ts';
import { downloadFile } from '../../../util/download.ts';
import { confirmDialog } from '../../../util/appDialog.ts';
addStrings(S);

interface MilestoneViewRow {
  id: string;
  name?: string;
  type?: string;
  contractDate?: string;
  ldDate?: string;
  awardedWd?: number | null;
  activityId?: string;
  rate?: number | null;
  rateUnit?: string;
  cap?: number | null;
  ref?: string;
  ldStatus?: string;
}

interface SetupBundle {
  base: { demo?: boolean; name?: string; project?: unknown; day0?: number } | null;
  inputs: { ldRefs?: Record<string, { exhibit?: string; clause?: string; page?: string }>; money?: { ldCap?: number; ldCapPct?: number; contractValue?: number }; [k: string]: unknown } | null;
  reg: unknown;
}

interface Ct01Milestones {
  agreement?: { form?: string; contractPrice?: number };
  milestones: { id: string; revisedDate?: string; ldApplies?: boolean; [k: string]: unknown }[];
  ld?: { rateUnit?: string; capBasis?: string; soleRemedy?: boolean; startsAfter?: number; perfSeparate?: boolean };
  [k: string]: unknown;
}

import type { Ct01Context } from './useCt01.ts';

export interface MilestonesCtx {
  t: (k: string, v?: Record<string, unknown>) => string;
  ct01: Ct01Milestones | null;
  project?: { activities?: { id: string; name?: string; kind?: string }[] } | null;
  save: (next: unknown, label?: string) => unknown;
  api: {
    role?: () => string;
    toast?: (msg: string) => void;
    engine?: () => unknown;
    app?: { _tcBase?: SetupBundle['base']; [k: string]: unknown };
    [k: string]: unknown;
  };
}

export interface MilestonesProps {
  ctx: Ct01Context | MilestonesCtx;
}

const note: CSSProperties = { font: '400 11px/15px var(--font-sans)', color: 'var(--muted)' };
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 };
const panel: CSSProperties = { display: 'grid', gap: 10, padding: 12, border: '1px solid var(--line)', borderRadius: 'var(--radius-m)', background: 'var(--card)' };
const fmt = (n: number | null | undefined): string => (n == null ? '—' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
const numOrNull = (s: string | number | null | undefined): number | null => (s === '' || s == null ? null : Number(s));
const badNum = (s: string | number | null | undefined): boolean => s !== '' && s != null && !(Number(s) >= 0);

/** Setup inputs + register of the open version; throws are caught by the caller and shown as an error line. */
function load(api: MilestonesCtx['api']): SetupBundle {
  const base = (api.app && api.app._tcBase) || null;
  if (!base) return { base: null, inputs: null, reg: null };
  const inputs = inputsFor(base);
  const fake = { isDemo: base.demo, E: api.engine && api.engine(), meta: { name: base.name } };
  return { base, inputs, reg: loadRegister(projectKey(fake), base.project, base.day0) };
}
const saveSetupFail = (ctx: MilestonesCtx, e: unknown): string => {
  const err = e as { code?: string; message?: string } | null;
  return err && err.code === 'library_required' ? ctx.t('timecost.library_required') : (err && err.message) || String(e);
};

function Editor({ ctx, row, rows, setup, onDone, readOnly }: { ctx: MilestonesCtx; row: MilestoneViewRow | null; rows: MilestoneViewRow[]; setup: SetupBundle; onDone: () => void; readOnly: boolean }) {
  const { t } = ctx, k = (s: string, v?: Record<string, unknown>) => t('ws.ct.milestones.' + s, v), isNew = !row;
  const ct = (ctx.ct01 && ctx.ct01.milestones.find((m) => m.id === (row && row.id))) || {} as { revisedDate?: string; ldApplies?: boolean; [k: string]: unknown };
  const ref = (row && row.id && setup.inputs && (setup.inputs.ldRefs || {})[row.id]) || {};
  const [d, setD] = useState<{ id: string; name: string; type: string; contractDate: string; revisedDate: string; activityId: string; rate: string; cap: string; exhibit: string; clause: string; page: string }>(() => ({
    id: row ? row.id : '', name: row ? (row.name || '') : '', type: (row && row.type) || 'completion', contractDate: (row && row.contractDate) || '', revisedDate: ct.revisedDate || '',
    activityId: (row && row.activityId) || '', rate: row && row.rate != null ? String(row.rate) : '', cap: row && row.cap != null ? String(row.cap) : '', exhibit: ref.exhibit || '', clause: ref.clause || '', page: ref.page || '',
  }));
  const [err, setErr] = useState<string | null>(null);
  const set = (key: keyof typeof d) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD((s) => ({ ...s, [key]: e.target.value }));
  const id = d.id.trim(), canLd = !!setup.base && !!setup.inputs;
  const acts = ((ctx.project && ctx.project.activities) || []).filter((a) => a.kind !== 'WBS');
  const dupe = isNew && rows.some((r) => r.id === id);
  const next = () => {
    const m: Record<string, unknown> = { ...ct, id, name: d.name.trim(), type: d.type, contractDate: d.contractDate, revisedDate: d.revisedDate, activityId: d.activityId, ldApplies: ct.ldApplies ?? true };
    for (const key of Object.keys(m)) if (m[key] === '' || m[key] === undefined) delete m[key];
    const list = (ctx.ct01 && ctx.ct01.milestones) || [];
    return { ...(ctx.ct01 || blankCT01()), milestones: list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? m : x)) : [...list, m] };
  };
  const problems = (validate({ agreement: { form: 'x' }, ...next() }) as { path: string }[]).filter((p) => p.path.startsWith('milestones')), hasProblem = problems.length > 0;
  const ldChanged = canLd && (d.rate !== (row && row.rate != null ? String(row.rate) : '') || d.cap !== (row && row.cap != null ? String(row.cap) : '') || (['exhibit', 'clause', 'page'] as const).some((f) => d[f] !== (ref[f] || '')) || isNew);
  const blocked = !id || dupe || hasProblem || badNum(d.rate) || badNum(d.cap) || readOnly;
  const save = () => {
    try {
      if (ldChanged && setup.base && setup.inputs) saveSetup(setup.base, { ...setLd(setup.inputs, id, { rate: numOrNull(d.rate), cap: numOrNull(d.cap), exhibit: d.exhibit, clause: d.clause, page: d.page }), demo: false }, { role: 'Planner' });
    } catch (e) { setErr(saveSetupFail(ctx, e)); return; }
    const r = ctx.save(next(), k('save_label')) as { ok?: boolean; error?: string } | null | undefined;
    if (r && r.ok === false) { setErr(r.error || ''); return; }
    onDone();
  };
  return (
    <fieldset disabled={readOnly} style={{ ...panel, margin: 0, minWidth: 0 }} data-testid="ct-ms-editor">
      <b style={{ fontSize: 13 }}>{isNew ? k('add') : k('edit', { id: row!.id })}</b>
      <div style={grid}>
        <Field label={k('col_id')} error={dupe ? k('v.duplicate') : null}><Input value={d.id} disabled={!isNew} aria-label={k('col_id')} invalid={dupe} onChange={set('id')} data-testid="ct-ms-id" /></Field>
        <Field label={k('col_name')}><Input value={d.name} aria-label={k('col_name')} onChange={set('name')} data-testid="ct-ms-name" /></Field>
        <Field label={k('col_type')}><Select value={d.type} aria-label={k('col_type')} onChange={set('type')} options={(MILESTONE_TYPES as string[]).map((x) => ({ value: x, label: k('type.' + x) }))} /></Field>
        <Field label={k('col_contract')}><Input type="date" value={d.contractDate} aria-label={k('col_contract')} onChange={set('contractDate')} data-testid="ct-ms-contract" /></Field>
        <Field label={k('col_revised')} hint={row && row.awardedWd != null ? k('revised_from_eot') : k('revised_hint')}><Input type="date" value={d.revisedDate} aria-label={k('col_revised')} onChange={set('revisedDate')} /></Field>
        <Field label={k('col_activity')}><Select value={d.activityId} aria-label={k('col_activity')} onChange={set('activityId')} data-testid="ct-ms-activity">
          <option value="">{k('no_activity')}</option>
          {d.activityId && !acts.some((a) => a.id === d.activityId) && <option value={d.activityId}>{d.activityId + ' ' + k('not_in_schedule')}</option>}
          {acts.map((a) => <option key={a.id} value={a.id}>{a.id + ' ' + (a.name || '')}</option>)}
        </Select></Field>
      </div>
      <div style={{ ...grid, opacity: canLd ? 1 : 0.6 }}>
        <Field label={k('col_rate')} error={badNum(d.rate) ? k('v.number') : null}><Input type="number" min="0" step="any" value={d.rate} disabled={!canLd} aria-label={k('col_rate')} invalid={badNum(d.rate)} onChange={set('rate')} data-testid="ct-ms-rate" /></Field>
        <Field label={k('col_cap')} error={badNum(d.cap) ? k('v.number') : null}><Input type="number" min="0" step="any" value={d.cap} disabled={!canLd} aria-label={k('col_cap')} invalid={badNum(d.cap)} onChange={set('cap')} data-testid="ct-ms-cap" /></Field>
        <Field label={k('col_exhibit')}><Input value={d.exhibit} disabled={!canLd} aria-label={k('col_exhibit')} onChange={set('exhibit')} data-testid="ct-ms-exhibit" /></Field>
        <Field label={k('col_clause')}><Input value={d.clause} disabled={!canLd} aria-label={k('col_clause')} onChange={set('clause')} data-testid="ct-ms-clause" /></Field>
        <Field label={k('col_page')}><Input value={d.page} disabled={!canLd} aria-label={k('col_page')} onChange={set('page')} data-testid="ct-ms-page" /></Field>
      </div>
      <div style={note}>{canLd ? k('ld_via_setup') : k('no_setup')}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn primary" disabled={blocked} data-testid="ct-ms-save" onClick={save}>{k('save')}</button>
        <button type="button" className="btn" data-testid="ct-ms-cancel" onClick={onDone}>{k('cancel')}</button>
        {!isNew && row && ctx.ct01 && ctx.ct01.milestones.some((m) => m.id === row.id) && (
          <button type="button" className="btn" disabled={readOnly} title={k('remove_tip')} data-testid="ct-ms-remove" onClick={async () => { if (await confirmDialog({ title: k('remove_label'), message: k('remove_confirm', { id: row.id }), confirmLabel: k('remove'), tone: 'danger', testid: 'ct-ms-remove' })) { ctx.save({ ...ctx.ct01, milestones: ctx.ct01!.milestones.filter((m) => m.id !== row.id) }, k('remove_label')); onDone(); } }}>{k('remove')}</button>
        )}
      </div>
      {err && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-ms-error">{err}</div>}
    </fieldset>
  );
}

/** LD terms: cap (amount or % of price), cap base, sole remedy, grace days, performance damages apart, unit. */
function LdTerms({ ctx, setup, readOnly }: { ctx: MilestonesCtx; setup: SetupBundle; readOnly: boolean }) {
  const { t, ct01 } = ctx, k = (s: string, v?: Record<string, unknown>) => t('ws.ct.milestones.' + s, v), ld = (ct01 && ct01.ld) || {}, money = (setup.inputs && setup.inputs.money) || {};
  const f = ct01 && formFor(ct01.agreement && ct01.agreement.form);
  const [d, setD] = useState<{ cap: string | number; pct: string | number; base: string; sole: boolean; grace: string | number; perf: boolean; unit: string }>(() => ({ cap: money.ldCap ?? '', pct: money.ldCapPct ?? '', base: ld.capBasis || '', sole: !!ld.soleRemedy, grace: ld.startsAfter ?? '', perf: !!ld.perfSeparate, unit: ld.rateUnit || 'day' }));
  const [err, setErr] = useState<string | null>(null);
  const price = money.contractValue || (ct01 && ct01.agreement && ct01.agreement.contractPrice);
  const derived = d.cap === '' ? ldCapFrom({ contractValue: price, ldCapPct: d.pct }) : null;
  const canSetup = !!setup.base && !!setup.inputs, bad = badNum(d.cap) || badNum(d.pct) || badNum(d.grace) || (d.pct !== '' && Number(d.pct) > 100);
  const set = (key: keyof typeof d) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD((s) => ({ ...s, [key]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));
  const save = () => {
    try {
      if (canSetup && setup.base && setup.inputs) {
        const x = setLd(setup.inputs, wholeKey(setup.inputs), { cap: numOrNull(d.cap) });
        saveSetup(setup.base, { ...x, money: { ...x.money, ldCapPct: numOrNull(d.pct) }, demo: false }, { role: 'Planner' });
      }
    } catch (e) { setErr(saveSetupFail(ctx, e)); return; }
    const r = ctx.save({ ...(ct01 || blankCT01()), ld: { ...ld, rateUnit: d.unit, capBasis: d.base, soleRemedy: d.sole, startsAfter: numOrNull(d.grace) ?? undefined, perfSeparate: d.perf } }, k('terms_label')) as { ok?: boolean; error?: string } | null | undefined;
    if (r && r.ok === false) setErr(r.error || ''); else { setErr(null); if (ctx.api.toast) ctx.api.toast(k('saved')); }
  };
  return (
    <fieldset disabled={readOnly} style={{ ...panel, margin: 0, minWidth: 0 }} data-testid="ct-ld-terms">
      <b style={{ fontSize: 13 }}>{k('terms_title')}</b>
      <div style={grid}>
        <Field label={k('cap_amount')} error={badNum(d.cap) ? k('v.number') : null}><Input type="number" min="0" step="any" value={d.cap} disabled={!canSetup} aria-label={k('cap_amount')} invalid={badNum(d.cap)} onChange={set('cap')} data-testid="ct-terms-cap" /></Field>
        <Field label={k('cap_pct')} hint={derived != null ? k('cap_derived', { v: fmt(derived) }) : null} error={badNum(d.pct) || Number(d.pct) > 100 ? k('v.pct') : null}><Input type="number" min="0" max="100" step="any" value={d.pct} disabled={!canSetup} aria-label={k('cap_pct')} onChange={set('pct')} data-testid="ct-terms-pct" /></Field>
        <Field label={k('cap_base')}><Input value={d.base} aria-label={k('cap_base')} onChange={set('base')} /></Field>
        <Field label={k('grace')} error={badNum(d.grace) ? k('v.number') : null}><Input type="number" min="0" step="1" value={d.grace} aria-label={k('grace')} onChange={set('grace')} /></Field>
        <Field label={k('unit')}><Select value={d.unit} aria-label={k('unit')} onChange={set('unit')} options={(RATE_UNITS as string[]).map((x) => ({ value: x, label: k('unit.' + x) }))} /></Field>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', font: '400 12px/16px var(--font-sans)' }}><input type="checkbox" checked={d.sole} onChange={set('sole')} />{k('sole')}</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', font: '400 12px/16px var(--font-sans)' }}><input type="checkbox" checked={d.perf} onChange={set('perf')} />{k('perf')}</label>
      {f && f.notice.note && <div style={note} data-testid="ct-terms-precondition">{k('precondition', { text: f.notice.note })}</div>}
      {f && f.ld.capUsual && <div style={note}>{k('cap_usual', { v: f.ld.capUsual })}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="button" className="btn primary" disabled={bad || readOnly} data-testid="ct-terms-save" onClick={save}>{k('save_terms')}</button>
      </div>
      {err && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-terms-error">{err}</div>}
    </fieldset>
  );
}

export default function Milestones({ ctx: rawCtx }: MilestonesProps) {
  const ctx = rawCtx as MilestonesCtx;
  const { t, ct01 } = ctx, k = (s: string, v?: Record<string, unknown>) => t('ws.ct.milestones.' + s, v), readOnly = (ctx.api.role && ctx.api.role()) === 'viewer';
  const [tick, setTick] = useState<number>(0);
  const [edit, setEdit] = useState<string | null>(null); // edit: null | 'new' | row id
  let setup: SetupBundle, rows: MilestoneViewRow[], fail: string | null = null;
  try { setup = load(ctx.api); rows = milestoneView(ctx.project, setup.inputs, setup.reg as never, ct01) as MilestoneViewRow[]; } catch (e) { setup = { base: null, inputs: null, reg: null }; rows = []; fail = String((e && (e as Error).message) || e); }
  void tick;
  const done = () => { setEdit(null); setTick((n) => n + 1); };
  const drafts = rows.filter((r) => r.ldStatus === 'draft');
  const status = (r: MilestoneViewRow) => (r.ldStatus === 'referenced' ? <StatusPill tone="ok" dot={false}>{k('s.active')}</StatusPill> : r.ldStatus === 'draft' ? <StatusPill tone="warn" dot={false} title={k('s.draft_tip')}>{k('s.draft')}</StatusPill> : <StatusPill tone="none" dot={false}>{k('s.none')}</StatusPill>);
  const editing = edit === 'new' ? null : rows.find((r) => r.id === edit) || null;
  return (
    <div style={{ display: 'grid', gap: 12, minWidth: 0 }} data-testid="ct-milestones">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={note}>{k('intro')}</span>
        <span style={{ marginInlineStart: 'auto' }} />
        <button type="button" className="btn sm" title={k('export_tip')} disabled={!rows.length} data-testid="ct-ms-export" onClick={() => downloadFile('contract-ld-sheet.csv', csvText(ldSheetRows(ctx.ct01 as never, rows as never), { bom: true } as never), 'text/csv')}>{k('export')}</button>
        <button type="button" className="btn sm" disabled={readOnly} data-testid="ct-ms-add" onClick={() => setEdit('new')}>{k('add')}</button>
      </div>
      {fail && <div role="alert" style={{ ...note, color: 'var(--bad-ink)' }} data-testid="ct-ms-fail">{k('load_failed', { why: fail })}</div>}
      {rows.length === 0 && !fail
        ? <EmptyState title={k('empty_title')} body={k('empty_body')} testid="ct-ms-empty"><button type="button" className="btn primary" disabled={readOnly} onClick={() => setEdit('new')}>{k('add')}</button></EmptyState>
        : (
          <Table label={k('table')} dense testid="ct-ms-table" style={{ minWidth: 980 }}>
            <thead><tr>{['id', 'name', 'type', 'contract', 'revised', 'activity', 'rate', 'unit', 'cap', 'refs', 'status'].map((h) => <th key={h} scope="col" className={h === 'rate' || h === 'cap' ? 'num' : undefined}>{k('col_' + h)}</th>)}<th scope="col"><span style={{ position: 'absolute', left: -9999 }}>{k('edit_col')}</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid={'ct-ms-row-' + r.id} style={r.ldStatus === 'draft' ? { background: 'var(--warn-bg, var(--card))' } : undefined}>
                  <td>{r.id}</td><td title={r.name}>{r.name || '—'}</td><td>{r.type ? k('type.' + r.type) : '—'}</td><td>{r.contractDate || '—'}</td>
                  <td>{r.ldDate || '—'}{r.awardedWd != null && r.awardedWd !== 0 && <small style={note}>{' ' + k('eot_wd', { n: r.awardedWd })}</small>}</td>
                  <td>{r.activityId || '—'}</td><td className="num">{fmt(r.rate)}</td><td>{r.rate == null ? '—' : k('unit.' + r.rateUnit)}</td><td className="num">{fmt(r.cap)}</td>
                  <td>{r.ref || (r.ldStatus === 'draft' ? k('refs_missing') : '—')}</td><td>{status(r)}</td>
                  <td><button type="button" className="btn sm" disabled={readOnly} aria-label={k('edit', { id: r.id })} title={k('edit', { id: r.id })} data-testid={'ct-ms-edit-' + r.id} onClick={() => setEdit(r.id)}>{k('edit_short')}</button></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      {drafts.length > 0 && <div style={note} role="note" data-testid="ct-ms-drafts">{k('left_out', { ids: drafts.map((r) => r.id).join(', ') })}</div>}
      {readOnly && <div style={note} data-testid="ct-readonly">{k('readonly')}</div>}
      {edit && <Editor key={edit} ctx={ctx} row={editing} rows={rows} setup={setup} onDone={done} readOnly={readOnly} />}
      <LdTerms key={tick + ':' + JSON.stringify(ct01 && ct01.ld)} ctx={ctx} setup={setup} readOnly={readOnly} />
    </div>
  );
}
