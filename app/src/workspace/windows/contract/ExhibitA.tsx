// Contract tab · Exhibit A scope of work (CT-07). Items live on the contract record (ct01.exhibitA), each linked to a schedule activity.
// Pure helpers: analysis/contract/scopeView.js. Nothing here edits the schedule; edits go through ctx.set (undo snapshot).
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, FocusEvent } from 'react';
import type { Ct01Context } from './useCt01.ts';
import { EmptyState, Field, Input, KpiBand, KpiTile, Section, Select, StatusPill, Table, Th, ExpandRow } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractExhibits.json' with { type: 'json' };
import { RESPONSIBILITY, packForForm, seedScope, scopeCoverage, validateScope, filterScope, scopeCsv } from '../../../analysis/contract/scopeView.js';
addStrings(S);

const TONE: Record<string, string | undefined> = { contractor: 'ok', employer: 'warn', shared: undefined };
const TEXTS = ['deliverables', 'interfaces', 'exclusions'] as const;
const taStyle: CSSProperties = { width: '100%', minHeight: 56, boxSizing: 'border-box', padding: 6, resize: 'vertical', background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--line-2)', borderRadius: 'var(--radius-m)', font: '400 12px/16px var(--font-sans)' };

interface ScopeItem {
  id: string;
  name: string;
  deliverables: string;
  interfaces: string;
  exclusions: string;
  responsibility: string;
  wbs: string;
  [k: string]: string;
}

interface ExhibitARecord {
  items: ScopeItem[];
  general?: Record<string, string>;
}

export type ExhibitACtx = Ct01Context;

export default function ExhibitA({ ctx }: { ctx: Ct01Context }) {
  const { t, set } = ctx;
  const api = ctx.api as Ct01Context['api'] & { role?: () => string; app?: { downloadBlob?: (name: string, blob: Blob) => void } };
  const ct01 = ctx.ct01 as { agreement?: { form?: string }; exhibitA?: ExhibitARecord | null; [k: string]: unknown } | null;
  const project = ctx.project as { activities?: { id: string; name?: string; kind?: string }[]; [k: string]: unknown } | null | undefined;
  const [filter, setFilter] = useState(''), [open, setOpen] = useState<string | null>(null), [err, setErr] = useState('');
  const readOnly = api.role?.() === 'viewer';
  if (!ct01) return (
    <EmptyState testid="ct-ea-norecord" title={t('ws.ct.ea.no_record_t')} body={t('ws.ct.ea.no_record')}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn primary sm" data-testid="ct-ea-goto-agreement" onClick={() => ctx.openSection('agreement')}>{t('ws.ct.cta_agreement')}</button>
        {!readOnly && <button type="button" className="btn sm" data-testid="ct-ea-load-sample" onClick={() => ctx.loadSample()}>{t('ws.ct.cta_sample')}</button>}
      </div>
    </EmptyState>
  );

  const rec = ct01.exhibitA, items = rec ? rec.items : [];
  const save = (next: unknown, label: string) => { const r = set('exhibitA', next, label) as { ok?: boolean; error?: string } | undefined; setErr(r && r.ok === false ? t('ws.ct.ea.save_err', { e: r.error || '' }) : ''); };
  const patch = (id: string, field: string, value: string) => save({ ...rec, items: items.map((i) => (i.id === id ? { ...i, [field]: value } : i)) }, t('ws.ct.ea.title'));

  if (!rec) {
    const pack = packForForm(ct01.agreement && ct01.agreement.form);
    return (
      <EmptyState testid="ct-ea-empty" title={t('ws.ct.ea.empty_t')} body={t('ws.ct.ea.empty') + (pack ? '' : ' ' + t('ws.ct.ea.no_pack'))}>
        {err ? <div role="alert" className="c4-note c4-bad">{err}</div> : null}
        <button type="button" className="btn primary sm" disabled={readOnly || !pack} title={t('ws.ct.ea.seed_tip')} onClick={() => save(seedScope(pack), t('ws.ct.ea.seed'))} data-testid="ct-ea-seed">{t('ws.ct.ea.seed')}</button>{' '}
        <button type="button" className="btn sm" disabled={readOnly} title={t('ws.ct.ea.blank_tip')} onClick={() => save({ items: [], general: { deliverables: '', interfaces: '', exclusions: '' } }, t('ws.ct.ea.blank'))} data-testid="ct-ea-blank">{t('ws.ct.ea.blank')}</button>
      </EmptyState>
    );
  }

  // shortcut: the activity picker is a native select over every task; upgrade to a searchable picker above ~2000 activities
  const acts = ((project && project.activities) || []).filter((a) => a.kind !== 'WBS' && a.kind !== 'LOE');
  const cov = scopeCoverage(items, acts.map((a) => a.id)) as { total: number; linked: number; unlinked: unknown[]; broken: unknown[] };
  const shown = filterScope(items, filter) as ScopeItem[], problems = validateScope(items) as { path: string; code: string }[];
  const nextId = () => { let n = items.length + 1; while (items.some((i) => i.id === 'A-' + String(n).padStart(2, '0'))) n++; return 'A-' + String(n).padStart(2, '0'); };
  const add = () => save({ ...rec, items: [...items, { id: nextId(), name: t('ws.ct.ea.new_item'), deliverables: '', interfaces: '', exclusions: '', responsibility: 'contractor', wbs: '' }] }, t('ws.ct.ea.add'));
  const remove = (id: string) => save({ ...rec, items: items.filter((i) => i.id !== id) }, t('ws.ct.ea.remove'));
  const csv = () => {
    const blob = new Blob([scopeCsv(items) as string], { type: 'text/csv' });
    if (api.app?.downloadBlob) { api.app.downloadBlob('exhibit-a-scope.csv', blob); return; }
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'exhibit-a-scope.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // text fields commit on blur, so one edit is one undo step
  const Text = ({ value, onSave, label, area }: { value?: string; onSave: (v: string) => void; label: string; area?: boolean }) => {
    const onBlur = (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (e.target.value !== (value || '')) onSave(e.target.value); };
    return area
      ? <textarea key={value} defaultValue={value || ''} disabled={readOnly} aria-label={label} title={label} onBlur={onBlur} style={taStyle} />
      : <Input key={value} defaultValue={value || ''} disabled={readOnly} aria-label={label} title={label} onBlur={onBlur} />;
  };
  const r = (k: string) => t('ws.ct.ea.r.' + k);

  return (
    <div data-testid="ct-ea" style={{ display: 'grid', gap: 12 }}>
      <div><h3 style={{ margin: 0 }}>{t('ws.ct.ea.title')}</h3><div className="c4-note">{t('ws.ct.ea.intro')}</div></div>
      {readOnly ? <div className="c4-note" role="status" data-testid="ct-ea-viewer">{t('ws.ct.ea.viewer')}</div> : null}
      {err ? <div className="c4-note c4-bad" role="alert" data-testid="ct-ea-err">{err}</div> : null}
      <KpiBand cols={4} label={t('ws.ct.ea.kpis')} testid="ct-ea-kpis">
        <KpiTile label={t('ws.ct.ea.k_items')} value={cov.total} testid="ct-ea-k-items" />
        <KpiTile label={t('ws.ct.ea.k_linked')} value={cov.linked} testid="ct-ea-k-linked" />
        <KpiTile label={t('ws.ct.ea.k_unlinked')} value={cov.unlinked.length} note={t('ws.ct.ea.k_unlinked_note')} tone={cov.unlinked.length ? 'warn' : undefined} testid="ct-ea-k-unlinked" />
        <KpiTile label={t('ws.ct.ea.k_broken')} value={cov.broken.length} note={t('ws.ct.ea.k_broken_note')} tone={cov.broken.length ? 'bad' : undefined} testid="ct-ea-k-broken" />
      </KpiBand>
      <Section title={t('ws.ct.ea.table')} testid="ct-ea-scope"
        actions={(
          <>
            <Select aria-label={t('ws.ct.ea.filter')} title={t('ws.ct.ea.filter')} value={filter} onChange={(e: ChangeEvent<HTMLSelectElement>) => setFilter(e.target.value)} data-testid="ct-ea-filter" style={{ width: 150 }}
              options={[{ value: '', label: t('ws.ct.ea.all') + ' (' + items.length + ')' }, ...(RESPONSIBILITY as string[]).map((k) => ({ value: k, label: r(k) + ' (' + (filterScope(items, k) as ScopeItem[]).length + ')' }))]} />
            <button type="button" className="btn sm" title={t('ws.ct.ea.csv_tip')} onClick={csv} disabled={!items.length || problems.length > 0} data-testid="ct-ea-csv">{t('ws.ct.ea.csv')}</button>
            <button type="button" className="btn primary sm" title={t('ws.ct.ea.add_tip')} onClick={add} disabled={readOnly} data-testid="ct-ea-add">{t('ws.ct.ea.add')}</button>
          </>
        )}>
        {problems.length ? (
          <div className="c4-note c4-bad" role="alert" data-testid="ct-ea-problems"><b>{t('ws.ct.ea.v_title')}</b>{problems.map((p) => <div key={p.path + p.code}>{t('ws.ct.ea.v_' + p.code, { path: p.path })}</div>)}</div>
        ) : null}
        {!shown.length ? <div className="c4-note" role="status" data-testid="ct-ea-none">{items.length ? t('ws.ct.ea.none_shown') : t('ws.ct.ea.empty')}</div> : (
          <Table label={t('ws.ct.ea.table')} dense testid="ct-ea-table">
            <thead><tr><th scope="col"><span className="sr-only" style={{ position: 'absolute', left: -9999 }}>{t('ws.ct.ea.c_act')}</span></th><Th>{t('ws.ct.ea.c_id')}</Th><Th>{t('ws.ct.ea.c_name')}</Th><Th>{t('ws.ct.ea.c_resp')}</Th><Th>{t('ws.ct.ea.c_wbs')}</Th><Th>{t('ws.ct.ea.c_act')}</Th></tr></thead>
            <tbody>
              {shown.map((i) => (
                <ExpandRow key={i.id} testid={'ct-ea-row-' + i.id} open={open === i.id} onToggle={() => setOpen(open === i.id ? null : i.id)} label={t('ws.ct.ea.details', { id: i.id })} cols={6}
                  panel={(
                    <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                      {TEXTS.map((f) => <Field key={f} label={t('ws.ct.ea.f_' + f)}><Text area value={i[f]} label={t('ws.ct.ea.in_field', { f: t('ws.ct.ea.f_' + f), id: i.id })} onSave={(v) => patch(i.id, f, v)} /></Field>)}
                    </div>
                  )}>
                  <td className="mono" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', minWidth: 90 }}>{i.id}</td>
                  <td style={{ minWidth: 180 }}><Text value={i.name} label={t('ws.ct.ea.in_name', { id: i.id })} onSave={(v) => patch(i.id, 'name', v)} /></td>
                  <td style={{ minWidth: 130 }}>
                    <Select aria-label={t('ws.ct.ea.in_resp', { id: i.id })} title={t('ws.ct.ea.in_resp', { id: i.id })} value={i.responsibility} disabled={readOnly} data-testid={'ct-ea-resp-' + i.id}
                      onChange={(e: ChangeEvent<HTMLSelectElement>) => patch(i.id, 'responsibility', e.target.value)} options={(RESPONSIBILITY as string[]).map((k) => ({ value: k, label: r(k) }))} />
                    <StatusPill tone={TONE[i.responsibility]} dot={false}>{r(i.responsibility) || i.responsibility}</StatusPill>
                  </td>
                  <td style={{ minWidth: 200 }}>
                    <Select aria-label={t('ws.ct.ea.in_wbs', { id: i.id })} title={t('ws.ct.ea.in_wbs', { id: i.id })} value={i.wbs || ''} disabled={readOnly} data-testid={'ct-ea-wbs-' + i.id} onChange={(e: ChangeEvent<HTMLSelectElement>) => patch(i.id, 'wbs', e.target.value)}>
                      <option value="">{t('ws.ct.ea.not_linked')}</option>
                      {i.wbs && !acts.some((a) => a.id === i.wbs) ? <option value={i.wbs}>{t('ws.ct.ea.lost', { id: i.wbs })}</option> : null}
                      {acts.map((a) => <option key={a.id} value={a.id}>{a.id + ' ' + a.name}</option>)}
                    </Select>
                  </td>
                  <td><button type="button" className="btn sm" disabled={readOnly} title={t('ws.ct.ea.remove_tip', { id: i.id })} aria-label={t('ws.ct.ea.remove_tip', { id: i.id })} onClick={() => remove(i.id)} data-testid={'ct-ea-del-' + i.id}>{t('ws.ct.ea.remove')}</button></td>
                </ExpandRow>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
      <Section title={t('ws.ct.ea.general')} meta={t('ws.ct.ea.general_meta')} pad testid="ct-ea-general">
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {TEXTS.map((f) => <Field key={f} label={t('ws.ct.ea.f_' + f)}><Text area value={(rec.general || {})[f]} label={t('ws.ct.ea.f_' + f)} onSave={(v) => save({ ...rec, general: { ...rec.general, [f]: v } }, t('ws.ct.ea.general'))} /></Field>)}
        </div>
      </Section>
    </div>
  );
}
