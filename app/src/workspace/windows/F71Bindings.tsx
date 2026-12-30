// Bindings tab of F71 (board S-03): the list of script bindings (one trigger, one library script, one mode), the edit form with its checks, a test run in proposal
// mode, and the proposals that bindings raised and that wait for Accept. The model and the checks are logic/scriptBindings.js; the runs are logic/bindingsRuntime.js.
import React, { useState, useEffect, useMemo, Fragment } from 'react';
import type { ReactNode } from 'react';
import { TRIGGERS, MODES, MENU_GROUPS, newBinding, validate, rowState, whereKind, scriptFacts, normCombo, canEdit, canBindTo, bindingsOf } from '../logic/scriptBindings.ts';
import { dryRun, pendingList, subscribe, applyProposal, dropPending } from '../logic/bindingsRuntime.ts';
import { readEffective, capOf } from '../logic/editions.js';
import { Chip, Btn, Sec, Callout, Row, Check } from './c11kit.tsx';

interface LibScript {
  id: string;
  name: string;
  text: string;
}

interface BindingDef {
  id: string;
  trigger: string;
  where: string;
  arg: string;
  script: string;
  mode: string;
  enabled: boolean;
  name?: string;
}

interface DiffRow {
  id: string;
  kind: string;
  pred?: string;
  res?: string;
  before: unknown;
  after: unknown;
}

interface PendingProposal {
  id: string;
  script: string;
  trigger: string;
  rows: DiffRow[];
}

interface DryRunState {
  b: BindingDef;
  missing?: boolean;
  script?: { name: string };
  ctx?: Record<string, unknown>;
  exit?: number;
  message?: string;
  changed?: number;
  rows?: DiffRow[];
}

interface BindRunLog {
  at?: string;
  exit?: number;
  message?: string;
}

export interface BindingsTabApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  project: () => { name: string; [k: string]: unknown };
  prefs: (id: string) => { get: <T>(k: string, def?: T) => T };
  ext: (id: string) => Record<string, unknown> | null;
  setExt: (id: string, val: unknown, label: string) => void;
  toast: (msg: string) => void;
  app: { wsFeatures: () => { id: string; name: string }[] };
  [k: string]: unknown;
}

export interface BindingsTabProps {
  api: BindingsTabApi;
  lib: LibScript[];
  openLibrary: () => void;
}

const STATE_KIND: Record<string, string> = { on: 'good', off: 'na', missing: 'warn' };
/** bold first sentence of a note, the rest plain (the design boards' note boxes) */
const lead = (s: string): ReactNode => { const m = /^(.+?[.:])\s+(.*)$/.exec(s); return m ? <><b>{m[1]}</b> {m[2]}</> : s; };

export default function BindingsTab({ api, lib, openLibrary }: BindingsTabProps) {
  const p = (k: string, v?: Record<string, unknown>) => api.t('ws.s3.' + k, v);
  const role = api.role(), editable = canEdit(role);
  const list = bindingsOf(api.project()) as BindingDef[], prefs = useMemo(() => api.prefs('F71'), [api]);
  const [draft, setDraft] = useState<BindingDef | null>(null);
  const [isNew, setIsNew] = useState<boolean>(false);
  const [testing, setTesting] = useState<BindingDef | null>(null);
  const [test, setTest] = useState<DryRunState | null>(null);
  const [queue, setQueue] = useState<PendingProposal[]>(() => pendingList() as PendingProposal[]);
  useEffect(() => subscribe(() => setQueue(pendingList() as PendingProposal[])), []);
  const runs = prefs.get<Record<string, BindRunLog>>('bindRuns', {});
  const feats = (() => { try { return api.app.wsFeatures().map(f => ({ id: f.id, name: f.name })).sort((a, b) => a.id.localeCompare(b.id)); } catch { return []; } })();
  const fname = (id: string) => (feats.find(f => f.id === id) || { name: '' }).name || id;
  const proj = api.project().name;
  const cap = (() => { try { return capOf(readEffective(window.localStorage)); } catch { return null; } })(); // Free edition: the cap the scripts run under
  const logRows = Object.entries(runs).map(([id, r]) => ({ id, ...r })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8);

  const trig = (b: BindingDef) => (b.trigger === 'menu' ? p('menu_of', { g: p('g_' + b.where) }) : b.trigger === 'key' ? p('key_of', { k: b.arg }) : p('t_' + b.trigger));
  const where = (b: BindingDef) => {
    if (b.trigger === 'menu') return b.arg;
    const k = whereKind(b.trigger);
    if (!b.where) return p(k === 'project' ? 'w_any_plan' : 'w_any_window');
    return k === 'project' ? p('w_project', { n: b.where.slice(8) }) : p('w_window', { id: b.where.slice(7), name: fname(b.where.slice(7)) });
  };
  const scriptName = (b: BindingDef) => (lib.find(s => s.id === b.script) || { name: '' }).name || '-';
  const save = (writeList: BindingDef[], label: string) => api.setExt('F71', { ...(api.ext('F71') || {}), bindings: writeList }, label);

  const probs = (draft ? validate(draft, { scripts: lib as never, bindings: list.filter(b => b.id !== draft.id) as never, role }) : []) as { code: string; path?: string[] }[];
  const probMsg = (x: { code: string; path?: string[] }) => (x.code === 'loop' && draft
    ? p('v_loop', { s: scriptName(draft), t: trig(draft) }) + (x.path && x.path.length > 2 ? ' ' + p('v_loop_path', { p: x.path.join(' > ') }) : '')
    : p('v_' + x.code));
  const upd = (patch: Partial<BindingDef>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const setTrigger = (trigger: string) => upd({ trigger, where: trigger === 'menu' ? MENU_GROUPS[0] : '', arg: '' });
  const curScript = draft && lib.find(s => s.id === draft.script);
  const writes = curScript ? scriptFacts(curScript.text).writes : true;
  const silentOff = writes || !canBindTo('menu', role); // silent: read-only scripts, admin only

  const open = (b: BindingDef, fresh?: boolean) => { setDraft({ ...b }); setIsNew(!!fresh); setTest(null); };
  const commit = () => {
    if (!draft || probs.length) return;
    const b: BindingDef = { ...draft, name: scriptName(draft), arg: draft.trigger === 'key' ? normCombo(draft.arg) : String(draft.arg).trim() };
    save(isNew ? [...list, b] : list.map(x => (x.id === b.id ? b : x)), p('label_save'));
    api.toast(p('saved')); setDraft(null);
  };
  const remove = () => { if (!draft) return; save(list.filter(x => x.id !== draft.id), p('label_delete')); api.toast(p('deleted')); setDraft(null); };
  const runTest = (b: BindingDef) => {
    setTest(null); setTesting(b);
    setTimeout(() => { setTest({ b, ...dryRun(api, b) }); setTesting(null); }, 80); // a frame for the loading state
  };
  const accept = (q: PendingProposal) => { if (applyProposal(api, q)) dropPending(q.id); };
  const fieldOf = (r: DiffRow) => (r.kind === 'duration' ? p('field_duration') : r.kind === 'lag' ? p('field_lag', { p: r.pred }) : p('field_demand', { r: r.res }));
  const rowsOf = (rows: DiffRow[]) => (
    <table className="c11-tbl"><tbody>{rows.map((r, i) => <tr key={i}><td>{r.id}</td><td>{fieldOf(r)}</td><td>{String(r.before ?? '')}</td><td><b>{String(r.after ?? '')}</b></td></tr>)}</tbody></table>);

  return (
    <div data-testid="f71-bindings">
      {!editable ? <Callout kind="warn lock" testid="f71-bind-lock">{lead(p('v_role_edit'))}</Callout> : null}
      {cap ? <Callout kind="info" testid="f71-bind-free">{lead(p('free_note', { n: cap }))}</Callout> : null}
      <Sec title={null}>
        <Row><span className="c11-note">{p('intro')}</span><span className="c11-grow" /><Btn kind="primary" disabled={!editable} onClick={() => open(newBinding({ script: '' }), true)} testid="f71-bind-add">{p('add')}</Btn></Row>
        {list.length ? (
          <table className="c11-tbl" data-testid="f71-bind-table" aria-label={p('caption')}>
            <thead><tr><th>{p('c_trigger')}</th><th>{p('c_where')}</th><th>{p('c_script')}</th><th>{p('c_mode')}</th><th>{p('c_state')}</th><th>{p('c_actions')}</th></tr></thead>
            <tbody>{list.map(b => {
              const st = rowState(b, lib) as string, last = runs[b.id];
              return (
                <Fragment key={b.id}>
                  <tr data-testid={'f71-bind-' + b.id} data-state={st}>
                    <td>{trig(b)}</td><td>{where(b)}</td><td className="c11-mono">{scriptName(b)}</td><td>{p('m_' + b.mode)}</td>
                    <td><Chip kind={STATE_KIND[st]} testid={'f71-bind-state-' + b.id}>{st === 'missing' ? '⚠ ' : st === 'on' ? '✓ ' : '— '}{p('s_' + st)}</Chip></td>
                    <td><Row>
                      {st === 'missing' ? <Btn disabled={!editable} onClick={() => open({ ...b, script: '' })} testid={'f71-bind-fix-' + b.id}>{p('fix')}</Btn>
                        : <><Btn disabled={!editable} onClick={() => open(b)} testid={'f71-bind-edit-' + b.id}>{p('edit')}</Btn><Btn disabled={!editable || !!testing} onClick={() => runTest(b)} testid={'f71-bind-test-' + b.id}>{p('test_run')}</Btn></>}
                    </Row></td>
                  </tr>
                  {last && last.exit === 2 ? <tr><td colSpan={6}><Callout kind="warn" testid={'f71-bind-failed-' + b.id}>{lead(p('last_failed', { x: last.exit, m: last.message || '' }))}</Callout></td></tr> : null}
                </Fragment>);
            })}</tbody>
          </table>)
          : (
            <div data-testid="f71-bind-empty">
              <Callout kind="info">{lead(p('empty'))}</Callout>
              <Row><Btn kind="primary" disabled={!editable} onClick={() => open(newBinding({ script: '' }), true)} testid="f71-bind-add2">{p('add')}</Btn><button type="button" className="c11-note" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={openLibrary} data-testid="f71-bind-lib">{p('open_lib')}</button></Row>
            </div>)}
      </Sec>

      {logRows.length ? (
        <Sec title={p('log_title')} testid="f71-bind-log">
          <ul className="c11-list">{logRows.map(r => <li key={r.id} className="c11-note" data-exit={r.exit}>{p('log_row', { at: r.at, n: (list.find(b => b.id === r.id) || { name: '' }).name || r.id, x: r.exit, m: r.message || '' })}</li>)}</ul>
        </Sec>) : null}

      {testing ? <Sec testid="f71-bind-loading"><span role="status">{p('tr_loading', { s: scriptName(testing) })}</span><div className="c11-prog" aria-hidden="true"><i /></div><div className="c11-skel" style={{ width: '80%' }} /><div className="c11-skel" style={{ width: '55%' }} /></Sec> : null}
      {test ? (
        <Sec title={p('tr_title', { s: test.missing || !test.script ? '-' : test.script.name })} testid="f71-bind-test-result" right={<Btn onClick={() => setTest(null)}>{p('cancel')}</Btn>}>
          <div className="c11-note" data-testid="f71-bind-test-ctx">{p('tr_ctx', { c: Object.entries({ ...(test.ctx || {}), project: proj }).filter(([, v]) => v).map(([k, v]) => k + '=' + v).join(', ') })}</div>
          {test.missing ? <div className="c11-note">{p('v_script_missing')}</div>
            : test.exit === 2 ? <Callout kind="bad" testid="f71-bind-test-failed">{lead(p('tr_failed', { x: test.exit, m: test.message }))}</Callout>
              : test.changed && test.rows ? <><div className="c11-note">{p('tr_rows', { n: test.changed })}</div>{rowsOf(test.rows)}</> : <div className="c11-note" data-testid="f71-bind-test-none">{p('tr_none')}</div>}
        </Sec>) : null}

      {queue.length ? (
        <Sec title={p('pend_title', { n: queue.length })} testid="f71-bind-pending">
          {queue.map(q => (
            <div key={q.id} data-testid={'f71-bind-pend-' + q.id}>
              <Row><b>{p('pend_for', { s: q.script, t: p('t_' + q.trigger) })}</b><span className="c11-grow" /><Btn kind="primary" onClick={() => accept(q)} testid={'f71-bind-accept-' + q.id}>{p('accept')}</Btn><Btn onClick={() => dropPending(q.id)} testid={'f71-bind-reject-' + q.id}>{p('reject')}</Btn></Row>
              {rowsOf(q.rows)}
            </div>))}
        </Sec>) : null}

      {draft ? (
        <Sec title={p(isNew ? 'form_new' : 'form_edit')} testid="f71-bind-form" right={<Chip kind="na">{p('assumed')}</Chip>}>
          <div className="c11-form"><div>
            <label className="c11-lab"><span>{p('f_trigger')}</span>
              <select value={draft.trigger} onChange={e => setTrigger(e.target.value)} data-testid="f71-bind-trigger">{(TRIGGERS as string[]).map(x => <option key={x} value={x} disabled={!canBindTo(x, role)}>{p('t_' + x)}</option>)}</select></label>
            {whereKind(draft.trigger) === 'project' ? (
              <label className="c11-lab"><span>{p('f_where')}</span>
                <select value={draft.where} onChange={e => upd({ where: e.target.value })} data-testid="f71-bind-where"><option value="">{p('w_any_plan')}</option><option value={'project:' + proj}>{p('w_project', { n: proj })}</option></select></label>) : null}
            {whereKind(draft.trigger) === 'window' ? (
              <label className="c11-lab"><span>{p('f_where')}</span>
                <select value={draft.where} onChange={e => upd({ where: e.target.value })} data-testid="f71-bind-where"><option value="">{p('w_any_window')}</option>{feats.map(f => <option key={f.id} value={'window:' + f.id}>{p('w_window', { id: f.id, name: f.name })}</option>)}</select></label>) : null}
            {draft.trigger === 'menu' ? (
              <>
                <label className="c11-lab"><span>{p('f_menu')}</span>
                  <select value={draft.where} onChange={e => upd({ where: e.target.value })} data-testid="f71-bind-where">{(MENU_GROUPS as string[]).map(g => <option key={g} value={g}>{p('g_' + g)}</option>)}</select></label>
                <label className="c11-lab"><span>{p('f_label')}</span><input type="text" value={draft.arg} onChange={e => upd({ arg: e.target.value })} data-testid="f71-bind-label" /></label>
              </>) : null}
            {draft.trigger === 'key' ? <label className="c11-lab"><span>{p('f_key')}</span><input type="text" value={draft.arg} placeholder={p('f_key_ph')} onChange={e => upd({ arg: e.target.value })} data-testid="f71-bind-key" /></label> : null}
            <label className="c11-lab"><span>{p('f_script')}</span>
              <select value={draft.script} onChange={e => upd({ script: e.target.value })} data-testid="f71-bind-script"><option value="">{p('f_pick')}</option>{lib.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </div><div>
            <div className="c11-lab"><span>{p('f_mode')}</span>
              <span className="c11-seg" role="radiogroup" aria-label={p('f_mode')} data-testid="f71-bind-mode">{(MODES as string[]).map(m => <label key={m}><input type="radio" name="f71-bind-mode" value={m} checked={draft.mode === m} disabled={m === 'silent' && silentOff && draft.mode !== 'silent'} onChange={() => upd({ mode: m })} data-testid={'f71-bind-mode-' + m} />{p('m_' + m)}</label>)}</span></div>
            {silentOff ? <div className="c11-note" data-testid="f71-bind-silent-note">{p('silent_off')}</div> : null}
            <Check checked={draft.enabled} onChange={v => upd({ enabled: v })} label={p('f_enabled')} sub={p('f_enabled_note')} testid="f71-bind-enabled" />
            <Check checked off label={p('f_loop')} sub={p('f_loop_note')} testid="f71-bind-noloop" />
          </div></div>
          {probs.map(x => <Callout key={x.code} kind="bad" testid={'f71-bind-err-' + x.code}>{lead(probMsg(x))}</Callout>)}
          {!draft.script ? <div className="c11-note" data-testid="f71-bind-pick-note">{p('tr_pick')}</div> : null}
          <Row><Btn kind="primary" disabled={!!probs.length} onClick={commit} testid="f71-bind-save">{p('save')}</Btn><Btn onClick={() => setDraft(null)} testid="f71-bind-cancel">{p('cancel')}</Btn>
            <Btn onClick={() => runTest(draft)} disabled={!draft.script || !!testing} testid="f71-bind-test-draft">{p('test_run')}</Btn>
            {!isNew ? <><span className="c11-grow" /><Btn kind="danger" onClick={remove} disabled={!editable} testid="f71-bind-delete">{p('delete')}</Btn></> : null}</Row>
        </Sec>) : null}
    </div>
  );
}
