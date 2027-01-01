// F194 Schedule generator (Intelligent Scheduling S3, docs/roadmap/intelligent-scheduling.md; boards IS07 wizard and IS08 preview, the library tabs
// in F194Parts.tsx). The library (methodologies, zone sets, scope sets, templates, options) is kept on the project (api.setExt('F194')); the scope is
// the BoQ saved by BoQ to zones (F186). Generate writes the schedule with api.commit (one undo step, one full CPM); nothing is written while a cycle
// stands. Deep link: openFeature('F194', { tab, token }). Logic: analysis/gen/.
import React, { useState, useEffect, useMemo } from 'react';
import './genBoard.css';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/gen.json' with { type: 'json' };
import wstrings from '../../i18n/ws/genw.json' with { type: 'json' };
import { Sec, Btn, Chip, Check, Kpi, Tabs, useAppRev } from './c04kit.tsx';
import { generate } from '../../analysis/gen/generate.ts';
import { libraryOf, buildInput, checkTemplate, moveRule, treeOf, previewRows, cycleReport, writeGenerated, settingsOf } from '../../analysis/gen/template.ts';
import { MethodTab, ZonesTab, SetsTab, OptionsTab, RegenTab } from './F194Parts.tsx';
import { explainLink } from '../../analysis/gen/skedy.ts';

addStrings(strings); addStrings(wstrings);
const n0 = (v: unknown): string => (+(v as number) || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const STEPS = ['input', 'levels', 'options', 'preview'] as const;
const TABS = ['generate', 'regen', 'method', 'zones', 'sets', 'options'] as const;

type GenLibrary = ReturnType<typeof libraryOf>;
type GenTemplate = NonNullable<GenLibrary['templates']>[number];
type GenRule = GenTemplate['rules'][number];
type GenBoq = Parameters<typeof libraryOf>[1];

export interface F194Api {
  project: () => { activities: { gen?: { key?: string } }[]; [k: string]: unknown } | null;
  ext: (id: string) => unknown;
  setExt: (id: string, val: unknown, label: string) => { ok?: boolean; error?: string } | void;
  commit: (proj: unknown, label: string) => { ok?: boolean; error?: string } | void;
  open: (id: string) => void;
  [k: string]: unknown;
}

export interface F194WindowProps {
  api: F194Api;
  props?: { tab?: string; token?: unknown };
}

interface WizardProps {
  api: F194Api;
  lib: GenLibrary;
  boq: GenBoq;
  save: (next: GenLibrary, label: string) => void;
}

function Wizard({ api, lib, boq, save }: WizardProps) {
  const p = api.project();
  const [step, setStep] = useState<number>(0);
  const [tid, setTid] = useState<string>(() => ((lib.templates || [])[0] || { id: '' }).id || '');
  const [drop, setDrop] = useState<string[]>([]);
  const [msg, setMsg] = useState<string>('');
  const [why, setWhy] = useState<{ name: string; ok?: boolean; text?: string; error?: string } | null>(null);
  const t: GenTemplate | null = (lib.templates || []).find(x => x.id === tid) || (lib.templates || [])[0] || null;
  const putT = (next: GenTemplate) => save({ ...lib, templates: lib.templates.map(x => (x.id === next.id ? next : x)) }, tr('ws.genw.undo_tpl'));
  const newT = () => {
    const id = 't' + Date.now().toString(36), m = (lib.methodologies || [])[0];
    const nt: GenTemplate = { id, name: tr('ws.genw.t_new_name', { n: (lib.templates || []).length + 1 }), methodology: m ? m.id : '', rules: [...lib.zoneSets.map(z => ({ kind: 'zone' as const, set: z.id })), { kind: 'meth' as const, level: 2 }] };
    save({ ...lib, templates: [...(lib.templates || []), nt] }, tr('ws.genw.undo_tpl')); setTid(id);
  };
  const chk = t ? checkTemplate(t, lib) : { ok: false, errors: [tr('ws.genw.t_none')] };
  const input = useMemo(() => (t && chk.ok ? buildInput(lib, boq as never, t.id, { dropLinks: drop }) : null), [lib, boq, t, chk.ok, drop]);
  const g = useMemo(() => (input && !('error' in input && input.error) && step >= 1 ? generate(input as Parameters<typeof generate>[0]) : null), [input, step]);
  const already = !!(p && p.activities.some(a => a.gen && a.gen.key));
  const ruleName = (r: GenRule): string => (r.kind === 'zone' ? (lib.zoneSets.find(z => z.id === r.set) || { name: '' }).name || r.set || '' : r.level === 1 ? tr('ws.genw.r_groups') : tr('ws.genw.r_items'));
  const ruleKind = (r: GenRule): string => (r.kind === 'zone' ? tr('ws.genw.r_zone') : r.level === 1 ? tr('ws.genw.r_meth1') : tr('ws.genw.r_meth2'));
  // a new rule goes above the methodology items, which stay last (checkTemplate)
  const addRule = (v: string) => {
    if (!v || !t) return;
    const items = t.rules.filter(r => r.kind === 'meth' && r.level === 2), rest = t.rules.filter(r => !(r.kind === 'meth' && r.level === 2));
    putT({ ...t, rules: v === 'm2' ? [...rest, { kind: 'meth' as const, level: 2 }] : [...rest, v === 'm1' ? { kind: 'meth' as const, level: 1 } : { kind: 'zone' as const, set: v }, ...(items.length ? items : [{ kind: 'meth' as const, level: 2 }])] });
  };
  const unused = t ? lib.zoneSets.filter(z => !t.rules.some(r => r.kind === 'zone' && r.set === z.id)) : [];
  const write = () => {
    if (!p || !t || !g) return;
    const w = writeGenerated(p as never, g, { template: t.id, at: new Date().toISOString().slice(0, 10) });
    if (!w.ok) { setMsg(w.error || ''); return; }
    const r = api.commit(w.project, tr('ws.genw.undo_gen', { t: t.name, n: g.counts.leaves }));
    setMsg(r && r.ok ? tr('ws.genw.written', { n: g.counts.leaves, r: g.counts.links }) : tr('ws.genw.not_written', { e: (r && r.error) || '' }));
  };
  return (
    <div data-testid="f194-wizard">
      <ol className="c4-row" aria-label={tr('ws.genw.steps')} style={{ listStyle: 'none', padding: 0, margin: '0 0 8px' }}>
        {STEPS.map((s, i) => <li key={s}><Btn kind={(i === step ? 'primary' : '') + ' gen-step'} aria-current={i === step ? 'step' : undefined} disabled={i > 0 && !chk.ok} onClick={() => setStep(i)} data-testid={'f194-step-' + s}>{(i < step ? '✓ ' : (i + 1) + ' ') + tr('ws.genw.st_' + s)}</Btn></li>)}
      </ol>
      {step === 0 ? <Sec title={tr('ws.genw.st_input')} testid="f194-input">
        <div className="c4-row">
          <Kpi label={tr('ws.genw.scope')} value={boq ? tr('ws.genw.scope_v', { n: ((boq as { scope?: unknown[] }).scope || []).length, file: ((boq as { boq?: { file?: string } }).boq || {}).file || '' }) : tr('ws.genw.scope_none')} testid="f194-scope" />
          {!boq ? <Btn onClick={() => api.open('F186')} data-testid="f194-open-boq">{tr('ws.genw.open_boq')}</Btn> : null}
        </div>
        <div className="c4-row" style={{ flexWrap: 'wrap' }}>
          <label>{tr('ws.genw.template')} <select style={{ minWidth: '8rem' }} aria-label={tr('ws.genw.template')} value={t ? t.id : ''} onChange={e => setTid(e.target.value)} data-testid="f194-tpl">{(lib.templates || []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <Btn onClick={newT} data-testid="f194-tpl-new" disabled={!(lib.methodologies || []).length}>{tr('ws.genw.t_new')}</Btn>
          {t ? <><label>{tr('ws.genw.m_name')} <input type="text" aria-label={tr('ws.genw.m_name')} value={t.name} onChange={e => putT({ ...t, name: e.target.value })} /></label>
            <label>{tr('ws.genw.methodology')} <select aria-label={tr('ws.genw.methodology')} value={t.methodology} onChange={e => putT({ ...t, methodology: e.target.value })} data-testid="f194-tpl-meth">{lib.methodologies.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label></> : null}
        </div>
        {!(lib.methodologies || []).length ? <p>{tr('ws.genw.need_meth')}</p> : null}
        <p data-testid="f194-how">{tr('ws.genw.how')}</p>
      </Sec> : null}
      {step === 1 && t ? <div className="c4-row" style={{ alignItems: 'flex-start' }}>
        <Sec title={tr('ws.genw.st_levels')} testid="f194-levels">
          <table className="c4-tbl"><tbody>{t.rules.map((r, i) => <tr key={i} data-testid={'f194-rule-' + i}><td>L{i + 1}</td><td>{ruleName(r)}</td><td>{ruleKind(r)}</td>
            <td><Btn aria-label={tr('ws.genw.up')} title={tr('ws.genw.up')} onClick={() => putT(moveRule(t, i, -1))} data-testid={'f194-rule-up-' + i}>↑</Btn><Btn aria-label={tr('ws.genw.down')} title={tr('ws.genw.down')} onClick={() => putT(moveRule(t, i, 1))}>↓</Btn>
              <Btn aria-label={tr('ws.genw.del')} title={tr('ws.genw.del')} onClick={() => putT({ ...t, rules: t.rules.filter((_, j) => j !== i) })}>✕</Btn></td></tr>)}</tbody></table>
          <select aria-label={tr('ws.genw.r_new')} value="" data-testid="f194-rule-new" onChange={e => addRule(e.target.value)}>
            <option value="">{tr('ws.genw.r_new')}</option>{unused.map(z => <option key={z.id} value={z.id}>{tr('ws.genw.r_zone') + ': ' + z.name}</option>)}
            {!t.rules.some(r => r.kind === 'meth' && r.level === 1) ? <option value="m1">{tr('ws.genw.r_meth1')}</option> : null}
            {!t.rules.some(r => r.kind === 'meth' && r.level === 2) ? <option value="m2">{tr('ws.genw.r_meth2')}</option> : null}</select>
          {!chk.ok ? <div role="alert" data-testid="f194-tpl-errors"><ul>{chk.errors.map(e => <li key={e}>{e}</li>)}</ul></div> : null}
        </Sec>
        <Sec title={tr('ws.genw.tree')} testid="f194-tree">
          {g ? treeOf(g, { perLevel: 2 }).map((x, i) => <div key={i} style={{ paddingLeft: x.depth * 16 }}>{x.more ? tr('ws.genw.more', { n: x.more }) : x.text}</div>) : <p>{(input && 'error' in input && input.error) || ''}</p>}
        </Sec>
      </div> : null}
      {step === 2 && t ? <Sec title={tr('ws.genw.st_options')} testid="f194-opts">
        <Check checked={!!t.allowEmpty} label={tr('ws.genw.allow_empty')} sub={tr('ws.genw.allow_empty_sub')} onChange={v => putT({ ...t, allowEmpty: v })} testid="f194-allow-empty" />
        <p>{tr('ws.genw.opts_now', { h: settingsOf(lib).defaultHours, j: settingsOf(lib).nameJoiner })}</p>
      </Sec> : null}
      {step === 3 && g ? <Sec title={tr('ws.genw.st_preview')} testid="f194-preview">
        <div className="c4-row">
          {([['tasks', g.counts.tasks], ['leaf', g.counts.leaves], ['rel', g.counts.links], ['skipped', g.counts.skipped], ['relinks', g.counts.relinks], ['level', g.counts.maxLevel], ['dup', g.counts.duplicates], ['cycles', g.cycles.length]] as [string, number][]).map(([k, v]) => <Kpi key={k} label={tr('ws.genw.p_' + k)} value={n0(v)} testid={'f194-p-' + k} />)}
        </div>
        {g.cycles.length ? <div role="alert" data-testid="f194-cycles"><b>{tr('ws.genw.cyc', { n: g.cycles.length })}</b>
          {cycleReport(g).map((c, i) => <div key={i}><p>{c.names.join(' → ')}</p><p>{tr('ws.genw.cyc_by', { r: c.rules.join(', ') })}</p>
            {c.links.map(l => <Btn key={l.key} onClick={() => setDrop(d => [...d, l.key])} data-testid={'f194-drop-' + l.key}>{tr('ws.genw.cyc_drop', { a: l.from, b: l.to, t: l.type, o: l.origin })}</Btn>)}</div>)}</div> : null}
        {drop.length ? <p data-testid="f194-dropped">{tr('ws.genw.dropped', { n: drop.length })} <Btn onClick={() => setDrop([])}>{tr('ws.genw.undrop')}</Btn></p> : null}
        <table className="c4-tbl" data-testid="f194-rows"><thead><tr><th>{tr('ws.genw.c_task')}</th><th>{tr('ws.genw.c_path')}</th><th>{tr('ws.gen.f_qty')}</th><th>{tr('ws.gen.cost')}</th><th>{tr('ws.genw.c_in')}</th><th>{tr('ws.genw.c_origin')}</th></tr></thead>
          <tbody>{previewRows(g, 8).map(r => <tr key={r.key}><td>{r.name}</td><td>{r.path}</td><td>{n0(r.qty)}</td><td>{n0(Math.round(r.cost))}</td><td>{r.linksIn}</td><td>{r.origin ? <Btn title={tr('ws.genw.why')} onClick={() => { const l = g.links.find(x => x.to === r.key && x.origin === r.origin); setWhy(l && input ? { name: r.name, ...explainLink(input as never, g, l.key) } : null); }} data-testid={'f194-why-' + r.origin}>{tr('ws.genw.o_' + r.origin) + ' ' + r.type}</Btn> : '—'}</td></tr>)}</tbody></table>
        {why ? <p role="status" data-testid="f194-why">{why.name + ': ' + (why.ok ? why.text : why.error)}</p> : null}
        {g.warnings.length ? <ul data-testid="f194-warn">{g.warnings.map(w => <li key={w}>{w}</li>)}</ul> : null}
        <p>{already ? tr('ws.genw.already') : tr('ws.genw.writes')}</p>
      </Sec> : null}
      <div className="c4-row">
        <Btn disabled={step === 0} onClick={() => setStep(s => s - 1)} data-testid="f194-back">{tr('ws.genw.back')}</Btn>
        {step < 3 ? <Btn kind="primary" disabled={!chk.ok || (step === 0 && !boq)} onClick={() => setStep(s => s + 1)} data-testid="f194-next">{tr('ws.genw.next')}</Btn>
          : <Btn kind="primary" disabled={!g || !g.ok || already} onClick={write} data-testid="f194-generate">{tr('ws.genw.generate')}</Btn>}
        {!g || g.ok ? null : <Chip kind="bad">{tr('ws.genw.fix_first')}</Chip>}
        <span data-testid="f194-msg">{msg}</span>
      </div>
    </div>
  );
}

export default function F194Window({ api, props }: F194WindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project();
  const [tab, setTab] = useState<string>((props && props.tab) || 'generate');
  useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab, props && props.token]); // deep link
  const boq = ((p && api.ext('F186')) || null) as GenBoq, raw = (p && api.ext('F194')) || null;
  const lib = useMemo(() => libraryOf(raw as Parameters<typeof libraryOf>[0], boq), [raw, boq]);
  const [msg, setMsg] = useState<string>('');
  // zone sets taken from the BoQ unchanged are not stored twice: libraryOf adds them again on every read
  const save = (next: GenLibrary, label: string) => { const r = api.setExt('F194', { ...next, zoneSets: next.zoneSets.filter(z => !z.fromBoq) }, label); setMsg(!r || r.ok !== false ? label : tr('ws.gen.not_saved', { e: (r && r.error) || '' })); };
  if (!p) return <div className="c4-win gen-board" data-testid="f194"><p data-testid="f194-no-project">{tr('ws.gen.no_project')}</p></div>;
  return (
    <div className="c4-win gen-board" data-testid="f194">
      <Tabs value={tab} onChange={setTab} tabs={TABS.map(v => ({ v, label: tr('ws.genw.tab_' + v) }))} />
      {tab === 'generate' ? <Wizard api={api} lib={lib} boq={boq} save={save} /> : null}
      {tab === 'regen' ? <RegenTab api={api} lib={lib} boq={boq} /> : null}
      {tab === 'method' ? <MethodTab lib={lib} boq={boq} save={save} /> : null}
      {tab === 'zones' ? <ZonesTab lib={lib} boq={boq} save={save} /> : null}
      {tab === 'sets' ? <SetsTab api={api} lib={lib} boq={boq} save={save} /> : null}
      {tab === 'options' ? <OptionsTab lib={lib} save={save} /> : null}
      <p className="c4-note" data-testid="f194-saved">{msg}</p>
    </div>
  );
}
