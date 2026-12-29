// PLG-023 / PLG-050: the right side of Dev Tools (F170Window.tsx). Every pane runs on the last SAVE of the working copy and on the sandbox
// app (a clone of the open version), never on the open version itself.
//   Preview      the window picked in the tree (or the first) in the extension frame (ExtFrame.tsx); a save reloads it
//   Console      bridge calls with their time, saves, kit and try-it runs, frame crashes
//   Bridge calls the preview's and Try it's sol.* calls per method: count, failures, average and slowest ms (D.bridgeStats over the console log)
//   Pin        keeps the preview above the other panes (PRD 6.11 side by side); the preview may run on the open version ('live' source)
//   Try it       a JS snippet run as a command of this extension in the skill worker, on the sandbox (the sol calls are logged)
//   Test kit     plugins/testKit.js on the sandbox project: every command twice, hashes compared
//   Build with AI  plugins/buildAI.js through a connected provider of the Models tab (Jev decides first when connected): candidate, kit, diff, Keep / Discard
//   Placements   where the picked window or command shows (manifest PLACEMENTS)
//   History      the last 20 saves; Restore
//   Version      Create version (semver bump, notes, manifest check, static scan) -> .solx: download, install here through the Store consent, or
//                (signed in to an organisation) upload to the company store and deploy it (the server checks, scans and enforces the owner role)
import React, { useState, useEffect, useMemo } from 'react';
import * as D from '../../plugins/devtools.ts';
import { testExtension } from '../../plugins/testKit.ts';
import { runJsCommand } from '../../plugins/jsCommand.ts';
import { buildWithAI } from '../../plugins/buildAI.ts';
import { PLACEMENTS } from '../../plugins/manifest.js';
import { PROVIDER_PRESETS, providerFor, providerReady, isDecisionProvider } from '../../agent/models.js';
import { Btn, Callout, Chip, Row, Lab, Tabs, Sec, download } from './c11kit.tsx';
import ExtFrame from './ExtFrame.tsx';
import { confirmDialog } from '../../util/appDialog.ts';
import { orgStore } from '../../plugins/orgStore.ts';

export type DevTranslator = (k: string, v?: Record<string, unknown>) => string;

export interface DevStorage {
  readonly length: number;
  key: (i: number) => string | null;
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
  removeItem: (k: string) => void;
}

export interface DevPlacement {
  at: string;
  hotkey?: string;
  label?: string;
}

export interface DevManifestItem {
  id: string;
  name?: string;
  entry?: string;
  placements?: DevPlacement[];
}

export interface DevManifest {
  key: string;
  name: string;
  version: string;
  notes?: string;
  windows?: DevManifestItem[];
  commands?: DevManifestItem[];
  [k: string]: unknown;
}

export interface DevCopy {
  manifest: DevManifest;
  files: Record<string, string>;
  base?: string;
}

export interface DevSel {
  kind: string;
  id: string;
}

export interface DevLogEntry {
  at: number;
  kind: string;
  text: string;
  method?: string;
  ok?: boolean;
  code?: string | null;
  ms?: number;
}

export interface F170Api {
  t: DevTranslator;
  role: () => string;
  project: () => { name?: string } | null;
  engine: () => unknown;
  toast: (msg: string) => void;
  open: (id: string, props?: Record<string, unknown>) => void;
  app: {
    state?: {
      startDate?: string;
      agent?: { model?: { providers?: Record<string, unknown>; providerId?: string } };
    };
    setState?: (patch: Record<string, unknown>) => void;
    modelStore?: {
      chat: (id: string, model: string, system: string, messages: unknown) => Promise<unknown>;
      decide?: (id: string, state: unknown, qs: unknown) => Promise<unknown>;
    };
    [k: string]: unknown;
  };
}

interface VersionResult {
  ok: boolean;
  manifest?: DevManifest;
  files?: Record<string, Uint8Array>;
  bytes?: Uint8Array;
  errors: string[];
}

interface DiffLine {
  t: string;
  x: string;
}

interface DiffEntry {
  path: string;
  status: string;
  lines: DiffLine[];
}

interface KitRow {
  kind: string;
  id: string;
  project: string;
  status: string;
  note?: string;
  hash?: string;
}

interface KitResult {
  ok: boolean;
  rows: KitRow[];
}

interface BuildResult {
  ok?: boolean;
  candidate?: DevCopy | null;
  decision?: { kind?: string | null; confidence: number } | null;
  notes?: string;
  errors: string[];
  kit?: KitResult | null;
  diff?: DiffEntry[];
}

interface BridgeStat {
  method: string;
  n: number;
  fails: number;
  avgMs: number | null;
  maxMs: number | null;
}

interface HistoryEntry {
  at: string;
  label: string;
  manifest: DevManifest;
  files: Record<string, string>;
}

const PANES = ['preview', 'console', 'bridge', 'try', 'kit', 'ai', 'placements', 'history', 'version'];
const TRY = '// the body of an async function: sol.* answers from the sandbox\nconst acts = await sol.activities.list();\nreturn acts.length;\n';
const fmt = (x: unknown): string => { try { return typeof x === 'string' ? x : JSON.stringify(x, null, 1).slice(0, 2000); } catch { return String(x); } };

const b64 = (u8: Uint8Array): string => {
  let x = '';
  for (let i = 0; i < u8.length; i += 0x8000) x += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(x);
};

function CompanyUpload({ t, ver }: { t: DevTranslator; ver: VersionResult }) {
  const store = useMemo(() => orgStore(), []);
  const [st, setSt] = useState<{ up?: boolean; done?: boolean; kind?: string; text: string } | null>(null);
  if (!store.connected || !ver.manifest || !ver.files) return <div className="c11-note" data-testid="f170-ver-noorg">{t('ver_noorg')}</div>;
  const manifest = ver.manifest, vfiles = ver.files;
  const key = manifest.key, v = manifest.version;
  const err = (r: { body?: { error?: string }; status: number }) => (r.body && r.body.error) || String(r.status);
  const upload = async () => {
    const files = Object.fromEntries(Object.entries(vfiles).map(([p, b]) => [p, b64(b)]));
    const r = await store.createVersion(key, { manifest, files, notes: manifest.notes || null });
    setSt(r.status === 200 || r.status === 201 ? { up: true, text: t('ver_uploaded', { version: v }) } : { kind: 'bad', text: err(r) });
  };
  const deploy = async () => {
    if (!(await confirmDialog({ title: t('ver_deploy'), message: t('ver_deploy_q', { key, version: v }), confirmLabel: t('ver_deploy'), tone: 'primary', testid: 'f170-deploy' }))) return;
    const r = await store.deploy(key, v, true);
    setSt(r.status === 200 ? { up: true, done: true, text: t('ver_deployed', { version: v }) } : { up: true, kind: 'bad', text: err(r) });
  };
  return (<Row>
    <Btn disabled={!!(st && st.up)} onClick={upload} testid="f170-ver-upload">{t('ver_upload')}</Btn>
    <Btn kind="primary" disabled={!st || !st.up || !!st.done} onClick={deploy} testid="f170-ver-deploy">{t('ver_deploy')}</Btn>
    {st ? <span className="c11-note" role={st.kind === 'bad' ? 'alert' : 'status'} data-testid="f170-ver-org">{st.text}</span> : null}
  </Row>);
}

function DiffView({ t, diff }: { t: DevTranslator; diff: DiffEntry[] }) {
  if (!diff.length) return <div className="c11-note" data-testid="f170-diff-none">{t('diff_none')}</div>;
  return <div data-testid="f170-diff">{diff.map(d => (
    <details key={d.path} open={d.lines.length < 80}><summary><code>{d.path}</code> <Chip kind={d.status === 'removed' ? 'bad' : d.status === 'added' ? 'ok' : undefined}>{t('diff_' + d.status)}</Chip></summary>
      <pre className="c11-code" style={{ maxHeight: 220, overflow: 'auto', margin: 0 }}>{d.lines.filter(l => l.t !== ' ').slice(0, 400).map((l, i) => <div key={i} style={{ color: l.t === '+' ? 'var(--ok, #1F7A4D)' : 'var(--bad, #B4451F)' }}>{l.t} {l.x}</div>)}</pre></details>))}</div>;
}

function KitRows({ t, kit }: { t: DevTranslator; kit: KitResult }) {
  return <table className="c11-table" data-testid="f170-kit-rows"><thead><tr><th>{t('kit_item')}</th><th>{t('kit_project')}</th><th>{t('kit_status')}</th><th>{t('kit_hash')}</th></tr></thead>
    <tbody>{kit.rows.map((r, i) => <tr key={i} data-status={r.status}><td>{r.kind} <code>{r.id}</code></td><td>{r.project}</td><td><Chip kind={r.status === 'pass' ? 'ok' : r.status === 'fail' ? 'bad' : undefined}>{t('kit_' + r.status.replace(' ', '_'))}</Chip> <span className="c11-note">{r.note}</span></td><td><code>{r.hash}</code></td></tr>)}</tbody></table>;
}

export interface F170PanesProps {
  api: F170Api;
  t: DevTranslator;
  copy: DevCopy | null;
  saved: DevCopy | null;
  sel: DevSel | null;
  sandbox: { project: unknown; [k: string]: unknown };
  previewApp?: unknown;
  gen: number;
  log: DevLogEntry[];
  push: (entry: Omit<DevLogEntry, 'at'>) => void;
  readOnly: boolean;
  adopt: (next: DevCopy, label: string) => void;
  st: DevStorage;
}

export default function F170Panes({ api, t, copy, saved, sel, sandbox, previewApp = sandbox, gen, log, push, readOnly, adopt, st }: F170PanesProps) {
  const [pane, setPane] = useState('preview');
  const [pinned, setPinned] = useState(false);
  const [crash, setCrash] = useState<string | null>(null);
  const [tryText, setTryText] = useState(TRY);
  const [tryOut, setTryOut] = useState<{ ok: boolean; result?: unknown; error?: string; status?: string; elapsedMs?: number } | null>(null);
  const [kit, setKit] = useState<KitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [build, setBuild] = useState<BuildResult | null>(null);
  const cfg = (api.app.state && api.app.state.agent && api.app.state.agent.model) || { providers: {} };
  const providers = (PROVIDER_PRESETS as Array<{ id: string }>).map(p => providerFor(cfg, p.id)).filter((p: unknown) => providerReady(p) && !isDecisionProvider(p)) as Array<{ id: string; label?: string; model: string }>;
  const [prov, setProv] = useState('');
  const provider = providers.find(p => p.id === prov) || providers.find(p => p.id === cfg.providerId) || providers[0] || null;
  const jev = providerFor(cfg, 'typesafe') as { id: string };
  const jevOn = providerReady(jev) && !!(api.app.modelStore && api.app.modelStore.decide);
  const [part, setPart] = useState('minor');
  const [notes, setNotes] = useState('');
  const [ver, setVer] = useState<VersionResult | null>(null);
  const [pl, setPl] = useState<DevPlacement[] | null>(null);
  useEffect(() => { setCrash(null); }, [gen]);
  const rec = useMemo(() => (saved ? D.recordOfCopy(saved) : null), [saved]);
  const wins = (saved && saved.manifest.windows) || [];
  const win = wins.find(w => sel && sel.kind === 'window' && w.id === sel.id) || wins[0] || null;
  const item = sel && copy ? ((sel.kind === 'window' ? copy.manifest.windows : copy.manifest.commands) || []).find(x => x.id === sel.id) : null;
  useEffect(() => { setPl(item ? (item.placements || []).map(p => ({ ...p })) : null); }, [sel && sel.kind, sel && sel.id, copy && copy.manifest]); // eslint-disable-line react-hooks/exhaustive-deps
  const kitOf = (c: DevCopy): Promise<KitResult> => testExtension({ manifest: c.manifest, files: D.bytesOf(c.files) }, { E: api.engine(), projects: [{ name: t('sandbox'), project: sandbox.project }] });

  const runTry = async () => {
    if (!saved || !rec) return;
    setBusy(true); setTryOut(null);
    const r = { ...rec, manifest: { ...rec.manifest, commands: [...(rec.manifest.commands || []), { id: '__try', kind: 'js', file: '__try.js' }] }, files: { ...rec.files, '__try.js': new TextEncoder().encode(tryText) } };
    try {
      const out = await runJsCommand(sandbox, r, '__try', {
        onCall: (msg: { method?: string } | null, a: { ok: boolean; error?: { code?: string } }) =>
          push({ kind: 'call', method: msg ? msg.method : undefined, ok: a.ok, code: a.ok ? null : (a.error && a.error.code) || null, text: (msg && msg.method ? msg.method : '') + (a.ok ? '' : ' ' + ((a.error && a.error.code) || '')) }),
      }).promise;
      setTryOut(out); push({ kind: 'try', text: out.ok ? t('try_ok', { ms: out.elapsedMs }) : t('try_fail', { why: out.error || out.status }) });
    } finally { setBusy(false); }
  };
  const runKit = async () => { if (!saved) return; setBusy(true); try { const k = await kitOf(saved); setKit(k); push({ kind: 'kit', text: k.ok ? t('kit_green') : t('kit_red') }); } finally { setBusy(false); } };
  const runBuild = async () => {
    if (!provider || !copy || !prompt.trim() || !api.app.modelStore) return;
    setBusy(true); setBuild(null);
    try {
      const ms = api.app.modelStore;
      const chat = (system: string, messages: unknown) => ms.chat(provider.id, provider.model, system, messages);
      const decide = jevOn && ms.decide ? (state: unknown, qs: unknown) => ms.decide!(jev.id, state, qs) : null;
      const r = (await buildWithAI({ copy, request: prompt.trim(), chat, decide: decide as never, runKit: kitOf as never })) as BuildResult;
      setBuild(r); push({ kind: 'ai', text: r.ok ? t('ai_ready', { n: (r.diff || []).length }) : t('ai_refused', { n: r.errors.length }) });
    } finally { setBusy(false); }
  };
  const keep = () => { if (build && build.candidate) { adopt(build.candidate, t('label_ai')); setBuild(null); } };
  const applyPl = () => {
    if (!copy || !sel || !pl) return;
    try { const next = D.setPlacements(copy, sel.kind === 'window' ? 'window' : 'command', sel.id, pl); adopt(next, t('label_placements')); } catch (e: unknown) {
      const err = e as { message?: string } | null | undefined;
      api.toast(String((err && err.message) || e));
    }
  };
  const restore = (h: HistoryEntry) => { if (!copy) return; adopt({ ...copy, manifest: h.manifest, files: h.files }, t('label_restore', { at: h.at.slice(0, 16).replace('T', ' ') })); };
  // a created version moves the working copy to that version, so the next one goes on from it
  const makeVersion = () => {
    if (!saved) return;
    const v = D.createVersion(saved, { part, notes }) as VersionResult; setVer(v);
    push({ kind: 'version', text: v.ok && v.manifest ? t('ver_done', { version: v.manifest.version }) : t('ver_refused', { n: v.errors.length }) });
    if (v.ok && v.manifest && !readOnly) adopt({ ...saved, manifest: { ...saved.manifest, version: v.manifest.version } }, t('label_version', { version: v.manifest.version }));
  };

  const stats: BridgeStat[] = D.bridgeStats(log);
  const previewEl = saved && rec ? (
    win ? (crash ? <Callout kind="bad" testid="f170-crash">{t('crashed', { why: crash })}</Callout> : (
      <div style={{ height: 340, border: '1px solid var(--line, #E5DCC7)', borderRadius: 6, overflow: 'hidden' }}>
        <ExtFrame key={gen + ':' + win.id} api={api} app={previewApp as never} rec={rec} ext={{ key: rec.key, version: rec.version, window: win.id, entry: win.entry || '' }} name={win.name || saved.manifest.name} gen={gen}
          onCall={(c) => push({ kind: 'call', method: c.method || '', ok: !!c.ok, code: c.code, text: (c.method || '') + (c.ok ? '' : ' ' + (c.code || '')), ms: c.ms })} onCrash={(why: unknown) => { setCrash(String(why)); push({ kind: 'crash', text: String(why) }); }} onDead={() => setCrash('navigated')} testid="f170-preview" />
      </div>)) : <Callout testid="f170-nowin">{t('no_window')}</Callout>
  ) : null;
  return (
    <aside aria-label={t('panes')} style={{ minWidth: 0 }} data-testid="f170-panes">
      <Tabs tabs={PANES.filter(p => !(pinned && p === 'preview')).map(p => [p, t('pane_' + p)] as [string, string])} value={pane} onChange={setPane} testid="f170-pane" />
      {saved ? <Row><label className="c11-note"><input type="checkbox" checked={pinned} onChange={e => { setPinned(e.target.checked); if (e.target.checked && pane === 'preview') setPane('console'); }} data-testid="f170-pin" /> {t('pin_preview')}</label></Row> : null}
      {saved && pinned ? previewEl : null}
      {!saved ? <Callout testid="f170-pane-empty">{t('empty')}</Callout> : pane === 'preview' && !pinned ? previewEl
      : pane === 'bridge' ? (stats.length ? <table className="c11-tbl" data-testid="f170-bridge"><thead><tr><th>{t('br_method')}</th><th>{t('br_n')}</th><th>{t('br_fails')}</th><th>{t('br_avg')}</th><th>{t('br_max')}</th></tr></thead>
        <tbody>{stats.map(r => <tr key={r.method} data-testid={'f170-br-' + r.method}><td>{r.method}</td><td>{r.n}</td><td>{r.fails || ''}</td><td>{r.avgMs == null ? '-' : t('ms', { n: r.avgMs })}</td><td>{r.avgMs == null ? '-' : t('ms', { n: r.maxMs })}</td></tr>)}</tbody></table>
        : <Callout testid="f170-bridge-empty">{t('br_empty')}</Callout>)
      : pane === 'console' ? (
        <ol className="c11-list" data-testid="f170-console" style={{ maxHeight: 360, overflow: 'auto', fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}>
          {log.length ? log.slice().reverse().map((e, i) => <li key={i} data-kind={e.kind}><span className="c11-note">{new Date(e.at).toISOString().slice(11, 19)}</span> <Chip>{t('log_' + e.kind)}</Chip> {e.text}{e.ms != null ? <span className="c11-note"> {t('ms', { n: e.ms })}</span> : null}</li>)
            : <li className="c11-note">{t('console_empty')}</li>}
        </ol>
      ) : pane === 'try' ? (<>
        <textarea value={tryText} onChange={e => setTryText(e.target.value)} rows={8} spellCheck={false} aria-label={t('try_code')} data-testid="f170-try-code" style={{ width: '100%', fontFamily: 'var(--font-mono, monospace)' }} />
        <Row><Btn kind="primary" disabled={busy} onClick={runTry} testid="f170-try-run">{t('try_run')}</Btn><span className="c11-note">{t('try_note')}</span></Row>
        {tryOut ? <pre className="c11-code" data-testid="f170-try-out" data-ok={String(tryOut.ok)}>{tryOut.ok ? fmt(tryOut.result) : tryOut.error || tryOut.status}</pre> : null}
      </>) : pane === 'kit' ? (<>
        <Row><Btn kind="primary" disabled={busy} onClick={runKit} testid="f170-kit-run">{t('kit_run')}</Btn><span className="c11-note">{t('kit_note')}</span></Row>
        {kit ? <><Callout kind={kit.ok ? 'info' : 'bad'} testid="f170-kit-result">{kit.ok ? t('kit_green') : t('kit_red')}</Callout><KitRows t={t} kit={kit} /></> : null}
      </>) : pane === 'ai' ? (<>
        {!providers.length ? <Callout kind="warn" testid="f170-ai-noprov">{t('ai_no_provider')} <Btn onClick={() => api.app.setState && api.app.setState({ tab: 'models' })} testid="f170-ai-models">{t('ai_open_models')}</Btn></Callout> : (<>
          <Row><Lab label={t('ai_provider')}><select value={provider ? provider.id : ''} onChange={e => setProv(e.target.value)} data-testid="f170-ai-provider">{providers.map(p => <option key={p.id} value={p.id}>{p.label || p.id} · {p.model}</option>)}</select></Lab>
            {jevOn ? <Chip kind="ok" testid="f170-ai-jev">{t('ai_jev_on')}</Chip> : null}</Row>
          <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={4} placeholder={t('ai_placeholder')} aria-label={t('ai_prompt')} data-testid="f170-ai-prompt" style={{ width: '100%' }} />
          <Row><Btn kind="primary" disabled={busy || readOnly || !prompt.trim()} onClick={runBuild} testid="f170-ai-build">{busy ? t('ai_building') : t('ai_build')}</Btn><span className="c11-note">{t('ai_note')}</span></Row>
        </>)}
        {build ? (
          <Sec title={build.ok ? t('ai_candidate') : t('ai_refused_title')} testid="f170-ai-result">
            {build.decision && build.decision.kind ? <div className="c11-note" data-testid="f170-ai-decision">{t('ai_decision', { kind: build.decision.kind, pct: Math.round(build.decision.confidence * 100) })}</div> : null}
            {build.notes ? <p data-testid="f170-ai-notes">{build.notes}</p> : null}
            {build.errors.length ? <ul className="c11-list" data-testid="f170-ai-errors">{build.errors.map((e, i) => <li key={i} className="c11-note">{e}</li>)}</ul> : null}
            {build.kit ? <KitRows t={t} kit={build.kit} /> : null}
            <DiffView t={t} diff={build.diff || []} />
            <Row><Btn kind="primary" disabled={!build.ok || readOnly} onClick={keep} testid="f170-ai-keep">{t('ai_keep')}</Btn><Btn onClick={() => setBuild(null)} testid="f170-ai-discard">{t('ai_discard')}</Btn></Row>
          </Sec>) : null}
      </>) : pane === 'placements' ? (
        !item || !pl || !sel ? <Callout testid="f170-pl-pick">{t('pl_pick')}</Callout> : (<>
          <div className="c11-note">{t('pl_of', { id: sel.id })}</div>
          <ul className="c11-list" data-testid="f170-pl">{pl.map((p, i) => (
            <li key={i}><Row>
              <select value={p.at} onChange={e => setPl(l => (l ? l.map((x, j) => (j === i ? { ...x, at: e.target.value } : x)) : l))} aria-label={t('pl_at')} data-testid={'f170-pl-at-' + i}>{(PLACEMENTS as string[]).map(a => <option key={a} value={a}>{a}</option>)}</select>
              <input value={p.hotkey || ''} onChange={e => setPl(l => (l ? l.map((x, j) => (j === i ? { ...x, hotkey: e.target.value } : x)) : l))} placeholder={t('pl_hotkey')} aria-label={t('pl_hotkey')} data-testid={'f170-pl-hk-' + i} style={{ width: 110 }} />
              <input value={p.label || ''} onChange={e => setPl(l => (l ? l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) : l))} placeholder={t('pl_label')} aria-label={t('pl_label')} data-testid={'f170-pl-label-' + i} style={{ width: 120 }} />
              <Btn onClick={() => setPl(l => (l ? l.filter((_, j) => j !== i) : l))} testid={'f170-pl-del-' + i}>{t('pl_remove')}</Btn></Row></li>))}</ul>
          <Row><Btn onClick={() => setPl(l => (l ? [...l, { at: 'palette' }] : l))} testid="f170-pl-add">{t('pl_add')}</Btn><Btn kind="primary" disabled={readOnly} onClick={applyPl} testid="f170-pl-apply">{t('pl_apply')}</Btn></Row>
        </>)
      ) : pane === 'history' ? (
        <ol className="c11-list" data-testid="f170-history">{(D.historyOf(st, saved.manifest.key) as HistoryEntry[]).map((h, i) => (
          <li key={i}><span className="c11-note">{h.at.slice(0, 16).replace('T', ' ')}</span> {h.label} {i > 0 ? <Btn disabled={readOnly} onClick={() => restore(h)} testid={'f170-restore-' + i}>{t('restore')}</Btn> : <Chip>{t('current')}</Chip>}</li>))}</ol>
      ) : (<>
        <Row>{['patch', 'minor', 'major'].map(p => <label key={p} className="c11-check"><input type="radio" name="f170-part" checked={part === p} onChange={() => setPart(p)} data-testid={'f170-ver-' + p} /><span>{t('ver_' + p, { version: D.bumpVersion(saved.manifest.version, p) })}</span></label>)}</Row>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder={t('ver_notes')} aria-label={t('ver_notes')} data-testid="f170-ver-notes" style={{ width: '100%' }} />
        <Row><Btn kind="primary" disabled={JSON.stringify(copy) !== JSON.stringify(saved)} onClick={makeVersion} testid="f170-ver-create" title={t('ver_tip')}>{t('ver_create')}</Btn></Row>
        {ver && ver.ok && ver.manifest && ver.bytes ? (
          <Callout testid="f170-ver-ok">{t('ver_done', { version: ver.manifest.version })}{' '}
            <Btn onClick={() => download(api, ver.manifest!.key + '-' + ver.manifest!.version + '.solx', ver.bytes as unknown as BlobPart, 'application/zip')} testid="f170-ver-download">{t('ver_download')}</Btn>{' '}
            <Btn kind="primary" onClick={() => api.open('F171', { solx: ver.bytes, nonce: Date.now() })} testid="f170-ver-install">{t('ver_install')}</Btn></Callout>
        ) : null}
        {ver && ver.ok && ver.manifest ? <CompanyUpload key={ver.manifest.version} t={t} ver={ver} /> : null}
        {ver && !ver.ok ? <Callout kind="bad" testid="f170-ver-bad">{t('ver_refused', { n: ver.errors.length })}<ul>{ver.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></Callout> : null}
      </>)}
    </aside>
  );
}
