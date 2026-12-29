// F99 General Report (board S-02): the spend report builder. The controls make the script lines PROJSETSPENDREP* / PROJMAKESPENDREP*, one script session runs
// them (logic/generalReport.js) and the table comes back as the current document; the window shows it, opens it in the F70 document sheet and exports it.
// "General report" and "spend report" are one engine feature, so this one window covers both.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Chip, Btn, Sec, Callout, lead, Check, download, useRev, f70Get, f70Set } from './c07kit.tsx';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/sreport.json' with { type: 'json' };
import * as G from '../logic/generalReport.js';
import { docTable, exportDoc } from '../logic/docSheets.js';
addStrings(S);

type PickValue = 'all' | 'none' | string[];
type TFunc = (k: string, v?: Record<string, unknown>) => string;

interface ReportDef {
  kind: string;
  structure: string;
  codes: string;
  unit: string;
  cumulative: boolean;
  plan: boolean;
  actual: boolean;
  range: boolean;
  from: string;
  to: string;
  mats: PickValue;
  costs: PickValue;
  common: string[];
  resField: string;
  delBlankRow: boolean;
  delBlankCol: boolean;
  userFields: boolean;
}

interface ReportDoc {
  code: string;
  [k: string]: unknown;
}

interface BuildResult {
  ok: boolean;
  error?: string;
  doc?: ReportDoc;
  plan?: string;
  warnings?: string[];
}

interface F99Project {
  name: string;
  key?: string;
  activities: unknown[];
  resources?: Array<{ id: string }>;
  ext?: {
    F59?: { materials?: Array<{ code: string }> };
    F32?: { components?: Array<{ id: string | number; code: string }> };
    F49?: { fields?: Array<{ type: string }> };
  };
}

interface F99Api {
  t: TFunc;
  project: () => F99Project | null;
  role?: () => string;
  engine: () => unknown;
  cpm: () => { makespan?: number } | null | undefined;
  ext: (id: string) => unknown;
  setExt: (id: string, val: unknown, label?: string) => unknown;
  toast: (msg: string) => void;
  open: (win: string, props?: Record<string, unknown>) => void;
  on?: (ev: string, fn: () => void) => () => void;
  app: { state: { startDate?: string }; [k: string]: unknown };
  [k: string]: unknown;
}

const SHOW_ROWS = 200;
const num = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : String(v ?? ''));
const mode = (v: PickValue) => (v === 'all' ? 'all' : Array.isArray(v) ? 'chosen' : 'none');

interface PickProps {
  t: TFunc;
  label: string;
  value: PickValue;
  codes: string[];
  onChange: (v: PickValue) => void;
  off: boolean;
  offWhy: string;
  id: string;
}

/** All / None / Chosen... for materials and cost components; off with a reason when the project defines none */
function Pick({ t, label, value, codes, onChange, off, offWhy, id }: PickProps) {
  return (
    <div className="c7-lab pick" data-testid={'gr-' + id}><span>{label}</span>
      <span className="c7-seg" role="radiogroup" aria-label={label}>
        {([['all', t('all')], ['none', t('none')], ['chosen', t('chosen')]] as Array<[string, string]>).map(([m, l]) => (
          <label key={m}><input type="radio" name={'gr-' + id} disabled={off} checked={mode(value) === m} onChange={() => onChange(m === 'all' ? 'all' : m === 'none' ? 'none' : [])} data-testid={'gr-' + id + '-' + m} />{l}</label>))}
      </span>
      {off ? <span className="c7-note" data-testid={'gr-' + id + '-why'}>{offWhy}</span> : null}
      {Array.isArray(value) ? <span className="c7-row">{codes.map(c => <Check key={c} checked={value.includes(c)} onChange={(on: boolean) => onChange(on ? [...value, c] : value.filter(x => x !== c))} label={c} testid={'gr-' + id + '-c-' + c} />)}</span> : null}
    </div>
  );
}

export default function F99Window({ api }: { api: F99Api }) {
  const t = useCallback<TFunc>((k, v) => api.t('ws.s2.' + k, v), [api]);
  useRev(api);
  const project = api.project(), role = api.role ? api.role() : 'admin', locked = !G.canBuild(role);
  const [def, setDef] = useState<ReportDef>(() => G.defaults() as ReportDef);
  const [res, setRes] = useState<BuildResult | null>(null);
  const [busy, setBusy] = useState(false);
  const structRef = useRef<HTMLSelectElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!project) return <div className="c7" data-testid="gr"><div className="c7-body"><div className="c7-sec" data-testid="gr-noproject">{t('no_project')}</div></div></div>;

  const set = (patch: Partial<ReportDef>) => setDef(d => ({ ...d, ...patch }));
  const structs = G.structuresOf(project, def.kind) as Array<{ code: string; label: string }>;
  const unbound = G.unboundMakers() as string[];
  const mats = ((project.ext && project.ext.F59 && project.ext.F59.materials) || []).map(m => m.code);
  const costs = ((project.ext && project.ext.F32 && project.ext.F32.components) || []).filter(c => String(c.id).startsWith('sp_')).map(c => c.code);
  const resIds = (project.resources || []).map(r => r.id);
  const ufNum = ((project.ext && project.ext.F49 && project.ext.F49.fields) || []).filter(f => f.type === 'number').length;
  const problem: string | null = G.problem(def, project), script = (G.scriptLines(def, project) as string[]).join('\n');
  const err = res && !res.ok ? res : null;

  const build = () => {
    setBusy(true); setRes(null);
    // let the loading line paint first: a large plan takes a moment. ponytail: Stop cancels this queued build; a build already running is one synchronous engine call, so it cannot be interrupted (a worker would)
    timer.current = setTimeout(() => {
      const r = G.buildReport(def, { E: api.engine(), project, startDate: api.app.state.startDate, role, user: 'me' }) as BuildResult;
      setRes(r); setBusy(false);
      if (!r.ok && /structure/.test(r.error || '') && structRef.current) structRef.current.focus();
    }, 30);
  };
  const stop = () => { if (timer.current) clearTimeout(timer.current); setBusy(false); };
  const copy = () => { try { navigator.clipboard.writeText(script + '\n').then(() => api.toast(t('copied')), () => api.toast(t('copy_fail'))); } catch { api.toast(t('copy_fail')); } };
  const openDoc = () => { if (!(res && res.ok && res.doc)) { api.open('F70', { tab: 'doc' }); return; } const ext = f70Get(api as never); f70Set(api as never, { docs: [res.doc, ...ext.docs.filter((d) => (d as ReportDoc).code !== res.doc!.code)] }, t('doc_label')); api.toast(t('doc_opened', { code: res.doc.code })); api.open('F70', { tab: 'doc' }); };
  const saved: ReportDoc | null = G.savedReport(f70Get(api as never).docs), shown = res && res.ok && res.doc ? res.doc : locked ? saved : null;
  const exp = (fmt: string, ext: string) => { if (!shown) return; download(api, shown.code + '.' + ext, toBytes(exportDoc(shown, fmt)) as unknown as BlobPart); };
  const nPeriods = G.periodCount(def.unit, api.app.state.startDate, (api.cpm() || {}).makespan);
  const tb = (res && res.ok && res.doc ? docTable(res.doc) : null) as { cols: string[]; rows: unknown[][] } | null;
  const groups = (tb ? G.headerGroups(tb.cols) : []) as Array<{ group: string; fields: string[] }>;
  const kinds = (tb ? G.rowKinds(project, tb.rows) : []) as string[];
  // a department report follows an OBS, so the picker lists only those; the open project has one code, which is filled in
  const pickKind = (kind: string) => setDef(d => {
    const own = G.structuresOf(project, kind) as Array<{ code: string }>;
    return { ...d, kind, structure: own.some(x => x.code === d.structure) ? d.structure : (own[0] || {}).code || d.structure, codes: kind === 'proj' ? project.key || '' : kind === d.kind ? d.codes : '' };
  });
  const codesKey = 'codes_' + def.kind;
  const hint = def.kind === 'res' ? resIds : def.kind === 'mat' ? mats : [];
  const dis = locked || busy;

  const noFile = !shown;
  const actionsRow = (
    <div className="c7-row" data-testid="gr-actions"><span className="c7-note">{t('open_export')}</span>
      <Btn onClick={openDoc} disabled={noFile} data-testid="gr-open-doc">{t('open_doc')}</Btn>
      <Btn onClick={() => exp('xlsx', 'xlsx')} disabled={noFile} data-testid="gr-ex-xlsx">{t('ex_xlsx')}</Btn>
      <Btn onClick={() => exp('html', 'html')} disabled={noFile} data-testid="gr-ex-html">{t('ex_html')}</Btn>
      <Btn onClick={() => exp('json', 'json')} disabled={noFile} data-testid="gr-ex-json">{t('ex_json')}</Btn>
      <Btn onClick={() => exp('csv', 'csv')} disabled={noFile} data-testid="gr-ex-csv">{t('ex_csv')}</Btn>
      {locked && !res ? <span className="c7-note" data-testid={saved ? 'gr-saved' : 'gr-nosaved'}>{saved ? t('saved_doc', { code: saved.code }) : t('no_saved')}</span> : null}</div>);

  return (
    <div className="c7" data-testid="gr">
      <div className="c7-head">
        <span className="c7-title">{t('title')}</span><span className="c7-sub">{t('sub')}</span><span className="c7-grow" />
        <Chip kind="na" testid="gr-project">{project.name}</Chip>
        <Btn onClick={copy} data-testid="gr-copy">{t('copy_script')}</Btn>
        <Btn kind="primary" onClick={build} disabled={dis || !!problem} title={locked ? t('locked') : problem ? t('err_' + problem) : undefined} data-testid="gr-build">{t('build')}</Btn>
      </div>
      <div className="c7-split" style={{ gridTemplateColumns: '300px 1fr' }}>
        <div className="c7-side" style={{ gap: 10 }}>
          {locked ? <Callout kind="warn lock" testid="gr-lock">{lead(t('locked'))} <Chip kind="na">{t('assumed')}</Chip></Callout> : null}
          <fieldset className="c7-sec" disabled={dis} style={{ margin: 0 }}>
            <h4>{t('report_on')}</h4>
            <label className="c7-lab">
              <select value={def.kind} onChange={e => pickKind(e.target.value)} aria-label={t('kind')} data-testid="gr-kind">
                {(G.KINDS as string[]).map(k => <option key={k} value={k}>{t('kind_' + k)}</option>)}
                {unbound.length ? <optgroup label={t('grp_unbound')}>{unbound.map(n => <option key={n} value={'x:' + n} disabled>{n}</option>)}</optgroup> : null}
              </select></label>
            {def.kind === 'struct' || def.kind === 'phase' || def.kind === 'dept'
              ? <label className="c7-lab">{t('structure')}
                <select ref={structRef} value={def.structure} onChange={e => set({ structure: e.target.value })} data-testid="gr-structure">
                  {structs.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}</select></label> : null}
            {def.kind !== 'struct'
              ? <label className="c7-lab">{t(codesKey)}
                <input type="text" value={def.codes} placeholder={t('codes_ph')} onChange={e => set({ codes: e.target.value })} data-testid="gr-codes" />
                {hint.length ? <span className="c7-note">{hint.join(', ')}</span> : null}</label> : null}
            {unbound.length ? <div className="c7-note" data-testid="gr-unbound"><Chip kind="na">{t('unbound')}</Chip> {t('unbound_n', { n: unbound.length, names: unbound.slice(0, 6).join(', ') + (unbound.length > 6 ? ', ...' : '') })} {t('unbound_why')}</div> : null}
          </fieldset>
          <fieldset className="c7-sec" disabled={dis} style={{ margin: 0 }}>
            <h4>{t('period')}<Chip kind="na" testid="gr-assumed-values">{t('assumed_values')}</Chip></h4>
            <div className="c7-lab">
              <span className="c7-seg" role="radiogroup" aria-label={t('period')}>
                {(G.PERIODS as string[]).map(p => <label key={p}><input type="radio" name="gr-period" checked={def.unit === p} onChange={() => set({ unit: p })} data-testid={'gr-period-' + p} />{t('p_' + p)}</label>)}
              </span></div>
            <Check checked={def.cumulative} onChange={(v: boolean) => set({ cumulative: v })} label={t('cumulative')} sub={t('cumulative_sub')} testid="gr-cum" />
            <Check checked={def.plan} onChange={(v: boolean) => set({ plan: v })} label={t('plan')} sub={t('plan_sub')} testid="gr-plan" />
            <Check checked={def.actual} onChange={(v: boolean) => set({ actual: v })} label={t('actual')} sub={t('actual_sub')} testid="gr-actual" />
            <Check checked={def.range} onChange={(v: boolean) => set({ range: v })} label={t('range')} sub={t('range_sub')} testid="gr-range" />
            {def.range ? <div className="c7-row">
              <label className="c7-lab">{t('from')}<input type="date" value={def.from} max={def.to || undefined} onChange={e => set({ from: e.target.value })} data-testid="gr-from" /></label>
              <label className="c7-lab">{t('to')}<input type="date" value={def.to} min={def.from || undefined} onChange={e => set({ to: e.target.value })} data-testid="gr-to" /></label></div> : null}
          </fieldset>
          <fieldset className="c7-sec" disabled={dis} style={{ margin: 0 }}>
            <h4>{t('columns')}</h4>
            <Pick t={t} id="mats" label={t('materials')} value={def.mats} codes={mats} onChange={v => set({ mats: v })} off={!mats.length} offWhy={t('no_mats')} />
            <Pick t={t} id="costs" label={t('costs')} value={def.costs} codes={costs} onChange={v => set({ costs: v })} off={!costs.length} offWhy={t('no_costs')} />
            <div className="c7-lab" data-testid="gr-common">{t('general')}
              {(G.COMMON_FIELDS as string[]).map(f => <Check key={f} checked={def.common.includes(f)} onChange={(on: boolean) => set({ common: on ? [...def.common, f] : def.common.filter(x => x !== f) })} label={f} testid={'gr-field-' + f} />)}</div>
            <label className="c7-lab inl">{t('per_res')}
              <select value={def.resField} onChange={e => set({ resField: e.target.value })} data-testid="gr-resfield">
                <option value="">{t('pr_none')}</option>{(G.COMMON_FIELDS as string[]).map(f => <option key={f} value={f}>{f}</option>)}</select></label>
          </fieldset>
          <fieldset className="c7-sec" disabled={dis} style={{ margin: 0 }}>
            <h4>{t('blank')}</h4>
            <Check checked={def.delBlankRow} onChange={(v: boolean) => set({ delBlankRow: v })} label={t('del_rows')} testid="gr-delrow" />
            <Check checked={def.delBlankCol} onChange={(v: boolean) => set({ delBlankCol: v })} label={t('del_cols')} testid="gr-delcol" />
          </fieldset>
          <fieldset className="c7-sec" disabled={dis} style={{ margin: 0 }}>
            <h4>{t('uf_h')}</h4>
            <Check checked={def.userFields && ufNum > 0} off={!ufNum} onChange={(v: boolean) => set({ userFields: v })} label={t('userfields')} sub={t('userfields_sub')} testid="gr-userfields" />
            <div className="c7-note" data-testid="gr-userfields-why">{ufNum ? t('userfields_rec', { n: ufNum }) : t('userfields_none')}</div>
          </fieldset>
        </div>
        <div className="c7-main">
          {problem ? <Callout kind="warn" testid="gr-problem">{lead(t('err_' + problem))} <span className="c7-note">{t('off_until')}</span></Callout> : null}
          {busy ? <div className="c7-sec" role="status" aria-live="polite" data-testid="gr-loading">{t('building', { name: project.name, n: project.activities.length.toLocaleString('en-GB') })}
            <progress className="c7-prog" aria-label={t('build')} />
            <div className="c7-row"><span className="c7-note">{nPeriods ? t('building_sub_n', { n: nPeriods }) : t('building_sub')}</span><Btn onClick={stop} data-testid="gr-stop">{t('stop')}</Btn></div></div> : null}
          {locked && !tb ? <Sec title={t('preview')} testid="gr-locked-actions">{actionsRow}</Sec> : null}
          {err ? <Callout kind="bad" testid="gr-error"><b>{t('err_engine')}</b> <span className="c7-mono">{err.error}</span><div className="c7-note">{t('err_engine_note')}</div></Callout> : null}
          {tb && res && res.ok && res.doc ? (
            <Sec title={t('preview')} testid="gr-result" right={<span className="c7-row"><Chip kind="good" testid="gr-built">{'✓ ' + t('built') + ' ' + res.doc.code}</Chip>
              <Chip kind="na">{t('rows_cols', { rows: tb.rows.length })}</Chip><Chip kind="na">{t('vcols', { n: tb.cols.length - 2 })}</Chip><Chip kind="info">{t('plan_on', { plan: (res.plan || '').toUpperCase() })}</Chip></span>}>
              {actionsRow}
              {res.warnings && res.warnings.length ? <div className="c7-note" data-testid="gr-warnings"><b>{t('warnings')}</b> {res.warnings.join(' · ')}</div> : null}
              {tb.rows.length ? (
                <div className="c7-scroll" style={{ maxHeight: 'none' }}>
                  <table className="c7-tbl" data-testid="gr-preview"><caption className="c7-vh">{t('preview_cap', { unit: t('p_' + def.unit), name: project.name })}</caption>
                    <thead>
                      {groups.some(g => g.group) ? <tr><th scope="col" colSpan={2} />{groups.map((g, i) => <th key={i} scope="colgroup" colSpan={g.fields.length}>{G.periodLabel(g.group)}</th>)}</tr> : null}
                      <tr><th scope="col">{tb.cols[0]}</th><th scope="col">{tb.cols[1]}</th>{groups.flatMap((g, i) => g.fields.map((f, j) => <th key={i + '.' + j} scope="col" className="n">{f}</th>))}</tr>
                    </thead>
                    <tbody>{tb.rows.slice(0, SHOW_ROWS).map((r, i) => <tr key={i} className={kinds[i]}><td className="c7-mono">{String(r[0] ?? '')}</td><td>{kinds[i] === 'res' ? '↳ ' : ''}{String(r[1] ?? '')}</td>{r.slice(2).map((v, j) => <td key={j} className="n">{num(v)}</td>)}</tr>)}</tbody>
                  </table></div>
              ) : <div className="c7-note" data-testid="gr-empty">{t('empty_rows')}</div>}
              {tb.rows.length ? <div className="c7-note" data-testid="gr-foot">{t('foot', { col: tb.cols.find(c => /^_\d\d_\d\d_\d\d_/.test(c)) || '_MM_DD_YY_<field>' })}</div> : null}
              {tb.rows.length > SHOW_ROWS ? <div className="c7-note">{t('preview_more', { n: SHOW_ROWS, m: tb.rows.length })}</div> : null}
            </Sec>) : null}
          <details className="c7-sec" open data-testid="gr-script-sec">
            <summary className="c7-sum">{t('script_h')}<Chip kind="na">{t('assumed_syntax')}</Chip></summary>
            <div className="c7-code lt" data-testid="gr-script">{script}</div>
            <div className="c7-note" data-testid="gr-script-note">{t('script_n', { code: def.structure })} <Chip kind="na">{t('assumed')}</Chip></div>
          </details>
        </div>
      </div>
    </div>
  );
}

const toBytes = (x: string | Uint8Array): Uint8Array => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
