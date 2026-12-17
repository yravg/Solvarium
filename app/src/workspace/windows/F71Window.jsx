// F71 Script editor, library & recorder: an editor for the Spider-compatible command grammar (highlighting, completion with the signature and effect, line-linked
// errors), Run / Step / Stop with the log, a library (user and project scripts; project scripts live in ext.F71 and travel with every version), the proposal mode
// (before / after, applied only on Accept, one undo step), the Record toggle, and the monthly control / nightly batch with a per-step log and a failure notice.
// A run is the same session the command line and the hosted API use (cmdSession.js): no eval, no Function.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { parseScript, macroSources, deleteConfirmed, fmtScriptDate } from '../logic/cmdScript.js';
import { userPref } from '../../util/userPrefs.js';
import { entryOf } from '../logic/cmdRegistry.js';
import { createSession, logLine } from '../logic/cmdSession.js';
import { parityOf, cliLine } from '../logic/cmdCli.js';
import { demoFs, NIGHTLY, MONTHLY } from '../logic/cmdDemo.js';
import { seedScripts, stopOf } from '../logic/scriptRun.js';
import { diagnose, completions, highlightLines, newScript, upsert, remove, visibleScripts, diffRows, diffToLines, runBatch } from '../logic/scriptLib.js';
import { useT, useRev, useTips, Chip, Btn, Sec, Tabs, Row, Check, Callout, copyText } from './c11kit.jsx';
import { addStrings } from '../../i18n/index.js';
import pl3c from '../../i18n/ws/pl3c.json' with { type: 'json' };
import { auditOrg } from '../../projects/auditLog.js';
import BindingsTab from './F71Bindings.jsx';
import { ScriptProps, ScriptsTab } from './F71Scripts.jsx'; // wave D
import { putInGroup, executeGroup as execGroup } from '../logic/scriptHooks.js';
import { orgRequest, collabClient, workflowOf, workflowId } from '../logic/collab.js';
import { keyActivate } from '../../util/keyActivate.js';
addStrings(pl3c);

const BATCH = [['nightly', 'Nightly recalculation', NIGHTLY], ['monthly', 'Monthly control', MONTHLY], ['publish', 'Publish to web', 'PROJTABUPLOADTOWEB ();\n']];
const EXIT_KIND = { 0: 'good', 1: 'warn', 2: 'bad' };
const fsFor = () => demoFs();
const LH = 17;

export default function F71Window({ api, props }) {
  const t = useT(api); const rev = useRev(api);
  const root = React.useRef(null), ta = React.useRef(null), hl = React.useRef(null), gut = React.useRef(null);
  const E = api.engine(), pf = React.useMemo(() => api.prefs('F71'), [api]);
  const user = (() => { try { return (api.app.wsShellInfo && api.app.wsShellInfo().user) || 'me'; } catch { return 'me'; } })();
  const admin = api.role() === 'admin';
  const [tab, setTab] = React.useState((props && props.tab) || 'editor');
  const [userScripts, setUserScripts] = React.useState(() => { const s = pf.get('scripts', null); if (s) return s; const seed = seedScripts(user); pf.set('scripts', seed); return seed; });
  const ext = api.ext('F71') || {}, projectScripts = ext.scripts || [];
  const [runs, setRuns] = React.useState(() => pf.get('runs', {}));
  const [fav, setFav] = React.useState(() => pf.get('fav', ''));
  React.useEffect(() => { const f = pf.get('fav', ''); if (f !== fav) setFav(f); }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps -- the favourite can be set from the Execute script dialog (F100)
  const lib = visibleScripts(projectScripts, userScripts).map(s => ({ ...s, lastRun: (runs[s.id] || {}).at || null, lastExit: (runs[s.id] || {}).exit ?? null }));
  const [sel, setSel] = React.useState((props && props.script) || ((pf.get('scripts', null) || seedScripts(user))[0] || {}).id || '');
  const cur = lib.find(s => s.id === sel) || null;
  const [text, setText] = React.useState(cur ? cur.text : '');
  const [dirty, setDirty] = React.useState(false);
  const [macros, setMacros] = React.useState('CODE = CF');
  const [mode, setMode] = React.useState('proposal');
  const [res, setRes] = React.useState(null), [prog, setProg] = React.useState(null), progStop = React.useRef(false), [stepper, setStepper] = React.useState(null), stepRef = React.useRef(null);
  const [caret, setCaret] = React.useState(0), [pick, setPick] = React.useState(0), [popOff, setPopOff] = React.useState(false);
  const [menu, setMenu] = React.useState(false), [q, setQ] = React.useState('');
  const [rec, setRec] = React.useState({ on: false, lines: [], skipped: 0 }), snap = React.useRef(null);
  const [batchUse, setBatchUse] = React.useState({ nightly: true, monthly: true, publish: true }), [stopFail, setStopFail] = React.useState(false), [batch, setBatch] = React.useState(null);
  const [notify, setNotify] = React.useState(() => pf.get('notify', 'ana@riverside.example'));
  const optionMacros = userPref('scriptMacros', '') || ''; // F40 Script macros: the macros every script of this user starts with
  const stdNow = (() => { const P = api.project(); try { return { CurrentDate: fmtScriptDate(new Date()), DataDate: fmtScriptDate(new Date(Date.parse(api.app.state.startDate + 'T00:00:00Z') + ((P.dataDate | 0) * 864e5))), ProjCode: (api.app._custom && api.app._custom.proj && api.app._custom.proj.code) || '' }; } catch { return {}; } })();
  const macroInfo = React.useMemo(() => macroSources({ window: macros, option: optionMacros, std: stdNow }), [macros, optionMacros, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const macroMap = macroInfo.map;
  const [delCode, setDelCode] = React.useState('');
  const caretLine = (text.slice(0, caret).split('\n').pop() || '') + (text.slice(caret).split('\n')[0] || ''), helpEntry = entryOf((/^\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(caretLine) || [])[1] || '');
  const projCode = (api.app._custom && api.app._custom.proj && api.app._custom.proj.code) || api.project().name || '';

  const openScript = (id) => { const s = lib.find(x => x.id === id); if (!s) return; setSel(id); setText(s.text); setDirty(false); setRes(null); stepRef.current = null; setStepper(null); setTab('editor'); };
  const setRunInfo = (id, exit) => { const nx = { ...runs, [id]: { at: new Date().toISOString().slice(0, 16).replace('T', ' '), exit } }; setRuns(nx); pf.set('runs', nx); };
  const saveUser = (list) => { setUserScripts(list); pf.set('scripts', list); };
  const writeProject = (list, label) => api.setExt('F71', { ...(api.ext('F71') || {}), scripts: list }, label);

  // ---- the library
  const save = () => {
    if (!cur) return;
    const s = { ...cur, text }; delete s.lastRun; delete s.lastExit;
    if (cur.scope === 'project') { if (!admin) { api.toast(t('lib_admin_only')); return; } writeProject(upsert(projectScripts, s), t('lib_label_save')); } else saveUser(upsert(userScripts, s));
    setDirty(false); api.toast(t('lib_saved'));
  };
  const create = (name, body) => { const s = newScript(name || t('lib_untitled') + ' ' + (userScripts.length + 1), body || '', user, 'user', Date.now()); saveUser([...userScripts, s]); setSel(s.id); setText(s.text); setDirty(false); setRes(null); setTab('editor'); return s; };
  React.useEffect(() => { if (!props) return; if (props.insert || props.blank) create(props.insertName || '', props.insert || ''); if (props.run) autoRun(props.run); }, [props && props.nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- F70 'Insert into script' and Action > Script (S-05, with a nonce so an open window takes it again)
  const share = () => {
    if (!cur || !admin) { api.toast(t('lib_admin_only')); return; }
    if (cur.scope === 'user') { const s = { ...cur, text, scope: 'project' }; delete s.lastRun; delete s.lastExit; saveUser(remove(userScripts, cur.id)); writeProject(upsert(projectScripts, s), t('lib_label_share')); }
    else { const s = { ...cur, text, scope: 'user' }; delete s.lastRun; delete s.lastExit; writeProject(remove(projectScripts, cur.id), t('lib_label_share')); saveUser(upsert(userScripts, s)); }
    setDirty(false);
  };
  const dup = () => { if (cur) create(cur.name + ' ' + t('lib_copy'), text); };
  const del = () => {
    if (!cur) return;
    if (cur.scope === 'project') { if (!admin) { api.toast(t('lib_admin_only')); return; } if (!deleteConfirmed(delCode, projCode)) { api.toast(t('del_type_code', { c: projCode })); return; } setDelCode(''); writeProject(remove(projectScripts, cur.id), t('lib_label_delete')); } else saveUser(remove(userScripts, cur.id));
    setSel(''); setText(''); setDirty(false);
  };
  // wave D: script properties, groups, history
  const patch = (f) => {
    if (!cur) return;
    const s = { ...cur, ...f }; delete s.lastRun; delete s.lastExit;
    if (cur.scope === 'project') { if (!admin) { api.toast(t('lib_admin_only')); return; } writeProject(upsert(projectScripts, s), t('lib_label_save')); } else saveUser(upsert(userScripts, s));
  };
  const runNow = (s) => { const sess = createSession({ ...envFor(), project: api.project() }), r = sess.run(s.text, { file: s.name }), after = sess.project(); if (api.app.noteScriptRun) api.app.noteScriptRun({ name: s.name, text: s.text, exit: r.exit }); if (r.exit < 2 && after && JSON.stringify(after.activities) !== JSON.stringify(api.project().activities)) api.commit(after, s.name); return r; };
  const execList = (group, ids) => execGroup(lib, group, runNow, ids ? { ids } : {});
  const putGroup = (ids, name) => {
    if (userScripts.some(x => ids.includes(x.id))) saveUser(putInGroup(userScripts, ids, name));
    if (projectScripts.some(x => ids.includes(x.id))) { if (admin) writeProject(putInGroup(projectScripts, ids, name), t('lib_label_save')); else api.toast(t('lib_admin_only')); }
  };
  const addScripts = (list) => { const made = list.map((x, i) => ({ ...newScript(x.name, x.text, user, 'user', Date.now() + i), filePath: x.filePath })); saveUser([...userScripts, ...made]); api.toast(made.length + ' ' + t('lib_saved')); };
  const loadedText = (tx, name) => { setText(tx); setDirty(true); if (name) patch({ filePath: name }); };
  const toggleFav = (id) => { const nx = fav === id ? '' : id; setFav(nx); pf.set('fav', nx); };

  // ---- the editor
  const diag = React.useMemo(() => { try { return diagnose(text, { macros: macroMap, readFile: (p) => { const b = fsFor().readFile(p); return b ? new TextDecoder().decode(b) : null; } }); } catch { return []; } }, [text, macroMap]);
  const sevOf = {}; for (const d of diag) if (sevOf[d.line] !== 'error') sevOf[d.line] = d.severity;
  const lines = React.useMemo(() => highlightLines(text), [text]);
  const comps = popOff ? [] : completions(text, caret);
  const goLine = (ln) => { const el = ta.current; if (!el) return; const ls = text.split('\n'); let off = 0; for (let i = 0; i < ln - 1 && i < ls.length; i++) off += ls[i].length + 1; el.focus(); el.setSelectionRange(off, off + (ls[ln - 1] || '').length); el.scrollTop = Math.max(0, (ln - 3) * LH); syncScroll(); setCaret(off); };
  const syncScroll = () => { const el = ta.current; if (!el) return; if (hl.current) { hl.current.scrollTop = el.scrollTop; hl.current.scrollLeft = el.scrollLeft; } if (gut.current) gut.current.scrollTop = el.scrollTop; };
  const onText = (v) => { setText(v); setDirty(true); setPopOff(false); setPick(0); setCaret(ta.current ? ta.current.selectionStart : v.length); };
  const accept = (c) => {
    const el = ta.current, pos = el.selectionStart, before = text.slice(0, pos), tok = (/[A-Za-z0-9_]*$/.exec(before) || [''])[0];
    const ins = c.kind === 'command' ? c.label + ' ()' : c.label + ' : ', nt = before.slice(0, before.length - tok.length) + ins + text.slice(pos), np = before.length - tok.length + ins.length - (c.kind === 'command' ? 1 : 0);
    setText(nt); setDirty(true); setPopOff(true); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(np, np); setCaret(np); });
  };
  const onKey = (e) => {
    if (comps.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPick(p => (p + 1) % comps.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPick(p => (p + comps.length - 1) % comps.length); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey)) { e.preventDefault(); accept(comps[Math.min(pick, comps.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPopOff(true); return; }
    }
  };

  // ---- run / step / stop
  const envFor = () => ({ E, project: api.project(), startDate: api.app.state.startDate, fs: fsFor(), macros: macroMap, user, role: api.role() });
  const finishRun = (sess, r, body = text) => {
    const before = api.project(), after = sess.project(), d = diffRows(before, after);
    const same = after && before && after.activities.length === before.activities.length && after.activities.every(a => before.activities.some(b => b.id === a.id));
    let parity = null; try { parity = parityOf(E, body, fsFor, { macros: macroMap, project: before, startDate: api.app.state.startDate }); } catch { parity = null; }
    setRes({ exit: r.exit, log: r.log, audit: r.audit, stats: r.stats, after, rows: d.rows, skipped: d.skipped, same: !!same, parity, applied: false, text: body });
    if (cur) setRunInfo(cur.id, r.exit);
    if (api.app.noteScriptRun) api.app.noteScriptRun({ name: (cur && cur.name) || t('scratch'), text: body, exit: r.exit });
  };
  const run = () => { stepRef.current = null; setStepper(null); const sess = createSession(envFor()); const r = sess.run(text, { file: 'script' }); finishRun(sess, r); };
  const step = () => {
    let sr = stepRef.current;
    if (!sr) {
      const parsed = parseScript(text, { file: 'script', macros: macroMap, readFile: (p) => { const b = fsFor().readFile(p); return b ? new TextDecoder().decode(b) : null; } });
      if (parsed.errors.length) { run(); return; }
      sr = stepRef.current = { sess: createSession(envFor()), parsed, i: 0 }; setRes(null);
    }
    const { sess, parsed } = sr; const st = parsed.statements[sr.i++]; if (st) sess.step(st);
    const r = sess.finish(), done = sr.i >= parsed.statements.length || r.exit === 2 && r.log.some(e => e.status === 'error' || e.status === 'refused' || e.status === 'unsupported');
    if (done) { stepRef.current = null; setStepper(null); finishRun(sess, r); return; }
    setStepper({ i: sr.i + 1, total: parsed.statements.length, line: parsed.statements[sr.i].line, log: r.log });
  };
  const stop = () => {
    const sr = stepRef.current; if (!sr) return;
    const r = sr.sess.finish(); stepRef.current = null; setStepper(null);
    setRes({ exit: 2, log: [...r.log, { n: r.log.length + 1, line: 0, command: '', status: 'error', message: t('stopped'), warnings: [], notes: [] }], audit: [], stats: r.stats, after: null, rows: [], skipped: 0, same: false, parity: null, applied: false, text, stopped: true });
  };
  // Action > Script (S-05): the menu and the F100 dialogs open this window with props.run = { fav | script | text, name?, now? }. One path: the script is shown in the editor and run, the
  // result is the usual proposal; now = apply it as one Undo step when the run did not stop on an error (autoNow, taken in the effect on res below).
  const autoNow = React.useRef(false);
  const autoRun = (r) => {
    const s = r.fav ? lib.find(x => x.id === fav) : r.script ? lib.find(x => x.id === r.script) : null, body = r.text != null ? r.text : s ? s.text : null;
    if (body == null) { api.toast(t('no_fav')); return; }
    if (s) openScript(s.id); else { setSel(''); setText(body); setDirty(false); setRes(null); stepRef.current = null; setStepper(null); setTab('editor'); }
    autoNow.current = !!r.now;
    setTimeout(() => { setText(body); runSteps(body, s ? s.name : r.name || t('scratch')); }, 0);
  };
  // the same run as sess.run, one statement at a time with a turn of the event loop in between, so the page shows "command i of n" and Stop (board S-05 LOADING). A script with parse errors
  // or warnings goes through sess.run, which logs them.
  const runSteps = async (body, name) => {
    const sess = createSession(envFor()), parsed = parseScript(body, { file: 'script', macros: macroMap, readFile: (p) => { const b = fsFor().readFile(p); return b ? new TextDecoder().decode(b) : null; } });
    if (parsed.errors.length || parsed.warnings.length) { finishRun(sess, sess.run(body, { file: 'script' }), body); return; }
    progStop.current = false; let r = sess.finish();
    for (let i = 0; i < parsed.statements.length; i++) {
      setProg({ name, i: i + 1, n: parsed.statements.length }); await new Promise(go => setTimeout(go, 0));
      if (progStop.current) { setProg(null); setRes({ exit: 2, log: [...r.log, { n: r.log.length + 1, line: 0, command: '', status: 'error', message: t('stopped'), warnings: [], notes: [] }], audit: [], stats: r.stats, after: null, rows: [], skipped: 0, same: false, parity: null, applied: false, text: body, stopped: true }); return; }
      sess.step(parsed.statements[i]); r = sess.finish();
      if (r.exit === 2) break;
    }
    setProg(null); finishRun(sess, r, body);
  };
  const runFav = () => autoRun({ fav: true });
  React.useEffect(() => { if (autoNow.current && res && !res.applied) { autoNow.current = false; if (res.exit < 2) accepted(); } }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

  const accepted = () => {
    if (!res || !res.after || !res.same || !res.rows.length || res.applied) return;
    const P = api.project(), prev = (P.ext && P.ext.F35 && P.ext.F35.audit) || [];
    api.commit({ ...res.after, ext: { ...(P.ext || {}), F35: { ...((P.ext && P.ext.F35) || {}), audit: [...prev, ...res.audit].slice(-200) } } }, t('accept_label'));
    snap.current = api.project(); setRes(r => ({ ...r, applied: true })); api.toast(t('applied'));
  };

  // ---- the recorder
  const toggleRec = () => { setRec(r => (r.on ? { ...r, on: false } : { ...r, on: true })); snap.current = api.project(); };
  React.useEffect(() => {
    if (!rec.on || !snap.current) return;
    const now = api.project(); if (now === snap.current) return;
    const d = diffToLines(snap.current, now); snap.current = now;
    if (d.lines.length || d.skipped) setRec(r => ({ ...r, lines: [...r.lines, ...d.lines], skipped: r.skipped + d.skipped }));
  }, [rev, rec.on]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- batches
  const runBatches = () => {
    const steps = BATCH.filter(([id]) => batchUse[id]).map(([id, name, body]) => ({ id, name, text: body }));
    setBatch(runBatch(steps, (s) => createSession({ E, fs: fsFor(), macros: macroMap, user, role: api.role() }).run(s.text, { file: s.id }), { notify, title: t('batch_title'), stopOnFail: stopFail }));
  };

  const spec = React.useMemo(() => ({
    ctx: { '': ['copylog'], f71_editor: ['runtext', 'steptext', 'copytext'], f71_err: ['gotoerr'], f71_log: ['copylog'], f71_script: ['openscript', 'favscript', 'dupscript', 'delscript', 'copyname'] },
    act: { copylog: () => copyText(api, (root.current.querySelector('[data-testid="f71-log"]') || {}).innerText || ''), runtext: run, steptext: step, copytext: () => copyText(api, text),
      gotoerr: (el) => goLine(+el.getAttribute('data-line') || 1), openscript: (el) => openScript(el.getAttribute('data-id')), favscript: (el) => toggleFav(el.getAttribute('data-id')),
      dupscript: (el) => { const s = lib.find(x => x.id === el.getAttribute('data-id')); if (s) create(s.name + ' ' + t('lib_copy'), s.text); },
      delscript: (el) => { const s = lib.find(x => x.id === el.getAttribute('data-id')); if (s && s.scope === 'user') saveUser(remove(userScripts, s.id)); else api.toast(t('lib_admin_only')); }, copyname: (el) => copyText(api, el.getAttribute('data-name') || el.innerText) },
  }), [api, text, lib.length, userScripts, fav, macroMap, runs]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctxMenu = useTips(root, api, spec);

  const onRootKey = (e) => {
    if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); run(); } else if (e.key === 'F8') { e.preventDefault(); step(); } else if (e.key === 'F10') { e.preventDefault(); runFav(); }
    else if (e.key === 'Escape' && stepRef.current && !comps.length) { e.preventDefault(); stop(); }
  };
  const caretPos = (() => { const ls = text.slice(0, caret).split('\n'); return { top: 6 + ls.length * LH - (ta.current ? ta.current.scrollTop : 0), left: 42 + Math.min(ls[ls.length - 1].length, 70) * 6.9 }; })();
  const shownLib = lib.filter(s => !q || (s.name + ' ' + s.owner).toLowerCase().includes(q.toLowerCase()));
  const errCount = diag.filter(d => d.severity === 'error').length, warnCount = diag.length - errCount;

  return (
    <div className="c11" data-testid="f71" ref={root} onKeyDown={onRootKey}>
      <div className="c11-head"><span className="c11-title">{t('f71_title')}</span><span className="c11-sub">{tab === 'bindings' ? api.t('ws.s3.sub') : t('f71_sub')}</span><span className="c11-grow" />
        <Chip kind={tab === 'bindings' || mode === 'proposal' ? 'info' : 'na'} testid="f71-proposal-on">{api.t(tab === 'bindings' || mode === 'proposal' ? 'ws.s3.proposal_on' : 'ws.s3.proposal_off')}</Chip>
        <div style={{ position: 'relative' }}>
          <Btn onClick={() => setMenu(m => !m)} testid="f71-action" aria-haspopup="menu" aria-expanded={menu}>{t('action_script')}</Btn>
          {menu ? (
            <div className="c11-pop" role="menu" style={{ right: 0, top: 30, minWidth: 260 }} data-testid="f71-menu" onClick={() => setMenu(false)}>
              <button type="button" role="menuitem" onClick={() => create()} data-testid="f71-act-new">{t('act_new')}</button>
              <label className="c11-note" style={{ display: 'block', padding: '4px 8px', cursor: 'pointer' }} data-testid="f71-act-file">{t('act_file')}
                <input type="file" accept=".pscript,.txt,.scr" style={{ display: 'none' }} data-testid="f71-file" onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) f.text().then(tx => create(f.name, tx)); e.target.value = ''; }} /></label>
              {projectScripts.length ? projectScripts.map(s => <button type="button" role="menuitem" key={s.id} onClick={() => openScript(s.id)} data-testid={'f71-act-proj-' + s.id}>{t('act_project')}: {s.name}</button>) : <button type="button" role="menuitem" disabled data-testid="f71-act-proj">{t('act_project')} ({t('act_none')})</button>}
              <button type="button" role="menuitem" onClick={runFav} data-testid="f71-act-fav">{t('act_fav')} (F10)</button>
              <button type="button" role="menuitem" onClick={() => setTab('library')} data-testid="f71-act-lib">{t('act_lib')}</button>
            </div>) : null}
        </div></div>
      <Tabs tabs={[['editor', t('tab_editor')], ['library', t('tab_library')], ['scripts', api.t('ws.hwd.tab')], ['record', t('tab_record')], ['batch', t('tab_batch')], ['bindings', <>{api.t('ws.s3.tab')} <Chip kind="info">{api.t('ws.s3.new_chip')}</Chip></>]]} value={tab} onChange={setTab} testid="f71-tab" />
      <div className="c11-body">
        {tab === 'editor' ? (
          <>
            <Row>
              <span className="c11-chip na" data-testid="f71-name">{cur ? cur.name : t('scratch')}{dirty ? ' *' : ''}</span>
              <Btn kind="primary" onClick={run} testid="f71-run">{t('run')}</Btn><Btn onClick={step} testid="f71-step">{t('step')}</Btn><Btn onClick={stop} disabled={!stepper} testid="f71-stop">{t('stop')}</Btn>
              <Btn onClick={save} disabled={!cur || !dirty} testid="f71-save">{t('save')}</Btn>
              <Chip onClick={() => setMode('sandbox')} pressed={mode === 'sandbox'} testid="f71-mode-sandbox" kind={mode === 'sandbox' ? 'info' : 'na'}>{t('mode_sandbox')}</Chip>
              <Chip onClick={() => setMode('proposal')} pressed={mode === 'proposal'} testid="f71-mode-proposal" kind={mode === 'proposal' ? 'info' : 'na'}>{t('mode_proposal')}</Chip>
              <span className="c11-grow" />
              <Chip kind={errCount ? 'bad' : warnCount ? 'warn' : 'good'} testid="f71-diag-chip">{t('diag_n', { e: errCount, w: warnCount })}</Chip>
              <label className="c11-lab"><span>{t('macros')}</span><textarea rows={2} spellCheck={false} value={macros} onChange={e => setMacros(e.target.value)} data-testid="f71-macros" style={{ width: 190, fontFamily: 'var(--font-mono, monospace)', fontSize: 11 }} /></label>
            </Row>
            <ScriptProps api={api} cur={cur} lib={lib} patch={patch} text={text} setText={(tx, n) => (n === undefined ? (setText(tx), setDirty(true)) : loadedText(tx, n))} caret={caret} admin={admin} />
            {prog ? <Callout testid="f71-running"><div data-testid="f71-running-text">{api.t('ws.s5.running', { name: prog.name, i: prog.i, n: prog.n })}</div><progress max={prog.n} value={prog.i} aria-label={api.t('ws.s5.running', { name: prog.name, i: prog.i, n: prog.n })} style={{ width: '100%' }} /><Btn onClick={() => { progStop.current = true; }} testid="f71-run-stop">{api.t('ws.s5.run_stop')}</Btn></Callout> : null}
            {res && res.exit === 2 && stopOf(res.log) ? (() => { const x = stopOf(res.log); return <Callout kind="bad" testid="f71-stopped"><b>{api.t('ws.s5.stop_h', { line: x.line })}</b> {x.cmd ? api.t('ws.s5.stop_unknown', { cmd: x.cmd }) : api.t('ws.s5.stop_other', { msg: x.msg })}</Callout>; })() : null}
            <div className="c11-edit" style={{ minHeight: 250, maxHeight: 300 }} data-testid="f71-editor-box">
              <div className="c11-gutter" ref={gut} data-testid="f71-gutter">{lines.map((_, i) => <div key={i} className={sevOf[i + 1] === 'error' ? 'e' : sevOf[i + 1] === 'warning' ? 'w' : ''} data-testid={'f71-gl-' + (i + 1)} style={stepper && stepper.line === i + 1 ? { background: '#171717', color: '#fff', borderRadius: 3 } : undefined}>{i + 1}</div>)}</div>
              <div className="c11-ed-wrap">
                <pre className="c11-ed-hl" ref={hl} aria-hidden="true" data-testid="f71-hl">{lines.map((sp, i) => <div key={i} style={{ height: LH, background: stepper && stepper.line === i + 1 ? '#FFF1B8' : undefined }}>{sp.map((s, j) => <span key={j} className={(s.c || '') + (sevOf[i + 1] === 'error' && s.c === 'k' ? ' err' : '')}>{s.x}</span>)}{sp.length ? null : ' '}</div>)}<div style={{ height: LH }}> </div></pre>
                <textarea className="c11-ed-ta" ref={ta} value={text} spellCheck={false} aria-label={t('editor')} data-testid="f71-editor" onChange={e => onText(e.target.value)} onScroll={syncScroll} onKeyDown={onKey}
                  onKeyUp={e => { if (!['ArrowDown', 'ArrowUp', 'Tab'].includes(e.key) && e.key !== 'Enter') setCaret(e.target.selectionStart); }} onClick={e => { setCaret(e.target.selectionStart); setPopOff(false); }} />
                {comps.length ? (
                  <div className="c11-pop" role="listbox" style={{ left: Math.min(caretPos.left, 380), top: caretPos.top + 4 }} data-testid="f71-complete">
                    {comps.map((c, i) => <button type="button" key={c.label} role="option" aria-selected={i === pick} data-testid={'f71-comp-' + c.label} onMouseDown={(e) => { e.preventDefault(); accept(c); }}>{c.label}<span className="c11-note"> {c.kind === 'command' ? '' : t('comp_key')}</span></button>)}
                    <div className="c11-note" style={{ padding: '4px 8px', borderTop: '1px solid var(--line)', whiteSpace: 'normal', maxWidth: 380 }} data-testid="f71-comp-detail">{comps[Math.min(pick, comps.length - 1)].detail}
                      {comps[Math.min(pick, comps.length - 1)].desc ? <><br />{comps[Math.min(pick, comps.length - 1)].desc}</> : null}{comps[Math.min(pick, comps.length - 1)].effect ? <><br />{t('comp_effect')}: {comps[Math.min(pick, comps.length - 1)].effect}</> : null}</div>
                  </div>) : null}
              </div>
            </div>
            <Sec title={t('errors')} testid="f71-errors-box">
              {diag.length ? <ul className="c11-list" data-testid="f71-errors">{diag.slice(0, 40).map((d, i) => <li key={i}><button type="button" className="c11-chip" style={{ cursor: 'pointer' }} data-line={d.line} data-sev={d.severity} data-testid={'f71-err-' + d.line + (d.severity === 'warning' ? 'w' : '')} onClick={() => goLine(d.line)}>{t('line')} {d.line}</button> <span className={d.severity === 'error' ? 'c11-note' : 'c11-note'} style={{ color: d.severity === 'error' ? '#B4451F' : '#8A5A00' }}>{d.message}</span></li>)}</ul> : <div className="c11-note" data-testid="f71-noerr">{t('no_errors')}</div>}
            </Sec>
            <Sec title={t('cmd_help')} testid="f71-help">
              {helpEntry ? (
                <>
                  <div className="c11-code" data-testid="f71-help-sig">{helpEntry.name + ' (' + helpEntry.signature + ')'}</div>
                  <div style={{ marginTop: 4 }}>{helpEntry.description}</div>
                  <div className="c11-note" data-testid="f71-help-effect">{helpEntry.status === 'unsupported' ? t('help_unsupported') : helpEntry.effect === 'read' ? t('help_read') : t('help_proposal')}</div>
                  {helpEntry.params.length ? <table className="c11-tbl" data-testid="f71-help-params"><tbody>{helpEntry.params.map(p => <tr key={p.name}><td className="c11-mono">{p.name}{p.key ? ' (KEY)' : ''}</td><td>{p.type}</td></tr>)}</tbody></table> : null}
                </>) : <div className="c11-note" data-testid="f71-help-none">{t('help_none')}</div>}
            </Sec>
            <Sec title={t('macro_table')} testid="f71-macrobox">
              <table className="c11-tbl" data-testid="f71-macro-table"><thead><tr><th>{t('macro_name')}</th><th>{t('macro_value')}</th><th>{t('macro_source')}</th></tr></thead>
                <tbody>{macroInfo.rows.map(r => <tr key={r.name} data-testid={'f71-macro-' + r.name} data-source={r.source}><td className="c11-mono">{r.name}</td><td className="c11-mono">{r.value || '-'}</td><td><Chip kind={r.source === 'standard' ? 'na' : r.source === 'option' ? 'info' : 'good'}>{t('macro_src_' + r.source)}</Chip></td></tr>)}</tbody></table>
              {macroInfo.errors.length ? <ul className="c11-list" data-testid="f71-macro-errors">{macroInfo.errors.map((e, i) => <li key={i}><Chip kind="bad">{t('macro_src_' + e.where)} {e.line}</Chip> {t('macro_bad')}: <span className="c11-mono">{e.text}</span></li>)}</ul> : null}
              <div className="c11-note">{t('macro_note')}</div>
            </Sec>
            <ServerWorkflow api={api} name={(cur && cur.name) || 'script'} make={() => workflowOf(text, fsFor(), macroMap)} />
            {stepper ? <Row><Chip kind="info" testid="f71-stepping">{t('stepping', { i: stepper.i, n: stepper.total, l: stepper.line })}</Chip></Row> : null}
            <div className="c11-cols">
              <Sec title={t('log')} testid="f71-logbox" right={res ? <span className="c11-exit" data-exit={res.exit} data-testid="f71-exit">{res.exit}</span> : null}>
                <div className="c11-log" data-testid="f71-log" aria-live="polite">{(res ? res.log : stepper ? stepper.log : []).length ? (res ? res.log : stepper.log).map((e, i) => <div key={i} className={e.status === 'error' || e.status === 'refused' || e.status === 'unsupported' ? 'error' : e.status === 'warn' ? 'warn' : ''} data-line={e.line} style={{ cursor: e.line ? 'pointer' : undefined }} onClick={() => e.line && goLine(e.line)} role={e.line ? 'button' : undefined} tabIndex={e.line ? 0 : undefined} onKeyDown={keyActivate(() => e.line && goLine(e.line))}>{logLine(e)}</div>) : <div className="skipped">{t('log_empty')}</div>}</div>
                {res ? <Row><Btn onClick={() => copyText(api, cliLine({ script: ((cur && cur.name) || 'script').replace(/[^\w.-]+/g, '-') + '.pscript', macros: Object.keys(macroMap).length ? 'site.pmac' : '', dryRun: mode === 'proposal', role: api.role() }))} testid="f71-copy-cli">{t('copy_cli')}</Btn><Chip kind={EXIT_KIND[res.exit]} testid="f71-exit-chip">{t('exit_' + res.exit)}</Chip>
                  {res.parity ? <Chip kind={res.parity.identical ? 'good' : 'bad'} testid="f71-parity">{res.parity.identical ? t('parity_ok') : t('parity_bad')}</Chip> : null}</Row> : null}
              </Sec>
              <Sec title={t('proposal')} testid="f71-proposal">
                {res && res.rows.length ? (
                  <>
                    <table className="c11-tbl" data-testid="f71-prop-table"><thead><tr><th>{t('p_activity')}</th><th>{t('p_field')}</th><th>{t('p_before')}</th><th>{t('p_after')}</th></tr></thead>
                      <tbody>{res.rows.map((r, i) => <tr key={i} data-testid={'f71-prop-row-' + i}><td>{r.id}</td><td>{r.kind === 'duration' ? t('f_duration') : r.kind === 'lag' ? t('f_lag', { p: r.pred }) : t('f_demand', { r: r.res })}</td><td>{r.before}</td><td><b>{r.after}</b></td></tr>)}</tbody></table>
                    {res.skipped ? <div className="c11-note" data-testid="f71-prop-skipped">{t('p_skipped', { n: res.skipped })}</div> : null}
                    {!res.same ? <div className="c11-note" data-testid="f71-prop-other">{t('p_other')}</div> : null}
                    {res.applied ? <><Chip kind="good" testid="f71-applied">{t('applied')}</Chip><Btn onClick={() => { if (api.app.undo) api.app.undo(); setRes(r => ({ ...r, applied: false })); }} testid="f71-undo">{t('undo')}</Btn></> : mode === 'proposal' && res.same ? <Row><Btn kind="primary" onClick={accepted} disabled={res.exit === 2} testid="f71-accept">{t('accept')}</Btn><Btn onClick={() => setRes(r => ({ ...r, rows: [], skipped: 0 }))} testid="f71-reject">{t('reject')}</Btn></Row> : <div className="c11-note" data-testid="f71-sandbox-note">{t('p_sandbox')}</div>}
                  </>) : <div className="c11-note" data-testid="f71-prop-none">{res ? t('p_none') : t('p_hint')}</div>}
              </Sec>
            </div>
          </>) : null}

        {tab === 'library' ? (
          <Sec title={t('library')} testid="f71-lib" right={<><Btn onClick={() => create()} testid="f71-new">{t('act_new')}</Btn><Btn onClick={dup} disabled={!cur} testid="f71-dup">{t('dup')}</Btn><Btn onClick={share} disabled={!cur || !admin} testid="f71-share">{cur && cur.scope === 'project' ? t('unshare') : t('share')}</Btn><Btn onClick={del} disabled={!cur || (cur.scope === 'project' && (!admin || !deleteConfirmed(delCode, projCode)))} testid="f71-del">{t('del')}</Btn></>}>
            <Row><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} data-testid="f71-search" />{!admin ? <span className="c11-note" data-testid="f71-admin-note">{t('lib_admin_only')}</span> : null}</Row>
            <table className="c11-tbl" data-testid="f71-lib-table"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{t('c_name')}</th><th>{t('c_owner')}</th><th>{t('c_scope')}</th><th>{t('c_lastrun')}</th><th>{t('c_lastexit')}</th></tr></thead>
              <tbody>{shownLib.map(s => (
                <tr key={s.id} data-testid={'f71-script-' + s.id} data-id={s.id} data-name={s.name} data-scope={s.scope} aria-selected={s.id === sel} style={{ background: s.id === sel ? '#F2EBDB' : undefined, cursor: 'pointer' }} onClick={() => setSel(s.id)} onDoubleClick={() => openScript(s.id)} tabIndex={0} onKeyDown={keyActivate(() => setSel(s.id))}>
                  <td><button type="button" className="c11-chip" aria-pressed={fav === s.id} data-testid={'f71-fav-' + s.id} onClick={(e) => { e.stopPropagation(); toggleFav(s.id); }}>{fav === s.id ? t('fav_on') : t('fav_off')}</button></td>
                  <td>{s.name}</td><td>{s.owner}</td><td><Chip kind={s.scope === 'project' ? 'info' : 'na'}>{t('scope_' + s.scope)}</Chip></td><td className="c11-mono">{s.lastRun || '-'}</td>
                  <td>{s.lastExit != null ? <span className="c11-exit" data-exit={s.lastExit}>{s.lastExit}</span> : '-'}</td></tr>))}</tbody></table>
            <Row><Btn onClick={() => cur && openScript(cur.id)} disabled={!cur} testid="f71-open">{t('open')}</Btn><span className="c11-note">{t('lib_note')}</span>
              {cur && cur.scope === 'project' ? <label className="c11-lab"><span>{t('del_type_code', { c: projCode })}</span><input type="text" value={delCode} onChange={e => setDelCode(e.target.value)} placeholder={projCode} data-testid="f71-del-code" /></label> : null}</Row>
          </Sec>) : null}

        {tab === 'scripts' ? <ScriptsTab api={api} lib={lib} sel={sel} openScript={openScript} executeGroup={execList} putGroup={putGroup} history={(api.app.scriptHistory && api.app.scriptHistory()) || []} addScripts={addScripts} runHooks={(k) => (api.app.runScriptHooks ? api.app.runScriptHooks(k) : [])}
          onRepeat={(e) => { if (e) autoRun({ text: e.text, name: e.name }); }} /> : null}

        {tab === 'record' ? (
          <Sec title={t('record')} testid="f71-recbox">
            <div className="c11-note">{t('rec_note')}</div>
            <Row><Btn kind={rec.on ? 'primary' : ''} onClick={toggleRec} testid="f71-record" aria-pressed={rec.on}>{rec.on ? t('rec_stop') : t('rec_start')}</Btn>{rec.on ? <Chip kind="bad" testid="f71-rec-on">{t('rec_on')}</Chip> : null}
              <Btn onClick={() => { setText(tx => tx.replace(/\n*$/, '\n') + rec.lines.join('\n') + '\n'); setDirty(true); setTab('editor'); }} disabled={!rec.lines.length} testid="f71-rec-insert">{t('rec_insert')}</Btn>
              <Btn onClick={() => create(t('rec_name'), '// ' + t('rec_name') + '\n' + rec.lines.join('\n') + '\n')} disabled={!rec.lines.length} testid="f71-rec-save">{t('rec_save')}</Btn>
              <Btn onClick={() => setRec(r => ({ ...r, lines: [], skipped: 0 }))} disabled={!rec.lines.length} testid="f71-rec-clear">{t('clear')}</Btn></Row>
            <pre className="c11-code" data-testid="f71-rec-text" style={{ minHeight: 90 }}>{rec.lines.length ? rec.lines.join('\n') : t('rec_empty')}</pre>
            {rec.skipped ? <div className="c11-note" data-testid="f71-rec-skipped">{t('p_skipped', { n: rec.skipped })}</div> : null}
          </Sec>) : null}

        {tab === 'bindings' ? <BindingsTab api={api} lib={lib} openLibrary={() => setTab('library')} /> : null}

        {tab === 'batch' ? (
          <Sec title={t('batch')} testid="f71-batchbox" right={<Btn kind="primary" onClick={runBatches} testid="f71-batch-run">{t('batch_run')}</Btn>}>
            <div className="c11-note">{t('batch_note')}</div>
            <Row>{BATCH.map(([id, name]) => <Check key={id} checked={batchUse[id]} onChange={v => setBatchUse(u => ({ ...u, [id]: v }))} label={name} testid={'f71-batch-use-' + id} />)}
              <Check checked={stopFail} onChange={setStopFail} label={t('batch_stop')} testid="f71-batch-stop" />
              <label className="c11-lab"><span>{t('notify')}</span><input type="email" value={notify} onChange={e => { setNotify(e.target.value); pf.set('notify', e.target.value); }} data-testid="f71-notify" /></label></Row>
            {batch ? (
              <>
                <table className="c11-tbl" data-testid="f71-batch-table"><thead><tr><th>#</th><th>{t('c_name')}</th><th>{t('b_exit')}</th><th>{t('b_log')}</th></tr></thead>
                  <tbody>{batch.steps.map((s, i) => <tr key={i} data-testid={'f71-batch-step-' + i} data-exit={s.exit}><td>{i + 1}</td><td>{s.name}</td><td><span className="c11-exit" data-exit={s.exit}>{s.exit}</span></td>
                    <td className="c11-mono" style={{ fontSize: 11 }}>{s.log.filter(e => e.command).map((e, j) => <div key={j}>{logLine(e).split('\n')[0]}</div>)}</td></tr>)}</tbody></table>
                <Row><Chip kind={EXIT_KIND[batch.exit]} testid="f71-batch-exit">{t('b_total', { n: batch.ran, m: batch.planned, x: batch.exit })}</Chip></Row>
                {batch.notification ? (
                  <Sec title={t('b_notice')} kind="bad" testid="f71-batch-notice">
                    <div className="c11-note">{t('b_to')}: <b data-testid="f71-batch-to">{batch.notification.to || t('b_noone')}</b></div>
                    <div><b data-testid="f71-batch-subject">{batch.notification.subject}</b></div>
                    <pre className="c11-code" data-testid="f71-batch-body">{batch.notification.body}</pre>
                    <Row><Btn onClick={() => api.open('F74', { notice: batch.notification })} testid="f71-batch-open">{t('b_open')}</Btn></Row>
                  </Sec>) : <div className="c11-note" data-testid="f71-batch-nonotice">{t('b_nonotice')}</div>}
              </>) : <div className="c11-note">{t('batch_hint')}</div>}
          </Sec>) : null}
      </div>
      {ctxMenu}
    </div>
  );
}

// ADM-011: the script with its input files and macros saved on the server as a workflow of the signed-in organisation, and the button that re-runs it there.
function ServerWorkflow({ api, name, make, client: given, org = auditOrg() }) {
  const p = (k, v) => api.t('ws.pl3c.' + k, v), id = workflowId(name);
  const client = React.useMemo(() => given || collabClient(orgRequest(), org), [given, org]);
  const [dry, setDry] = React.useState(true), [out, setOut] = React.useState(null), [busy, setBusy] = React.useState(false);
  const go = async (call, text) => { setBusy(true); const r = await call(); setBusy(false); setOut({ ok: r.ok, text: r.ok ? text(r) : r.error }); };
  return (
    <Sec title={p('wf')} testid="f71-wf">
      <div className="c11-note">{org == null ? p('wf_none') : p('wf_note', { o: org, id })}</div>
      <Row><Btn onClick={() => go(() => client.saveWorkflow(id, make()), () => p('wf_saved', { id }))} disabled={org == null || busy} testid="f71-wf-save">{p('wf_save')}</Btn>
        <Btn kind="primary" onClick={() => go(() => client.runWorkflow(id, dry), (r) => p('wf_done', { x: r.report.exit, n: (r.report.log || []).length }))} disabled={org == null || busy} testid="f71-wf-run">{p('wf_run')}</Btn>
        <Check checked={dry} onChange={setDry} label={p('wf_dry')} testid="f71-wf-dry" />
        {out ? <Chip kind={out.ok ? 'good' : 'bad'} testid="f71-wf-out"><span role={out.ok ? 'status' : 'alert'}>{out.text}</span></Chip> : null}</Row>
    </Sec>
  );
}
