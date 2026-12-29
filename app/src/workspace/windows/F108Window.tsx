// F108 Formulas: the Formula Table and the Formulas window of the Spider help in one screen. Left: the groups; middle: the formulas of the selected group
// (double-click executes); right: Edit / New / Delete; below: the full text, Execute, Execute group, and the properties (Execute automatically, Apply to all, Notes).
// A formula is "Target = expression" on the activity table (logic/formulaTable.js); props.ids = the rows a table shows (rows without Apply to all see only those).
import React, { useRef, useState } from 'react';
import * as FT from '../logic/formulaTable.js';
import { FUNCTION_HELP } from '../logic/formula.ts';
import { extOf, STANDARD } from '../logic/userFields.js';
import { S, mono, useLive, Btn, Check, saveProject } from './c05ui.tsx';
import type { C05Api, C05Project } from './c05ui.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

interface FormulaRow {
  id: number;
  code: string;
  name: string;
  group: string;
  formula: string;
  notes: string;
  afterSched: boolean;
  afterCost: boolean;
  afterPerf: boolean;
  all: boolean;
  url: string;
  textColor: string;
  bgColor: string;
  [k: string]: unknown;
}

export interface F108WindowProps {
  api: C05Api & { t: (k: string, v?: Record<string, unknown>) => string };
  props?: { ids?: string[] };
  close?: () => void;
}

const ALL = '';
export default function F108Window({ api, props, close }: F108WindowProps) {
  const bump = useLive(api);
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.e2.fm_' + k, v);
  const p = api.project(), rows = FT.rowsOf(p) as FormulaRow[], groups = FT.groupsOf(rows) as string[];
  const [group, setGroup] = useState(ALL);
  const [selId, setSelId] = useState<number | null>(null);
  const [draft, setDraft] = useState<FormulaRow | null>(null); // the properties form: null = closed, else a copy of the row
  const [gname, setGname] = useState('');
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const shown = rows.filter(r => !group || r.group === group), sel = rows.find(r => r.id === selId) || null;
  const flash = (tone: string, text: string) => setMsg({ tone, text });
  // the table edit: fn(project) returns { ok, project } or { ok: false, error } (formulaTable.js); the rows are saved as project.ext.F108
  const edit = (fn: (proj: C05Project) => { ok?: boolean; error?: string; project?: C05Project & { ext?: { F108?: unknown } } }, label: string) => {
    const r = fn(api.project());
    if (r.ok === false || !r.project) { flash('bad', t('err_' + r.error)); return false; }
    api.setExt('F108', r.project.ext?.F108, label); bump(); return true;
  };
  const run = (res: { ok: boolean; error?: string; project?: C05Project; changed?: number }, what: string) => {
    if (!res.ok || !res.project) { flash('bad', t('run_failed', { why: res.error })); return false; }
    const w = saveProject(api, api.project(), res.project, what); bump();
    if (w && w.ok === false) { flash('bad', w.error || t('run_failed', { why: '' })); return false; }
    flash('ok', t('run_done', { n: res.changed })); return true;
  };
  const exec = (r: FormulaRow) => run(FT.execute(api.project(), r.formula, { ids: r.all ? null : props && props.ids }) as { ok: boolean; error?: string; project?: C05Project; changed?: number }, t('exec_label', { name: r.name || r.code }));
  const execGroup = () => run(FT.executeGroup(api.project(), group, { visible: props && props.ids }) as { ok: boolean; error?: string; project?: C05Project; changed?: number }, t('exec_group_label', { name: group || t('all_formulas') }));
  const newF = () => setDraft({ id: 0, code: '', name: '', group, formula: '', notes: '', afterSched: false, afterCost: false, afterPerf: false, all: false, url: '', textColor: '', bgColor: '' });
  const save = () => {
    if (!draft) return;
    const d = draft, { id: _id, ...rest } = draft; void _id;
    const ok = d.id === 0 ? edit(q => FT.newRow(q, { ...rest, code: d.code.trim() || undefined }), t('new_label')) : edit(q => FT.saveRow(q, d), t('edit_label'));
    if (ok) setDraft(null);
  };
  const del = () => { if (sel && edit(q => ({ project: FT.removeRow(q, sel.id) }), t('del_label'))) setSelId(null); };
  const put = () => { if (sel) edit(q => ({ project: FT.setGroup(q, [sel.id], gname) }), t('group_label')); };
  const fRef = useRef<HTMLInputElement | null>(null);
  // Insert Field / Insert Function (Spider Formulas window): the picked text goes into the formula at the cursor
  const ins = (text: string) => { if (!text || !draft) return; const el = fRef.current, a = el ? el.selectionStart : null, b = el ? el.selectionEnd : null, cur = draft.formula; const n = a == null ? cur + text : cur.slice(0, a) + text + cur.slice(b ?? a); dr('formula', n); if (el && a != null) setTimeout(() => { el.focus(); el.setSelectionRange(a + text.length, a + text.length); }, 0); };
  const dr = (k: string, v: unknown) => setDraft(d => (d ? { ...d, [k]: v } : d));
  const field = (k: string, w: number) => <input data-testid={'f108-d-' + k} value={String(draft?.[k] ?? '')} onChange={e => dr(k, e.target.value)} style={{ ...S.input, width: w }} aria-label={t('c_' + k)} />;
  const fHelp = FUNCTION_HELP as Record<string, { sig: string; text: string }>;

  return (
    <div style={S.root} data-testid="f108-root">
      <div style={S.bar}><span style={S.title}>{t('title')}</span><span style={S.sub}>{t('sub')}</span></div>
      {msg ? <div role="status" data-testid="f108-msg" style={{ ...(msg.tone === 'bad' ? S.bad : S.good), margin: '6px 14px 0' }}>{msg.text}</div> : null}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '170px 1fr 110px', gap: 10, padding: 14 }}>
        <div style={{ ...S.card, padding: 8, overflow: 'auto' }} data-testid="f108-groups">
          <div style={S.lbl}>{t('groups')}</div>
          {[ALL, ...groups].map(g => <button key={g || 'all'} type="button" data-testid={'f108-g-' + (g || 'all')} aria-pressed={group === g} className={'btn sm' + (group === g ? ' primary' : '')} style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 4 }} onClick={() => setGroup(g)}>{g || t('all_formulas')}</button>)}
          <input data-testid="f108-gname" value={gname} onChange={e => setGname(e.target.value)} placeholder={t('group_name')} aria-label={t('group_name')} style={{ ...S.input, width: '100%', boxSizing: 'border-box', marginTop: 10 }} />
          <Btn onClick={put} disabled={!sel} testid="f108-put" style={{ marginTop: 4 }}>{t('put_group')}</Btn>
        </div>
        <div style={{ ...S.card, overflow: 'auto', minHeight: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="f108-table">
            <thead><tr>{['id', 'code', 'name', 'group', 'formula', 'auto', 'all'].map(c => <th key={c} style={{ ...S.th, textAlign: 'left' }}>{t('c_' + c)}</th>)}</tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id} data-testid={'f108-row-' + r.id} aria-selected={selId === r.id} onClick={() => { setSelId(r.id); setDraft(null); }} onDoubleClick={() => exec(r)} style={{ cursor: 'pointer', background: selId === r.id ? 'var(--accent-soft)' : r.bgColor || undefined, color: r.textColor || undefined }} tabIndex={0} onKeyDown={keyActivate(() => { setSelId(r.id); setDraft(null); })}>
                <td style={{ ...S.td, fontFamily: mono }}>{r.id}</td><td style={{ ...S.td, fontFamily: mono }}>{r.code}</td><td style={S.td}>{r.name}</td><td style={S.td}>{r.group}</td>
                <td style={{ ...S.td, fontFamily: mono }}>{r.formula}</td><td style={S.td}>{[r.afterSched && t('a_sched'), r.afterCost && t('a_cost'), r.afterPerf && t('a_perf')].filter(Boolean).join(' ')}</td><td style={S.td}>{r.all ? '✓' : ''}</td>
              </tr>))}
              {!shown.length ? <tr><td colSpan={7} style={{ ...S.td, color: 'var(--muted)' }}>{t('none')}</td></tr> : null}</tbody>
          </table>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Btn onClick={() => sel && setDraft({ ...sel })} disabled={!sel} testid="f108-edit">{t('edit')}</Btn>
          <Btn onClick={newF} testid="f108-new">{t('new')}</Btn>
          <Btn onClick={del} disabled={!sel} testid="f108-del">{t('delete')}</Btn>
          <span style={{ flex: 1 }} />
          <Btn kind="primary" onClick={() => sel && exec(sel)} disabled={!sel || !sel.formula} testid="f108-exec">{t('execute')}</Btn>
          <Btn onClick={() => { if (sel && exec(sel) && close) close(); }} disabled={!sel || !sel.formula} testid="f108-exec-close">{t('exec_close')}</Btn>
          <Btn onClick={execGroup} disabled={!shown.length} testid="f108-exec-group">{t('exec_group')}</Btn>
          <Btn onClick={() => close && close()} testid="f108-close">{t('close')}</Btn>
        </div>
      </div>
      <div style={{ padding: '0 14px 14px' }}>
        {draft ? (
          <div style={{ ...S.card, padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} role="group" aria-label={t('props')} data-testid="f108-props">
            <label>{t('c_name')} {field('name', 150)}</label><label>{t('c_code')} {field('code', 70)}</label><label>{t('c_group')} {field('group', 110)}</label>
            <label style={{ flex: '1 1 100%' }}>{t('c_formula')} <input ref={fRef} data-testid="f108-d-formula" value={draft.formula} onChange={e => dr('formula', e.target.value)} style={{ ...S.input, width: '82%', fontFamily: mono }} aria-label={t('c_formula')} /></label>
            <label>{t('ins_field')} <select data-testid="f108-ins-field" value="" onChange={e => ins(e.target.value)} style={S.input}><option value="" />{[...(STANDARD as string[]), ...(extOf(p) as { fields: { code: string }[] }).fields.map(x => x.code)].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>{t('ins_fn')} <select data-testid="f108-ins-fn" value="" onChange={e => ins(e.target.value)} style={S.input}><option value="" />{Object.entries(fHelp).map(([k, h]) => <option key={k} value={h.sig} title={h.text}>{h.sig}</option>)}</select></label>
            <span style={S.lbl}>{t('auto_frame')}</span>
            <label><Check checked={draft.afterSched} onChange={v => dr('afterSched', v)} testid="f108-d-sched" /> {t('a_sched_l')}</label>
            <label><Check checked={draft.afterCost} onChange={v => dr('afterCost', v)} testid="f108-d-cost" /> {t('a_cost_l')}</label>
            <label><Check checked={draft.afterPerf} onChange={v => dr('afterPerf', v)} testid="f108-d-perf" /> {t('a_perf_l')}</label>
            <label><Check checked={draft.all} onChange={v => dr('all', v)} testid="f108-d-all" /> {t('c_all_l')}</label>
            <label>{t('c_notes')} {field('notes', 220)}</label><label>{t('c_url')} {field('url', 160)}</label><label>{t('c_textColor')} {field('textColor', 80)}</label><label>{t('c_bgColor')} {field('bgColor', 80)}</label>
            <Btn kind="primary" onClick={save} testid="f108-save">{t('save')}</Btn><Btn onClick={() => setDraft(null)} testid="f108-cancel">{t('cancel')}</Btn>
          </div>
        ) : <div style={{ ...S.card, padding: '8px 10px', fontFamily: mono, minHeight: 20 }} data-testid="f108-text">{sel ? sel.formula || t('no_text') : t('pick')}</div>}
        <div style={{ ...S.sub, marginTop: 6 }}>{t('syntax_note')}</div>
      </div>
    </div>
  );
}
