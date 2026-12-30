// F170 Dev Tools (PLG-023, PRD 6.9 / 6.11, board DevTools.dc.html): build an extension inside the app. Left: the working copies of this
// computer and the tree of the open one (Windows / Commands / Engine rules / Assets, with Add). Middle: the editor (F170Editor.tsx: the F71
// editor with HTML / JS / CSS modes, multi-file tabs, sol.* completion, lint); Ctrl+S saves and reloads the preview. Right (F170Panes.tsx):
// live preview, console of bridge calls, try-it, test kit, Build with AI (PLG-050), placements, history, Create version. Everything runs in
// the SANDBOX: a clone of the open version on a stub app (plugins/testKit.js stubApp), amber banner, Reset sandbox; it never syncs back.
// Hidden behind the F172 policy (Dev Tools off) and the viewer role; "deploy only versions" makes the working copy read-only.
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as D from '../../plugins/devtools.ts';
import { stubApp } from '../../plugins/testKit.ts';
import { allows } from '../../plugins/policy.ts';
import { loadPolicy, devicePolicy, onPolicy, orgStore } from '../../plugins/orgStore.ts';
import { sharedRegistry } from '../../plugins/extBoot.js';
import { confirmDialog, promptDialog } from '../../util/appDialog.ts';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgdev.json' with { type: 'json' };
import { Btn, Callout, Chip, Row, Lab, copyText } from './c11kit.tsx';
import F170Editor from './F170Editor.tsx';
import F170Panes from './F170Panes.tsx';
import type { DevCopy, DevLogEntry, DevSel, DevStorage, F170Api } from './F170Panes.tsx';
import { bestEffort } from '../../util/safe.js';
addStrings(strings);

interface InstalledRec {
  key: string;
  version: string;
  manifest: { name: string };
}

interface NewFormState {
  from?: string;
  key?: string;
  name?: string;
  author?: string;
  err?: string;
}

interface TreeItem {
  kind: string;
  id: string;
  label: string;
  file?: string;
}

interface TreeGroup {
  group: string;
  items: TreeItem[];
}

interface BadgeInfo {
  kind: string;
  version?: string;
}

const ADD = ['window', 'js', 'spider-script', 'engine', 'asset'];
const ls = (): Storage | null => { try { return localStorage; } catch { return null; } };
const memStore = (): DevStorage => {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
};

export default function F170Window({ api, props }: { api: F170Api; props?: { key?: string } }) {
  const t = useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.plgdev.' + k, v), [api]);
  const st = useMemo<DevStorage>(() => ls() || memStore(), []);
  const [policy, setPolicy] = useState<unknown>(() => devicePolicy());
  useEffect(() => {
    loadPolicy({ storage: ls() || undefined } as never).then((r: { policy: unknown }) => setPolicy(r.policy)).catch(bestEffort('Dev Tools policy: the device policy stays'));
    return onPolicy(setPolicy);
  }, []);
  const viewer = api.role() === 'viewer', gate = allows(policy, 'devtools'), readOnly = !allows(policy, 'workingCopy').ok;

  const [copies, setCopies] = useState<DevCopy[]>(() => D.listCopies(st));
  const [key, setKey] = useState<string>((props && props.key) || (copies[0] && copies[0].manifest.key) || '');
  const [copy, setCopy] = useState<DevCopy | null>(() => (key ? D.getCopy(st, key) : null));
  const [saved, setSaved] = useState<DevCopy | null>(copy); // what the preview, the kit and Create version run: the last save
  const [open, setOpen] = useState<string[]>(() => (copy ? [Object.keys(copy.files)[0]] : []));
  const [file, setFile] = useState<string>(open[0] || '');
  const [sel, setSel] = useState<DevSel | null>(null); // the tree item: { kind, id }
  const [gen, setGen] = useState(0);
  const [log, setLog] = useState<DevLogEntry[]>([]);
  const [form, setForm] = useState<NewFormState | null>(null);
  const [installed, setInstalled] = useState<InstalledRec[]>([]);
  const push = useCallback((e: Omit<DevLogEntry, 'at'>) => setLog(l => [...l, { at: Date.now(), ...e }].slice(-300)), []);

  // the sandbox: a clone of the open version (PRD 10.3 default), on the stub app the test kit uses; Reset = a fresh clone
  // PRD 6.9: the sandbox source is the open version or a demo; 'live' points only the preview at the open version (Try it and the kit stay here)
  const [source, setSource] = useState('open');
  const cloneOpen = useCallback((src = 'open') => {
    const a = stubApp(D.sandboxProject(src === 'live' ? 'open' : src, { project: api.project(), E: api.engine() }), api.engine());
    a.state.startDate = (api.app.state && api.app.state.startDate) || a.state.startDate;
    a.state.role = api.role();
    return a;
  }, [api]);
  const [sandbox, setSandbox] = useState(cloneOpen);
  const resetSandbox = (src = source) => { setSandbox(cloneOpen(src)); setGen(g => g + 1); push({ kind: 'info', text: t('sandbox_reset_done') }); };
  const pickSource = async (src: string) => {
    if (src === 'live' && !(await confirmDialog({ title: api.t('ws.dlg.live_title'), message: t('live_q'), confirmLabel: api.t('ws.dlg.live_confirm'), tone: 'danger', testid: 'f170-live' }))) return;
    setSource(src); resetSandbox(src); push({ kind: 'info', text: t('source_set', { source: t('src_' + src) }) });
  };
  const [company, setCompany] = useState<unknown[]>([]);
  useEffect(() => { orgStore().list().then((r: { status: number; body?: { packages?: unknown[] } }) => setCompany(r.status === 200 && r.body ? r.body.packages || [] : [])).catch(() => setCompany([])); }, []);

  useEffect(() => { sharedRegistry().list().then(setInstalled).catch(() => setInstalled([])); }, []);
  const choose = (k: string) => {
    const c = D.getCopy(st, k) as DevCopy | null;
    setKey(k); setCopy(c); setSaved(c);
    const f = c ? Object.keys(c.files)[0] : '';
    setOpen(f ? [f] : []); setFile(f); setSel(null); setGen(g => g + 1);
  };
  const dirty = !!(copy && saved && JSON.stringify(copy) !== JSON.stringify(saved));
  const save = (label = t('label_save'), next: DevCopy | null = copy) => {
    if (!next || readOnly) return;
    let s: DevCopy & { trimmed?: number };
    try { s = D.saveCopy(st, next, label); } catch (e: unknown) {
      const err = e as { code?: string; message?: string } | null | undefined;
      api.toast(err && err.code === 'TOO_LARGE' ? t('save_too_large') : t('save_failed', { error: String((err && err.message) || e) }));
      return;
    } // the edit stays open, unsaved
    if (s.trimmed) api.toast(t('save_trimmed', { n: s.trimmed }));
    setSaved(s); setCopy(s); setCopies(D.listCopies(st)); setGen(g => g + 1); push({ kind: 'save', text: t('saved_as', { label }) });
  };
  const adopt = (next: DevCopy, label: string) => { setCopy(next); save(label, next); };
  const customize = (k: string) => { if (D.getCopy(st, k)) { choose(k); return; } setForm({ from: k }); };
  const create = () => {
    if (!form) return;
    try {
      const c = (form.from ? D.fromRecord(installed.find(r => r.key === form.from)) : D.newExtension({ key: (form.key || '').trim(), name: (form.name || '').trim() || (form.key || '').trim(), author: form.author || '' })) as DevCopy;
      if (!form.from && D.getCopy(st, c.manifest.key)) throw new Error(t('key_taken', { key: c.manifest.key }));
      D.saveCopy(st, c, form.from ? t('label_from', { version: c.base }) : t('label_new')); setCopies(D.listCopies(st)); setForm(null); choose(c.manifest.key);
    } catch (e: unknown) {
      const err = e as { message?: string } | null | undefined;
      setForm(f => (f ? { ...f, err: String((err && err.message) || e) } : f));
    }
  };
  const remove = async () => {
    if (!copy || !(await confirmDialog({ title: api.t('ws.dlg.delete_title'), message: t('remove_q', { name: copy.manifest.name }), confirmLabel: api.t('ws.dlg.delete'), tone: 'danger', testid: 'f170-remove' }))) return;
    D.removeCopy(st, copy.manifest.key);
    const l: DevCopy[] = D.listCopies(st);
    setCopies(l);
    if (l[0]) choose(l[0].manifest.key);
    else { setKey(''); setCopy(null); setSaved(null); setOpen([]); setFile(''); }
  };
  const add = async (kind: string) => {
    if (!copy) return;
    const id = await promptDialog({ title: api.t('ws.dlg.add_item_title'), message: t('add_id_q', { kind: t('kind_' + kind.replace('-', '_')) }), defaultValue: '', confirmLabel: api.t('ws.dlg.confirm'), testid: 'f170-add' });
    if (id == null) return;
    try {
      const before = new Set(Object.keys(copy.files));
      const next: DevCopy = D.addItem(copy, kind, id.trim().replace(/[^a-z0-9-]/gi, '').toLowerCase() || undefined);
      adopt(next, t('label_add', { kind: t('kind_' + kind.replace('-', '_')) }));
      const nf = Object.keys(next.files).find(p => !before.has(p));
      if (nf) openFile(nf);
    } catch (e: unknown) {
      const err = e as { message?: string } | null | undefined;
      api.toast(String((err && err.message) || e));
    }
  };
  const openFile = (p: string) => { setOpen(o => (o.includes(p) ? o : [...o, p])); setFile(p); };
  const closeFile = (p: string) => { setOpen(o => { const n = o.filter(x => x !== p); if (file === p) setFile(n[n.length - 1] || ''); return n; }); };
  const ai = (which: string) => copyText(api, D.aiContext(copy, which, file as never));

  if (viewer) return <div className="c11" data-testid="f170"><div className="c11-body"><Callout kind="lock" testid="f170-viewer">{t('viewer')}</Callout></div></div>;
  if (!gate.ok) return <div className="c11" data-testid="f170"><div className="c11-body"><Callout kind="lock" testid="f170-off">{t('policy_off')}</Callout></div></div>;
  const tree: TreeGroup[] = copy ? D.treeOf(copy) : [];
  const files = copy ? Object.keys(copy.files).sort() : [];

  return (
    <div className="c11" data-testid="f170">
      <div className="c11-head"><span className="c11-title">{t('title')}</span><span className="c11-sub">{t('sub')}</span><span className="c11-grow" />
        <Btn disabled={!copy} onClick={() => ai('guide')} testid="f170-ai-guide" title={t('ai_guide_tip')}>{t('ai_guide')}</Btn>
        <Btn disabled={!copy || !file} onClick={() => ai('file')} testid="f170-ai-file" title={t('ai_file_tip')}>{t('ai_file')}</Btn>
        <Btn disabled={!copy} onClick={() => ai('all')} testid="f170-ai-all" title={t('ai_all_tip')}>{t('ai_all')}</Btn>
      </div>
      <div className="c11-sec callout warn" role="status" data-testid="f170-sandbox" style={{ background: 'color-mix(in srgb, var(--warn) 16%, var(--panel))', borderColor: 'color-mix(in srgb, var(--warn) 50%, var(--line))', margin: '6px 10px' }}>
        <span className="c11-cb">{source === 'live' ? <b style={{ color: 'var(--bad, #B4451F)' }} data-testid="f170-live">{t('live_banner')}</b> : t('sandbox_banner', { project: source === 'open' ? (api.project() && api.project()!.name) || t('this_project') : t('src_' + source) })}</span>{' '}
        <select value={source} onChange={e => pickSource(e.target.value)} aria-label={t('source')} data-testid="f170-source">{(D.SANDBOX_SOURCES as string[]).map(s => <option key={s} value={s}>{t('src_' + s)}</option>)}</select>{' '}
        <Btn onClick={() => resetSandbox()} testid="f170-reset">{t('sandbox_reset')}</Btn>
      </div>
      {readOnly ? <Callout kind="lock" testid="f170-versions-only">{t('versions_only')}</Callout> : null}
      <div className="c11-body" style={{ display: 'grid', gridTemplateColumns: '210px minmax(0, 1fr) minmax(280px, 40%)', gap: 10, alignItems: 'start' }}>
        <nav aria-label={t('tree')} data-testid="f170-tree">
          <Row>
            <select value={key} onChange={e => choose(e.target.value)} aria-label={t('copy')} data-testid="f170-copy" style={{ flex: 1, minWidth: 0 }}>
              {!copies.length ? <option value="">{t('no_copy')}</option> : null}
              {copies.map(c => <option key={c.manifest.key} value={c.manifest.key}>{c.manifest.name}</option>)}
            </select>
          </Row>
          <Row><Btn kind="primary" disabled={readOnly} onClick={() => setForm({ key: 'acme.', name: '', author: '' })} testid="f170-new">{t('new')}</Btn>
            <Btn disabled={readOnly || !installed.length} onClick={() => setForm({ from: installed[0] && installed[0].key })} testid="f170-from-installed">{t('from_installed')}</Btn></Row>
          {form ? (
            <div className="c11-sec" data-testid="f170-form">
              {form.from !== undefined ? (
                <Lab label={t('installed_ext')}><select value={form.from} onChange={e => setForm(f => (f ? { ...f, from: e.target.value } : f))} data-testid="f170-form-from">{installed.map(r => <option key={r.key} value={r.key}>{r.manifest.name} {r.version}</option>)}</select></Lab>
              ) : (<>
                <Lab label={t('key')}><input value={form.key || ''} onChange={e => setForm(f => (f ? { ...f, key: e.target.value } : f))} data-testid="f170-form-key" /></Lab>
                <Lab label={t('name')}><input value={form.name || ''} onChange={e => setForm(f => (f ? { ...f, name: e.target.value } : f))} data-testid="f170-form-name" /></Lab>
                <Lab label={t('author')}><input value={form.author || ''} onChange={e => setForm(f => (f ? { ...f, author: e.target.value } : f))} data-testid="f170-form-author" /></Lab>
              </>)}
              {form.err ? <div className="c11-note" role="alert" style={{ color: 'var(--bad, #B4451F)' }} data-testid="f170-form-err">{form.err}</div> : null}
              <Row><Btn kind="primary" onClick={create} testid="f170-form-ok">{t('create')}</Btn><Btn onClick={() => setForm(null)} testid="f170-form-cancel">{t('cancel')}</Btn></Row>
            </div>) : null}
          {copy ? (<>
            <div style={{ margin: '6px 0' }}><b>{copy.manifest.name}</b> {(D.badgesOf(copy, { installed: installed as never, company: company as never }) as BadgeInfo[]).map(b => <Chip key={b.kind} kind={b.kind === 'upstream' ? 'warn' : b.kind === 'deployed' ? 'ok' : undefined} testid={'f170-badge-' + b.kind}>{t('badge_' + b.kind, { version: b.version })}</Chip>)}<div className="c11-note">{copy.manifest.key} · {copy.manifest.version}{copy.base ? ' · ' + t('from_version', { version: copy.base }) : ''}</div></div>
            {tree.map(g => (
              <div key={g.group} data-testid={'f170-group-' + g.group}>
                <div className="c11-note" style={{ textTransform: 'uppercase', marginTop: 6 }}>{t('group_' + g.group)} ({g.items.length})</div>
                <ul className="c11-list">{g.items.map(it => (
                  <li key={it.kind + it.id}><button type="button" className="c11-chip" aria-pressed={!!sel && sel.kind === it.kind && sel.id === it.id} data-testid={'f170-item-' + it.id}
                    onClick={() => { setSel({ kind: it.kind === 'command' ? 'command' : it.kind, id: it.id }); if (it.file && copy.files[it.file] != null) openFile(it.file); }}>{it.label}</button></li>))}</ul>
              </div>))}
            <Row style={{ flexWrap: 'wrap' }}>{ADD.map(k => <Btn key={k} disabled={readOnly} onClick={() => add(k)} testid={'f170-add-' + k}>+ {t('kind_' + k.replace('-', '_'))}</Btn>)}</Row>
            <div className="c11-note" style={{ textTransform: 'uppercase', marginTop: 6 }}>{t('files')} ({files.length})</div>
            <ul className="c11-list" data-testid="f170-files">{files.map(p => <li key={p}><button type="button" className="c11-chip" onClick={() => openFile(p)} data-testid={'f170-file-' + p}>{p}</button></li>)}</ul>
            <Btn kind="danger" disabled={readOnly} onClick={remove} testid="f170-remove">{t('remove')}</Btn>
          </>) : <Callout testid="f170-empty">{t('empty')}</Callout>}
          {installed.length ? <div data-testid="f170-installed">
            <div className="c11-note" style={{ textTransform: 'uppercase', marginTop: 8 }}>{t('installed_group')} ({installed.length})</div>
            <ul className="c11-list">{installed.map(r => <li key={r.key} style={{ opacity: 0.6 }} data-testid={'f170-inst-' + r.key}>{r.manifest.name} <span className="c11-note">{r.version}</span>{' '}
              <Btn disabled={readOnly} onClick={() => customize(r.key)} testid={'f170-customize-' + r.key}>{D.getCopy(st, r.key) ? t('open_copy') : t('customize')}</Btn></li>)}</ul>
          </div> : null}
        </nav>
        <section aria-label={t('editor')} style={{ minWidth: 0 }}>
          {copy && file ? (<>
            <div className="c11-tabs" role="tablist" data-testid="f170-tabs" style={{ overflowX: 'auto' }}>
              {open.map(p => (
                <span key={p} style={{ display: 'inline-flex', alignItems: 'center' }}>
                  <button type="button" role="tab" className="c11-tab" aria-selected={p === file} onClick={() => setFile(p)} data-testid={'f170-tab-' + p}>{p}{saved && copy.files[p] !== saved.files[p] ? ' *' : ''}</button>
                  <button type="button" className="c11-chip" aria-label={t('close_file', { path: p })} onClick={() => closeFile(p)} data-testid={'f170-close-' + p}>×</button>
                </span>))}
            </div>
            <F170Editor t={t} path={file} text={copy.files[file] ?? ''} readOnly={readOnly} onChange={(v: string) => setCopy(c => (c ? { ...c, files: { ...c.files, [file]: v } } : c))} onSave={() => save()} />
            <Row><Btn kind="primary" disabled={!dirty || readOnly} onClick={() => save()} testid="f170-save" title={t('save_tip')}>{t('save')}</Btn>{dirty ? <span className="c11-note" data-testid="f170-dirty">{t('unsaved')}</span> : <span className="c11-note" data-testid="f170-clean">{t('all_saved')}</span>}</Row>
          </>) : <Callout testid="f170-nofile">{copy ? t('pick_file') : t('empty')}</Callout>}
        </section>
        <F170Panes api={api} t={t} copy={copy} saved={saved} sel={sel} sandbox={sandbox} previewApp={source === 'live' ? api.app : sandbox} gen={gen} log={log} push={push} readOnly={readOnly} adopt={adopt} st={st} />
      </div>
    </div>
  );
}
