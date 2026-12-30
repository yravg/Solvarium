// F48 Fragnet library, reference books and norm application. Three tabs: Fragnets (copy a phase as a fragnet, keep it in the user's library, insert it with
// a multiplier, code rules and validated tie-in links), Reference books (typed norm tables, import / export JSON and XLSX), Norm application (a productivity
// book applied to the assignments, diff preview, Accept / Reject). Every number and rule: logic/fragnets.js, logic/normBooks.js. Schedule changes go through
// api.commit (one undo step); the library and the books are per-user stored values (api.prefs).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { phases, copyPhaseAsProject } from '../logic/phaseOps.ts';
import * as FG from '../logic/fragnets.ts';
import * as NB from '../logic/normBooks.ts';
import * as LC from '../logic/linearChars.ts';
import {
  getEpccRulebook,
  loadRuleBookIntoProject,
  importRuleBookJson,
  exportRuleBookJson,
  recalcProjectNormDurations,
  type RulebookBundle,
} from '../logic/rulebookEngine.ts';
import {
  SourceBadge,
  ProductivityNormsPanel,
  WbsTemplatePanel,
  CreditBookPanel,
  RiskBookPanel,
  normalizeRulebookBooks,
  normalizeRulebookFragnets,
  buildF66PatchFromRiskTemplate,
} from './F48RuleBookPanels.tsx';
import { parsePredText } from '../../util/preds.ts';
import { saveProject } from './c05ui.tsx';
import { useAppRev, Chip, Btn, Sec, Check, Tabs, Txt, Sel, Num, saveText, saveXlsx, usePref, tp } from './c12kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const cell = { padding: '3px 6px' };
const field = { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11.5, color: 'var(--muted, #6B6B6B)', fontWeight: 600 };
const f2 = (x: any) => (x == null ? '—' : String(Math.round(x * 1000) / 1000));
const money = (x: any) => Math.round(x).toLocaleString('en-US');
const today = () => new Date().toISOString().slice(0, 10);
const pick = (accept: any, onText?: any, onBytes?: any) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => { const f = (i as any)!.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => (/\.xlsx$/i.test(f.name) ? onBytes(new Uint8Array((r as any).result)) : onText(String(r.result))); if (/\.xlsx$/i.test(f.name)) r.readAsArrayBuffer(f); else r.readAsText(f); }; i.click(); };

export default function F48Window({ api, props }: WinWindowProps) {
  const t = api.t, ro = api.role() === 'viewer';
  useAppRev(api);
  const project = api.project();
  const [tab, setTab] = React.useState((props && props.tab) || 'fragnets');
  const [lib, setLib] = usePref<any[]>((api as any), 'F48', 'fragnets', []);
  const [books, setBooks] = usePref<any[]>((api as any), 'F48', 'books', []);
  const [msg, setMsg] = React.useState<any>(null);
  const [rbBanner, setRbBanner] = React.useState<string>('');
  const say = (text: any, bad?: any) => setMsg({ text, bad: !!bad });

  React.useEffect(() => {
    const f48Ext = (project && project.ext && project.ext.F48) || null;
    if (!f48Ext) return;
    if (!books.length && Array.isArray(f48Ext.books) && f48Ext.books.length) {
      setBooks(normalizeRulebookBooks(f48Ext.books, project.name));
    }
    if (!lib.length && Array.isArray(f48Ext.fragnets) && f48Ext.fragnets.length) {
      setLib(normalizeRulebookFragnets(f48Ext.fragnets));
    }
  }, [project, books.length, lib.length, setBooks, setLib]);

  const applyBundle = (bundle: RulebookBundle, sourceName: string) => {
    const curProject = api.project();
    const res = loadRuleBookIntoProject(curProject, bundle);
    if (!res.ok) {
      say(res.errors.join('; ') || 'Rule Book validation failed.', true);
      return null;
    }
    let nextProject: Record<string, any> = res.project;
    if (res.state.riskTemplate) {
      nextProject = {
        ...nextProject,
        ext: {
          ...(nextProject.ext || {}),
          F66: buildF66PatchFromRiskTemplate(nextProject, res.state.riskTemplate),
        },
      };
    }
    const normBooks = normalizeRulebookBooks(res.state.books, curProject.name);
    const normFragnets = normalizeRulebookFragnets(res.state.fragnets);
    nextProject = {
      ...nextProject,
      ext: {
        ...(nextProject.ext || {}),
        F48: {
          ...((nextProject.ext && nextProject.ext.F48) || {}),
          books: normBooks,
          fragnets: normFragnets,
        },
      },
    };
    const commitRes = api.commit(nextProject, `Load Rule Book (${sourceName})`);
    if (commitRes && commitRes.ok === false) {
      say(String(commitRes.error || 'Could not commit Rule Book.'), true);
      return null;
    }
    setBooks(normBooks);
    setLib(normFragnets);
    const actCount = normFragnets.reduce((acc: number, f: any) => acc + (Array.isArray(f.items) ? f.items.length : 0), 0);
    const creditCount = Object.keys(res.state.creditRules || {}).length;
    const rangeCount = res.state.riskTemplate ? (res.state.riskTemplate.durationRanges || []).length : 0;
    const eventCount = res.state.riskTemplate ? (res.state.riskTemplate.riskEvents || []).length : 0;
    const summary = `${sourceName} loaded: ${normBooks.length} reference books, ${normFragnets.length} fragnets (${actCount} activities), ${creditCount} rules of credit, and risk template (${rangeCount} phase ranges, ${eventCount} risk events).`;
    setRbBanner(summary);
    setMsg(null);
    return { normBooks, normFragnets };
  };

  const loadEpccRuleBook = () => {
    const rb = getEpccRulebook();
    const out = applyBundle(rb, rb.name || 'EPCC Rule Book');
    if (out) setTab('books');
  };

  const importRuleBook = () => {
    pick(
      '.json,application/json',
      (text: string) => {
        const parsed = importRuleBookJson(text);
        if (!parsed.ok || !parsed.bundle) {
          say(parsed.errors.join('; ') || 'Invalid Rule Book JSON.', true);
          return;
        }
        applyBundle(parsed.bundle, parsed.bundle.name || 'Imported Rule Book');
      },
      () => say('Please choose a .json Rule Book file.', true),
    );
  };

  const exportRuleBook = () => {
    const curProject = api.project();
    const syncedProject = {
      ...curProject,
      ext: {
        ...(curProject.ext || {}),
        F48: {
          ...((curProject.ext && curProject.ext.F48) || {}),
          books,
          fragnets: lib,
        },
      },
    };
    const json = exportRuleBookJson(syncedProject);
    saveText(api, 'solvarium-rulebook.json', json, 'application/json');
    say('Exported Rule Book JSON (books, fragnets, credit rules, and risk template).');
  };

  const common = { api, t, ro, say, lib, setLib, books, setBooks, loadEpccRuleBook, importRuleBook, exportRuleBook };
  return (
    <div className="c4" data-testid="f48">
      <div className="c4-head">
        <span className="c4-title">{t('ws.c12.f48_title')}</span>
        <span className="c4-sub">{t('ws.c12.f48_sub')}</span>
        <span className="c4-grow" />
        <div className="f48-rb-actions">
          <Btn onClick={() => api.open('F187', { tab: '4d', planner: true })} data-testid="f48-open-4d-planner">
            Open 4D planner
          </Btn>
          <Btn kind="primary" onClick={loadEpccRuleBook} disabled={ro} data-testid="f48-load-epcc-head">
            Load EPCC Rule Book
          </Btn>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'fragnets', label: t('ws.c12.f48_tab_frag') }, { v: 'books', label: t('ws.c12.f48_tab_books') }, { v: 'norms', label: t('ws.c12.f48_tab_norms') }]} />
      {rbBanner ? <div className="f48-rb-banner" role="status" data-testid="f48-rulebook-banner"><span>{rbBanner}</span><Btn kind="link" onClick={() => setRbBanner('')} data-testid="f48-rulebook-banner-close">Dismiss</Btn></div> : null}
      {msg ? <div className={'c4-note ' + (msg.bad ? 'c4-bad' : 'c4-good')} style={{ padding: '6px 14px 0' }} role="status" data-testid={msg.bad ? 'f48-refuse' : 'f48-msg'}>{msg.text}</div> : null}
      <div className="c4-body">
        {tab === 'fragnets' ? <Fragnets {...common} /> : tab === 'books' ? <Books {...common} /> : <Norms {...common} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- fragnets
function Fragnets({ api, t, ro, say, lib, setLib }: any) {
  const project = api.project(), ph = React.useMemo(() => phases(project), [project]);
  const [phase, setPhase] = React.useState('');
  const [name, setName] = React.useState('');
  const [sel, setSel] = React.useState(lib[0] ? lib[0].id : '');
  const [o, setO] = React.useState({ mult: '1', prefix: '', suffix: '', from: '', repl: '', phase: '', after: '', before: '' });
  const set = (k: any) => (v: any) => setO((c: any) => ({ ...c, [k]: v }));
  const cur = lib.find((f: any) => f.id === sel) || null, ids = React.useMemo(() => new Set(project.activities.map((a: any) => a.id)), [project]);
  const pa = parsePredText(o.after, '', ids, ''), pb = parsePredText(o.before, '', ids, '');
  const plan = React.useMemo(() => (cur ? FG.planInsert(project, cur, { ...o, mult: o.mult, after: pa.links, before: pb.links }) : null), [project, cur, o.mult, o.prefix, o.suffix, o.from, o.repl, o.phase, o.after, o.before]);
  const tieA = cur ? FG.tieRows(o.after, ids, 'after', cur, o) : [], tieAfterN = tieA.length, tieList = cur ? [...tieA, ...FG.tieRows(o.before, ids, 'before', cur, o)] : [];
  const bad = plan ? [...plan.errors.map((e: any) => t('ws.c12.f48_e_' + e.code) + (e.detail ? ': ' + e.detail : '')), ...pa.errors, ...pb.errors] : [];
  const make = () => {
    const r = FG.makeFragnet(project, phase || (ph[0] && ph[0].path), { name: name.trim() || phase || (ph[0] && ph[0].path), at: today() });
    if (r.error) return say(r.error, true);
    const was = lib.find((f: any) => f.id === (r as any)!.fragnet.id);
    setLib((l: any) => FG.saveToLibrary(l, r.fragnet)); setSel((r as any)!.fragnet.id);
    say(t('ws.c12.f48_made', { name: (r as any)!.fragnet.name, n: (r as any)!.fragnet.count, d: (r as any)!.dropped.length, v: was ? was.version + 1 : 1 }));
  };
  const copyProject = () => {
    const path = phase || (ph[0] && ph[0].path), c = copyPhaseAsProject(project, path);
    if (c.error || !api.app.projApi) return say(c.error || t('ws.c12.f48_no_store'), true);
    Promise.resolve(api.app.projApi.createProject({ project: c.project, name: path, startDate: api.app.state.startDate, cutoff_date: api.app.state.startDate }))
      .then(() => say(t('ws.c12.f48_copy_project_done', { name: path, n: c.project.activities.length, d: c.dropped.length })))
      .catch((e: any) => say(String((e && e.message) || e), true));
  };
  const insert = () => {
    if (!plan || !plan.project || bad.length) return;
    const res = api.commit(plan.project, t('ws.c12.f48_commit', { name: cur.name, mult: o.mult }));
    if (res && res.ok === false) return say(res.error || t('ws.c12.f48_refused'), true);
    say(t('ws.c12.f48_inserted', { n: (plan as any)!.ids.length, k: o.mult || 1 }));
  };
  const importLib = () => pick('.json,application/json', (text: any) => {
    const r = FG.parseLibrary(text);
    if (r.problems.length) return say(r.problems.map((p: any) => t('ws.c12.f48_e_' + p.code) + (p.detail ? ': ' + p.detail : '')).join('; '), true);
    setLib((l: any) => r.fragnets.reduce((a: any, f?: any) => FG.saveToLibrary(a, f), l)); say(t('ws.c12.f48_imported', { n: r.fragnets.length }));
  }, () => say(t('ws.c12.f48_e_not_library'), true));
  return (
    <>
      <Sec title={t('ws.c12.f48_copy_title')} testid="f48-copy">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={field}>{t('ws.c12.f48_phase')}
            <Sel value={phase || (ph[0] ? ph[0].path : '')} onChange={setPhase} testid="f48-phase" options={ph.map((p: any) => ({ v: p.path, label: p.path + ' (' + p.count + ')' }))} />
          </label>
          <label style={field}>{t('ws.c12.f48_name')}<Txt value={name} onChange={setName} width={180} testid="f48-name" placeholder={phase || (ph[0] && ph[0].path) || ''} /></label>
          <Btn onClick={copyProject} disabled={ro || !ph.length} data-testid="f48-copy-project" {...tp(api, 'frag.copy_project')}>{t('ws.c12.f48_copy_project')}</Btn>
          <Btn kind="primary" onClick={make} disabled={ro || !ph.length} data-testid="f48-make" {...tp(api, 'frag.make')}>{t('ws.c12.f48_make', { n: (ph.find((p: any) => p.path === (phase || (ph[0] && ph[0].path))) || { count: 0 }).count })}</Btn>
          <span className="c4-grow" />
          <Btn onClick={() => saveText(api, 'fragnets.json', FG.libraryToJson(lib), 'application/json')} disabled={!lib.length} data-testid="f48-lib-export" {...tp(api, 'frag.export')}>{t('ws.c12.f48_lib_export')}</Btn>
          <Btn onClick={importLib} data-testid="f48-lib-import" {...tp(api, 'frag.import')}>{t('ws.c12.f48_lib_import')}</Btn>
        </div>
      </Sec>
      <Sec title={t('ws.c12.f48_library', { n: lib.length })} testid="f48-library">
        {!lib.length ? <div className="c4-muted">{t('ws.c12.f48_library_empty')}</div> : (
          <div className="f48-rb-scroll"><table className="c4-tbl"><thead><tr><th>{t('ws.c12.f48_name')}</th><th className="n">{t('ws.c12.f48_version')}</th><th className="n">{t('ws.c12.f48_items')}</th><th>Provenance</th><th>{t('ws.c12.f48_source')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{lib.map((f: any) => (
              <tr key={f.id} data-testid={'f48-frag-' + f.id} data-ctx="c12.frag" style={f.id === sel ? { background: 'var(--accent-soft)' } : undefined} onClick={() => setSel(f.id)} tabIndex={0} onKeyDown={keyActivate(() => setSel(f.id))}>
                <td><b>{f.name}</b> <span className="c4-muted c4-mono">{f.phase}</span></td><td className="n">v{f.version}</td>
                <td className="n">{f.count}{f.dropped ? <span className="c4-muted"> · {t('ws.c12.f48_dropped', { n: f.dropped })}</span> : null}</td>
                <td><SourceBadge sourceKind={f.sourceKind} sourceNote={f.sourceNote} /></td>
                <td className="c4-muted">{f.from}{f.at ? ' · ' + f.at : ''}</td>
                <td><Btn kind="link" onClick={(e: any) => { e.stopPropagation(); setLib((l: any) => FG.removeFromLibrary(l, f.id)); if (sel === f.id) setSel(''); }} disabled={ro} data-testid={'f48-del-' + f.id} {...tp(api, 'frag.remove')}>{t('ws.c12.f48_remove')}</Btn></td>
              </tr>))}</tbody></table></div>)}
      </Sec>
      {cur ? (
        <Sec title={t('ws.c12.f48_insert_title', { name: cur.name, v: cur.version })} testid="f48-insert" right={<Chip kind={bad.length ? 'bad' : 'good'} testid="f48-state">{bad.length ? t('ws.c12.f48_refused_n', { n: bad.length }) : t('ws.c12.f48_ready')}</Chip>}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
            <label style={field}>{t('ws.c12.f48_mult')}<Txt value={o.mult} onChange={set('mult')} width={90} testid="f48-mult" /></label>
            <label style={field}>{t('ws.c12.f48_prefix')}<Txt value={o.prefix} onChange={set('prefix')} width={90} testid="f48-prefix" /></label>
            <label style={field}>{t('ws.c12.f48_suffix')}<Txt value={o.suffix} onChange={set('suffix')} width={90} testid="f48-suffix" /></label>
            <label style={field}>{t('ws.c12.f48_from')}<Txt value={o.from} onChange={set('from')} width={90} testid="f48-from" /></label>
            <label style={field}>{t('ws.c12.f48_repl')}<Txt value={o.repl} onChange={set('repl')} width={90} testid="f48-repl" /></label>
            <label style={field}>{t('ws.c12.f48_wbs')}<Txt value={o.phase} onChange={set('phase')} width={150} testid="f48-wbs" placeholder={cur.name} /></label>
            <label style={field}>{t('ws.c12.f48_after')}<Txt value={o.after} onChange={set('after')} width={150} testid="f48-after" placeholder="A7, A8SS+2" /></label>
            <label style={field}>{t('ws.c12.f48_before')}<Txt value={o.before} onChange={set('before')} width={150} testid="f48-before" placeholder="A20" /></label>
          </div>
          {bad.length ? <ul style={{ margin: '8px 0 0', paddingLeft: 18 }} className="c4-bad" data-testid="f48-errors">{bad.map((b: any, i?: any) => <li key={i}>{b}</li>)}</ul> : null}
          {plan && plan.rows.length ? (
            <div className="f48-rb-scroll"><table className="c4-tbl" style={{ marginTop: 8 }} data-testid="f48-preview"><thead><tr><th>{t('ws.c12.f48_code')}</th><th>{t('ws.c12.f48_name')}</th><th>{t('ws.c12.f48_scale')}</th><th className="n">{t('ws.c12.f48_dur')}</th><th className="n">{t('ws.c12.f48_vol')}</th><th className="n">{t('ws.c12.f48_cost')}</th><th className="n">{t('ws.c12.f48_cons')}</th><th>Source</th></tr></thead>
              <tbody>{plan.rows.map((r: any) => {
                const srcItem = (cur.items || []).find((it: any) => it.id === r.from);
                return (
                <tr key={r.from} data-testid={'f48-row-' + r.from}>
                  <td className="c4-mono">{r.from} {'→'} <b>{r.to}</b></td><td>{r.name}</td>
                  <td><input type="checkbox" checked={r.scalable} disabled={ro} onChange={(e: any) => setLib((l: any) => l.map((f: any) => (f.id === cur.id ? FG.setScale(f, r.from, e.target.checked) : f)))} aria-label={t('ws.c12.f48_scale') + ' ' + r.from} data-testid={'f48-scale-' + r.from} {...tp(api, 'frag.scale')} /></td>
                  <td className="n">{r.dur[0]}{' → '}<b data-testid={'f48-dur-' + r.from}>{r.dur[1]}</b></td>
                  <td className="n">{r.vol[0] == null ? '—' : <>{f2(r.vol[0])}{' → '}<b data-testid={'f48-vol-' + r.from}>{f2(r.vol[1])}</b> {r.unit}</>}</td>
                  <td className="n">{r.cost[0] || r.cost[1] ? <>{money(r.cost[0])}{' → '}<b data-testid={'f48-cost-' + r.from}>{money(r.cost[1])}</b></> : '—'}</td>
                  <td className="n">{r.cons[0] || r.cons[1] ? <>{f2(r.cons[0])}{' → '}<b data-testid={'f48-cons-' + r.from}>{f2(r.cons[1])}</b></> : '—'}</td>
                  <td><SourceBadge sourceKind={(srcItem && srcItem.sourceKind) || cur.durationSourceKind || cur.sourceKind} sourceNote={(srcItem && srcItem.sourceNote) || cur.sourceNote} /></td>
                </tr>);
              })}
                <tr data-testid="f48-totals"><td colSpan={5}><b>{t('ws.c12.f48_tot')}</b></td><td className="n"><b data-testid="f48-tot-cost">{money((plan as any)!.totals.cost[0])}{' → '}{money((plan as any)!.totals.cost[1])}</b></td><td className="n"><b data-testid="f48-tot-cons">{f2((plan as any)!.totals.cons[0])}{' → '}{f2((plan as any)!.totals.cons[1])}</b></td><td /></tr></tbody></table></div>) : null}
          {tieList.length ? (
            <table className="c4-tbl" style={{ marginTop: 8 }} data-testid="f48-ties"><thead><tr><th>{t('ws.c12.f48_tie_side')}</th><th>{t('ws.c12.f48_tie_host')}</th><th>{t('ws.c12.f48_tie_link')}</th><th className="n">{t('ws.c12.f48_tie_lag')}</th><th>{t('ws.c12.f48_tie_item')}</th><th>{t('ws.c12.f48_tie_check')}</th></tr></thead>
              <tbody>{tieList.map((x: any, i?: any) => (
                <tr key={x.side + i} data-testid={'f48-tie-' + x.side + '-' + (i - (x.side === 'before' ? tieAfterN : 0))} data-ok={x.ok ? '1' : '0'}>
                  <td>{t('ws.c12.f48_tie_' + x.side)}</td><td className="c4-mono">{x.host || x.text}</td><td>{x.type || '—'}</td><td className="n">{x.ok ? x.lag : '—'}</td><td className="c4-mono">{x.items.join(', ') || '—'}</td>
                  <td>{x.ok ? <Chip kind="good">{t('ws.c12.f48_tie_ok')}</Chip> : <Chip kind="bad">{x.error}</Chip>}</td></tr>))}</tbody></table>) : null}
          <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
            <Btn kind="primary" onClick={insert} disabled={ro || !!bad.length || !plan || !plan.project} data-testid="f48-insert-go" {...tp(api, 'frag.insert')}>{t('ws.c12.f48_insert', { n: cur.count })}</Btn>
            <span className="c4-muted">{t('ws.c12.f48_insert_note')}</span>
          </div>
        </Sec>) : null}
    </>
  );
}

// ---------------------------------------------------------------- reference books
function Books({ api, t, ro, say, books, setBooks, loadEpccRuleBook, importRuleBook, exportRuleBook }: any) {
  const project = api.project();
  const [sel, setSel] = React.useState(books[0] ? books[0].id : '');
  const [nb, setNb] = React.useState({ code: '', kind: 'productivity' });
  React.useEffect(() => {
    if (books.length && !books.some((b: any) => b.id === sel)) setSel(books[0].id);
  }, [books, sel]);
  const cur = books.find((b: any) => b.id === sel) || null, probs = cur ? NB.validateBook(cur) : [];
  const upd = (fn: any) => setBooks((l: any) => l.map((b: any) => (b.id === sel ? fn(b) : b)));
  const row = (i: any, patch?: any) => upd((b: any) => ({ ...b, rows: b.rows.map((r: any, j?: any) => (j === i ? { ...r, ...patch } : r)) }));
  const merge = (list: any) => { setBooks((l: any) => [...l.filter((b: any) => !list.some((x: any) => x.id === b.id)), ...list]); if (list[0]) setSel(list[0].id); };
  const report = (r: any, ok?: any) => (r.problems.length ? say(r.problems.map((p: any) => t('ws.c12.f48_e_' + p.code) + (p.detail ? ': ' + p.detail : '')).join('; '), true) : (merge(r.books), say(t(ok, { n: r.books.length }))));
  const addNew = () => {
    const b = NB.isTyped(nb.kind) && nb.code.trim() ? (NB as any).bookFromProject(project, nb.kind, { code: nb.code.trim() }) : (NB as any).newBook({ code: nb.code, kind: nb.kind, organisation: '', rows: [{ key: nb.kind === 'productivity' || nb.kind === 'consumption' ? 'ZEM_EX' : 'KEY', value: 1, unit: '', note: '' }] });
    if (!b.code) return say(t('ws.c12.f48_e_no_code'), true);
    if (books.some((x: any) => x.id === b.id)) return say(t('ws.c12.f48_e_book_exists', { code: b.code }), true);
    merge([b]); setNb({ ...nb, code: '' }); say(t('ws.c12.f48_book_added', { code: b.code }));
  };
  const standard = () => { const s = NB.standardBooks(project).filter((b: any) => !books.some((x: any) => x.code === b.code)); merge(s); say(t('ws.c12.f48_standard_made', { n: s.length })); };
  const attached = cur && Array.isArray(cur.attached) && cur.attached.includes(project.name);
  const kindLabel = (k: any) => (NB.isTyped(k) ? api.t('ws.dt.t_' + k) : t('ws.c12.f48_kind_' + k));
  const typed = cur && NB.isTyped(cur.kind);
  const applyText = () => { const r = NB.applyTextBook(project, cur), n = (k: any) => r.rows.filter((x: any) => x.action === k).length; const c = r.problems.length ? null : api.commit(r.project, api.t('ws.dt.tb_label', { c: cur.code })); say(c && c.ok ? api.t('ws.dt.tb_done', { a: n('add'), u: n('update'), e: n('error') }) : t('ws.c12.f48_e_not_applicable'), !(c && c.ok)); };
  return (
    <>
      <Sec title={t('ws.c12.f48_books', { n: books.length })} testid="f48-books" right={<div className="f48-rb-actions">
        <Btn kind="primary" onClick={loadEpccRuleBook} disabled={ro} data-testid="f48-load-epcc">Load EPCC Rule Book</Btn>
        <Btn onClick={importRuleBook} disabled={ro} data-testid="f48-rb-import">Import Rule Book (.json)</Btn>
        <Btn onClick={exportRuleBook} disabled={!books.length} data-testid="f48-rb-export">Export Rule Book (.json)</Btn>
        <Btn onClick={standard} disabled={ro} data-testid="f48-standard" {...tp(api, 'book.standard')}>{t('ws.c12.f48_standard')}</Btn>
        <Btn onClick={() => pick('.json,.xlsx', (x: any) => report(NB.parseBooks(x), 'ws.c12.f48_imported_books'), (x: any) => report(NB.readBooksXlsx(x), 'ws.c12.f48_imported_books'))} disabled={ro} data-testid="f48-books-import" {...tp(api, 'book.import')}>{t('ws.c12.f48_import')}</Btn>
        <Btn onClick={() => saveText(api, 'reference-books.json', NB.booksToJson(books), 'application/json')} disabled={!books.length} data-testid="f48-books-json" {...tp(api, 'book.export_json')}>{t('ws.c12.f48_export_json')}</Btn>
        <Btn onClick={() => saveXlsx('reference-books.xlsx', NB.booksToSheets(books))} disabled={!books.length} data-testid="f48-books-xlsx" {...tp(api, 'book.export_xlsx')}>{t('ws.c12.f48_export_xlsx')}</Btn>
      </div>}>
        {!books.length ? <div className="c4-muted">{t('ws.c12.f48_books_empty')}</div> : (
          <div className="f48-rb-scroll"><table className="c4-tbl"><thead><tr><th>{t('ws.c12.f48_code')}</th><th>{t('ws.c12.f48_kind')}</th><th className="n">{t('ws.c12.f48_version')}</th><th>Source</th><th>{t('ws.c12.f48_org')}</th><th className="n">{t('ws.c12.f48_rows')}</th><th className="n">{t('ws.c12.f48_projects')}</th><th>{t('ws.c12.f48_attached')}</th></tr></thead>
            <tbody>{books.map((b: any) => (
              <tr key={b.id} data-testid={'f48-book-' + b.code} data-ctx="c12.book" style={b.id === sel ? { background: 'var(--accent-soft)' } : undefined} onClick={() => setSel(b.id)} tabIndex={0} onKeyDown={keyActivate(() => setSel(b.id))}>
                <td><b>{b.code}</b></td><td>{kindLabel(b.kind)}</td><td className="n">v{b.version}</td><td><SourceBadge sourceKind={b.sourceKind} sourceNote={b.sourceNote} /></td><td>{b.organisation}</td><td className="n">{b.rows.length}</td><td className="n" data-testid={'f48-book-projects-' + b.code}>{(b.attached || []).length}</td><td className="c4-muted">{(b.attached || []).join(', ') || '—'}</td>
              </tr>))}</tbody></table></div>)}
        <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label style={field}>{t('ws.c12.f48_code')}<Txt value={nb.code} onChange={(v: any) => setNb((c: any) => ({ ...c, code: v }))} width={120} testid="f48-newbook-code" /></label>
          <label style={field}>{t('ws.c12.f48_kind')}<Sel value={nb.kind} onChange={(v: any) => setNb((c: any) => ({ ...c, kind: v }))} testid="f48-newbook-kind" options={NB.KINDS.map((k: any) => ({ v: k, label: kindLabel(k) }))} /></label>
          <Btn onClick={addNew} disabled={ro} data-testid="f48-newbook" {...tp(api, 'book.new')}>{t('ws.c12.f48_new_book')}</Btn>
        </div>
      </Sec>
      {cur ? (
        <Sec title={cur.code + ' · v' + cur.version} testid="f48-book-edit" right={<div className="f48-rb-actions">
          {['script', 'filter', 'formula'].includes(cur.kind) ? <Btn onClick={applyText} disabled={ro || probs.length > 0} data-testid="f48-apply-text">{api.t('ws.dt.tb_apply')}</Btn> : null}
          <Btn onClick={() => upd((b: any) => ({ ...b, attached: attached ? b.attached.filter((x: any) => x !== project.name) : [...(b.attached || []), project.name] }))} disabled={ro} data-testid="f48-attach" {...tp(api, 'book.attach')}>{attached ? t('ws.c12.f48_detach') : t('ws.c12.f48_attach')}</Btn>
          <Btn onClick={() => { setBooks((l: any) => l.map((b: any) => (b.id === cur.id ? { ...b, version: b.version + 1, id: b.code.toLowerCase() + '@' + (b.version + 1) } : b))); setSel(cur.code.toLowerCase() + '@' + (cur.version + 1)); }} disabled={ro || probs.length > 0} data-testid="f48-bump" {...tp(api, 'book.version')}>{t('ws.c12.f48_new_version')}</Btn>
          <Btn kind="link" onClick={() => { setBooks((l: any) => l.filter((b: any) => b.id !== cur.id)); setSel(''); }} disabled={ro} data-testid="f48-book-del" {...tp(api, 'book.remove')}>{t('ws.c12.f48_remove')}</Btn>
        </div>}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={field}>{t('ws.c12.f48_org')}<Txt value={cur.organisation} onChange={(v: any) => upd((b: any) => ({ ...b, organisation: v }))} width={180} testid="f48-org" /></label>
            <SourceBadge sourceKind={cur.sourceKind} sourceNote={cur.sourceNote} showNote />
          </div>
          {cur.kind === 'productivity' ? (
            <ProductivityNormsPanel api={api} ro={ro} cur={cur} upd={upd} say={say} />
          ) : cur.kind === 'phases' ? (
            <WbsTemplatePanel api={api} ro={ro} cur={cur} upd={upd} say={say} />
          ) : cur.kind === 'credit' ? (
            <CreditBookPanel api={api} ro={ro} cur={cur} say={say} />
          ) : cur.kind === 'risk' ? (
            <RiskBookPanel api={api} ro={ro} cur={cur} say={say} />
          ) : typed ? (
            <TypedRows api={api} t={t} ro={ro} cur={cur} upd={upd} say={say} />
          ) : (<>
          <div className="f48-rb-scroll"><table className="c4-tbl" data-testid="f48-rows"><thead><tr><th>{t('ws.c12.f48_key')}</th><th className="n">{t('ws.c12.f48_value')}</th><th>{t('ws.c12.f48_unit')}</th><th>Source</th><th>{t('ws.c12.f48_note')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{cur.rows.map((r: any, i?: any) => (
              <tr key={i} data-ctx="c12.bookrow">
                <td><Txt value={r.key} onChange={(v: any) => row(i, { key: v.toUpperCase() })} width={90} testid={'f48-key-' + i} /></td>
                <td className="n">{NB.TEXT_KINDS.includes(cur.kind) ? <Txt value={String(r.value ?? '')} onChange={(v: any) => row(i, { value: v })} width={220} testid={'f48-val-' + i} /> : <Num value={r.value} onChange={(v: any) => row(i, { value: v })} width={80} min={0} testid={'f48-val-' + i} />}</td>
                <td><Txt value={r.unit} onChange={(v: any) => row(i, { unit: v })} width={70} testid={'f48-unit-' + i} /></td>
                <td><SourceBadge sourceKind={r.sourceKind || cur.sourceKind} sourceNote={r.sourceNote} /></td>
                <td><Txt value={r.note} onChange={(v: any) => row(i, { note: v })} width={170} testid={'f48-note-' + i} /></td>
                <td><Btn kind="link" onClick={() => upd((b: any) => ({ ...b, rows: b.rows.filter((_: any, j?: any) => j !== i) }))} disabled={ro} data-testid={'f48-row-del-' + i} {...tp(api, 'book.row_remove')}>{t('ws.c12.f48_remove')}</Btn></td>
              </tr>))}</tbody></table></div>
          <Btn onClick={() => upd((b: any) => ({ ...b, rows: [...b.rows, { key: '', value: NB.TEXT_KINDS.includes(b.kind) ? '' : 1, unit: '', note: '', sourceKind: 'default' }] }))} disabled={ro} data-testid="f48-row-add" {...tp(api, 'book.row_add')}>{t('ws.c12.f48_add_row')}</Btn>
          </>)}
          {probs.length ? <ul className="c4-bad" style={{ margin: '8px 0 0', paddingLeft: 18 }} data-testid="f48-book-problems">{probs.map((p: any, i?: any) => <li key={i}>{t('ws.c12.f48_e_' + p.code) + (p.detail ? ': ' + p.detail : '')}</li>)}</ul> : <div className="c4-good" style={{ marginTop: 6 }}>{t('ws.c12.f48_book_ok')}</div>}
        </Sec>) : null}
    </>
  );
}

// ---------------------------------------------------------------- norm application
function Norms({ api, t, ro, say, books, setBooks }: any) {
  const project = api.project(), prod = books.filter((b: any) => b.kind === 'productivity');
  const [id, setId] = React.useState(prod[0] ? prod[0].id : ''), [recalc, setRecalc] = React.useState(true), [rejected, setRejected] = React.useState(false), [nv, setNv] = React.useState({});
  const book = prod.find((b: any) => b.id === id) || prod[0] || null;
  const res = React.useMemo(() => (book ? NB.applyNorms(project, book, { recalc }) : null), [project, book, recalc]);
  React.useEffect(() => setRejected(false), [book, recalc]);
  const changed = res ? res.rows.filter((r: any) => r.changed) : [], durs = res ? res.durations.filter((d: any) => d.skipped || d.before !== d.after) : [];
  const accept = () => {
    const r = saveProject(api, project, res!.project, t('ws.c12.f48_norms_commit', { code: book.code }));
    if (r && r.ok === false) return say(r.error || t('ws.c12.f48_refused'), true);
    setRejected(false); say(t('ws.c12.f48_norms_done', { n: changed.length }));
  };
  const scenario = () => {
    const app = api.app; if (!app.cloneProject || !app.saveScenarios) return say(t('ws.c12.f48_no_store'), true);
    const sid = 'sc' + Date.now() + Math.random().toString(36).slice(2, 6), name = t('ws.c12.f48_scenario_name', { code: book.code });
    app.scenarios = [...(app.scenarios || []), { id: sid, name, project: app.cloneProject(res!.project), order: (app.order || []).slice(), orderRule: app.orderRule, changeBaseline: app.changeBaseline, createdAt: Date.now(), wasLeveled: false }];
    app.saveScenarios(); if (app.forceUpdate) app.forceUpdate(); say(t('ws.c12.f48_scenario_done', { name }));
  };
  const addNorm = (u: any) => {
    const r = NB.addNormRow(book, u.typeKey, ({ value: (nv as any)[u.key], unit: u.unit ? u.unit + '/h' : '' } as any));
    if (r.error) return say(t('ws.c12.f48_an_' + r.error, { key: u.typeKey }), true);
    setBooks((l: any) => l.map((b: any) => (b.id === book.id ? r.book : b))); say(t('ws.c12.f48_an_done', { key: u.typeKey, code: book.code }));
  };
  const recalcQtyDurations = () => {
    if (!book) return;
    try {
      const r = recalcProjectNormDurations(project, book);
      if (r.updatedCount > 0) {
        const c = api.commit(r.project, `Recalculate quantity durations (${book.code})`);
        if (c && c.ok === false) return say(c.error || t('ws.c12.f48_refused'), true);
      }
      say(`Quantity durations recalculated: ${r.updatedCount} updated, ${r.openNormCount} skipped (open norm), ${r.skippedCount} other.`);
    } catch (e: any) {
      say(String((e && e.message) || e), true);
    }
  };
  if (!book) return <Sec title={t('ws.c12.f48_tab_norms')}><div className="c4-muted" data-testid="f48-norms-empty">{t('ws.c12.f48_norms_empty')}</div></Sec>;
  return (
    <Sec title={t('ws.c12.f48_norms_title')} testid="f48-norms">
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={field}>{t('ws.c12.f48_book')}<Sel value={book.id} onChange={(v: any) => { setId(v); setRejected(false); }} testid="f48-norm-book" options={prod.map((b: any) => ({ v: b.id, label: b.code + ' v' + b.version }))} /></label>
        <Check checked={recalc} onChange={setRecalc} label={t('ws.c12.f48_recalc')} testid="f48-recalc" />
        <span className="c4-grow" />
        <Btn onClick={recalcQtyDurations} disabled={ro} data-testid="f48-norms-recalc-qty">Recalculate Quantity Durations</Btn>
        <Btn kind="primary" onClick={accept} disabled={ro || !res || res.problems.length > 0 || !changed.length || rejected} data-testid="f48-accept" {...tp(api, 'norm.accept')}>{t('ws.c12.f48_accept')}</Btn>
        <Btn onClick={scenario} disabled={ro || !res || res.problems.length > 0 || !changed.length || rejected} data-testid="f48-scenario" {...tp(api, 'norm.scenario')}>{t('ws.c12.f48_scenario')}</Btn>
        <Btn onClick={() => { setRejected(true); say(t('ws.c12.f48_rejected')); }} disabled={!changed.length || rejected} data-testid="f48-reject" {...tp(api, 'norm.reject')}>{t('ws.c12.f48_reject')}</Btn>
      </div>
      {res!.problems.length ? <ul className="c4-bad" data-testid="f48-norm-problems">{res!.problems.map((p: any, i?: any) => <li key={i}>{t('ws.c12.f48_e_' + p.code) + (p.detail ? ': ' + p.detail : '')}</li>)}</ul> : null}
      {rejected ? <div className="c4-muted" style={{ marginTop: 8 }} data-testid="f48-rejected">{t('ws.c12.f48_rejected')}</div> : (
        <>
          {res!.impact ? <div className="c4-note" style={{ marginTop: 8 }} data-testid="f48-impact">{t('ws.c12.f48_impact', { a: res!.impact.finish.before, b: res!.impact.finish.after, c: money(res!.impact.cost.before), d: money(res!.impact.cost.after) })}</div> : null}
          <h5 style={{ margin: '12px 0 4px' }}>{t('ws.c12.f48_diff')} <Chip kind={changed.length ? 'warn' : 'good'} testid="f48-diff-n">{changed.length}</Chip></h5>
          {changed.length ? (
            <table className="c4-tbl" data-testid="f48-diff"><thead><tr><th>{t('ws.c12.f48_act')}</th><th>{t('ws.c12.f48_res')}</th><th>{t('ws.c12.f48_key')}</th><th className="n">{t('ws.c12.f48_prod')}</th></tr></thead>
              <tbody>{changed.map((r: any) => <tr key={r.key} data-testid={'f48-diff-' + r.key}><td className="c4-mono">{r.act}</td><td>{r.res}</td><td className="c4-mono">{r.typeKey}</td><td className="n">{f2(r.before)}{' → '}<b>{f2(r.after)}</b> {r.unit}</td></tr>)}</tbody></table>
          ) : <div className="c4-muted">{t('ws.c12.f48_diff_none')}</div>}
          {durs.length ? (
            <table className="c4-tbl" style={{ marginTop: 8 }} data-testid="f48-durs"><thead><tr><th>{t('ws.c12.f48_act')}</th><th className="n">{t('ws.c12.f48_dur')}</th><th>{t('ws.c12.f48_hours')}</th></tr></thead>
              <tbody>{durs.map((d: any) => <tr key={d.act} data-testid={'f48-dur-' + d.act}><td className="c4-mono">{d.act}</td><td className="n">{d.before}{' → '}<b>{d.after}</b></td><td className="c4-muted">{d.skipped ? t('ws.c12.f48_skip_' + d.skipped) : f2(d.hours) + ' h'}</td></tr>)}</tbody></table>) : null}
          <h5 style={{ margin: '12px 0 4px' }}>{t('ws.c12.f48_unmatched')} <Chip kind={res!.unmatched.length ? 'warn' : 'good'} testid="f48-unmatched-n">{res!.unmatched.length}</Chip></h5>
          {res!.unmatched.length ? <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 160, overflow: 'auto' }} data-testid="f48-unmatched">{res!.unmatched.map((u: any) => <li key={u.key} data-testid={'f48-un-' + u.key}><span className="c4-mono">{u.act} {u.res}</span> {u.typeKey ? <span className="c4-mono">({u.typeKey})</span> : null} {' · '}{t('ws.c12.f48_r_' + u.reason.split(':')[0])}
            {u.reason === 'no_norm' && u.typeKey ? <span style={{ marginInlineStart: 8 }}><input type="number" min="0" step="any" value={(nv as any)[u.key] == null ? '' : (nv as any)[u.key]} onChange={(e: any) => setNv((c: any) => ({ ...c, [u.key]: e.target.value }))} placeholder={t('ws.c12.f48_norm_value')} aria-label={t('ws.c12.f48_norm_value')} style={{ width: 80 }} data-testid={'f48-an-value-' + u.key} {...tp(api, 'norm.add_value')} />
              <Btn kind="link" onClick={() => addNorm(u)} disabled={ro} data-testid={'f48-an-' + u.key} {...tp(api, 'norm.add')}>{t('ws.c12.f48_add_norm')}</Btn></span> : null}</li>)}</ul> : null}
        </>)}
    </Sec>
  );
}

// a typed book (rows over the columns of the project table it mirrors): edit cells, add and delete rows, send it to the project through Data transfer (F103)
function TypedRows({ api, t, ro, cur, upd, say }: any) {
  const cols = NB.bookColumns(cur.kind), dt = (k: any, v?: any) => api.t('ws.dt.' + k, v);
  const edit = (r: any, c?: any, v?: any) => upd((b: any) => NB.setCell(b, r.key, c.code, c.type === 'NUM' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v));
  const add = () => { if (cur.rows.some((r: any) => r.key === '')) return say(dt('b_dup'), true); upd((b: any) => NB.addRow(b, {})); };
  const distribute = () => { // the stretches stored on the project are shared out to the activities by Start / End Location (linearChars.js)
    const project = api.project(), r = LC.applyChars(project);
    if (!r.fields.length) return say(dt('b_distribute_none'), true);
    const res = saveProject(api, project, r.project, dt('b_distribute'));
    if (res && res.ok === false) return say(res.error || dt('b_distribute_none'), true);
    say(dt('b_distribute_done', { n: r.fields.length, s: r.skipped.length }));
  };
  return (
    <>
      <div style={{ overflowX: 'auto' }}><table className="c4-tbl" data-testid="f48-typed-rows"><thead><tr>{cols.map((c: any) => <th key={c.code}>{c.code}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{cur.rows.map((r: any, i?: any) => (
          <tr key={i} data-testid={'f48-typed-row-' + i}>{cols.map((c: any) => <td key={c.code}><Txt value={String(r.cells[c.code] ?? '')} onChange={(v: any) => edit(r, c, v)} width={c.code.length > 5 ? 110 : 80} testid={'f48-cell-' + i + '-' + c.code} /></td>)}
            <td><Btn kind="link" onClick={() => upd((b: any) => NB.removeRow(b, r.key))} disabled={ro} data-testid={'f48-typed-del-' + i}>{dt('b_del', { k: r.key })}</Btn></td></tr>))}</tbody></table></div>
      {cur.rows.length ? null : <div className="c4-muted">{dt('b_empty')}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Btn onClick={add} disabled={ro} data-testid="f48-typed-add">{dt('b_add')}</Btn>
        <Btn kind="primary" onClick={() => api.open('F103', { source: 'book:' + cur.code, table: cur.kind })} data-testid="f48-typed-transfer">{dt('b_transfer')}</Btn>
        {cur.kind === 'linchars' ? <Btn onClick={distribute} disabled={ro} title={dt('b_distribute_tip')} data-testid="f48-linchars-distribute">{dt('b_distribute')}</Btn> : null}</div>
    </>
  );
}
